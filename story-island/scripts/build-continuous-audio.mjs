import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stories } from '../dist/data.js';
import { continuousTextHash } from '../dist/continuous-player.js';
import { audioKey, isVivianNarration, packEntry } from '../dist/tts.js';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const json = path => JSON.parse(readFileSync(resolve(dist, path), 'utf8'));
const hash = data => createHash('sha256').update(data).digest('hex');
const tracks = {};
const sampleRate = 24000;
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const audioDirectory = resolve(dist, 'audio/qwen');
const destination = process.env.CONTINUOUS_OUTPUT || resolve(dist, 'audio/continuous');
mkdirSync(destination, { recursive: true });

const staging = process.env.NARRATION_STAGE;
const pack = staging ? JSON.parse(readFileSync(resolve(staging, 'manifest.json'), 'utf8')) : json('audio/qwen/manifest.json');
const config = json('qwen-config.json');
if (pack.status !== 'ready' || pack.model !== config.model || pack.revision !== config.revision ||
    !['zh', 'en'].every(language => isVivianNarration(config, language) && isVivianNarration(pack, language))) {
  throw new Error('Build requires a complete Qwen Vivian voice pack');
}

async function decodeParagraph(story, language, paragraph, index) {
  const key = await audioKey(config, paragraph.text, language);
  const entry = packEntry(pack, key);
  const clip = entry?.mobile ?? entry;
  if (!clip) throw new Error(`Missing clip for ${story.id}, ${language}, paragraph ${index + 1}`);
  const directory = staging && existsSync(resolve(staging, clip.file)) ? staging : audioDirectory;
  const path = resolve(directory, clip.file);
  if (hash(readFileSync(path)) !== clip.sha256) throw new Error(`Invalid clip ${clip.file}`);
  const pcm = execFileSync(ffmpeg, ['-v', 'error', '-i', path, '-f', 's16le', '-ac', '1', '-ar', String(sampleRate), 'pipe:1'], { maxBuffer: 10_000_000 });
  return { index, language, pcm };
}

for (const story of stories) {
  const clips = { zh: story.paragraphs, en: story.en.paragraphs };
  const editions = Object.fromEntries(await Promise.all(Object.entries(clips).map(async ([language, paragraphs]) => [language,
    await Promise.all(paragraphs.map((paragraph, index) => decodeParagraph(story, language, paragraph, index)))
  ])));
  const textHashes = {};
  for (const [language, paragraphs] of Object.entries(clips)) {
    textHashes[language] = await continuousTextHash(paragraphs, language);
  }
  tracks[story.id] = { voice: 'Vivian', textHashes, modes: {} };
  for (const [mode, parts] of Object.entries({ ...editions, dual: editions.zh.flatMap((clip, index) => [clip, editions.en[index]]) })) {
    let elapsedSamples = 0;
    const segments = [];
    const input = [];
    for (const [index, part] of parts.entries()) {
      segments.push([Math.round(elapsedSamples * 1000 / sampleRate), part.index, part.language]);
      input.push(part.pcm);
      elapsedSamples += part.pcm.length / 2;
      if (index < parts.length - 1) {
        const pause = mode === 'dual' && part.language === 'zh' ? 0.44 : 0.32;
        const length = Math.round(pause * sampleRate);
        input.push(Buffer.alloc(length * 2));
        elapsedSamples += length;
      }
    }
    const temporary = resolve(destination, `.${story.id}-${mode}.mp3`);
    try {
      execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 's16le', '-ar', String(sampleRate), '-ac', '1', '-i', 'pipe:0',
        '-codec:a', 'libmp3lame', '-b:a', '32k', temporary], { input: Buffer.concat(input) });
      const file = `${story.id}-${mode}-${hash(readFileSync(temporary)).slice(0, 12)}.mp3`;
      renameSync(temporary, resolve(destination, file));
      tracks[story.id].modes[mode] = { file, segments };
    } finally {
      rmSync(temporary, { force: true });
    }
  }
  console.log(story.id);
}

const manifest = resolve(destination, 'manifest.json');
writeFileSync(manifest + '.tmp', JSON.stringify(tracks) + '\n');
renameSync(manifest + '.tmp', manifest);
