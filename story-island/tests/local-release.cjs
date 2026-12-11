const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { existsSync } = require('node:fs');
const { resolve } = require('node:path');
const { createInterface } = require('node:readline');
const { test } = require('node:test');
const { chromium } = require('playwright');

test('the local release starts from a clean browser, streams MP3 ranges, and reopens offline',{timeout:30000},async t=>{
 const root = resolve(__dirname, '..');
 const server = spawn(process.execPath, ['start-local.mjs'], {
  cwd: root, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'],
 });
 const lines = createInterface({ input: server.stdout });
 t.after(async()=>{
  lines.close();
  if(server.exitCode===null&&server.signalCode===null){
   const exit=once(server,'exit');
   server.kill();
   await exit;
  }
 });
 const [line] = await Promise.race([
  once(lines, 'line'),
  once(server, 'exit').then(code=>{throw new Error(`启动器退出：${code}`);}),
 ]);
 const base = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
 assert(base, line);
 const catalog = await fetch(base+'/api/catalog').then(response=>response.json());
 assert.equal(catalog.stories.length,30);
 assert.equal((await fetch(base+'/api/session').then(response=>response.json())).localGuest,true);
 const manifestURL = base+'/audio/continuous/manifest.json';
 const manifest = await fetch(manifestURL);
 const etag = manifest.headers.get('etag');
 const {fox} = await manifest.json();
 assert.equal((await fetch(manifestURL,{headers:{'If-None-Match':etag}})).status,304);
 const audioURL = base+'/audio/continuous/'+fox.modes.zh.file;
 const partial = await fetch(audioURL,{headers:{Range:'bytes=100-199'}});
 assert.equal(partial.status,206);
 assert.match(partial.headers.get('content-range'),/^bytes 100-199\/\d+$/);
 assert.match(partial.headers.get('cache-control'),/immutable/);
 assert.equal((await partial.arrayBuffer()).byteLength,100);
 assert.equal((await fetch(audioURL,{headers:{Range:'bytes=9999999-'}})).status,416);

 const executablePath = process.env.STORY_CHROMIUM || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/chromium'].find(existsSync);
 const browser = await chromium.launch({executablePath});
 t.after(()=>browser.close());
 const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const page = await context.newPage();
 const errors = [];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  const play=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(){
   if(this.src.includes('/audio/continuous/'))window.nativeNarration=this;
   return play.call(this);
  };
 });
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await page.locator('.story-art[data-detail="fox"]').click();
 await page.locator('[data-detail-mode="zh"]').click();
 await page.locator('[data-download-audio="fox"]').click();
 await page.locator('[data-download-audio="fox"]').filter({hasText:'中文已保存到本机'}).waitFor();
 await page.locator('[data-listen-pack="fox"]').click();
 await page.locator('#voice-status').filter({hasText:'中文朗读中'}).waitFor();
 await page.waitForFunction(()=>window.nativeNarration?.currentTime>0);
 await page.locator('#listen-button').click();
 await page.waitForFunction(()=>window.nativeNarration?.paused);
 const pausedAt=await page.evaluate(()=>window.nativeNarration.currentTime);
 await page.locator('#listen-button').click();
 await page.waitForFunction(time=>window.nativeNarration?.currentTime>time,pausedAt);
 await page.locator('#next-paragraph').click();
 await page.locator('#listen-button').click();
 await page.waitForFunction(time=>window.nativeNarration?.currentTime>=time,fox.modes.zh.segments[1][0]/1000);
 await page.locator('[data-reading-mode="en"]').click();
 await page.waitForFunction(file=>window.nativeNarration?.src.endsWith(file)&&!window.nativeNarration.paused,fox.modes.en.file);
 await page.locator('#reader-close').click();
 await page.locator('#reader').waitFor({state:'hidden'});

 await context.setOffline(true);
 await page.goto(base+'/#library');
 await page.locator('[data-library="downloads"]').click();
 await page.locator('[data-offline-story="fox"]').filter({hasText:'中文可离线听'}).waitFor();
 await page.locator('.story-art[data-detail="fox"]').click();
 await page.locator('[data-detail-mode="zh"]').click();
 await page.locator('[data-listen-pack="fox"]').click();
 await page.locator('#voice-status').filter({hasText:'中文朗读中'}).waitFor();
 assert.deepEqual(errors,[]);
});
