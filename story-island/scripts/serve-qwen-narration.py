#!/usr/bin/env python3
"""Serve Vivian narration on this Mac for the allowed Little Story Island origins."""

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
import re
import secrets
from threading import Lock
import wave

import numpy as np
from mlx_audio.tts.utils import load


def speech_chunks(source, language):
    limit = 120 if language == 'zh' else 320
    while len(source) > limit:
        boundaries = list(re.finditer(r'[。！？；，、.!?;,\s]+', source[:limit]))
        split = boundaries[-1].end() if boundaries and boundaries[-1].end() >= limit // 2 else limit
        yield source[:split].strip()
        source = source[split:].lstrip()
    if source:
        yield source


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('model', type=Path)
    parser.add_argument('token_file', type=Path)
    parser.add_argument('--port', type=int, default=8797)
    parser.add_argument('--origin', action='append')
    args = parser.parse_args()
    origins = args.origin or ['https://xsd.anti.beer', 'http://127.0.0.1:4197', 'http://localhost:4197']
    token = args.token_file.read_text().strip()
    if len(token) < 24:
        parser.error('Use a random token of at least 24 characters.')
    config_path = Path(__file__).resolve().parents[1] / 'dist' / 'qwen-config.json'
    config = json.loads(config_path.read_bytes())
    revision = config['revision']
    if args.model.name != config['model'].split('/')[-1] or not (
        args.model / '.cache' / 'huggingface' / 'trees' / f'{revision}.json'
    ).is_file():
        parser.error('The local model does not match the configured Qwen revision.')

    lock = Lock()
    model = None

    class Handler(BaseHTTPRequestHandler):
        def send(self, status, body=b'', kind='application/json'):
            self.send_response(status)
            self.send_header('Content-Type', kind)
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            origin = self.headers.get('Origin')
            if origin in origins:
                self.send_header('Access-Control-Allow-Origin', origin)
                self.send_header('Vary', 'Origin')
                self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
                self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type')
                self.send_header('Access-Control-Allow-Private-Network', 'true')
            self.end_headers()
            if body:
                self.wfile.write(body)

        def authorized(self):
            origin = self.headers.get('Origin')
            if origin is not None and origin not in origins:
                self.send(403)
                return False
            actual = self.headers.get('Authorization', '').encode()
            if not secrets.compare_digest(actual, ('Bearer ' + token).encode()):
                self.send(401)
                return False
            return True

        def do_OPTIONS(self):
            self.send(204 if self.headers.get('Origin') in origins else 403)

        def do_GET(self):
            if self.authorized():
                if self.path == '/health':
                    self.send(200, json.dumps({'status': 'ready', 'model': config['model'], 'revision': revision}).encode())
                else:
                    self.send(404)

        def do_POST(self):
            nonlocal model
            if not self.authorized():
                return
            if self.path != '/v1/audio/speech':
                self.send(404)
                return
            try:
                size = int(self.headers.get('Content-Length', '0'))
                if not 1 <= size <= 32768:
                    raise ValueError()
                request = json.loads(self.rfile.read(size))
                language = request['language']
                source = request['input'].strip()
                if not (1 <= len(source) <= 2500 and request['model'] == config['model']
                        and request['revision'] == revision and request['voice'] == config['voices'][language]
                        and request['instruct'] == config['instructions'][language]):
                    raise ValueError()
            except (ValueError, KeyError, AttributeError, TypeError):
                self.send(400)
                return
            try:
                with lock:
                    if model is None:
                        model = load(str(args.model))
                    clips = []
                    for chunk in speech_chunks(source, language):
                        results = list(model.generate_custom_voice(text=chunk, speaker=config['voices'][language],
                            language={'zh': 'Chinese', 'en': 'English'}[language], instruct=config['instructions'][language],
                            max_tokens=2048))
                        if not results or any(result.token_count >= 2048 for result in results):
                            raise ValueError('Incomplete narration')
                        sample_rate = results[0].sample_rate
                        if clips:
                            clips.append(np.zeros(round(sample_rate * .15), dtype=np.float32))
                        clips.extend(np.asarray(result.audio) for result in results)
                    audio = np.concatenate(clips)
                if not audio.size or not np.isfinite(audio).all() or np.max(np.abs(audio)) < .01:
                    raise ValueError('Invalid audio')
                buffer = BytesIO()
                with wave.open(buffer, 'wb') as output:
                    output.setparams((1, 2, sample_rate, 0, 'NONE', 'not compressed'))
                    output.writeframes(np.clip(audio * 32768, -32768, 32767).astype('<i2').tobytes())
            except Exception as error:
                self.log_error('Synthesis failed: %s', type(error).__name__)
                self.send(500)
                return
            self.send(200, buffer.getvalue(), 'audio/wav')

    with ThreadingHTTPServer(('127.0.0.1', args.port), Handler) as server:
        print(f'Qwen Vivian: http://127.0.0.1:{server.server_port}', flush=True)
        server.serve_forever()


if __name__ == '__main__':
    main()
