#!/usr/bin/env python3
"""Generate the configured Qwen voice pack into a resumable staging directory."""

import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import wave

import numpy as np
from mlx_audio.tts.utils import load


def digest(path):
    checksum = sha256()
    with path.open('rb') as source:
        for block in iter(lambda: source.read(8 * 1024 * 1024), b''):
            checksum.update(block)
    return checksum.hexdigest()


def complete(path, entry):
    return (path.is_file() and path.stat().st_size == entry['size']
            and digest(path) == entry['sha256'])


def metadata(path):
    return {'file': path.name, 'size': path.stat().st_size, 'sha256': digest(path)}


def save_json(path, data):
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temporary.replace(path)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('model', type=Path)
    cli.add_argument('stage', type=Path)
    cli.add_argument('--batch-size', type=int, default=6)
    args = cli.parse_args()
    if not 1 <= args.batch_size <= 16:
        cli.error('--batch-size must be between 1 and 16')

    root = Path(__file__).resolve().parents[1]
    source = root / 'dist/audio/qwen'
    args.stage.mkdir(parents=True, exist_ok=True)
    plan = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', '''
        import {readFile} from 'node:fs/promises';
        import {stories} from './dist/data.js';
        import {audioKey} from './dist/tts.js';
        const config=JSON.parse(await readFile('./dist/qwen-config.json'));
        const jobs=[];
        for(const story of stories)for(const language of ['zh','en']){
          const paragraphs=(language==='zh'?story:story.en).paragraphs;
          for(const [index,{text}] of paragraphs.entries())jobs.push({
            storyId:story.id,language,index,text,key:await audioKey(config,text,language)
          });
        }
        console.log(JSON.stringify({config,jobs}));
    '''], cwd=root))
    config = plan['config']
    revision = config['revision']
    assert args.model.name == config['model'].split('/')[-1]
    tree = json.loads((args.model / '.cache/huggingface/trees' / f'{revision}.json').read_bytes())
    for weights in ('model.safetensors', 'speech_tokenizer/model.safetensors'):
        assert digest(args.model / weights) == tree['files'][weights]['lfs_sha256'], f'Model revision mismatch: {weights}'
    assert config['voices'] == {'zh': 'Vivian', 'en': 'Vivian'}

    manifest_path = args.stage / 'manifest.json'
    previous = json.loads((source / 'manifest.json').read_bytes())
    staged = json.loads(manifest_path.read_bytes()) if manifest_path.exists() else {}
    entries = {}
    pending = {}
    for item in plan['jobs']:
        key = item['key']
        if key in entries or key in pending:
            continue
        for directory, existing in ((args.stage, staged), (source, previous)):
            entry = existing.get('entries', {}).get(key)
            if not entry or existing['model'] != config['model'] or existing['revision'] != revision:
                continue
            if not all(complete(directory / clip['file'], clip) for clip in (entry, entry['mobile'])):
                continue
            entries[key] = entry
            break
        else:
            pending[key] = item

    def checkpoint():
        save_json(manifest_path, {'schema': 1, **config, 'status': 'ready' if not pending else 'building', 'entries': entries})

    print(f'{len(entries)} verified, {len(pending)} to generate', flush=True)
    checkpoint()
    if not pending:
        return
    model = load(str(args.model))
    assert model.config.tts_model_type == 'custom_voice' and model.config.tts_model_size == '1b7'
    assert 'vivian' in [speaker.lower() for speaker in model.get_supported_speakers()]
    ffmpeg = os.environ.get('FFMPEG', 'ffmpeg')
    for language, language_name in (('zh', 'Chinese'), ('en', 'English')):
        jobs = [job for job in pending.values() if job['language'] == language]
        jobs.sort(key=lambda job: len(job['text']))
        for offset in range(0, len(jobs), args.batch_size):
            batch = jobs[offset:offset + args.batch_size]
            def store(result, job):
                audio = np.asarray(result.audio)
                length = audio.size / result.sample_rate
                if (not audio.size or not np.isfinite(audio).all() or np.max(np.abs(audio)) < .01
                        or not 1 <= length <= 50 or result.token_count >= 600):
                    raise ValueError(f'Invalid audio duration or samples for {job["storyId"]} {language} {job["index"] + 1}: {length:.2f}s')
                key = job['key']
                wav = args.stage / f'{key}.wav'
                with wave.open(str(wav), 'wb') as output:
                    output.setparams((1, 2, result.sample_rate, 0, 'NONE', 'not compressed'))
                    output.writeframes(np.clip(audio * 32768, -32768, 32767).astype('<i2').tobytes())
                mp3 = wav.with_suffix('.mp3')
                subprocess.run([ffmpeg, '-v', 'error', '-y', '-i', str(wav), '-codec:a', 'libmp3lame', '-b:a', '48k', str(mp3)], check=True)
                entries[key] = {**metadata(wav), 'mobile': metadata(mp3), 'storyId': job['storyId'],
                                'language': language, 'paragraph': job['index']}
                del pending[key]
                checkpoint()
                print(f'{len(entries)}/{len(plan["jobs"])} {job["storyId"]} {language} {job["index"] + 1}: {length:.1f}s', flush=True)

            for result in model.batch_generate(
                texts=[job['text'].strip() for job in batch],
                voices=[config['voices'][language]] * len(batch),
                instructs=[config['instructions'][language]] * len(batch),
                lang_code=language_name, max_tokens=600,
            ):
                store(result, batch[result.sequence_idx])
            for job in batch:
                if job['key'] not in pending:
                    continue
                [result] = model.generate_custom_voice(text=job['text'].strip(), speaker=config['voices'][language],
                    language=language_name, instruct=config['instructions'][language], max_tokens=600)
                store(result, job)

    assert not pending, 'Incomplete Qwen voice pack'


if __name__ == '__main__':
    main()
