import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { stories } from '../dist/data.js';
import { continuousTextHash } from '../dist/continuous-player.js';
import { audioKey, isVivianNarration, packEntry } from '../dist/tts.js';

const dist = new URL('../dist/', import.meta.url);
const read = path => readFile(new URL(path, dist));
const json = async path => JSON.parse(await read(path));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const assetManifest = await json('asset-manifest.json');
const worker = await read('sw.js');
const scope = 'https://local.story/';
let shell;
let installation;
const workerContext = {
  URL, Request,
  self: {
    registration: { scope }, skipWaiting() {},
    addEventListener(type, run) {
      if (type === 'install') run({ waitUntil(task) { installation = task; } });
    },
  },
  caches: {
    async open() {
      return { addAll(requests) { shell = Array.from(requests, request => '.' + new URL(request.url).pathname); } };
    },
  },
};
runInNewContext(worker.toString('utf8'), workerContext);
await installation;
const expectedShell = assetManifest.filter(asset => asset !== './vendor/vosk.js').concat('./', './asset-manifest.json');
assert.deepEqual(shell.sort(), expectedShell.sort(), '离线缓存和交付资源清单不一致');
for (const file of assetManifest) assert((await stat(new URL(file, dist))).isFile(), `缺少 ${file}`);

const tracks = await json('audio/continuous/manifest.json');
const config = await json('qwen-config.json');
const narration = await json('audio/qwen/manifest.json');
assert.equal(narration.model, config.model);
assert.equal(narration.revision, config.revision);
assert.equal(narration.status, 'ready');
assert(['zh', 'en'].every(language => isVivianNarration(config, language) && isVivianNarration(narration, language)));
assert.deepEqual(Object.keys(tracks).sort(), stories.map(story => story.id).sort());
let continuousCount = 0;
const clipKeys = new Set();
for (const story of stories) {
  const item = tracks[story.id];
  assert.equal(item.voice, 'Vivian');
  const paragraphs = { zh: story.paragraphs, en: story.en.paragraphs };
  for (const [language, parts] of Object.entries(paragraphs)) {
    assert.equal(item.textHashes[language], await continuousTextHash(parts, language), `${story.id} 的 ${language} 正文和旁白不一致`);
    for (const part of parts) {
      const key = await audioKey(config, part.text, language);
      assert(packEntry(narration, key)?.mobile, `缺少 Vivian 旁白：${story.id} ${language} ${part.text}`);
      clipKeys.add(key);
    }
  }
  assert.deepEqual(Object.keys(item.modes).sort(), ['dual', 'en', 'zh']);
  for (const [mode, { file, segments }] of Object.entries(item.modes)) {
    assert.match(file, /^[a-z0-9-]+-[a-f0-9]{12}\.mp3$/);
    assert(file.endsWith(digest(await read(`audio/continuous/${file}`)).slice(0, 12) + '.mp3'), `音轨校验失败 ${file}`);
    const expected = mode === 'dual' ? paragraphs.zh.length * 2 : paragraphs[mode].length;
    assert.equal(segments.length, expected, `段落数量不匹配 ${file}`);
    assert.equal(segments[0][0], 0, `首段时间不为零 ${file}`);
    segments.forEach(([time, paragraph, language], i) => {
      assert(Number.isInteger(time) && (i === 0 || time > segments[i - 1][0]), `时间轴异常 ${file}`);
      assert.equal(paragraph, mode === 'dual' ? Math.floor(i / 2) : i);
      assert.equal(language, mode === 'dual' ? (i % 2 ? 'en' : 'zh') : mode);
    });
    continuousCount++;
  }
}

async function verifyEntry(folder, entry) {
  const path = `${folder}/${entry.file ?? entry.name}`;
  const bytes = await read(path);
  assert.equal(bytes.length, entry.size, `文件大小错误 ${path}`);
  assert.equal(digest(bytes), entry.sha256, `文件校验失败 ${path}`);
  return bytes;
}

assert.deepEqual(Object.keys(narration.entries).sort(), [...clipKeys].sort(), '旁白清单含有未对应当前配置的音频');
for (const entry of Object.values(narration.entries)) {
  await verifyEntry('audio/qwen', entry);
  await verifyEntry('audio/qwen', entry.mobile);
}

const model = await json('models/manifest.json');
const modelHash = createHash('sha256');
for (const entry of model.files) modelHash.update(await verifyEntry('models', entry));
assert.equal(modelHash.digest('hex'), model.sha256, '离线跟读模型校验失败');

const snapshot = JSON.parse(await readFile(new URL('../content/catalog.json', import.meta.url)));
assert(snapshot.stories.length && typeof snapshot.home.primaryId === 'string', '首页推荐快照无效');
console.log(`发布校验通过：${shell.length} 个离线入口，${stories.length} 篇双语故事，${continuousCount} 条 Vivian 整篇音轨，${clipKeys.size} 段 Vivian 旁白，${model.files.length} 个模型分块。`);
