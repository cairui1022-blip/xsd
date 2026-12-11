#!/usr/bin/env node
// Cross-platform Qwen3-TTS Vivian voice pack builder for missing story clips.
// Supports either:
//   1. DASHSCOPE_API_KEY=... (Alibaba Cloud DashScope Qwen3-TTS API, speaker Vivian)
//   2. HF_TOKEN=...          (Official Hugging Face Space Qwen/Qwen3-TTS 1.7B, speaker Vivian)
// After generating missing clips into dist/audio/qwen/, automatically runs
// build-continuous-audio.mjs and verify-release.mjs.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stories } from '../dist/data.js';
import { audioKey, packEntry } from '../dist/tts.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const distQwen = resolve(root, 'dist/audio/qwen');
mkdirSync(distQwen, { recursive: true });

const config = JSON.parse(readFileSync(resolve(root, 'dist/qwen-config.json'), 'utf8'));
const manifestPath = resolve(distQwen, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

const dashscopeKey = process.env.DASHSCOPE_API_KEY?.trim() || '';
const hfToken = process.env.HF_TOKEN?.trim() || '';
const dashscopeBase = (process.env.DASHSCOPE_BASE_URL || 'https://dashscope.aliyuncs.com').replace(/\/$/, '');

if (!dashscopeKey && !hfToken) {
  console.error('Please set DASHSCOPE_API_KEY or HF_TOKEN before running this script.');
  console.error('Example: DASHSCOPE_API_KEY=sk-xxx node scripts/build-qwen-narration-api.mjs');
  console.error('     or: HF_TOKEN=hf_xxx node scripts/build-qwen-narration-api.mjs');
  process.exit(1);
}

const pending = [];
for (const story of stories) {
  for (const language of ['zh', 'en']) {
    const parts = (language === 'zh' ? story : story.en).paragraphs;
    for (const [paragraph, { text }] of parts.entries()) {
      const key = await audioKey(config, text, language);
      const existing = packEntry(manifest, key);
      if (
        existing?.mobile &&
        existsSync(resolve(distQwen, existing.file)) &&
        existsSync(resolve(distQwen, existing.mobile.file))
      ) {
        continue;
      }
      pending.push({ storyId: story.id, language, paragraph, text: text.trim(), key });
    }
  }
}

console.log(`Found ${pending.length} missing Qwen3-TTS Vivian clips.`);

async function synthesizeDashScope(job) {
  const res = await fetch(`${dashscopeBase}/api/v1/services/aigc/multimodal-generation/generation`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dashscopeKey}`,
    },
    body: JSON.stringify({
      model: process.env.QWEN_TTS_MODEL || 'qwen3-tts-flash',
      input: {
        text: job.text,
        voice: 'Vivian',
        language_type: job.language === 'zh' ? 'Chinese' : 'English',
      },
    }),
  });
  if (!res.ok) throw new Error(`DashScope HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const url = data?.output?.audio?.url;
  const b64 = data?.output?.audio?.data;
  if (b64) return Buffer.from(b64, 'base64');
  if (!url) throw new Error(`DashScope missing audio URL: ${JSON.stringify(data).slice(0, 200)}`);
  const audioRes = await fetch(url);
  if (!audioRes.ok) throw new Error(`Audio download HTTP ${audioRes.status}`);
  return Buffer.from(await audioRes.arrayBuffer());
}

async function synthesizeHuggingFace(job) {
  const base = 'https://qwen-qwen3-tts.hf.space';
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${hfToken}` };
  const langName = job.language === 'zh' ? 'Chinese' : 'English';
  const post = await fetch(`${base}/gradio_api/call/generate_custom_voice`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      data: [job.text, langName, 'Vivian', config.instructions[job.language], '1.7B'],
    }),
  });
  if (!post.ok) throw new Error(`HF POST HTTP ${post.status}`);
  const { event_id } = await post.json();
  const sseRes = await fetch(`${base}/gradio_api/call/generate_custom_voice/${event_id}`, {
    headers: { Authorization: `Bearer ${hfToken}` },
  });
  if (!sseRes.ok) throw new Error(`HF SSE HTTP ${sseRes.status}`);
  const sseText = await sseRes.text();
  const match = sseText.match(/event:\s*complete\s*\ndata:\s*(.+)/);
  if (!match) throw new Error(`HF Space error: ${sseText.slice(0, 240)}`);
  const url = JSON.parse(match[1])?.[0]?.url;
  if (!url) throw new Error('HF Space returned no audio URL');
  const audioRes = await fetch(url, { headers: { Authorization: `Bearer ${hfToken}` } });
  if (!audioRes.ok) throw new Error(`HF audio download HTTP ${audioRes.status}`);
  return Buffer.from(await audioRes.arrayBuffer());
}

for (const job of pending) {
  const rawBuf = dashscopeKey ? await synthesizeDashScope(job) : await synthesizeHuggingFace(job);
  const rawPath = resolve(distQwen, `.raw-${job.key}`);
  const wavPath = resolve(distQwen, `${job.key}.wav`);
  const mp3Path = resolve(distQwen, `${job.key}.mp3`);
  try {
    writeFileSync(rawPath, rawBuf);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', rawPath, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath]);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', wavPath, '-codec:a', 'libmp3lame', '-b:a', '48k', mp3Path]);
  } finally {
    rmSync(rawPath, { force: true });
  }
  const wavBuf = readFileSync(wavPath);
  const mp3Buf = readFileSync(mp3Path);
  const durationSec = (wavBuf.length - 44) / (24000 * 2);
  if (durationSec < 1 || durationSec > 60) throw new Error(`Invalid duration ${durationSec.toFixed(1)}s for ${job.storyId}`);
  manifest.entries[job.key] = {
    file: `${job.key}.wav`,
    size: wavBuf.length,
    sha256: sha256(wavBuf),
    mobile: {
      file: `${job.key}.mp3`,
      size: mp3Buf.length,
      sha256: sha256(mp3Buf),
    },
    storyId: job.storyId,
    language: job.language,
    paragraph: job.paragraph,
  };
  writeFileSync(`${manifestPath}.tmp`, JSON.stringify(manifest, null, 2) + '\n');
  renameSync(`${manifestPath}.tmp`, manifestPath);
  console.log(`Generated ${job.storyId} ${job.language} p${job.paragraph + 1} (${durationSec.toFixed(1)}s)`);
}

console.log('Building continuous MP3 tracks...');
execFileSync(process.execPath, [resolve(root, 'scripts/build-continuous-audio.mjs')], { stdio: 'inherit' });
console.log('Running verify-release.mjs...');
execFileSync(process.execPath, [resolve(root, 'scripts/verify-release.mjs')], { stdio: 'inherit' });
