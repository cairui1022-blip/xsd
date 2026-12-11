const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {existsSync}=require('node:fs');
const {readFile}=require('node:fs/promises');
const {createServer}=require('node:http');
const {once}=require('node:events');
const {extname,resolve}=require('node:path');
const {chromium}=require('playwright');

const dist=resolve(__dirname,'../dist');
const systemChrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const executablePath=process.env.STORY_CHROMIUM||[systemChrome,'/usr/bin/chromium'].find(existsSync);
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.mp3':'audio/mpeg'};
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

function wave(){
 const samples=16000;
 const buffer=Buffer.alloc(44+samples*2);
 buffer.write('RIFF');buffer.writeUInt32LE(buffer.length-8,4);buffer.write('WAVEfmt ',8);
 buffer.writeUInt32LE(16,16);buffer.writeUInt16LE(1,20);buffer.writeUInt16LE(1,22);
 buffer.writeUInt32LE(8000,24);buffer.writeUInt32LE(16000,28);
 buffer.writeUInt16LE(2,32);buffer.writeUInt16LE(16,34);
 buffer.write('data',36);buffer.writeUInt32LE(samples*2,40);
 return buffer;
}

async function fixture(t,contextOptions={viewport:{width:320,height:660},isMobile:true,hasTouch:true},serverRoutes=new Map()){
 const {stories}=await import('../dist/data.js');
 const {audioKey}=await import('../dist/tts.js');
 const config=JSON.parse(await readFile(resolve(dist,'qwen-config.json'),'utf8'));
 const entries={},catalog={stories:stories.filter(story=>!story.voicePack),home:{primaryId:'fox',featuredIds:['whale','seed','paper']}};
 const bytes=wave(),sha256=digest(bytes),files={};
 for(const id of ['whale','fox']){
  const story=stories.find(story=>story.id===id);
  files[id]={};
  for(const language of ['zh','en']){
   const paragraphs=(language==='en'?story.en:story).paragraphs;
   files[id][language]=await Promise.all(paragraphs.map(async ({text})=>{
    const key=await audioKey(config,text,language);
    entries[key]={file:key+'.wav',size:bytes.length,sha256};
    return key+'.wav';
   }));
  }
 }
 const requests=[],mobileClips=new Map();
 const failed=new Set();
 const unavailable=new Map();
 const json=(res,value,status=200)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(value));
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  const respond=serverRoutes.get(path);
  if(respond)return respond(req,res);
  if(unavailable.has(path)){
   const status=unavailable.get(path);
   if(status!==0)res.writeHead(status,{'Content-Type':'text/plain'}).end('Origin unavailable');
   return;
  }
  if(path==='/seed')return res.writeHead(200,{'Content-Type':'text/html'}).end('Cache fixture');
  if(path==='/audio/continuous/manifest.json')return json(res,{});
  if(path==='/api/catalog')return json(res,catalog);
  if(path==='/api/session')return json(res,{authenticated:false,csrfToken:''});
  if(path.startsWith('/api/'))return json(res,{error:'guest'},401);
  if(path==='/vendor/vosk.js')return res.writeHead(503).end();
  if(path==='/qwen-config.json')return json(res,config);
  if(path==='/audio/qwen/manifest.json'){
   if(failed.has(path))return res.writeHead(503).end();
   return json(res,{schema:1,model:config.model,revision:config.revision,status:'ready',entries});
  }
  if(path.startsWith('/audio/qwen/')&&path.endsWith('.mp3')){
   const file=path.split('/').at(-1),clip=mobileClips.get(file);
   requests.push(file);
   if(!clip||failed.has(file))return res.writeHead(503).end();
   return res.writeHead(200,{'Content-Type':'audio/mpeg','Content-Length':clip.length}).end(clip);
  }
  if(path.endsWith('.wav')){
   const file=path.split('/').at(-1);
   requests.push(file);
   if(!Object.hasOwn(entries,file.slice(0,-4))||failed.has(file))return res.writeHead(503).end();
   return res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':bytes.length}).end(bytes);
  }
  const asset=resolve(dist,'.'+(path==='/'?'/index.html':path));
  if(!asset.startsWith(dist+'/'))return res.writeHead(404).end();
  try{
   const body=await readFile(asset);
   res.writeHead(200,{'Content-Type':mime[extname(asset)]||'application/octet-stream'}).end(body);
  }
  catch{res.writeHead(404).end();}
 });
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({
  executablePath,
  args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']
 });
 t.after(()=>browser.close());
 const context=await browser.newContext(contextOptions);
 const page=await context.newPage();
 return {base,page,context,requests,files,failed,unavailable,bytes,sha256,config,catalog,entries,mobileClips};
}

async function detail(page,id){
 await page.locator('.story-art[data-detail="'+id+'"]').click();
 await page.locator('#detail-dialog[open]').waitFor();
}
async function closeDetail(page){
 await page.locator('#detail-dialog [data-close]').click();
 await page.locator('#detail-dialog').waitFor({state:'hidden'});
}

async function beginFollow(page,choice='read'){
 await page.locator('#follow-button').click();
 await page.locator(`[data-begin-follow="${choice}"]`).click();
}

async function observeBackgroundNarration(page){
 await page.addInitScript(()=>{
  const play=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(){
   if(this.src.startsWith('blob:')||this.src.includes('/audio/continuous/'))window.testNarration=this;
   return play.call(this);
  };
  let background=false;
  Object.defineProperties(document,{
   hidden:{get:()=>background},
   visibilityState:{get:()=>background?'hidden':'visible'},
  });
  window.setNarrationBackground=hidden=>{
   background=hidden;
   document.dispatchEvent(new Event('visibilitychange'));
  };
 });
}

test('a single story saves its text separately, retries only missing audio and plays offline',async t=>{
 const {base,page,context,requests,failed,files}=await fixture(t);
 await page.addInitScript(()=>{
  const start=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(...args){
   if(this.loop)window.musicStarted=true;
   return start.apply(this,args);
  };
 });
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await detail(page,'fox');
 await page.locator('[data-detail-mode="zh"]').click();
 await page.locator('[data-download="fox"]').click();
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('正文已保存'));
 assert.deepEqual(requests,[]);
 const audio=page.locator('[data-download-audio="fox"]');
 await page.waitForFunction(()=>document.querySelector('[data-download-audio="fox"]')?.textContent.startsWith('保存到本机'));
 assert.match(await audio.innerText(),/保存到本机 · 中文 · .*KB/);
 const missing=files.fox.zh[1];
 failed.add(missing);
 await audio.click();
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('HTTP 503'));
 assert.deepEqual(requests,files.fox.zh.slice(0,2));
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('story-island-prefs')).downloads.includes('fox')),true);
 failed.clear();
 await audio.click();
 await page.waitForFunction(()=>document.querySelector('[data-download-audio="fox"]').textContent==='中文已保存到本机');
 assert.deepEqual(requests,[files.fox.zh[0],...files.fox.zh.slice(1,2),...files.fox.zh.slice(1)]);
 const before=Array.from(requests);
 await closeDetail(page);
 await context.setOffline(true);
 await page.reload();
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-read="fox"]').click();
 await page.locator('#listen-button').click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('Qwen · 中文朗读中'));
 await page.waitForFunction(()=>window.musicStarted===true);
 assert.deepEqual(requests,before);
 assert.equal(await page.locator('#reader').evaluate(el=>el.scrollWidth>el.clientWidth),false);
});

test('full-track narration refreshes after reconnect and retries a stalled audio stream',{timeout:30000},async t=>{
 const {continuousTextHash}=await import('../dist/continuous-player.js');
 const {fox}=JSON.parse(await readFile(resolve(dist,'audio/continuous/manifest.json'),'utf8'));
 let manifest={fox},status=200,checks=0,stallNext=true;
 const nextFile='fox-zh-refresh.mp3';
 const routes=new Map([
  ['/audio/continuous/manifest.json',(_req,res)=>{
   checks++;
   res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(manifest));
  }],
  ['/audio/continuous/'+nextFile,async(_req,res)=>{
   if(stallNext)return;
   const bytes=await readFile(resolve(dist,'audio/continuous',fox.modes.zh.file));
   res.writeHead(200,{'Content-Type':'audio/mpeg','Content-Length':bytes.length}).end(bytes);
  }],
 ]);
 const {base,page,context,catalog}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'},routes);
 await page.addInitScript(()=>{
  const OriginalAudio=window.Audio;
  window.storyAudioElements=[];
  window.Audio=function(...args){
   const audio=new OriginalAudio(...args);
   window.storyAudioElements.push(audio);
   return audio;
  };
 });
 await page.goto(base);
 await page.locator('.story-art[data-detail="fox"]').waitFor();
 assert.equal(checks,0);
 await detail(page,'fox');
 await page.locator('[data-detail-mode="zh"]').click();
 await page.locator('[data-listen-pack="fox"]').click();
 await page.waitForFunction(file=>window.storyAudioElements.some(audio=>audio.src.endsWith(file)&&audio.currentTime>0),fox.modes.zh.file);
 await page.locator('#reader-close').click();
 await page.locator('#reader').waitFor({state:'hidden'});
 if(await page.locator('#detail-dialog').isVisible())await closeDetail(page);

 const reconnect=async expectedStatus=>{
  await context.setOffline(true);
  await page.waitForFunction(()=>!navigator.onLine);
  const response=page.waitForResponse(response=>response.url()===base+'/audio/continuous/manifest.json'&&response.status()===expectedStatus);
  await context.setOffline(false);
  await response;
 };
 status=503;
 await reconnect(503);
 await detail(page,'fox');
 await page.locator('[data-listen-pack="fox"]').click();
 await page.waitForFunction(file=>window.storyAudioElements.some(audio=>audio.src.endsWith(file)&&!audio.paused),fox.modes.zh.file);
 await page.locator('#reader-close').click();
 await page.locator('#reader').waitFor({state:'hidden'});

 const index=catalog.stories.findIndex(story=>story.id==='fox');
 const updated=structuredClone(catalog.stories[index]);
 updated.title+=' · 新版';
 updated.paragraphs[0].text+=' 后来，它把伞放回了门边。';
 catalog.stories[index]=updated;
 const revised=structuredClone(fox);
 revised.textHashes.zh=await continuousTextHash(updated.paragraphs,'zh');
 revised.modes.zh.file=nextFile;
 manifest={fox:revised};
 status=200;
 await reconnect(200);
 if(await page.locator('#detail-dialog').isVisible())await closeDetail(page);
 await page.getByRole('button',{name:'查看'+updated.title}).waitFor();
 await detail(page,'fox');
 await page.locator('[data-listen-pack="fox"]').click();
 await page.locator('#voice-status').filter({hasText:'音频缓冲超时'}).waitFor();
 stallNext=false;
 await page.locator('#listen-button').click();
 await page.waitForFunction(file=>window.storyAudioElements.some(audio=>audio.src.endsWith(file)&&audio.currentTime>0),nextFile);
 assert(checks>=3);
});

test('story detail offers a retry for a failed audio check and reports saved text offline',async t=>{
 const {base,page,context,failed}=await fixture(t);
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 failed.add('/audio/qwen/manifest.json');
 await detail(page,'fox');
 await page.locator('[data-detail-mode="zh"]').click();
 const audio=page.locator('[data-download-audio="fox"]');
 await audio.filter({hasText:'重试检查离线旁白'}).waitFor();
 failed.clear();
 await audio.click();
 await audio.filter({hasText:'保存到本机 · 中文'}).waitFor();
 await page.locator('[data-download="fox"]').click();
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('正文已保存'));
 await context.setOffline(true);
 await audio.filter({hasText:'正文可离线 · 待补齐 Qwen 旁白'}).waitFor();
 assert.equal(await audio.isEnabled(),false);
});

test('a previously downloaded Ryan track needs a fresh English download',async t=>{
 const {base,page,context,catalog,config,bytes,sha256}=await fixture(t);
 const {audioKey,audioTextKey}=await import('../dist/tts.js');
 const fox=catalog.stories.find(story=>story.id==='fox');
 const oldConfig={...config,voices:{...config.voices,en:'Ryan'}};
 const oldClips=Object.fromEntries(await Promise.all(fox.en.paragraphs.map(async({text})=>[
  await audioTextKey(text,'en'),{file:await audioKey(oldConfig,text,'en')+'.wav',size:bytes.length,sha256}
 ])));
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await detail(page,'fox');
 await page.locator('[data-detail-mode="en"]').click();
 await page.locator('[data-download="fox"]').click();
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('正文已保存'));
 await page.evaluate(async({oldConfig,oldClips,wave})=>{
  const history=await caches.open('story-island-voice-config-history-v1');
  await history.put('/qwen-config.json?offline-voice-config=old',Response.json(oldConfig));
  const cache=await caches.open('story-island-qwen-audio-v1');
  for(const clip of Object.values(oldClips))await cache.put('/audio/qwen/'+clip.file,new Response(Uint8Array.from(wave),{
   headers:{'Content-Type':'audio/wav','X-Audio-SHA256':clip.sha256}
  }));
  localStorage.setItem('story-island-offline-voices',JSON.stringify({fox:{'qwen-pack':oldClips}}));
 },{oldConfig,oldClips,wave:[...bytes]});
 const download=page.locator('[data-download-audio="fox"]');
 await context.setOffline(true);
 await download.filter({hasText:'正文可离线 · 待补齐 Qwen 旁白'}).waitFor();
 await context.setOffline(false);
 await download.filter({hasText:'保存到本机 · 英文'}).click();
 await download.filter({hasText:'英文已保存到本机'}).waitFor();
});

test('upgrade preserves old audio and music plays during narration and consented recording',async t=>{
 const {base,page,files,bytes,sha256}=await fixture(t);
 await page.addInitScript(()=>{
  const events=[];
  Object.defineProperty(window,'musicEvents',{value:events});
  const start=AudioBufferSourceNode.prototype.start,stop=AudioBufferSourceNode.prototype.stop,target=AudioParam.prototype.setTargetAtTime;
  AudioBufferSourceNode.prototype.start=function(...args){
   if(this.loop)events.push('start');
   return start.apply(this,args);
  };
  AudioBufferSourceNode.prototype.stop=function(...args){
   if(this.loop)events.push('stop');
   return stop.apply(this,args);
  };
  AudioParam.prototype.setTargetAtTime=function(...args){
   if(args[2]===.14)events.push(Math.abs(args[0]-.11*.7)<1e-6?'duck':'normal');
   return target.apply(this,args);
  };
 });
 await page.goto(base+'/seed');
 const url=base+'/audio/qwen/'+files.fox.zh[0];
 const seeded=await page.evaluate(async ({url,bytes})=>{
  const cache=await caches.open('story-island-app-v19');
  await cache.put(url,new Response(new Uint8Array(bytes),{headers:{'Content-Type':'audio/wav'}}));
  return (await cache.keys()).map(request=>request.url);
 },{url,bytes:Array.from(bytes)});
 assert.deepEqual(seeded,[url]);
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 assert.equal(await page.evaluate(()=>caches.has('story-island-app-v19')),false);
 const saved=await page.evaluate(async url=>{
  const cache=await caches.open('story-island-qwen-audio-v1');
  const response=await cache.match(url);
  return {urls:(await cache.keys()).map(request=>request.url),bytes:response&&Array.from(new Uint8Array(await response.arrayBuffer()))};
 },url);
 assert.deepEqual(saved.urls,[url]);
 assert.equal(digest(Buffer.from(saved.bytes)),sha256);
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-read="fox"]').click();
 await page.locator('#reader-more').click();
 const music=page.locator('#reader-music');
 assert.equal(await music.getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#reader-music-track').count(),0);
 await page.locator('#listen-button').click();
 await page.waitForFunction(()=>musicEvents.includes('duck')&&document.querySelector('#voice-status')?.textContent.includes('朗读中'));
 await page.locator('#listen-button').click();
 await beginFollow(page,'record');
 await page.locator('#follow-button.recording').waitFor();
 assert.equal(await page.evaluate(()=>musicEvents.filter(event=>event==='start').length),1);
 assert.equal(await page.evaluate(()=>!musicEvents.includes('stop')),true);
 await page.waitForTimeout(650);
 await page.locator('#follow-button').click();
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('录音已保存'));
 await page.locator('#reader-close').click();
 await page.waitForFunction(()=>musicEvents.at(-1)==='stop');
});

test('philosophy stories use real Vivian narration online and offline',async t=>{
 const manifest=JSON.parse(await readFile(resolve(dist,'audio/qwen/manifest.json'),'utf8'));
 const id='fable-empty-chair';
 const englishEntries=Object.values(manifest.entries).filter(entry=>entry.storyId===id&&entry.language==='en').sort((a,b)=>a.paragraph-b.paragraph);
 assert.equal(englishEntries.length,3);
 const storyRequests=[];
 const voiceRoutes=new Map([['/audio/qwen/manifest.json',(_,res)=>res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(manifest))]]);
 for(const entry of Object.values(manifest.entries).filter(entry=>entry.storyId===id)){
  const file=entry.mobile.file;
  voiceRoutes.set('/audio/qwen/'+file,async(_,res)=>{
   storyRequests.push(file);
   res.writeHead(200,{'Content-Type':'audio/mpeg'}).end(await readFile(resolve(dist,'audio/qwen',file)));
  });
 }
 const {base,page,context}=await fixture(t,undefined,voiceRoutes);
 const homeCatalog=page.waitForResponse(response=>response.url()===base+'/api/catalog');
 await page.goto(base);
 await homeCatalog;
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 assert.equal(await page.locator('.story-card').count(),30);
 await page.locator('[data-category="哲理故事"]').click();
 assert.equal(await page.locator('.story-card').count(),18);
 await detail(page,id);
 await page.locator('[data-detail-mode="en"]').click();
 const download=page.locator('[data-download-audio="'+id+'"]');
 await download.filter({hasText:'保存到本机 · 英文'}).waitFor();
 assert.match(await download.innerText(),/保存到本机 · 英文/);
 await download.click();
 await page.waitForFunction(()=>document.querySelector('[data-download-audio]').textContent==='英文已保存到本机');
 assert.deepEqual(storyRequests,englishEntries.map(entry=>entry.mobile.file));
 await closeDetail(page);
 await context.setOffline(true);
 await page.reload();
 await detail(page,id);
 await page.locator('[data-detail-mode="en"]').click();
 await page.locator('[data-listen-pack="'+id+'"]').click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('Qwen · 英文朗读中'));
 assert.equal(storyRequests.length,3);
 await page.locator('#reader-close').click();
 await context.setOffline(false);
 await detail(page,id);
 await page.locator('[data-detail-mode="zh"]').click();
 await page.locator('#detail-dialog [data-read="'+id+'"]').click();
 await page.locator('#listen-button').click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('Qwen · 中文朗读中'));
});

test('the reader toolbar stays centered, legible and clear of notices',async t=>{
 const {base,page}=await fixture(t,{viewport:{width:1920,height:900}});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base);
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-read="fox"]').click();
 for(const [width,height] of [[1920,900],[1280,720],[1024,600],[768,1024],[844,390],[640,360],[412,892],[390,844],[360,780],[320,568]]){
  const viewport=`${width}×${height}`;
  await page.setViewportSize({width,height});
  await page.locator('#reader-more').click();
  await page.locator('#reader-font').click();
  await page.waitForFunction(()=>document.querySelector('#toast').getBoundingClientRect().bottom<=document.querySelector('.reader-controls').getBoundingClientRect().top-8);
  const layout=await page.evaluate(()=>{
   const rect=selector=>document.querySelector(selector).getBoundingClientRect();
   const center=({left,right})=>(left+right)/2;
   const reader=document.querySelector('#reader');
   const toolbar=rect('.reader-toolbar'),progress=rect('.reading-progress');
   return {
    offset:Math.abs(center(toolbar)-center(rect('.reader-container'))),
    progressAligned:progress.left===toolbar.left&&progress.width===toolbar.width,
    inBounds:toolbar.left>=0&&toolbar.right<=reader.clientWidth,
    overflow:reader.scrollWidth-reader.clientWidth,
    touchTargets:[...document.querySelectorAll('.reader-toolbar button:not([hidden])')].every(button=>button.offsetWidth>=44&&button.offsetHeight>=44),
   };
  });
  assert.ok(layout.offset<=2,viewport);
  assert.ok(layout.progressAligned&&layout.inBounds&&layout.touchTargets,viewport);
  assert.equal(layout.overflow,0,viewport);
  const finish=page.locator('#finish-story');
  await finish.evaluate(button=>button.scrollIntoView({block:'end',behavior:'instant'}));
  assert.ok((await finish.boundingBox()).y+(await finish.boundingBox()).height<=(await page.locator('.reader-controls').boundingBox()).y,viewport);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#reader-more').getAttribute('aria-expanded'),'false',viewport);
  assert.equal(await page.locator('#reader-more').evaluate(button=>button===document.activeElement),true,viewport);
 }
 await page.keyboard.press('Escape');
 await page.locator('#reader').waitFor({state:'hidden'});
 for(const [width,height] of [[640,360],[844,390]]){
  await page.setViewportSize({width,height});
  await page.waitForFunction(()=>{
   const settings=document.querySelector('.sidebar [data-page="settings"]').getBoundingClientRect();
   return settings.top>=0&&settings.bottom<=innerHeight;
  },null,{timeout:2000});
  const settings=page.locator('.sidebar').getByRole('button',{name:'共读设置',exact:true});
  await settings.click();
  await page.locator('#dark-setting').click();
  await page.getByRole('button',{name:'发现故事',exact:true}).click();
 }
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>{
  const prefs=JSON.parse(localStorage.getItem('story-island-prefs'));
  localStorage.setItem('story-island-prefs',JSON.stringify({...prefs,dark:true}));
 });
 await page.reload();
 await page.locator('.hero h2').waitFor();
 const contrast=await page.evaluate(()=>{
  const heading=document.querySelector('.hero h2');
  function luminance(color){
   const rgb=color.match(/\d+/g).slice(0,3).map(value=>Number(value)/255);
   return rgb.map(value=>value<=0.04045?value/12.92:((value+0.055)/1.055)**2.4)
    .reduce((total,value,index)=>total+value*[0.2126,0.7152,0.0722][index],0);
  }
  const shades=[luminance(getComputedStyle(heading).color),luminance(getComputedStyle(heading.closest('.hero-copy')).backgroundColor)];
  return (Math.max(...shades)+0.05)/(Math.min(...shades)+0.05);
 });
 assert.ok(contrast>=4.5,`dark mobile hero contrast ${contrast}`);
 assert.deepEqual(errors,[]);
});

test('closing a story cancels a recording that is waiting for storage',async t=>{
 const {base,page}=await fixture(t);
 await page.addInitScript(()=>{
  window.micRequests=0;
  const getUserMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia=constraints=>{
   window.micRequests++;
   return getUserMedia(constraints);
  };
  navigator.storage.persist=()=>new Promise(resolve=>{
   window.finishStorageCheck=()=>{
    navigator.storage.persist=()=>Promise.resolve(true);
    resolve(true);
   };
  });
 });
 await page.goto(base);
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-read="fox"]').click();
 await beginFollow(page,'record');
 await page.waitForFunction(()=>typeof window.finishStorageCheck==='function');
 await page.locator('#reader-close').click();
 await page.locator('#reader').waitFor({state:'hidden'});
 await page.evaluate(()=>window.finishStorageCheck());
 await page.locator('#follow-button').waitFor({state:'hidden'});
 await detail(page,'whale');
 await page.locator('#detail-dialog [data-read="whale"]').click();
 await beginFollow(page,'record');
 await page.locator('#follow-button.recording').waitFor();
 assert.equal(await page.evaluate(()=>window.micRequests),1);
 await page.waitForTimeout(650);
 await page.locator('#follow-button').click();
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('录音已保存'));
});

test('phone registration and login use the same session as username login when enabled',async t=>{
 const {base,page}=await fixture(t,{viewport:{width:320,height:660},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 let phoneAuthAvailable=false,account=null;
 const attempts=[];
 await page.route('**/api/session',route=>route.fulfill({json:{authenticated:Boolean(account),account,phoneAuthAvailable}}));
 await page.route('**/api/account/*',route=>{
  const request=route.request();
  const operation=new URL(request.url()).pathname.split('/').at(-1);
  const data=request.postDataJSON();
  attempts.push({operation,data});
  account=operation==='logout'?null:{username:data.username??'family-1'};
  return route.fulfill({json:{account}});
 });
 await page.goto(base);
 await page.getByRole('button',{name:'注册 / 登录',exact:true}).click();
 const dialog=page.locator('#account-dialog');
 assert.equal(await dialog.getByRole('button',{name:'手机号',exact:true}).count(),0);
 await dialog.getByRole('button',{name:'没有账号？注册'}).click();
 assert.equal(await dialog.locator('#account-form').count(),0);
 await dialog.getByRole('button',{name:'已有账号？登录'}).click();
 await dialog.getByLabel('用户名').fill('existing-user');
 await dialog.getByLabel('密码').fill('test-story-password');
 await dialog.getByRole('button',{name:'登录',exact:true}).click();
 await dialog.waitFor({state:'hidden'});
 await page.getByRole('button',{name:'existing-user',exact:true}).click();
 await dialog.getByRole('button',{name:'退出小声岛账号'}).click();
 await dialog.waitFor({state:'hidden'});
 phoneAuthAvailable=true;
 const phoneSession=page.waitForResponse(response=>response.url()===base+'/api/session');
 await page.reload();
 await phoneSession;
 await page.getByRole('button',{name:'注册 / 登录',exact:true}).click();
 await dialog.getByRole('button',{name:'手机号',pressed:true,exact:true}).waitFor();
 const phone=dialog.getByLabel('手机号');
 assert.equal(await phone.getAttribute('inputmode'),'tel');
 await phone.fill('+86 13900000000');
 await dialog.getByRole('button',{name:'没有账号？注册'}).click();
 assert.equal(await dialog.locator('[data-account-method="username"]').count(),0);
 assert.equal(await phone.getAttribute('autocomplete'),'tel-national');
 assert.equal(await phone.inputValue(),'+86 13900000000');
 await phone.fill('12345');
 assert.equal(await phone.evaluate(input=>input.validity.patternMismatch),true);
 await phone.fill('+86 13900000000');
 await dialog.getByLabel('密码').fill('test-story-password');
 await dialog.getByRole('button',{name:'注册并登录'}).click();
 await dialog.waitFor({state:'hidden'});
 await page.reload();
 await page.getByRole('button',{name:'family-1',exact:true}).click();
 await dialog.getByRole('button',{name:'退出小声岛账号'}).click();
 await dialog.waitFor({state:'hidden'});
 await page.getByRole('button',{name:'注册 / 登录',exact:true}).click();
 await dialog.getByRole('button',{name:'手机号',exact:true}).click();
 await phone.fill('13900000000');
 await dialog.getByLabel('密码').fill('test-story-password');
 await dialog.getByRole('button',{name:'登录',exact:true}).click();
 await dialog.waitFor({state:'hidden'});
 assert.deepEqual(attempts,[
  {operation:'login',data:{username:'existing-user',password:'test-story-password'}},
  {operation:'logout',data:{}},
  {operation:'register',data:{phone:'+8613900000000',password:'test-story-password'}},
  {operation:'logout',data:{}},
  {operation:'login',data:{phone:'+8613900000000',password:'test-story-password'}},
 ]);
 assert.equal(await page.evaluate(()=>localStorage.getItem('story-island-account-hint')),'family-1');
});

test('normalizes domestic and international numbers and email consistently',async()=>{
 const {normalizeAccountPhone:phone,normalizeAccountEmail:email}=await import('../dist/account-identity.js');
 const options={international:true};
 assert.equal(phone('139 0000 0000',options),'+8613900000000');
 assert.equal(phone('+86 139 0000 0000',options),'+8613900000000');
 assert.equal(phone('+1 (415) 555-0123',options),'+14155550123');
 assert.equal(phone('0044 7911 123456',options),'+447911123456');
 assert.equal(phone('＋８１ ９０ １２３４ ５６７８',options),'+819012345678');
 assert.equal(phone('+852 5123 4567',options),'+85251234567');
 assert.equal(phone('+61 412 345 678',options),'+61412345678');
 assert.equal(phone('(415) 555-0123',options),null);
 assert.equal(phone('+999 1234567',options),null);
 assert.equal(phone('+1 (415) 555-0123 ext 5',options),null);
 assert.equal(phone('+1 (415) 555-0123'),null);
 assert.equal(email(' Parent+Family@Example.COM '),'parent+family@example.com');
 assert.equal(email('family@163.com'),'family@163.com');
 assert.equal(email('parent..family@example.com'),null);
 assert.equal(email('parent@-example.com'),null);
});

test('registers and signs in with international phone and email through the existing account endpoints',{timeout:30000},async t=>{
 const {base,page}=await fixture(t,{viewport:{width:320,height:660},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 let account=null,emailOnly=false;
 const accounts=new Map();
 const requests=[];
 await page.route('**/api/session',route=>route.fulfill({json:{authenticated:Boolean(account),account,
  internationalPhoneAuthAvailable:!emailOnly,emailAuthAvailable:true}}));
 await page.route('**/api/account/*',route=>{
  const request=route.request();
  const operation=new URL(request.url()).pathname.split('/').at(-1);
  const data=request.postDataJSON();
  const identifier=data.phone??data.email;
  if(operation==='logout')account=null;
  else{
   requests.push({operation,data});
   if(operation==='register')accounts.set(identifier,{username:`parent-${accounts.size+1}`});
   account=accounts.get(identifier);
  }
  return route.fulfill({json:{account}});
 });
 const password='test-story-password';
 const dialog=page.locator('#account-dialog');
 const loginLink=page.getByRole('button',{name:'注册 / 登录',exact:true});
 const logout=async username=>{
  await page.getByRole('button',{name:username,exact:true}).click();
  await dialog.getByRole('button',{name:'退出小声岛账号'}).click();
  await dialog.waitFor({state:'hidden'});
 };
 await page.goto(base);
 await loginLink.click();
 await dialog.getByRole('button',{name:'手机号',exact:true,pressed:true}).waitFor();
 await dialog.getByRole('button',{name:'没有账号？注册'}).click();
 const phone=dialog.getByLabel('手机号',{exact:true});
 assert.equal(await phone.getAttribute('autocomplete'),'tel');
 await phone.fill('(415) 555-0123');
 await dialog.getByLabel('密码').fill(password);
 await dialog.getByRole('button',{name:'注册并登录'}).click();
 assert.equal(await phone.evaluate(input=>input.validity.customError),true);
 assert.equal(requests.length,0);
 await phone.fill('0044 7911 123456');
 await dialog.getByRole('button',{name:'注册并登录'}).click();
 await dialog.waitFor({state:'hidden'});
 await logout('parent-1');
 await loginLink.click();
 await phone.fill('+44 7911-123456');
 await dialog.getByLabel('密码').fill(password);
 await dialog.getByRole('button',{name:'登录',exact:true}).click();
 await dialog.waitFor({state:'hidden'});
 emailOnly=true;
 await logout('parent-1');
 await loginLink.click();
 await dialog.getByRole('button',{name:'邮箱',exact:true,pressed:true}).waitFor();
 assert.equal(await dialog.getByRole('button',{name:'手机号',exact:true}).count(),0);
 assert.equal(await dialog.getByRole('button',{name:'用户名',exact:true}).count(),1);
 await dialog.getByRole('button',{name:'没有账号？注册'}).click();
 const email=dialog.getByLabel('邮箱',{exact:true});
 assert.equal(await dialog.locator('[data-account-method="username"]').count(),0);
 assert.equal(await email.getAttribute('type'),'email');
 await email.fill('Parent+Family@Example.COM');
 await dialog.getByLabel('密码').fill(password);
 const passwordField=dialog.getByLabel('密码',{exact:true});
 await dialog.getByRole('button',{name:'显示',exact:true}).click();
 assert.equal(await passwordField.getAttribute('type'),'text');
 await dialog.getByRole('button',{name:'隐藏',exact:true}).click();
 assert.equal(await passwordField.getAttribute('type'),'password');
 await dialog.getByRole('button',{name:'注册并登录'}).click();
 await dialog.waitFor({state:'hidden'});
 await logout('parent-2');
 await loginLink.click();
 await email.fill('parent+family@example.com');
 await dialog.getByLabel('密码').fill(password);
 await dialog.getByRole('button',{name:'登录',exact:true}).click();
 await dialog.waitFor({state:'hidden'});
 await page.reload();
 await page.getByRole('button',{name:'parent-2',exact:true}).waitFor();
 assert.deepEqual(requests,[
  {operation:'register',data:{phone:'+447911123456',password}},
  {operation:'login',data:{phone:'+447911123456',password}},
  {operation:'register',data:{email:'parent+family@example.com',password}},
  {operation:'login',data:{email:'parent+family@example.com',password}},
 ]);
});

test('the creative workshop reuses one form and bedtime shares the story reader',{timeout:30000},async t=>{
 const {base,page}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 await page.goto(base);
 const mobileBrand=page.locator('.mobile-brand img');
 await page.waitForFunction(()=>document.querySelector('.mobile-brand img')?.naturalWidth===96);
 assert.match(await mobileBrand.getAttribute('src'),/brand-mark\.png$/);
 await page.getByRole('button',{name:'进入创作小屋',exact:true}).click();
 const modes=page.getByRole('group',{name:'创作方式'});
 assert.deepEqual(await modes.getByRole('button').allTextContents(),['亲子编故事','AI 写故事']);
 await page.getByText('加入今天的小事（可选）',{exact:true}).click();
 await page.getByLabel('今天发生了什么',{exact:true}).fill('第一次给种子浇水');
 await page.getByLabel('给主角起个昵称').fill('米米');
 await page.getByRole('button',{name:'生成故事预览'}).click();
 const preview=page.locator('#creative-dialog[open]');
 await preview.getByText(/第一次给种子浇水/).first().waitFor();
 const covers=[];
 for(let index=0;index<5;index++){
  covers.push(await preview.locator('.story-cover-picker img').getAttribute('src'));
  await preview.getByRole('button',{name:'换一张同主题封面'}).click();
 }
 assert.equal(new Set(covers).size,5);
 assert.ok(covers.some(path=>path.includes('theme-growth-4')));
 await preview.getByRole('button',{name:'保存到书架'}).click();
 await preview.waitFor({state:'hidden'});
 await page.getByLabel('故事形式').selectOption('series');
 assert.equal(await page.getByLabel('给主角起个昵称').inputValue(),'米米');
 await page.getByLabel('系列名称').fill('米米的月光日记');
 await page.getByRole('button',{name:'创建系列与第 1 集'}).click();
 await preview.getByRole('button',{name:'关闭预览'}).click();
 await page.getByRole('heading',{name:'米米的月光日记',exact:true}).waitFor();
 await page.getByRole('button',{name:'发现故事',exact:true}).click();
 await page.getByRole('button',{name:'睡前共读',exact:true}).click();
 await page.getByRole('heading',{name:'睡前共读',exact:true}).waitFor();
 await page.getByLabel('今晚一起读').selectOption('fox');
 await page.getByRole('button',{name:'开始今晚的共读',exact:true}).click();
 await page.getByRole('button',{name:'读完了，聊一聊',exact:true}).click();
 await page.getByRole('heading',{name:'今天，心里是什么天气？',exact:true}).waitFor();
 assert.equal(new URL(page.url()).hash,'#bedtime');
});

test('saving a creation generates Vivian clips and exports a full WAV offline',{timeout:30000},async t=>{
 const spoken=[];
 const routes=new Map();
 const {base,page,context,config,bytes}=await fixture(t,undefined,routes);
 await observeBackgroundNarration(page);
 routes.set('/health',(_req,res)=>res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({...config,status:'ready'})));
 routes.set('/v1/audio/speech',async(req,res)=>{
  let body='';for await(const chunk of req)body+=chunk;
  spoken.push(JSON.parse(body));
  res.writeHead(200,{'Content-Type':'audio/wav'}).end(bytes);
 });
 await page.addInitScript(url=>{
  if(!localStorage.getItem('story-island-prefs'))localStorage.setItem('story-island-prefs',JSON.stringify({ttsProvider:'qwen-service',qwenServiceURL:url}));
 },base);
 await page.goto(base+'/#settings');
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await page.locator('#qwen-service-token').fill('test-token');
 await page.goto(base+'/#create');
 await page.getByRole('button',{name:'生成故事预览'}).click();
 const preview=page.locator('#creative-dialog[open]');
 await preview.getByRole('button',{name:'保存并共读'}).click();
 await page.locator('#toast').filter({hasText:'旁白已生成'}).waitFor();
 assert(spoken.some(item=>item.language==='zh')&&spoken.some(item=>item.language==='en'));
 assert(spoken.every(item=>item.voice==='Vivian'&&item.instruct===config.instructions[item.language]));
 const requests=spoken.length;
 await context.setOffline(true);
 await page.reload();
 await page.locator('#listen-button').click();
 await page.locator('#voice-status').filter({hasText:'朗读中'}).waitFor();
 await page.evaluate(()=>setNarrationBackground(true));
 await page.waitForFunction(()=>window.testNarration?.src.startsWith('blob:')&&testNarration.currentTime>2.35);
 await page.evaluate(()=>setNarrationBackground(false));
 await page.locator('#listen-button').click();
 await page.locator('#reader-more').click();
 const download=page.waitForEvent('download');
 await page.getByRole('button',{name:'下载旁白音频'}).click();
 const file=await download;
 assert.match(file.suggestedFilename(),/\.wav$/);
 const wav=await readFile(await file.path());
 assert.equal(wav.toString('ascii',0,4),'RIFF');
 assert.equal(wav.readUInt32LE(24),24000);
 assert.equal(wav.readUInt32LE(40),wav.length-44);
 assert.equal(spoken.length,requests);
});

test('discovery filters stay on the discovery page and manual reading resumes in the correct language',async t=>{
 const {base,page}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await page.goto(base);
 for(const [choice,expected] of [['short',/[1-5] 分钟共读/],['feelings',/情绪与成长/]]){
  await page.locator('[data-quick-story="'+choice+'"]').click();
  assert.match(await page.locator('#detail-dialog').innerText(),expected);
  await page.locator('#detail-dialog [data-close]').click();
 }
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-favorite="fox"]').click();
 await page.locator('#detail-dialog [data-close]').click();
 await page.locator('[data-category="历史故事"]').click();
 await page.locator('.sidebar [data-page="library"]').click();
 await page.locator('[data-library="favorites"]').click();
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-detail-mode="en"]').click();
 await page.locator('#detail-dialog [data-read="fox"]').click();
 await page.locator('[data-paragraph="3"]').evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
 const back=await page.locator('#reader-close').boundingBox();
 await page.touchscreen.tap(back.x+back.width/2,back.y+back.height/2);
 await page.locator('.sidebar [data-page="explore"]').click();
 assert.equal(await page.locator('[data-category="历史故事"]').getAttribute('aria-pressed'),'true');
 assert.match(await page.locator('.last-reading').innerText(),/English · 第 4 \/ 5 段/);
 await page.locator('.last-reading [data-resume-last]:not([data-start-over])').click();
 assert.equal(await page.locator('.story-paragraph.current').getAttribute('data-paragraph'),'3');
 assert.equal(await page.locator('[data-reading-mode="en"]').getAttribute('aria-pressed'),'true');
});

test('one action saves both languages and the regular listen button plays all saved clips offline',async t=>{
 const {base,page,context,requests,files}=await fixture(t);
 await observeBackgroundNarration(page);
 await page.addInitScript(()=>{
  const play=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(){
   if(this.src.startsWith('blob:'))this.playbackRate=8;
   return play.call(this);
  };
 });
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await detail(page,'fox');
 await page.locator('[data-detail-mode="dual"]').click();
 const download=page.locator('[data-download-audio="fox"]');
 await download.waitFor();
 assert.match(await download.innerText(),/保存到本机 · 中英双语 · .*KB/);
 await download.click();
 await page.waitForFunction(()=>document.querySelector('[data-download-audio="fox"]').textContent==='中英双语已保存到本机');
 assert.deepEqual(requests,[...files.fox.zh,...files.fox.en]);
 await closeDetail(page);
 await context.setOffline(true);
 await page.reload();
 await page.locator('.sidebar [data-page="library"]').click();
 await page.locator('[data-library="downloads"]').click();
 await page.waitForFunction(()=>document.querySelector('[data-offline-story="fox"]')?.textContent==='中英均可离线听');
 await detail(page,'fox');
 assert.equal(await page.locator('[data-detail-mode="dual"]').getAttribute('aria-pressed'),'true');
 await page.locator('#detail-dialog [data-read="fox"]').click();
 await page.locator('#listen-button').click();
 const duration=await page.waitForFunction(()=>window.testNarration?.duration||false);
 assert.equal(await duration.jsonValue(),23.96);
 await page.locator('#voice-status').filter({hasText:'故事播完了'}).waitFor();
 assert.equal(await page.locator('.story-paragraph.current').getAttribute('data-paragraph'),'4');
 assert.deepEqual(requests,[...files.fox.zh,...files.fox.en]);
});

test('listening from offline detail selects a downloaded language without replacing the saved preference',async t=>{
 const {base,page,context,requests,files}=await fixture(t);
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-read="fox"]').click();
 await page.locator('#reader-close').click();
 await detail(page,'fox');
 await page.locator('[data-detail-mode="en"]').click();
 await page.locator('[data-download-audio="fox"]').click();
 await page.waitForFunction(()=>document.querySelector('[data-download-audio="fox"]')?.textContent==='英文已保存到本机');
 await closeDetail(page);
 await context.setOffline(true);
 await page.reload();
 await page.locator('.sidebar [data-page="library"]').click();
 await page.locator('[data-library="downloads"]').click();
 await page.waitForFunction(()=>document.querySelector('[data-offline-story="fox"]')?.textContent==='英文可离线听');
 await detail(page,'fox');
 assert.equal(await page.locator('#detail-dialog').getAttribute('data-mode'),'zh');
 await page.locator('[data-listen-pack="fox"][title="可离线播放英文旁白"]').waitFor();
 await page.locator('[data-listen-pack="fox"]').click();
 assert.equal(await page.locator('[data-reading-mode="en"]').getAttribute('aria-pressed'),'true');
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('英文朗读中'));
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('story-island-prefs')).storyModes.fox),'zh');
 assert.deepEqual(requests,files.fox.en);
});

test('printing a bilingual story from detail leaves reading history alone',async t=>{
 const {base,page}=await fixture(t);
 await page.addInitScript(()=>{window.prints=0;window.print=()=>window.prints++});
 await page.goto(base);
 await detail(page,'whale');
 await page.locator('#detail-dialog [data-read="whale"]').click();
 await page.locator('#reader-close').click();
 const previous=await page.evaluate(()=>localStorage.getItem('story-island-prefs'));
 await detail(page,'fox');
 await page.locator('[data-detail-mode="dual"]').click();
 await page.locator('#detail-dialog [data-print-story="fox"]').click();
 assert.equal(await page.evaluate(()=>window.prints),1);
 assert.equal(await page.locator('#reader').isVisible(),false);
 assert.equal(await page.locator('#print-story-preview').isVisible(),false);
 await page.emulateMedia({media:'print'});
 const preview=page.locator('#print-story-preview');
 assert.equal(await preview.isVisible(),true);
 assert.equal(await preview.locator('.story-paragraph').count(),5);
 assert.equal(await preview.locator('.story-paragraph [lang="en"]').count(),5);
 await page.evaluate(()=>dispatchEvent(new Event('afterprint')));
 await page.emulateMedia({media:'screen'});
 assert.equal(await preview.count(),0);
 assert.equal(await page.evaluate(()=>localStorage.getItem('story-island-prefs')),previous);
});

test('bilingual text stays readable and follows the reading size on narrow screens',async t=>{
 const {base,page}=await fixture(t,{viewport:{width:320,height:660},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 await page.goto(base);
 await page.locator('#topbar-dark').click();
 const card=page.locator('.story-card').first();
 assert.equal(await card.evaluate(node=>getComputedStyle(node).backgroundColor),'rgba(0, 0, 0, 0)');
 assert.equal(await card.locator('h3').evaluate(node=>getComputedStyle(node).marginInlineStart),'5px');
 await detail(page,'whale');
 const detailSize=()=>page.locator('#detail-dialog .detail-copy > p').evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).fontSize));
 assert.deepEqual(await detailSize(),['16px']);
 await page.locator('[data-detail-mode="en"]').click();
 assert.deepEqual(await detailSize(),['16px']);
 await page.locator('[data-detail-mode="dual"]').click();
 assert.equal(await page.locator('.detail-parallel-description').evaluate(node=>getComputedStyle(node).fontSize),'16px');
 await page.locator('#detail-dialog [data-read="whale"]').click();
 const sizes=()=>page.locator('#reader .story-paragraph').first().locator('p').evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).fontSize));
 assert.deepEqual(await sizes(),['22px','22px']);
 await page.locator('#reader-font').click();
 assert.deepEqual(await sizes(),['24px','24px']);
 for(const [width,height] of [[320,660],[390,844],[844,390]]){
  await page.setViewportSize({width,height});
  assert.equal(await page.locator('#reader').evaluate(node=>node.scrollWidth<=node.clientWidth),true);
  const alignments=await page.locator('#reader h1, #reader .parallel-title').evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).textAlign));
  assert.deepEqual(alignments,['center','center']);
 }
 for(const mode of ['en','zh','dual']){
  await page.locator(`[data-reading-mode="${mode}"]`).click();
  await page.locator(`#reader[data-reader-mode="${mode}"]`).waitFor();
  assert.deepEqual(await sizes(),mode==='dual'?['24px','24px']:['24px']);
 }
});

test('follow asks about recording and stays usable when model files are missing',async t=>{
 const missingChunk='/models/cn-0.22-v2-0.bin';
 const {base,page}=await fixture(t,undefined,new Map([[missingChunk,(_req,res)=>res.writeHead(404).end()]]));
 await page.addInitScript(()=>{
  window.micRequests=0;
  const acquire=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia=(...args)=>{window.micRequests++;return acquire(...args);};
 });
 await page.goto(base);
 await detail(page,'fable-unsigned-tile');
 await page.locator('#detail-dialog [data-read]').click();
 await page.locator('#follow-button').click();
 await page.getByRole('dialog',{name:'这次跟读要录音吗？'}).waitFor();
 assert.equal(await page.evaluate(()=>window.micRequests),0);
 await page.getByRole('button',{name:'仅跟读',exact:true}).click();
 await page.getByRole('status').filter({hasText:'模型文件缺失'}).waitFor({timeout:5000});
 assert.equal(await page.evaluate(()=>window.micRequests),0);
 await page.locator('[data-cue="0"]').click();
 await page.locator('[data-cue="0"].played').waitFor();
 await page.getByRole('button',{name:'结束跟读',exact:true}).click();
 await page.getByRole('button',{name:'开始跟读',exact:true}).waitFor();
});

test('a second story can start from its detail while an outdated audio manifest refreshes',{timeout:20000},async t=>{
 const {base,page,catalog,config,entries,files,bytes,sha256,requests}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 for(const file of [...files.whale.zh,...files.whale.en])delete entries[file.slice(0,-4)];
 await page.goto(base);
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-listen-pack="fox"]').click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('Qwen · 中文朗读中'));
 await page.locator('#reader-close').click();
 await page.locator('#reader').waitFor({state:'hidden'});

 const {audioKey}=await import('../dist/tts.js');
 config.revision+='-second-story-published';
 const nextFiles=[];
 for(const paragraph of catalog.stories.find(story=>story.id==='whale').paragraphs){
  const key=await audioKey(config,paragraph.text,'zh');
  const file=key+'.wav';
  entries[key]={file,size:bytes.length,sha256};
  nextFiles.push(file);
 }
 let release;
 const held=new Promise(resolve=>{release=resolve;});
 t.after(release);
 await page.route('**/audio/qwen/manifest.json',async route=>{
  await held;
  await route.fulfill({json:{schema:1,model:config.model,revision:config.revision,status:'ready',entries}});
 });
 await detail(page,'whale');
 await page.locator('#detail-dialog [data-listen-pack="whale"]').click({timeout:3500});
 await page.getByText('正在查找故事旁白…',{exact:true}).waitFor({timeout:3500});
 release();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('Qwen · 中文朗读中'));
 assert.ok(requests.includes(nextFiles[0]));
});

test('listening resumes at the same paragraph after changing language or returning to the page',async t=>{
 const {base,page}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await page.addInitScript(()=>{
  const play=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(){
   if(window.fastNarration&&this.src.startsWith('blob:'))this.playbackRate=8;
   return play.call(this);
  };
 });
 await page.goto(base);
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-read="fox"]').click();
 await page.locator('#next-paragraph').click();
 await page.locator('#listen-button').click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('中文朗读中'));
 await page.locator('[data-reading-mode="en"]').click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('英文朗读中'));
 assert.equal(await page.locator('.story-paragraph.current').getAttribute('data-paragraph'),'1');
 await page.evaluate(()=>{
  dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
  dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  window.fastNarration=true;
 });
 assert.equal(await page.locator('#listen-button').innerText(),'继续播放');
 await page.locator('#listen-button').click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('故事播完了'));
 assert.equal(await page.locator('#finish-story').evaluate(button=>{
  const bounds=button.getBoundingClientRect();
  return document.activeElement===button&&bounds.top>=0&&bounds.bottom<=document.querySelector('.reader-controls').getBoundingClientRect().top;
 }),true);
 await page.locator('#previous-paragraph').click();
 assert.equal(await page.locator('#voice-indicator').isVisible(),false);
});

test('removing one offline story frees its audio while keeping clips shared with another download',async t=>{
 const {base,page,context,files}=await fixture(t);
 const {stories}=await import('../dist/data.js');
 const fox=stories.find(story=>story.id==='fox');
 const shared={...fox,id:'fox-shared',title:'雨天短篇',paragraphs:[fox.paragraphs[0]],en:null};
 await page.route('**/api/catalog',route=>route.fulfill({json:{
  stories:[fox,shared],home:{primaryId:'fox',featuredIds:[]}
 }}));
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 for(const id of ['fox','fox-shared']){
  await detail(page,id);
  await page.locator('[data-download-audio="'+id+'"]').click();
  await page.waitForFunction(id=>document.querySelector('[data-download-audio="'+id+'"]')?.textContent==='中文已保存到本机',id);
  await page.locator('#detail-dialog [data-close]').click();
 }
 await context.setOffline(true);
 await page.reload();
 await page.locator('.sidebar [data-page="library"]').click();
 await page.locator('[data-library="downloads"]').click();
 await page.waitForFunction(()=>document.querySelector('[data-offline-size="fox"]')?.textContent.startsWith('约 '));
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('[data-remove-offline="fox"]').click();
 await page.locator('[data-remove-offline="fox"]').waitFor({state:'detached'});
 assert.equal(await page.locator('[data-remove-offline="fox-shared"]').count(),1);
 assert.deepEqual(await page.evaluate(async()=>{
  const cache=await caches.open('story-island-qwen-audio-v1');
  return (await cache.keys()).map(request=>new URL(request.url).pathname.split('/').at(-1));
 }),files.fox.zh.slice(0,1));
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('story-island-prefs')).downloads),['fox-shared']);
 assert.equal(await page.evaluate(()=>Object.hasOwn(JSON.parse(localStorage.getItem('story-island-offline-editions')),'fox')),false);
});

test('reconnecting refreshes the open story detail and reader without reopening either',async t=>{
 const {base,page,context}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-download="fox"]').click();
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('正文已保存'));
 await closeDetail(page);
 await context.setOffline(true);
 await page.reload();
 await detail(page,'fox');
 const download=page.locator('#detail-dialog [data-download-audio="fox"]');
 await download.filter({hasText:'正文可离线 · 待补齐 Qwen 旁白'}).waitFor();
 await context.setOffline(false);
 await download.filter({hasText:'保存到本机'}).waitFor();
 await context.setOffline(true);
 await download.filter({hasText:'正文可离线 · 待补齐 Qwen 旁白'}).waitFor();
 await page.locator('#detail-dialog [data-read="fox"]').click();
 await page.locator('#next-paragraph').click();
 await page.locator('#listen-button').click();
 await page.getByRole('status').filter({hasText:'旁白尚未保存'}).waitFor();
 await context.setOffline(false);
 assert.equal(await page.locator('.story-paragraph.current').getAttribute('data-paragraph'),'1');
 await page.locator('#listen-button').click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('中文朗读中'));
});

test('browser Back closes the reader before leaving the filtered bookshelf',async t=>{
 const {base,page}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const {stories}=await import('../dist/data.js');
 await page.addInitScript(ids=>{
  if(!localStorage.getItem('story-island-prefs'))localStorage.setItem('story-island-prefs',JSON.stringify({favorites:ids}));
 },stories.map(story=>story.id));
 await page.goto(base);
 await page.locator('.sidebar [data-page="library"]').click();
 await page.locator('[data-library="favorites"]').click();
 const card=page.locator('.story-art[data-detail="paper"]');
 await card.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 await card.click();
 const scroll=await page.evaluate(()=>window.scrollY);
 assert.ok(scroll>0);
 await page.locator('#detail-dialog [data-read="paper"]').click();
 await page.locator('#reader').waitFor();
 assert.equal(new URL(page.url()).hash,'#library');
 await page.goBack();
 await page.locator('#reader').waitFor({state:'hidden'});
 assert.equal(new URL(page.url()).hash,'#library');
 await page.waitForFunction(value=>Math.abs(window.scrollY-value)<=2,scroll);
 await page.waitForFunction(()=>document.activeElement===document.querySelector('.story-art[data-detail="paper"]'));
 await page.goForward();
 await page.locator('#reader').waitFor();
 await page.locator('#reader-close').click();
 await page.locator('#reader').waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>Boolean(history.state?.storyIslandReader)),false);
 await page.goBack();
 await page.waitForURL(base+'/');
});

test('the named story dialog keeps actions visible at narrow sizes and restores its opening card',async t=>{
 const {base,page}=await fixture(t,{viewport:{width:320,height:568},isMobile:true,hasTouch:true});
 await page.goto(base);
 await detail(page,'fox');
 const dialog=page.getByRole('dialog',{name:'小狐狸的雨天邮局',exact:true});
 await dialog.locator('[data-download-audio="fox"]').waitFor();
 await dialog.locator('[data-detail-mode="dual"]').click();
 await dialog.locator('[data-download-audio="fox"]').waitFor();
 for(const viewport of [{width:320,height:568},{width:640,height:360}]){
  await page.setViewportSize(viewport);
  for(const scrollTop of [0,10000]){
   const fits=await dialog.evaluate((node,scrollTop)=>{
    node.querySelector('.detail-layout').scrollTop=scrollTop;
    const bounds=node.getBoundingClientRect();
    return ['[data-read]','[data-listen-pack]','[data-download-audio]'].every(selector=>{
     const button=node.querySelector(selector),rect=button.getBoundingClientRect();
     return button.offsetWidth>=44&&button.offsetHeight>=44&&rect.top>=bounds.top-.5&&rect.bottom<=bounds.bottom+.5&&rect.right<=bounds.right+.5;
    });
   },scrollTop);
   assert.equal(fits,true,`${viewport.width}x${viewport.height}`);
  }
 }
 await dialog.locator('[data-favorite="fox"]').click();
 await dialog.locator('[data-close]').click();
 await dialog.waitFor({state:'hidden'});
 await page.waitForFunction(()=>document.activeElement===document.querySelector('.story-art[data-detail="fox"]'));
});

test('a downloaded story stays in the offline bookshelf after the online catalog removes it',async t=>{
 const {base,page,context}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const {stories}=await import('../dist/data.js');
 const fox=stories.find(story=>story.id==='fox'),whale=stories.find(story=>story.id==='whale');
 const downloaded={...fox,id:'catalog-only',title:'离线版小狐狸'};
 let published=true,disconnected=false;
 await page.route('**/api/catalog',route=>disconnected?route.abort('internetdisconnected'):route.fulfill({json:{
  stories:published?[downloaded,whale]:[whale],home:{primaryId:'whale',featuredIds:[]}
 }}));
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await detail(page,downloaded.id);
 await page.locator('#detail-dialog [data-download-audio]').click();
 await page.waitForFunction(()=>document.querySelector('[data-download-audio]')?.textContent==='中文已保存到本机');
 await closeDetail(page);
 published=false;
 const updated=page.waitForResponse(response=>response.url()===base+'/api/catalog'&&response.ok());
 await page.reload();
 await updated;
 await page.waitForFunction(()=>document.querySelector('.story-art[data-detail="whale"]')&&!document.querySelector('.story-art[data-detail="catalog-only"]'));
 await page.locator('.sidebar [data-page="library"]').click();
 await page.locator('[data-library="downloads"]').click();
 const card=page.locator('.story-art[data-detail="catalog-only"]');
 await card.waitFor();
 await page.waitForFunction(()=>document.querySelector('[data-offline-story="catalog-only"]')?.textContent==='中文可离线听');
 disconnected=true;
 await context.setOffline(true);
 await detail(page,downloaded.id);
 await page.locator('#detail-dialog [data-listen-pack]').click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('中文朗读中'));
 assert.equal(await page.locator('#reader h1').innerText(),downloaded.title);
});

test('browser Back closes story detail and keeps the original bookshelf entry',async t=>{
 const {base,page}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const {stories}=await import('../dist/data.js');
 await page.addInitScript(ids=>{
  if(!localStorage.getItem('story-island-prefs'))localStorage.setItem('story-island-prefs',JSON.stringify({favorites:ids}));
 },stories.map(story=>story.id));
 await page.goto(base);
 await page.locator('.sidebar [data-page="library"]').click();
 await page.locator('[data-library="favorites"]').click();
 const card=page.locator('.story-art[data-detail="paper"]');
 await card.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 await card.click();
 const scroll=await page.evaluate(()=>window.scrollY);
 assert.ok(scroll>0);
 await page.goBack();
 await page.locator('#detail-dialog').waitFor({state:'hidden'});
 assert.equal(new URL(page.url()).hash,'#library');
 await page.waitForFunction(value=>Math.abs(window.scrollY-value)<=2,scroll);
 await page.waitForFunction(()=>document.activeElement===document.querySelector('.story-art[data-detail="paper"]'));
 await page.goForward();
 await page.locator('#detail-dialog[open][data-story="paper"]').waitFor();
 await page.keyboard.press('Escape');
 await page.locator('#detail-dialog').waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>Boolean(history.state?.storyIslandDetail)),false);
 await page.goBack();
 await page.waitForURL(base+'/');
});

test('refresh resumes the same reader and Back returns directly to the bookshelf',async t=>{
 const {base,page}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await page.goto(base);
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-favorite="fox"]').click();
 await closeDetail(page);
 await page.locator('.sidebar [data-page="library"]').click();
 await page.locator('[data-library="favorites"]').click();
 await detail(page,'fox');
 await page.locator('[data-detail-mode="en"]').click();
 await page.locator('#detail-dialog [data-read="fox"]').click();
 await page.locator('#next-paragraph').click();
 const length=await page.evaluate(()=>history.length);
 await page.reload();
 await page.locator('#reader:not([hidden])').waitFor();
 assert.equal(await page.locator('[data-reading-mode="en"]').getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('.story-paragraph.current').getAttribute('data-paragraph'),'1');
 assert.equal(await page.evaluate(()=>history.length),length);
 await page.goBack();
 await page.locator('#reader').waitFor({state:'hidden'});
 assert.equal(new URL(page.url()).hash,'#library');
 assert.equal(await page.locator('[data-library="favorites"]').evaluate(button=>button.classList.contains('active')),true);
 assert.equal(await page.locator('#detail-dialog').isVisible(),false);
 await page.goBack();
 await page.waitForURL(base+'/');
});

for(const legacy of [false,true]){
 test(legacy?'existing downloads play after a new catalog removes old clips':'saved voice manifests survive a model configuration update',async t=>{
  const {base,page,context,files,catalog,config,entries,bytes,sha256,requests}=await fixture(t);
  const {audioKey}=await import('../dist/tts.js');
  await page.goto(base);
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
  await detail(page,'fox');
  await page.locator('#detail-dialog [data-download-audio]').click();
  await page.waitForFunction(()=>document.querySelector('[data-download-audio]')?.textContent==='中文已保存到本机');
  await closeDetail(page);
  if(legacy)await page.evaluate(()=>localStorage.removeItem('story-island-offline-voices'));
  else assert.equal(await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('story-island-offline-voices')).fox['qwen-pack']).length),5);
  const oldKey=files.fox.zh[0].slice(0,-4);
  const index=catalog.stories.findIndex(story=>story.id==='fox'),original=catalog.stories[index];
  const updatedFirst={...original.paragraphs[0],text:original.paragraphs[0].text+' 夜里又下起雨来。'};
  const updated={...original,title:'小狐狸的雨天邮局（修订）',paragraphs:[updatedFirst,...original.paragraphs.slice(1)]};
  catalog.stories[index]=updated;
  if(!legacy)config.revision+='-updated';
  for(const file of files.fox.zh)delete entries[file.slice(0,-4)];
  const updatedFiles=[];
  for(const paragraph of updated.paragraphs){
   const key=await audioKey(config,paragraph.text,'zh');
   entries[key]={file:key+'.wav',size:bytes.length,sha256};
   updatedFiles.push(key+'.wav');
  }
  await page.reload();
  await page.getByRole('heading',{name:updated.title,exact:true}).first().waitFor();
  await detail(page,'fox');
  await page.locator('#detail-dialog [data-listen-pack]').waitFor();
  await page.waitForFunction(async oldKey=>{
   const cache=await caches.open('story-island-app-v40');
   const response=await cache.match(new URL('audio/qwen/manifest.json',location.href));
   return response&&!Object.hasOwn((await response.json()).entries,oldKey);
  },oldKey);
  if(legacy)await closeDetail(page);
  else{
   await page.waitForFunction(async()=>{
    const history=await caches.open('story-island-voice-config-history-v1');
    return (await history.keys()).some(key=>new URL(key.url).pathname==='/qwen-config.json');
   });
   const requestCount=requests.length;
   const nextClip=page.waitForResponse(response=>response.url()===base+'/audio/qwen/'+updatedFiles[1]&&response.ok());
   await page.locator('#detail-dialog [data-listen-pack]').click();
   await nextClip;
   assert.deepEqual(requests.slice(requestCount,requestCount+2),updatedFiles.slice(0,2));
   await page.locator('#reader-close').click();
   await page.locator('#reader').waitFor({state:'hidden'});
  }
  const before=Array.from(requests);
  await context.setOffline(true);
  await page.reload();
  await page.locator('.sidebar [data-page="library"]').click();
  await page.locator('[data-library="downloads"]').click();
  await page.waitForFunction(()=>document.querySelector('[data-offline-story="fox"]')?.textContent==='中文可离线听');
  assert.equal(await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('story-island-offline-voices')).fox['qwen-pack']).length),5);
  await detail(page,'fox');
  assert.equal(await page.locator('#detail-title').innerText(),original.title);
  await page.locator('#detail-dialog [data-listen-pack]').click();
  await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('中文朗读中'));
  assert.deepEqual(requests,before);
 });
}

test('retry resumes with the first unheard paragraph after the connection recovers',async t=>{
 const {base,page,context,failed,files}=await fixture(t);
 await page.goto(base);
 await detail(page,'fox');
 failed.add(files.fox.zh[2]);
 await page.locator('#detail-dialog [data-listen-pack]').click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('第 3 段继续播放'));
 assert.equal(await page.locator('.story-paragraph.current').getAttribute('data-paragraph'),'1');
 assert.equal(await page.locator('#use-device-voice').count(),0);
 failed.clear();
 await context.setOffline(true);
 await context.setOffline(false);
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('网络已恢复'));
 await page.getByRole('button',{name:/从第 3 段继续/}).click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('中文朗读中'));
 assert.equal(await page.locator('.story-paragraph.current').getAttribute('data-paragraph'),'2');
});

test('bilingual retry resumes with the unheard language within a paragraph',async t=>{
 const {base,page,failed,files}=await fixture(t);
 await page.goto(base);
 await detail(page,'fox');
 await page.locator('[data-detail-mode="dual"]').click();
 failed.add(files.fox.en[0]);
 await page.locator('#detail-dialog [data-listen-pack]').click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('第 1 段继续播放'));
 failed.clear();
 await page.getByRole('button',{name:/从第 1 段继续/}).click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('朗读中'));
 assert.match(await page.locator('#voice-status').innerText(),/英文朗读中/);
 assert.equal(await page.locator('.story-paragraph.current').getAttribute('data-paragraph'),'0');
});

test('a failed pre-recorded clip never falls back to device narration',async t=>{
 const {base,page,failed,files}=await fixture(t);
 await page.addInitScript(()=>{
  window.spokenParagraphs=[];
  Object.defineProperty(window,'speechSynthesis',{value:{
   getVoices:()=>[{lang:'zh-CN',localService:true}],
   cancel:()=>{},
   speak:utterance=>window.spokenParagraphs.push(utterance.text)
  }});
  window.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
 });
 await page.goto(base);
 await detail(page,'fox');
 failed.add(files.fox.zh[2]);
 await page.locator('#detail-dialog [data-listen-pack]').click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('第 3 段继续播放'));
 assert.equal(await page.getByRole('button',{name:'用设备朗读',exact:true}).count(),0);
 assert.deepEqual(await page.evaluate(()=>window.spokenParagraphs),[]);
});

test('upgrading with a new model configuration preserves legacy downloaded voices',async t=>{
 const {base,page,context,catalog,entries,config,bytes,files,sha256,requests}=await fixture(t);
 const {audioKey}=await import('../dist/tts.js');
 const story=catalog.stories.find(item=>item.id==='fox');
 const oldRevision=config.revision;
 await page.goto(base+'/seed');
 await page.evaluate(async ({story,configuration,files,wave,sha256})=>{
  localStorage.setItem('story-island-prefs',JSON.stringify({downloads:[story.id]}));
  localStorage.setItem('story-island-offline-editions',JSON.stringify({[story.id]:story}));
  const shell=await caches.open('story-island-app-v28');
  await shell.put('/qwen-config.json',new Response(JSON.stringify(configuration),{headers:{'Content-Type':'application/json'}}));
  const audio=await caches.open('story-island-qwen-audio-v1');
  for(const file of files)await audio.put('/audio/qwen/'+file,new Response(Uint8Array.from(wave),{
   headers:{'Content-Type':'audio/wav','X-Audio-SHA256':sha256}
  }));
 },{story,configuration:config,files:files.fox.zh,wave:[...bytes],sha256});
 config.revision+='-updated';
 for(const file of files.fox.zh)delete entries[file.slice(0,-4)];
 for(const paragraph of story.paragraphs){
  const key=await audioKey(config,paragraph.text,'zh');
  entries[key]={file:key+'.wav',size:bytes.length,sha256};
 }
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 const actual=await page.evaluate(async()=>{
  const history=await caches.open('story-island-voice-config-history-v1');
  const file=(await history.keys()).find(item=>new URL(item.url).pathname==='/qwen-config.json');
  return {archived:await history.match(file).then(response=>response.json()),oldShell:await caches.has('story-island-app-v28')};
 });
 assert.equal(actual.archived.revision,oldRevision);
 assert.equal(actual.oldShell,false);
 await context.setOffline(true);
 await page.reload();
 await page.locator('.sidebar [data-page="library"]').click();
 await page.locator('[data-library="downloads"]').click();
 await page.waitForFunction(()=>document.querySelector('[data-offline-story="fox"]')?.textContent==='中文可离线听');
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-listen-pack]').click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('中文朗读中'));
 assert.deepEqual(requests,[]);
});

test('reconnecting refreshes the published model and plays the revised story in the same tab',async t=>{
 const {base,page,context,catalog,entries,config,bytes,files,sha256,requests}=await fixture(t);
 const {audioKey}=await import('../dist/tts.js');
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await detail(page,'fox');
 const listen=page.locator('#detail-dialog [data-listen-pack]');
 await listen.waitFor();
 await closeDetail(page);
 const index=catalog.stories.findIndex(story=>story.id==='fox');
 const original=catalog.stories[index];
 const first={...original.paragraphs[0],text:original.paragraphs[0].text+' 新的一天开始了。'};
 const updated={...original,title:'小狐狸的雨天邮局（新版）',paragraphs:[first,...original.paragraphs.slice(1)]};
 catalog.stories[index]=updated;
 config.revision+='-reconnected';
 for(const file of files.fox.zh)delete entries[file.slice(0,-4)];
 const revisedFiles=[];
 for(const paragraph of updated.paragraphs){
  const key=await audioKey(config,paragraph.text,'zh');
  entries[key]={file:key+'.wav',size:bytes.length,sha256};
  revisedFiles.push(key+'.wav');
 }
 await context.setOffline(true);
 await page.locator('#network-status').waitFor({state:'visible'});
 await context.setOffline(false);
 await page.locator('#network-status').waitFor({state:'hidden'});
 await page.getByRole('heading',{name:updated.title,exact:true}).first().waitFor();
 await detail(page,'fox');
 await listen.waitFor();
 await listen.click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('中文朗读中'));
 assert.equal(await page.locator('#reader h1').innerText(),updated.title);
 assert.equal(requests[0],revisedFiles[0]);
});

test('a failed online refresh preserves the last working model and manifest',async t=>{
 const {base,page,context,config,failed,files,requests}=await fixture(t);
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await detail(page,'fox');
 const listen=page.locator('#detail-dialog [data-listen-pack]');
 await listen.waitFor();
 await closeDetail(page);
 const manifestPath='/audio/qwen/manifest.json';
 config.revision+='-partial-publication';
 failed.add(manifestPath);
 await context.setOffline(true);
 await page.locator('#network-status').waitFor({state:'visible'});
 const check=page.waitForResponse(response=>response.url()===base+manifestPath&&response.status()===503);
 await context.setOffline(false);
 await check;
 await detail(page,'fox');
 await listen.click();
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('中文朗读中'));
 assert.equal(requests[0],files.fox.zh[0]);
});

test('compressed Qwen downloads fall back per clip and play both formats offline',async t=>{
 const {base,page,context,entries,files,failed,requests,bytes,mobileClips}=await fixture(t);
 const mp3=await readFile(resolve(__dirname,'fixtures/silence-2s.mp3'));
 const originals=files.fox.zh;
 const mobile=originals.map(file=>{
  const key=file.slice(0,-4),name=key+'.mp3';
  mobileClips.set(name,mp3);
  entries[key].mobile={file:name,size:mp3.length,sha256:digest(mp3)};
  return name;
 });
 failed.add(mobile[1]);
 await observeBackgroundNarration(page);
 await page.addInitScript(()=>{
  const decode=OfflineAudioContext.prototype.decodeAudioData;
  window.decodedNarration=[];
  OfflineAudioContext.prototype.decodeAudioData=async function(bytes){
   const type=new TextDecoder().decode(bytes.slice(0,4));
   const buffer=await decode.call(this,bytes);
   window.decodedNarration.push(type==='RIFF'?'wav':'mp3');
   return buffer;
  };
 });
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await detail(page,'fox');
 await page.locator('[data-detail-mode="zh"]').click();
 await page.locator('#detail-dialog [data-download-audio]').click();
 await page.waitForFunction(()=>document.querySelector('[data-download-audio]')?.textContent==='中文已保存到本机');
 const fetched=[mobile[0],mobile[1],originals[1],...mobile.slice(2)];
 assert.deepEqual(requests,fetched);
 await closeDetail(page);
 await context.setOffline(true);
 await page.reload();
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-listen-pack]').click();
 await page.waitForFunction(()=>window.decodedNarration.length>=2);
 assert.deepEqual(await page.evaluate(()=>window.decodedNarration.slice(0,2)),['mp3','wav']);
 await page.locator('#listen-button.is-active').waitFor();
 await page.evaluate(()=>setNarrationBackground(true));
 await page.waitForFunction(()=>window.testNarration?.src.startsWith('blob:')&&testNarration.currentTime>2.6&&
  document.querySelector('.story-paragraph.current')?.dataset.paragraph==='1');
 await page.evaluate(()=>setNarrationBackground(false));
 await page.locator('#reader-more').click();
 await page.locator('#reader-speed').selectOption('1.15');
 assert.equal(await page.evaluate(()=>window.testNarration.playbackRate),1.15);
 assert.deepEqual(requests,fetched);
 await page.locator('#reader-close').click();
 await page.locator('#reader').waitFor({state:'hidden'});
 await page.locator('.sidebar [data-page="library"]').click();
 await page.locator('[data-library="downloads"]').click();
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('[data-remove-offline="fox"]').click();
 await page.locator('[data-remove-offline="fox"]').waitFor({state:'detached'});
 assert.equal(await page.evaluate(async()=>{
  const cache=await caches.open('story-island-qwen-audio-v1');
  return (await cache.keys()).length;
 }),0);
});

test('offline notices leave home controls and short landscape reading unobstructed',async t=>{
 const {base,page,context,files,failed}=await fixture(t,{viewport:{width:320,height:568},isMobile:true,hasTouch:true});
 failed.add(files.fox.zh[0]);
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await context.setOffline(true);
 const notice=page.locator('#network-status');
 await notice.waitFor();
 assert.ok(await notice.evaluate(node=>node.getBoundingClientRect().top>=document.querySelector('.topbar').getBoundingClientRect().bottom));
 await context.setOffline(false);
 await notice.waitFor({state:'hidden'});
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-listen-pack]').click();
 await page.getByRole('status').filter({hasText:'第 1 段继续播放'}).waitFor();
 await page.locator('#reader-more').click();
 await context.setOffline(true);
 const badge=page.locator('#reader-network-status');
 await badge.waitFor();
 for(const [width,height] of [[320,568],[360,780],[390,844],[412,892],[568,320],[640,360],[844,390]]){
  await page.setViewportSize({width,height});
  const layout=await badge.evaluate(node=>{
   const reader=document.querySelector('#reader');
   const header=reader.querySelector('.reader-header').getBoundingClientRect();
   const status=node.getBoundingClientRect();
   const toolbar=reader.querySelector('.reader-controls').getBoundingClientRect();
   const previous=reader.querySelector('#reader-close').getBoundingClientRect();
   const tools=reader.querySelector('.reader-header-tools').getBoundingClientRect();
   return {fits:status.top>=header.top&&status.bottom<=header.bottom&&status.left>=previous.right&&status.right<=tools.left,
    readingSpace:toolbar.top-header.bottom,overflow:reader.scrollWidth-reader.clientWidth};
  });
  const viewport=`${width}x${height}`;
  assert.ok(layout.fits&&layout.readingSpace>=70,viewport);
  assert.equal(layout.overflow,0,viewport);
 }
 await page.setViewportSize({width:568,height:320});
 await page.locator('[data-reading-mode="dual"]').click();
 assert.equal(await page.locator('[data-reading-mode="dual"]').getAttribute('aria-pressed'),'true');
 await badge.waitFor();
 await context.setOffline(false);
 await badge.waitFor({state:'hidden'});
 assert.equal(await page.locator('[data-reading-mode="dual"]').getAttribute('aria-pressed'),'true');
});
test('reading another paragraph during a version conflict keeps the newest progress',{timeout:25000},async t=>{
 const {base,page}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 let answerFirst,seenFirst;
 const release=new Promise(resolve=>{answerFirst=resolve;});
 const first=new Promise(resolve=>{seenFirst=resolve;});
 t.after(answerFirst);
 const writes=[];
 const serverItem={story:{id:'family-test'},progress:0,mode:'zh',lastReadAt:0,progressVersion:2};
 await page.route('**/api/library/family-test',route=>route.fulfill({json:serverItem}));
 await page.route('**/api/library/family-test/progress',async route=>{
  const data=route.request().postDataJSON();
  writes.push(data);
  if(writes.length===1){
   seenFirst();
   await release;
   await route.fulfill({status:409,json:{error:{message:'version conflict'}}});
  }else await route.fulfill({json:{progressVersion:3,progress:data.paragraph,mode:data.mode,lastReadAt:Date.now()}});
 });
 await page.goto(base+'/seed');
 await page.evaluate(async item=>{
  const {FamilyCloud}=await import('/family-cloud.js');
  window.familyTest=new FamilyCloud({refresh(){},onItem(){},onRemove(){},notify(){}});
  familyTest.session={authenticated:true,account:{username:'familyParent'}};
  familyTest.update({...item,progressVersion:1});
  familyTest.syncProgress('family-test',1,'zh');
 },serverItem);
 await first;
 await page.evaluate(()=>familyTest.syncProgress('family-test',2,'dual'));
 await page.waitForFunction(()=>Boolean(familyTest.pendingProgress.get('family-test')?.next));
 answerFirst();
 await page.waitForFunction(()=>familyTest.pendingProgress.size===0);
 assert.deepEqual(writes.map(({paragraph,mode})=>[paragraph,mode]),[[1,'zh'],[2,'dual']]);
 assert.equal(await page.evaluate(()=>familyTest.progress('family-test')),2);
});

test('offline progress persists across a reload and an old acknowledgement leaves the newer entry',{timeout:25000},async t=>{
 const {base,page,context}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'});
 const item={story:{id:'saved-family-story'},progress:0,mode:'zh',lastReadAt:Date.now()+60000,progressVersion:2};
 const account={authenticated:true,account:{username:'familyParent'}};
 let release,requested;
 const response=new Promise(resolve=>{release=resolve;});
 const received=new Promise(resolve=>{requested=resolve;});
 t.after(release);
 await page.route('**/api/session',route=>route.fulfill({json:account}));
 await page.route('**/api/library',route=>route.fulfill({json:{items:[item]}}));
 await page.route('**/api/library/saved-family-story/progress',async route=>{
  const data=route.request().postDataJSON();
  requested(data);
  await response;
  await route.fulfill({json:{progress:data.paragraph,mode:data.mode,lastReadAt:Date.now(),progressVersion:3}});
 });
 await page.goto(base+'/seed');
 await page.evaluate(async()=>{
  window.FamilyCloudForTest=(await import('/family-cloud.js')).FamilyCloud;
  window.outbox=(await import('/storage.js')).progressOutbox;
 });
 await context.setOffline(true);
 await page.evaluate(async ({item,account})=>{
  const family=new FamilyCloudForTest({refresh(){},onItem(){},onRemove(){},notify(){}});
  family.session=account;
  family.update({...item,lastReadAt:0});
  // Legacy entries have no acknowledgement token.
  window.prior={key:'familyParent:saved-family-story',scope:'familyParent',id:'saved-family-story',paragraph:1,mode:'zh',updatedAt:Date.now()-1000};
  await outbox('put',prior);
  family.syncProgress(item.story.id,2,'dual');
 },{item,account});
 await page.waitForFunction(async()=> (await outbox('list'))[0]?.paragraph===2);
 assert.equal(await page.evaluate(()=>outbox('ack',prior)),false);
 assert.equal(await page.evaluate(async()=>(await outbox('list'))[0].paragraph),2);
 await context.setOffline(false);
 await page.reload();
 const restored=await page.evaluate(async()=>{
  const [{FamilyCloud},{progressOutbox}]=await Promise.all([import('/family-cloud.js'),import('/storage.js')]);
  window.outbox=progressOutbox;
  window.familyTest=new FamilyCloud({refresh(){},onItem(){},onRemove(){},notify(){}});
  await familyTest.load();
  return {paragraph:familyTest.progress('saved-family-story'),mode:familyTest.mode('saved-family-story')};
 });
 assert.deepEqual(restored,{paragraph:2,mode:'dual'});
 assert.deepEqual(await received,{paragraph:2,mode:'dual',version:2});
 release();
 await page.waitForFunction(async()=>(await outbox('list')).length===0);
});

test('reconnecting keeps newer cloud progress and discards an older offline entry',async t=>{
 const {base,page,context}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'});
 const account={authenticated:true,account:{username:'offlineParent'}};
 const before={story:{id:'offline-conflict'},version:1,progress:0,mode:'zh',lastReadAt:Date.now()-10000,progressVersion:1};
 const remote={...before,progress:2,mode:'en',lastReadAt:Date.now()+60000,progressVersion:2};
 const legacy={...remote,story:{id:'offline-legacy'}};
 const writes=[];
 await page.route('**/api/session',route=>route.fulfill({json:account}));
 await page.route('**/api/library',route=>route.fulfill({json:{items:[remote,legacy]}}));
 await page.route('**/api/library/*/progress',route=>{
  const data=route.request().postDataJSON();
  writes.push(data);
  return route.fulfill({json:{progress:data.paragraph,mode:data.mode,lastReadAt:Date.now(),progressVersion:3}});
 });
 await page.goto(base+'/seed');
 await page.evaluate(async()=>{
  window.TestFamily=(await import('/family-cloud.js')).FamilyCloud;
  window.outbox=(await import('/storage.js')).progressOutbox;
 });
 await context.setOffline(true);
 await page.evaluate(async ({before,account})=>{
  window.familyTest=new TestFamily({refresh(){},onItem(){},onRemove(){},notify(){}});
  familyTest.session=account;
  familyTest.update(before);
  familyTest.syncProgress(before.story.id,1,'dual');
  await outbox('put',{key:'offlineParent:offline-legacy',scope:'offlineParent',id:'offline-legacy',paragraph:1,mode:'dual',updatedAt:Date.now()-2000});
 },{before,account});
 await page.waitForFunction(async()=>(await outbox('list')).length===2&&familyTest.pendingProgress.size===0);
 await context.setOffline(false);
 await page.reload();
 await page.evaluate(async()=>{
  const {FamilyCloud}=await import('/family-cloud.js');
  window.familyTest=new FamilyCloud({refresh(){},onItem(){},onRemove(){},notify(){}});
  window.outbox=(await import('/storage.js')).progressOutbox;
  await familyTest.load();
 });
 await page.waitForFunction(async()=>(await outbox('list')).length===0);
 assert.deepEqual(writes,[]);
 assert.deepEqual(await page.evaluate(()=>['offline-conflict','offline-legacy'].map(id=>[familyTest.progress(id),familyTest.mode(id)])),[[2,'en'],[2,'en']]);
});

test('a later local paragraph survives an earlier save completing just before a disconnect',async t=>{
 const {base,page}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'});
 const account={authenticated:true,account:{username:'queuedParent'}};
 const id='queued-progress';
 let remote={story:{id},version:1,progress:0,mode:'zh',lastReadAt:0,progressVersion:1};
 let acceptFirst,receiveFirst,connected=false;
 const first=new Promise(resolve=>{receiveFirst=resolve;});
 const release=new Promise(resolve=>{acceptFirst=resolve;});
 t.after(acceptFirst);
 const writes=[];
 await page.route('**/api/session',route=>route.fulfill({json:account}));
 await page.route('**/api/library',route=>route.fulfill({json:{items:[remote]}}));
 await page.route('**/api/library/queued-progress/progress',async route=>{
  const data=route.request().postDataJSON();
  writes.push(data);
  if(writes.length===1){receiveFirst();await release;}
  else if(!connected)return route.fulfill({status:503,json:{error:{message:'网络中断'}}});
  remote={...remote,progress:data.paragraph,mode:data.mode,lastReadAt:Date.now()+60000,progressVersion:remote.progressVersion+1};
  await route.fulfill({json:remote});
 });
 await page.goto(base+'/seed');
 const load=async()=>{
  const {FamilyCloud}=await import('/family-cloud.js');
  window.outbox=(await import('/storage.js')).progressOutbox;
  window.familyTest=new FamilyCloud({refresh(){},onItem(){},onRemove(){},notify(){}});
  await familyTest.load();
 };
 await page.evaluate(load);
 await page.evaluate(id=>familyTest.syncProgress(id,1,'zh'),id);
 await first;
 await page.evaluate(id=>familyTest.syncProgress(id,2,'dual'),id);
 acceptFirst();
 await page.waitForFunction(()=>familyTest.pendingProgress.size===0);
 assert.equal(await page.evaluate(async()=>(await outbox('list'))[0]?.baseVersion),2);
 connected=true;
 await page.reload();
 await page.evaluate(load);
 await page.waitForFunction(async()=>(await outbox('list')).length===0);
 assert.deepEqual(writes,[[1,'zh',1],[2,'dual',2],[2,'dual',2]].map(([paragraph,mode,version])=>({paragraph,mode,version})));
 assert.equal(remote.progress,2);
});

for(const scenario of [
 {name:'a progress request times out and sends the newer paragraph when the first request stalled',newer:true},
 {name:'a progress request times out and sends the newer paragraph when the first request was applied',newer:true,firstWriteCommitted:true},
 {name:'a progress request times out and retries a single pending record'},
 {name:'a progress request times out twice and leaves the record available for network recovery',holdRetry:true}
]){
 test(scenario.name,{timeout:18000},async t=>{
  const {base,page}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'});
  const account={authenticated:true,account:{username:'weakNetworkParent'}};
  const id='slow-progress';
  let remote={story:{id},version:1,progress:0,mode:'zh',lastReadAt:0,progressVersion:1};
  let receiveFirst,releaseFirst;
  const first=new Promise(resolve=>{receiveFirst=resolve;});
  const held=new Promise(resolve=>{releaseFirst=resolve;});
  t.after(releaseFirst);
  const writes=[];
  await page.route('**/api/session',route=>route.fulfill({json:account}));
  await page.route('**/api/library',route=>route.fulfill({json:{items:[remote]}}));
  await page.route('**/api/library/slow-progress',route=>route.fulfill({json:remote}));
  await page.route('**/api/library/slow-progress/progress',async route=>{
   const data=route.request().postDataJSON();
   writes.push(data);
   if(writes.length===1){
    receiveFirst();
    await held;
    return route.fulfill({json:remote}).catch(()=>{});
   }
   if(scenario.holdRetry){await held;return route.fulfill({json:remote}).catch(()=>{});}
   if(scenario.firstWriteCommitted&&writes.length===2){
    remote={...remote,progress:writes[0].paragraph,mode:writes[0].mode,lastReadAt:Date.now()+60000,progressVersion:2};
   }
   if(data.version!==remote.progressVersion)return route.fulfill({status:409,json:{error:{message:'新版本已写入'}}});
   remote={...remote,progress:data.paragraph,mode:data.mode,lastReadAt:Date.now()+60001,progressVersion:remote.progressVersion+1};
   return route.fulfill({json:remote});
  });
  await page.addInitScript(()=>{
   const wait=window.setTimeout.bind(window);
   window.setTimeout=(callback,delay,...args)=>wait(callback,delay===12000?650:delay,...args);
  });
  await page.goto(base+'/seed');
  await page.evaluate(async ({id})=>{
   const {FamilyCloud}=await import('/family-cloud.js');
   window.outbox=(await import('/storage.js')).progressOutbox;
   window.familyTest=new FamilyCloud({refresh(){},onItem(){},onRemove(){},notify(){}});
   await familyTest.load();
   familyTest.syncProgress(id,1,'zh');
  },{id});
  await first;
  if(scenario.newer)await page.evaluate(id=>familyTest.syncProgress(id,2,'dual'),id);
  await page.waitForFunction(()=>familyTest.pendingProgress.size===0,null,{timeout:3500});
  const saved=await page.evaluate(()=>outbox('list'));
  assert.deepEqual(saved.map(({paragraph,mode})=>[paragraph,mode]),scenario.holdRetry?[[1,'zh']]:[]);
  const [paragraph,mode]=scenario.newer?[2,'dual']:[1,'zh'];
  assert.deepEqual([remote.progress,remote.mode],scenario.holdRetry?[0,'zh']:[paragraph,mode]);
  const expected=[[1,'zh',1],[paragraph,mode,1]];
  if(scenario.firstWriteCommitted)expected.push([paragraph,mode,2]);
  assert.deepEqual(writes.map(({paragraph,mode,version})=>[paragraph,mode,version]),expected);
 });
}

test('refreshing a family reader resumes the synchronized paragraph without uploading the old tab position',async t=>{
 const {base,page,catalog}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const id='family-reader-history';
 const story={...catalog.stories.find(item=>item.id==='fox'),id,source:'cloud',title:'书架进度故事'};
 let remote={story,version:1,progress:0,mode:'zh',lastReadAt:Date.now()-10000,progressVersion:1};
 const writes=[];
 await page.route('**/api/session',route=>route.fulfill({json:{authenticated:true,account:{username:'readerParent'}}}));
 await page.route('**/api/library',route=>route.fulfill({json:{items:[remote]}}));
 await page.route('**/api/library/family-reader-history/progress',route=>{
  const data=route.request().postDataJSON();
  writes.push(data);
  remote={...remote,progress:data.paragraph,mode:data.mode,lastReadAt:Date.now(),progressVersion:remote.progressVersion+1};
  return route.fulfill({json:remote});
 });
 await page.goto(base+'/#library');
 const entry=page.locator(`[data-read="${id}"]`);
 const opened=page.waitForResponse(response=>response.url().endsWith('/'+id+'/progress'));
 await entry.click();
 await opened;
 await page.locator('#reader:not([hidden])').waitFor();
 assert.equal(await page.locator('.story-paragraph.current').getAttribute('data-paragraph'),'0');
 remote={...remote,progress:2,mode:'en',lastReadAt:Date.now()+60000,progressVersion:remote.progressVersion+1};
 await page.reload();
 await page.locator('#reader:not([hidden])').waitFor();
 assert.equal(await page.locator('.story-paragraph.current').getAttribute('data-paragraph'),'2');
 assert.equal(await page.locator('[data-reading-mode="en"]').getAttribute('aria-pressed'),'true');
 assert.deepEqual(writes.map(data=>data.paragraph),[0]);
 const advance=page.waitForResponse(response=>response.url().endsWith('/'+id+'/progress'));
 await page.locator('#next-paragraph').click();
 await advance;
 assert.deepEqual(writes.map(({paragraph,mode})=>[paragraph,mode]),[[0,'zh'],[3,'en']]);
});

test('the recordings page opens local recordings before the cloud and ignores responses after logout',{timeout:25000},async t=>{
 const {base,page,bytes}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const parent={authenticated:true,account:{username:'familyParent'}};
 let session=parent,release,requested;
 const response=new Promise(resolve=>{release=resolve;});
 const received=new Promise(resolve=>{requested=resolve;});
 t.after(release);
 await page.route('**/api/session',route=>route.fulfill({json:session}));
 await page.route('**/api/library',route=>route.fulfill({json:{items:[]}}));
 await page.route('**/api/account/logout',route=>{
  session={authenticated:false};
  return route.fulfill({json:{ok:true}});
 });
 await page.route('**/api/recordings',async route=>{
  requested();
  await response;
  await route.fulfill({json:{items:[{id:'old-cloud',name:'上一个账号的录音',duration:2,createdAt:Date.now(),size:32044,url:'/api/recordings/old-cloud/audio'}]}});
 });
 await page.goto(base+'/seed');
 await page.evaluate(async bytes=>{
  const {recordingStore}=await import('/storage.js');
  const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(record,...options){
   if(this.name==='recordings'&&record.blob instanceof Blob)throw new DOMException('Blob storage unavailable','UnknownError');
   return put.call(this,record,...options);
  };
  try{
   await recordingStore('put',{id:'device-recording',storyId:'fox',name:'保留在本机的录音',created:Date.now(),duration:2,
    blob:new Blob([Uint8Array.from(bytes)],{type:'audio/wav'})});
  }finally{IDBObjectStore.prototype.put=put;}
 },Array.from(bytes));
 await page.goto(base+'/#recordings');
 await received;
 const row=page.locator('[data-local-recording="device-recording"]');
 await row.getByRole('heading',{name:'保留在本机的录音'}).waitFor();
 await row.locator('audio').waitFor();
 const saved=await row.locator('audio').evaluate(async element=>{
  const blob=await (await fetch(element.src)).blob();
  return {size:blob.size,type:blob.type};
 });
 assert.deepEqual(saved,{size:bytes.length,type:'audio/wav'});
 await page.locator('#account-button').click();
 await page.locator('[data-account-action="logout"]').click();
 await page.waitForFunction(()=>document.querySelector('#account-button').textContent==='注册 / 登录');
 const late=page.waitForResponse(res=>res.url()===base+'/api/recordings');
 release();
 await late;
 assert.equal(await page.getByText('上一个账号的录音').count(),0);
 await row.locator('audio').waitFor();
});
test('recording backups recover after reconnecting without restarting the local player',async t=>{
 const {base,page,context,bytes}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const items=[{id:'reconnect-local',name:'本机朗读',duration:2,createdAt:Date.now(),size:bytes.length,url:'/api/recordings/reconnect-local/audio'},
  {id:'reconnect-cloud',name:'另一台手机的朗读',duration:2,createdAt:Date.now(),size:bytes.length,url:'/api/recordings/reconnect-cloud/audio'}];
 let available=false;
 await page.route('**/api/session',route=>route.fulfill({json:{authenticated:true,account:{username:'reconnectParent'}}}));
 await page.route('**/api/library',route=>route.fulfill({json:{items:[]}}));
 await page.route('**/api/recordings',route=>available?route.fulfill({json:{items}}):route.fulfill({status:503,json:{error:{message:'备份服务暂不可用'}}}));
 await page.goto(base+'/seed');
 await page.evaluate(async audio=>{
  const {recordingStore}=await import('/storage.js');
  await recordingStore('put',{id:'reconnect-local',storyId:'fox',name:'本机朗读',created:Date.now(),duration:2,
   blob:new Blob([Uint8Array.from(audio)],{type:'audio/wav'})});
 },Array.from(bytes));
 await page.goto(base+'/#recordings');
 await page.getByText('备份服务暂不可用',{exact:true}).waitFor();
 const player=page.locator('[data-local-recording="reconnect-local"] audio');
 await page.waitForFunction(()=>document.querySelector('[data-local-recording] audio')?.readyState>=1);
 await player.evaluate(audio=>{window.originalLocalPlayer=audio;audio.currentTime=0.6;});
 await context.setOffline(true);
 available=true;
 await context.setOffline(false);
 await page.getByRole('heading',{name:'另一台手机的朗读',exact:true}).waitFor({timeout:3500});
 assert.equal(await page.getByRole('heading',{name:'本机朗读',exact:true}).count(),1);
 assert.equal(await page.locator('[data-recording-location]').textContent(),'已备份云端');
 assert.equal(await player.evaluate(audio=>audio===window.originalLocalPlayer&&audio.currentTime>=0.5),true);
});

for(const committed of [false,true]){
 test(`a recording backup times out and ${committed?'finds the saved cloud copy':'can be retried from the same page'}`,{timeout:25000},async t=>{
  const {base,page,bytes}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const id='backup-timeout';
  const item={id,name:'睡前故事录音',duration:2,createdAt:Date.now(),size:bytes.length,url:'/api/recordings/backup-timeout/audio'};
  let items=[],uploads=0,receiveFirst,releaseFirst;
  const first=new Promise(resolve=>{receiveFirst=resolve;});
  const held=new Promise(resolve=>{releaseFirst=resolve;});
  t.after(releaseFirst);
  await page.addInitScript(()=>{
   const wait=window.setTimeout.bind(window);
   window.setTimeout=(callback,delay,...args)=>wait(callback,delay===120000?700:delay,...args);
  });
  await page.route('**/api/session',route=>route.fulfill({json:{authenticated:true,account:{username:'backupTimeoutParent'}}}));
  await page.route('**/api/library',route=>route.fulfill({json:{items:[]}}));
  await page.route('**/api/recordings',async route=>{
   if(route.request().method()==='GET')return route.fulfill({json:{items}});
   uploads++;
   assert.ok(route.request().postData().includes(id));
   if(uploads===1){
    if(committed)items=[item];
    receiveFirst();
    await held;
    return route.fulfill({json:{item},status:201}).catch(()=>{});
   }
   items=[item];
   return route.fulfill({json:{item},status:201});
  });
  await page.goto(base+'/seed');
  await page.evaluate(async ({audio,id})=>{
   const {recordingStore}=await import('/storage.js');
   await recordingStore('put',{id,storyId:'fox',name:'睡前故事录音',created:Date.now(),duration:2,
    blob:new Blob([Uint8Array.from(audio)],{type:'audio/wav'})});
  },{audio:Array.from(bytes),id});
  await page.goto(base+'/#recordings');
  const row=page.locator(`[data-local-recording="${id}"]`);
  const button=row.locator('[data-backup-recording]');
  const player=row.locator('audio');
  await player.waitFor();
  const fileUrl=await player.getAttribute('src');
  await button.click();
  await first;
  await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('备份超时'),null,{timeout:4000});
  if(!committed)await button.click({timeout:5000});
  await row.getByText('已备份云端',{exact:true}).waitFor({timeout:5000});
  assert.equal(uploads,committed?1:2);
  assert.equal(await player.getAttribute('src'),fileUrl);
  assert.equal(await page.evaluate(async id=>(await (await import('/storage.js')).recordingStore('list')).some(record=>record.id===id),id),true);
 });
}

test('cloud recordings can be retried when local recording storage is unavailable',async t=>{
 const {base,page}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'});
 let available=false;
 await page.addInitScript(()=>{
  const getAll=IDBObjectStore.prototype.getAll;
  IDBObjectStore.prototype.getAll=function(...args){
   if(this.name==='recordings')throw new DOMException('Disk access is disabled','UnknownError');
   return getAll.apply(this,args);
  };
 });
 await page.route('**/api/session',route=>route.fulfill({json:{authenticated:true,account:{username:'cloudRecordParent'}}}));
 await page.route('**/api/library',route=>route.fulfill({json:{items:[]}}));
 await page.route('**/api/recordings',route=>available?route.fulfill({json:{items:[{id:'cloud-only',name:'云端保留的读书声',duration:2,
  createdAt:Date.now(),size:32044,url:'/api/recordings/cloud-only/audio'}]}}):route.fulfill({status:503,json:{error:{message:'暂时无法读取备份'}}}));
 await page.goto(base+'/#recordings');
 await page.getByRole('heading',{name:'暂时无法打开录音',exact:true}).waitFor();
 await page.getByText('暂时无法读取备份',{exact:true}).waitFor();
 available=true;
 await page.getByRole('button',{name:'重试加载云端备份',exact:true}).click({timeout:3500});
 await page.getByRole('heading',{name:'云端保留的读书声',exact:true}).waitFor({timeout:3500});
 await page.getByRole('heading',{name:'暂时无法打开录音',exact:true}).waitFor();
});
test('a cloud recording can be restored, played offline and exported in its original format',{timeout:25000},async t=>{
 const routes=new Map();
 const {base,page,bytes}=await fixture(t,{viewport:{width:320,height:660},isMobile:true,hasTouch:true},routes);
 const item={id:'restore-cloud',name:'另一台设备的声音',storyId:'fox',duration:2,createdAt:Date.now(),size:bytes.length,url:'/api/recordings/restore-cloud/audio'};
 const json=value=>(_request,response)=>response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(value));
 routes.set('/api/session',json({authenticated:true,account:{username:'restoreParent'}}));
 routes.set('/api/library',json({items:[]}));
 routes.set('/api/recordings',json({items:[item]}));
 routes.set(item.url,(_request,response)=>response.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes.length,'Cache-Control':'no-store'}).end(bytes));
 await page.goto(base+'/#recordings');
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 const restore=page.getByRole('button',{name:'保存到本机',exact:true});
 await restore.waitFor({timeout:4000});
 assert.equal(await restore.evaluate(button=>button.getBoundingClientRect().height>=44),true);
 await restore.click();
 const local=page.locator('[data-local-recording="restore-cloud"]');
 await local.getByText('已备份云端',{exact:true}).waitFor();
 assert.equal(await page.locator('.cloud-recording').count(),0);
 // Drop the origin connection while keeping the browser's service worker reachable.
 for(const path of ['/',...routes.keys()])routes.set(path,request=>request.socket.destroy());
 await page.reload();
 await local.getByRole('heading',{name:item.name,exact:true}).waitFor();
 const audio=local.locator('audio');
 await page.waitForFunction(()=>document.querySelector('[data-local-recording="restore-cloud"] audio')?.readyState>=1);
 assert.equal(await audio.evaluate(element=>element.duration),2);
 await audio.evaluate(element=>{element.muted=true;return element.play();});
 await page.waitForFunction(()=>document.querySelector('[data-local-recording="restore-cloud"] audio')?.currentTime>0);
 await audio.evaluate(element=>element.pause());
 const exporting=page.waitForEvent('download');
 await local.getByRole('button',{name:'下载录音',exact:true}).click();
 const download=await exporting;
 assert.equal(download.suggestedFilename(),item.name+'.wav');
 assert.deepEqual(await readFile(await download.path()),bytes);
});

test('a cloud recording response received after logout is discarded',{timeout:22000},async t=>{
 const {base,page,bytes}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'});
 const item={id:'restore-private',name:'旧会话的声音',duration:2,createdAt:Date.now(),size:bytes.length,url:'/api/recordings/restore-private/audio'};
 let session={authenticated:true,account:{username:'privateRestoreParent'}},release,requested;
 const waiting=new Promise(resolve=>{release=resolve;});
 const received=new Promise(resolve=>{requested=resolve;});
 t.after(release);
 await page.route('**/api/session',route=>route.fulfill({json:session}));
 await page.route('**/api/library',route=>route.fulfill({json:{items:[]}}));
 await page.route('**/api/account/logout',route=>{
  session={authenticated:false};
  return route.fulfill({json:{ok:true}});
 });
 await page.route('**/api/recordings',route=>route.fulfill({json:{items:session.authenticated?[item]:[]}}));
 await page.route('**/api/recordings/restore-private/audio',async route=>{
  if(route.request().resourceType()==='fetch'){requested();await waiting;}
  await route.fulfill({body:bytes,contentType:'audio/wav'});
 });
 await page.goto(base+'/#recordings');
 await page.getByRole('button',{name:'保存到本机',exact:true}).click({timeout:4000});
 await received;
 await page.getByRole('button',{name:'privateRestoreParent',exact:true}).click();
 await page.getByRole('button',{name:'退出小声岛账号',exact:true}).click();
 await page.getByRole('button',{name:'注册 / 登录',exact:true}).waitFor();
 const completed=page.waitForResponse(response=>response.request().resourceType()==='fetch'&&response.url().endsWith(item.url));
 release();
 await (await completed).finished();
 await page.getByRole('heading',{name:'还没有共读录音',exact:true}).waitFor();
 assert.equal(await page.evaluate(async()=>(await (await import('/storage.js')).recordingStore('list')).length),0);
});

test('deleting a cloud-only recording requires confirmation',async t=>{
 const {base,page}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'});
 const item={id:'delete-backup',name:'云端保留的录音',duration:2,createdAt:Date.now(),size:32044,url:'/api/recordings/delete-backup/audio'};
 let deletions=0;
 await page.route('**/api/session',route=>route.fulfill({json:{authenticated:true,account:{username:'deleteBackupParent'}}}));
 await page.route('**/api/library',route=>route.fulfill({json:{items:[]}}));
 await page.route('**/api/recordings',route=>route.fulfill({json:{items:deletions?[]:[item]}}));
 await page.route('**/api/recordings/delete-backup',route=>{
  assert.equal(route.request().method(),'DELETE');
  deletions++;
  return route.fulfill({json:{ok:true}});
 });
 await page.goto(base+'/#recordings');
 const remove=page.getByRole('button',{name:'删除云端备份',exact:true});
 const cancel=page.waitForEvent('dialog',{timeout:3500});
 const firstClick=remove.click();
 const warning=await cancel;
 assert.match(warning.message(),/无法从云端恢复/);
 await warning.dismiss();
 await firstClick;
 assert.equal(deletions,0);
 const confirm=page.waitForEvent('dialog',{timeout:3500});
 const secondClick=remove.click();
 await (await confirm).accept();
 await secondClick;
 await remove.waitFor({state:'detached'});
 assert.equal(deletions,1);
 assert.equal(await page.locator('#toast').textContent(),'录音的云端备份已删除。');
});
test('reopening a reader can record while the earlier permission request is still pending',async t=>{
 const {base,page}=await fixture(t);
 await page.addInitScript(()=>{
  window.micRequests=0;
  const getUserMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia=constraints=>{
   window.micRequests++;
   return new Promise(resolve=>{
    window.allowMicrophone=async()=>{
     const stream=await getUserMedia(constraints);
     window.testMic=stream;
     resolve(stream);
    };
   });
  };
 });
 await page.goto(base);
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-read="fox"]').click();
 await beginFollow(page,'record');
 await page.waitForFunction(()=>typeof window.allowMicrophone==='function');
 await page.locator('#reader-close').click();
 await page.locator('#reader').waitFor({state:'hidden'});
 await detail(page,'whale');
 await page.locator('#detail-dialog [data-read="whale"]').click();
 await beginFollow(page,'record');
 await page.evaluate(()=>window.allowMicrophone());
 await page.locator('#follow-button.recording').waitFor({timeout:3000});
 assert.equal(await page.evaluate(()=>window.micRequests),1);
 await page.waitForTimeout(650);
 await page.locator('#follow-button').click();
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('录音已保存'));
});

test('cancelling follow releases a late microphone grant and leaves recording available',async t=>{
 const {base,page}=await fixture(t);
 await page.addInitScript(()=>{
  window.micRequests=0;
  const getUserMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia=constraints=>{
   if(++window.micRequests>1)return getUserMedia(constraints);
   return new Promise(resolve=>{
    window.allowMicrophone=async()=>{
     const stream=await getUserMedia(constraints);
     window.testMic=stream;
     resolve(stream);
    };
   });
  };
 });
 await page.goto(base);
 await page.evaluate(async()=>{
  const {OfflineSpeech}=await import('/speech.js');
  OfflineSpeech.prototype.load=async()=>{};
  window.followStarts=0;
  OfflineSpeech.prototype.start=async()=>{window.followStarts++;return true;};
 });
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-read="fox"]').click();
 const follow=page.locator('#follow-button');
 await beginFollow(page);
 await page.waitForFunction(()=>typeof window.allowMicrophone==='function');
 assert.equal(await follow.getAttribute('aria-label'),'结束跟读');
 await follow.click();
 await page.evaluate(()=>window.allowMicrophone());
 await page.waitForFunction(()=>window.testMic.getAudioTracks().every(track=>track.readyState==='ended'));
 assert.equal(await page.evaluate(()=>window.followStarts),0);
 await beginFollow(page,'record');
 await page.locator('#follow-button.recording').waitFor();
 assert.equal(await page.evaluate(()=>window.micRequests),2);
 await page.waitForTimeout(650);
 await page.locator('#follow-button').click();
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('录音已保存'));
});

test('going to the background releases the microphone before the recording write finishes',async t=>{
 const {base,page}=await fixture(t);
 await page.addInitScript(()=>{
  const getUserMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia=async constraints=>{
   const stream=await getUserMedia(constraints);
   window.testMic=stream;
   return stream;
  };
 });
 await page.goto(base);
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-read="fox"]').click();
 const record=page.locator('#follow-button');
 await beginFollow(page,'record');
 await page.locator('#follow-button.recording').waitFor();
 await page.waitForTimeout(650);
 await page.evaluate(()=>{
  const open=indexedDB.open.bind(indexedDB);
  indexedDB.open=(...args)=>{
   const request=open(...args);
   return new Proxy(request,{
    set(target,key,value){
     if(key==='onsuccess'){
      target.onsuccess=event=>{
       window.finishRecordingWrite=()=>{
        indexedDB.open=open;
        value(event);
       };
      };
     }else target[key]=value;
     return true;
    },
    get(target,key){return target[key];},
   });
  };
  window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
 });
 await page.waitForFunction(()=>typeof window.finishRecordingWrite==='function');
 assert.equal(await record.getAttribute('aria-label'),'正在保存录音');
 assert.equal(await page.evaluate(()=>window.testMic.getAudioTracks().every(track=>track.readyState==='ended')),true);
 await page.evaluate(()=>window.finishRecordingWrite());
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('录音已保存'));
 assert.equal(await record.getAttribute('aria-label'),'开始跟读');
});

test('returning to a visible mobile page refreshes the family shelf and sends pending progress',{timeout:20000},async t=>{
 const {base,page,catalog}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const source=catalog.stories.find(story=>story.id==='fox');
 const makeItem=(id,title)=>({story:{...source,id,title,source:'cloud'},version:1,progress:0,mode:'zh',lastReadAt:0,progressVersion:1});
 let current=makeItem('background-progress','睡前的家庭故事');
 const added=makeItem('background-new-story','另一台设备新保存的故事');
 let available=true,libraryReads=0,extraStories=[];
 const received=[];
 await page.route('**/api/session',route=>route.fulfill({json:{authenticated:true,account:{username:'foregroundParent'}}}));
 await page.route('**/api/library',route=>{
  libraryReads++;
  return route.fulfill({json:{items:[current,...extraStories]}});
 });
 await page.route('**/api/library/background-progress/progress',route=>{
  const data=route.request().postDataJSON();
  received.push(data.paragraph);
  if(!available)return route.fulfill({status:503,json:{error:{message:'暂时无法保存'}}});
  assert.equal(data.version,current.progressVersion);
  current={...current,progress:data.paragraph,mode:data.mode,lastReadAt:Date.now(),progressVersion:current.progressVersion+1};
  return route.fulfill({json:current});
 });
 await page.addInitScript(()=>{
  let visibility='visible';
  Object.defineProperty(document,'visibilityState',{get:()=>visibility});
  window.setTestVisibility=state=>{visibility=state;document.dispatchEvent(new Event('visibilitychange'));};
 });
 await page.goto(base+'/#library');
 const initial=page.waitForResponse(response=>response.url().endsWith('/background-progress/progress'));
 await page.locator('[data-read="background-progress"]').click();
 await initial;
 await page.locator('#reader:not([hidden])').waitFor();
 available=false;
 await page.locator('#next-paragraph').click();
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('阅读进度已保存在本机'));
 await page.evaluate(()=>setTestVisibility('hidden'));
 const readsBeforeReturn=libraryReads;
 available=true;
 extraStories=[added];
 const completed=page.waitForResponse(response=>response.ok()&&response.url().endsWith('/background-progress/progress'),{timeout:3500});
 await page.evaluate(()=>setTestVisibility('visible'));
 await completed;
 assert.equal(libraryReads,readsBeforeReturn+1);
 assert.deepEqual(received,[0,1,1]);
 assert.equal(await page.locator('.story-paragraph.current').getAttribute('data-paragraph'),'1');
 await page.locator('#reader-close').click();
 await page.getByRole('button',{name:added.story.title,exact:true}).waitFor();
});

test('restoring a cached page rechecks the login once and clears private cards after logout',{timeout:20000},async t=>{
 const {base,page,catalog}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'});
 const source=catalog.stories.find(story=>story.id==='fox');
 const item={story:{...source,id:'cached-private',title:'原账号的家庭故事',source:'cloud'},version:1,progress:null,lastReadAt:0,progressVersion:0};
 let session={authenticated:true,account:{username:'cachedPageParent'}};
 let sessionReads=0;
 await page.route('**/api/session',route=>{sessionReads++;return route.fulfill({json:session});});
 await page.route('**/api/library',route=>route.fulfill({json:{items:[item]}}));
 await page.goto(base+'/#library');
 const card=page.getByRole('button',{name:item.story.title,exact:true});
 await card.waitFor();
 const before=sessionReads;
 await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
 session={authenticated:false};
 await page.evaluate(()=>{
  dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  document.dispatchEvent(new Event('visibilitychange'));
  dispatchEvent(new Event('focus'));
 });
 await card.waitFor({state:'detached',timeout:3500});
 await page.getByText('登录后可在不同设备继续阅读你保存的故事。',{exact:true}).waitFor();
 assert.equal(await page.locator('#account-button').textContent(),'注册 / 登录');
 assert.equal(sessionReads,before+1);
});

test('an interrupted recorder saves available audio when the stop event is missing',async t=>{
 const {base,page}=await fixture(t);
 await page.addInitScript(()=>{
  const start=MediaRecorder.prototype.start;
  MediaRecorder.prototype.start=function(...args){
   window.testRecorder=this;
   this.addEventListener('dataavailable',event=>{if(event.data.size)window.hasRecorderData=true;});
   return start.apply(this,args);
  };
 });
 await page.goto(base);
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-read="fox"]').click();
 const record=page.locator('#follow-button');
 await beginFollow(page,'record');
 await page.waitForFunction(()=>window.hasRecorderData===true);
 await page.evaluate(()=>{
  window.testRecorder.onstop=null;
  window.testRecorder.dispatchEvent(new Event('error'));
 });
 await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('可用片段已保存'));
 assert.equal(await record.isEnabled(),true);
 assert.equal(await record.getAttribute('aria-label'),'结束跟读');
 assert.equal(await page.evaluate(async()=>{
  const {recordingStore}=await import('/storage.js');
  const [saved]=await recordingStore('list');
  return saved.storyId==='fox'&&saved.blob.size>0;
 }),true);
});

test('an installed reader reopens saved stories when the origin fails or stops responding',{timeout:25000},async t=>{
 const {base,page,unavailable,requests}=await fixture(t);
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await detail(page,'fox');
 await page.locator('[data-detail-mode="zh"]').click();
 await page.locator('#detail-dialog [data-download-audio]').click();
 await page.waitForFunction(()=>document.querySelector('[data-download-audio]')?.textContent==='中文已保存到本机');
 const before=Array.from(requests);
 await closeDetail(page);
 const assets=['/','/index.html','/app.js','/data.js','/style.css','/cloud.css'];
 for(const [status,surface] of [[502,'/?entry=mobile'],[0,'/index.html?entry=desktop']]){
  for(const path of assets)unavailable.set(path,status);
  unavailable.set('/api/session',503);
  unavailable.set('/api/catalog',503);
  const response=await page.goto(base+surface+'#library',{waitUntil:'domcontentloaded',timeout:7000});
  assert.equal(response.status(),200);
  await page.locator('[data-library="downloads"]').click();
  await page.waitForFunction(()=>document.querySelector('[data-offline-story="fox"]')?.textContent==='中文可离线听');
  await detail(page,'fox');
  await page.locator('#detail-dialog [data-listen-pack]').click();
  await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('中文朗读中'));
  await page.locator('#reader-close').click();
  await page.locator('#reader').waitFor({state:'hidden'});
 }
 assert.deepEqual(requests,before);
 assert.equal(await page.evaluate(async()=>(await fetch('/api/session',{cache:'no-store'})).status),503);
 assert.deepEqual(errors,[]);
});

test('returning from a narrow reader keeps the chosen paragraph',{timeout:20000},async t=>{
 const {base,page}=await fixture(t,{viewport:{width:320,height:660},isMobile:true,hasTouch:true});
 await page.goto(base);
 for(const [index,exit] of [[1,'button'],[2,'history']]){
  await detail(page,'fox');
  await page.locator('#detail-dialog [data-read="fox"]').click();
  await page.locator('#next-paragraph').click();
  assert.equal(await page.locator('.story-paragraph.current').getAttribute('data-paragraph'),String(index));
  if(exit==='button'){
   const exitButton=await page.locator('#reader-close').boundingBox();
   await page.touchscreen.tap(exitButton.x+exitButton.width/2,exitButton.y+exitButton.height/2);
  }else await page.goBack();
  await page.locator('#reader').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('story-island-prefs')).progress.fox),index);
 }
});

test('an unavailable sound effect leaves narration running without an uncaught audio error',{timeout:20000},async t=>{
 const {base,page}=await fixture(t);
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base);
 await page.evaluate(async()=>{
  const {Soundscape}=await import('/audio.js');
  const play=Soundscape.prototype.play;
  window.failedCue=false;
  Soundscape.prototype.play=function(...args){
   if(!window.failedCue){
    window.failedCue=true;
    return Promise.reject(new DOMException('Context is stopped','InvalidStateError'));
   }
   return play.apply(this,args);
  };
 });
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-listen-pack]').click();
 await page.waitForFunction(()=>window.failedCue&&document.querySelector('#voice-status')?.textContent.includes('中文朗读中'));
 await page.locator('#listen-button').click();
 await page.locator('[data-cue="0"]').click();
 await page.locator('[data-cue="0"].played').waitFor();
 assert.deepEqual(errors,[]);
});

test('mobile story cues play without a recording output and use the playback audio session',async t=>{
 const {base,page}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'audioSession',{value:{type:'auto'}});
  let recordingOutputs=0;
  AudioContext.prototype.createMediaStreamDestination=function(){
   recordingOutputs++;
   throw new DOMException('Recording output is unavailable','NotSupportedError');
  };
  const start=AudioScheduledSourceNode.prototype.start;
  window.readerAudio=()=>({recordingOutputs,session:navigator.audioSession.type});
  window.audibleCues=0;
  AudioScheduledSourceNode.prototype.start=function(...args){
   if(this instanceof OscillatorNode&&this.context instanceof AudioContext&&this.context.state==='running'&&navigator.audioSession.type==='playback'){
    window.audibleCues++;
   }
   return start.apply(this,args);
  };
 });
 await page.goto(base);
 await detail(page,'fox');
 await page.locator('#detail-dialog [data-read="fox"]').click();
 await page.locator('#reader-more').click();
 await page.locator('#reader-music').click();
 await page.locator('#reader-more').click();
 await page.locator('[data-cue="0"]').tap();
 await page.waitForFunction(()=>window.audibleCues>0);
 const count=await page.evaluate(()=>window.audibleCues);
 await page.locator('#listen-button').tap();
 await page.waitForFunction(previous=>window.audibleCues>previous,count);
 assert.deepEqual(await page.evaluate(()=>window.readerAudio()),{recordingOutputs:0,session:'playback'});
 await page.locator('#reader-close').click();
 await page.locator('#reader').waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>navigator.audioSession.type),'auto');
 assert.deepEqual(errors,[]);
});

test('the AI editor retains bilingual changes when saves fail and the tab reloads',{timeout:25000},async t=>{
 const {base,page,catalog}=await fixture(t,{viewport:{width:320,height:660},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const story=catalog.stories.find(item=>item.id==='fox');
 await page.route('**/api/session',route=>route.fulfill({json:{authenticated:true,aiEnabled:true,account:{username:'draftParent'}}}));
 const ideas=[];
 await page.route('**/api/stories/generate',route=>{
  ideas.push(route.request().postDataJSON().inspiration);
  return route.fulfill({json:{story}});
 });
 let release,requested;
 const response=new Promise(resolve=>{release=resolve;});
 const received=new Promise(resolve=>{requested=resolve;});
 t.after(release);
 await page.route('**/api/library',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{items:[]}});
  requested(route.request().postDataJSON());
  await response;
  await route.fulfill({status:503,json:{error:{message:'模拟保存失败'}}});
 });
 await page.goto(base+'/#create/ai');
 const inspiration=page.locator('#family-generate [name="inspiration"]');
 await inspiration.fill('下雨天的小邮局');
 await page.getByRole('button',{name:'生成故事',exact:true}).click();
 const title=page.locator('#family-story-editor [name="zh-title"]');
 const english=page.locator('#family-story-editor [name="en-text-0"]');
 await title.fill('家里一起改过的标题');
 await english.fill('The little post office opened on a rainy morning.');
 await page.getByRole('button',{name:'保存到家庭书架'}).click();
 const submitted=await received;
 assert.deepEqual(ideas,['下雨天的小邮局']);
 assert.equal(submitted.story.title,'家里一起改过的标题');
 assert.equal(submitted.story.en.paragraphs[0].text,'The little post office opened on a rainy morning.');
 assert.equal(await title.isDisabled(),true);
 assert.equal(await english.isDisabled(),true);
 await page.getByRole('button',{name:'发现故事',exact:true}).click();
 await page.goBack();
 await title.waitFor();
 assert.equal(await title.isDisabled(),true);
 release();
 await page.getByText('模拟保存失败',{exact:true}).waitFor();
 assert.equal(await title.isEditable(),true);
 await page.reload();
 await title.waitFor();
 assert.equal(await title.inputValue(),submitted.story.title);
 assert.equal(await english.inputValue(),submitted.story.en.paragraphs[0].text);
 assert.equal(await inspiration.inputValue(),'下雨天的小邮局');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
});

test('a conflicting cloud edit survives reload and can explicitly be saved as a new story',{timeout:25000},async t=>{
 const {base,page,catalog}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'});
 const story={...catalog.stories.find(item=>item.id==='fox'),id:'family-story',source:'cloud'};
 const stored={story,version:2,progress:null,lastReadAt:0,progressVersion:0};
 await page.route('**/api/session',route=>route.fulfill({json:{authenticated:true,aiEnabled:true,account:{username:'conflictParent'}}}));
 const saved=[];
 await page.route('**/api/library/family-story',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{...stored,version:3}});
  saved.push({method:route.request().method(),data:route.request().postDataJSON()});
  return route.fulfill({status:409,json:{error:{message:'版本冲突'}}});
 });
 await page.route('**/api/library',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{items:[stored]}});
  const data=route.request().postDataJSON();
  saved.push({method:route.request().method(),data});
  return route.fulfill({json:{...stored,story:{...data.story,id:'family-copy'},version:1}});
 });
 await page.goto(base+'/#library');
 await page.locator('[data-cloud-edit="family-story"]').click();
 const title=page.locator('#family-story-editor [name="zh-title"]');
 await title.fill('保留下来的修改');
 await page.getByRole('button',{name:'保存修改'}).click();
 const saveCopy=page.getByRole('button',{name:'另存为新故事'});
 await saveCopy.waitFor();
 assert.match(await page.locator('.cloud-panel .cloud-notice').innerText(),/当前草稿已保留/);
 assert.equal(await title.inputValue(),'保留下来的修改');
 await page.reload();
 await saveCopy.waitFor();
 assert.equal(await title.inputValue(),'保留下来的修改');
 await saveCopy.click();
 await page.locator('#family-story-editor').waitFor({state:'detached'});
 assert.deepEqual(saved.map(item=>item.method),['PUT','POST']);
 assert.equal(saved[0].data.version,2);
 assert.equal(saved[1].data.story.id,undefined);
 assert.equal(saved[1].data.version,undefined);
 await page.reload();
 await page.getByRole('button',{name:'生成故事',exact:true}).waitFor();
 assert.equal(await title.count(),0);
});

test('a late AI response cannot replace a newly active account’s draft',{timeout:25000},async t=>{
 const {base,page,catalog}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'});
 const source=catalog.stories.find(item=>item.id==='fox');
 let username='firstParent',release,requested;
 const response=new Promise(resolve=>{release=resolve;});
 const received=new Promise(resolve=>{requested=resolve;});
 t.after(release);
 await page.addInitScript(()=>{
  const original=window.fetch.bind(window);
  window.fetch=(resource,options)=>{
   if(new URL(resource,location.href).pathname==='/api/stories/generate'){
    window.previousAccountGeneration=options?.signal;
    return original(resource,{...options,signal:undefined});
   }
   return original(resource,options);
  };
 });
 await page.route('**/api/session',route=>route.fulfill({json:{authenticated:true,aiEnabled:true,account:{username}}}));
 await page.route('**/api/library',route=>route.fulfill({json:{items:[]}}));
 await page.route('**/api/stories/generate',async route=>{
  requested();
  await response;
  await route.fulfill({json:{story:{...source,title:'最早账号的迟到故事'}}});
 });
 await page.goto(base+'/#create/ai');
 await page.evaluate(story=>{
  sessionStorage.setItem('story-island-family-draft:secondParent',JSON.stringify({
   form:{theme:'晚安时光',age:5,length:'medium',inspiration:'另一账号的灵感'},
   draft:{...story,title:'另一账号自己的草稿'}
  }));
 },source);
 await page.getByRole('button',{name:'生成故事',exact:true}).click();
 await received;
 assert.equal(await page.locator('#family-generate [name="inspiration"]').isDisabled(),true);
 await page.getByRole('button',{name:'发现故事',exact:true}).click();
 username='secondParent';
 await page.getByRole('button',{name:'创作小屋',exact:true}).click();
 await page.getByRole('button',{name:'AI 写故事',exact:true}).click();
 await page.getByRole('button',{name:'secondParent',exact:true}).waitFor();
 const title=page.locator('#family-story-editor [name="zh-title"]');
 assert.equal(await title.inputValue(),'另一账号自己的草稿');
 assert.equal(await page.evaluate(()=>window.previousAccountGeneration.aborted),true);
 const late=page.waitForResponse(value=>value.url()===base+'/api/stories/generate');
 release();
 await late;
 assert.equal(await title.inputValue(),'另一账号自己的草稿');
 assert.equal(await page.locator('#family-generate [name="inspiration"]').inputValue(),'另一账号的灵感');
});

test('a stalled family shelf leaves the catalog, account and device recording available',{timeout:20000},async t=>{
 const {base,page,catalog,bytes}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 let release;
 const pending=new Promise(resolve=>{release=resolve;});
 t.after(release);
 const fox=catalog.stories.find(story=>story.id==='fox');
 fox.title='服务器更新后的雨天邮局';
 const familyStory={...fox,id:'slow-family-story',title:'慢请求返回的家庭故事',source:'cloud'};
 await page.route('**/api/session',route=>route.fulfill({json:{authenticated:true,aiEnabled:true,account:{username:'slowShelfParent'}}}));
 await page.route('**/api/library',async route=>{
  await pending;
  await route.fulfill({json:{items:[{story:familyStory,version:1,progress:null,lastReadAt:0,progressVersion:0}]}});
 });
 await page.route('**/api/recordings',route=>route.fulfill({json:{items:[]}}));
 await page.goto(base+'/seed');
 await page.evaluate(async audio=>{
  const {recordingStore}=await import('/storage.js');
  await recordingStore('put',{id:'slow-shelf-local',storyId:'fox',name:'存在手机里的录音',created:Date.now(),duration:2,
   blob:new Blob([Uint8Array.from(audio)],{type:'audio/wav'})});
 },Array.from(bytes));
 await page.goto(base);
 await page.getByRole('heading',{name:fox.title,exact:true}).first().waitFor({timeout:3500});
 await page.getByRole('button',{name:'slowShelfParent',exact:true}).waitFor({timeout:3500});
 await page.getByRole('button',{name:'我的书架',exact:true}).click();
 await page.getByRole('button',{name:'我们的声音',exact:true}).click();
 await page.getByRole('heading',{name:'存在手机里的录音',exact:true}).waitFor({timeout:3500});
 await page.getByRole('button',{name:'返回书架',exact:true}).click();
 await page.getByText('正在加载…',{exact:true}).waitFor({timeout:3500});
 release();
 await page.getByRole('button',{name:'慢请求返回的家庭故事',exact:true}).waitFor();
});

test('login completes while the cloud shelf is still loading',{timeout:18000},async t=>{
 const {base,page}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'});
 let release;
 const pending=new Promise(resolve=>{release=resolve;});
 t.after(release);
 let session={authenticated:false};
 await page.route('**/api/session',route=>route.fulfill({json:session}));
 await page.route('**/api/account/login',route=>{
  session={authenticated:true,aiEnabled:true,account:{username:'slowLoginParent'}};
  return route.fulfill({json:{account:session.account}});
 });
 await page.route('**/api/library',async route=>{
  await pending;
  await route.fulfill({json:{items:[]}});
 });
 await page.goto(base+'/#library');
 await page.locator('#account-button').click();
 const dialog=page.locator('#account-dialog');
 await dialog.getByLabel('用户名').fill('slowLoginParent');
 await dialog.getByLabel('密码').fill('test-story-password');
 await dialog.getByRole('button',{name:'登录',exact:true}).click();
 await dialog.waitFor({state:'hidden',timeout:3500});
 assert.equal(await page.locator('#account-button').innerText(),'slowLoginParent');
 await page.getByText('正在加载…',{exact:true}).waitFor();
 release();
 await page.getByText('保存的 AI 故事会出现在这里。',{exact:true}).waitFor();
});

test('a stalled session read times out and can be retried from the shelf',{timeout:18000},async t=>{
 const {base,page,unavailable}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'});
 unavailable.set('/api/session',0);
 await page.addInitScript(()=>{
  localStorage.setItem('story-island-account-hint','knownParent');
  const wait=window.setTimeout.bind(window);
  window.setTimeout=(callback,delay,...args)=>wait(callback,delay===12000?700:delay,...args);
 });
 await page.goto(base+'/#library');
 await page.getByText('连接故事服务超时，请稍后重试。',{exact:true}).waitFor();
 assert.equal(await page.locator('#account-button').innerText(),'注册 / 登录');
 unavailable.delete('/api/session');
 await page.getByRole('button',{name:'重试加载',exact:true}).click();
 await page.getByText('登录后可在不同设备继续阅读你保存的故事。',{exact:true}).waitFor();
 assert.equal(await page.getByText('连接故事服务超时，请稍后重试。',{exact:true}).count(),0);
});

test('stopping generation keeps the draft and ignores a late result after a retry',{timeout:25000},async t=>{
 const {base,page,catalog}=await fixture(t,{viewport:{width:320,height:660},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const story=catalog.stories.find(item=>item.id==='fox');
 let release,requested,calls=0;
 const pending=new Promise(resolve=>{release=resolve;});
 const received=new Promise(resolve=>{requested=resolve;});
 t.after(release);
 await page.addInitScript(()=>{
  const fetchFromBrowser=window.fetch.bind(window);
  let calls=0;
  window.fetch=(resource,options)=>{
   if(new URL(resource,location.href).pathname==='/api/stories/generate'&&++calls===2){
    window.stoppedGeneration=options.signal;
    return fetchFromBrowser(resource,{...options,signal:undefined}).then(response=>{
     const read=response.json.bind(response);
     response.json=async(...args)=>{
      try{return await read(...args);}
      finally{window.lateGenerationRead=true;}
     };
     return response;
    });
   }
   return fetchFromBrowser(resource,options);
  };
 });
 await page.route('**/api/session',route=>route.fulfill({json:{authenticated:true,aiEnabled:true,account:{username:'stopAiParent'}}}));
 await page.route('**/api/library',route=>route.fulfill({json:{items:[]}}));
 await page.route('**/api/stories/generate',async route=>{
  const attempt=++calls;
  if(attempt===2){
   requested();
   await pending;
  }
  const title=attempt===2?'已经停止的旧结果':attempt===3?'重新生成的故事':story.title;
  await route.fulfill({json:{story:{...story,title}}});
 });
 page.on('dialog',dialog=>dialog.accept());
 await page.goto(base+'/#create/ai');
 const generate=page.getByRole('button',{name:'生成故事',exact:true});
 const title=page.locator('#family-story-editor [name="zh-title"]');
 const english=page.locator('#family-story-editor [name="en-text-0"]');
 const idea=page.locator('#family-generate [name="inspiration"]');
 await generate.click();
 await title.fill('原本自己改过的草稿');
 await english.fill('The family kept editing the story together.');
 await idea.fill('夜里送信的小狐狸');
 await generate.click();
 await received;
 assert.equal(await title.isDisabled(),true);
 await page.getByRole('button',{name:'停止等待',exact:true}).click();
 await page.getByText('已停止等待，草稿已保留。',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.stoppedGeneration.aborted),true);
 assert.equal(await title.inputValue(),'原本自己改过的草稿');
 assert.equal(await english.inputValue(),'The family kept editing the story together.');
 assert.equal(await idea.inputValue(),'夜里送信的小狐狸');
 assert.equal(await title.isEditable(),true);
 await idea.fill('改成一只早起的小狐狸');
 await generate.click();
 await page.waitForFunction(()=>document.querySelector('#family-story-editor [name="zh-title"]')?.value==='重新生成的故事');
 release();
 await page.waitForFunction(()=>window.lateGenerationRead===true);
 assert.equal(await title.inputValue(),'重新生成的故事');
 await page.reload();
 await title.waitFor();
 assert.equal(await title.inputValue(),'重新生成的故事');
 assert.equal(calls,3);
});

test('logging out stops a pending generation and completes without waiting for it',{timeout:20000},async t=>{
 const {base,page,catalog}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'});
 const story=catalog.stories.find(item=>item.id==='fox');
 let session={authenticated:true,aiEnabled:true,account:{username:'leavingAiParent'}},release,requested;
 const pending=new Promise(resolve=>{release=resolve;});
 const received=new Promise(resolve=>{requested=resolve;});
 t.after(release);
 await page.addInitScript(()=>{
  const original=window.fetch.bind(window);
  window.fetch=(resource,options)=>{
   if(new URL(resource,location.href).pathname==='/api/stories/generate')window.leavingGeneration=options?.signal;
   return original(resource,options);
  };
 });
 await page.route('**/api/session',route=>route.fulfill({json:session}));
 await page.route('**/api/library',route=>route.fulfill({json:{items:[]}}));
 await page.route('**/api/account/logout',route=>{
  session={authenticated:false};
  return route.fulfill({json:{ok:true}});
 });
 await page.route('**/api/stories/generate',async route=>{
  requested();
  await pending;
  await route.fulfill({json:{story}}).catch(()=>{});
 });
 await page.goto(base+'/#create/ai');
 await page.getByRole('button',{name:'生成故事',exact:true}).click();
 await received;
 await page.locator('#account-button').click();
 const dialog=page.locator('#account-dialog');
 await dialog.getByRole('button',{name:'退出小声岛账号',exact:true}).click();
 await dialog.waitFor({state:'hidden',timeout:4500});
 assert.equal(await page.locator('#account-button').innerText(),'注册 / 登录');
 assert.equal(await page.evaluate(()=>window.leavingGeneration.aborted),true);
 assert.equal(await page.locator('#family-story-editor').count(),0);
 release();
});

test('a story deleted on another device leaves the shelf and its unsaved draft can be copied',{timeout:24000},async t=>{
 const {base,page,catalog}=await fixture(t,{viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const story={...catalog.stories.find(item=>item.id==='fox'),id:'deleted-remotely',title:'另一台设备删除的故事',source:'cloud'};
 const item={story,version:1,progress:null,lastReadAt:0,progressVersion:0};
 let items=[item];
 const writes=[];
 await page.route('**/api/session',route=>route.fulfill({json:{authenticated:true,aiEnabled:true,account:{username:'sharedShelf'}}}));
 await page.route('**/api/library',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{items}});
  const data=route.request().postDataJSON();
  writes.push(data);
  const created={...item,story:{...data.story,id:'restored-copy'}};
  items=[created];
  return route.fulfill({json:created});
 });
 await page.goto(base+'/#library');
 const card=page.locator('[data-cloud-edit="deleted-remotely"]');
 await card.click();
 const title=page.locator('#family-story-editor [name="zh-title"]');
 const english=page.locator('#family-story-editor [name="en-text-0"]');
 await title.fill('保留的中文修改');
 await english.fill('Keep this English paragraph as part of the draft.');
 items=[];
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 const saveCopy=page.getByRole('button',{name:'另存为新故事',exact:true});
 await saveCopy.waitFor();
 assert.match(await page.locator('.cloud-panel .cloud-notice').innerText(),/云端原故事已删除，当前草稿已保留/);
 assert.equal(await title.inputValue(),'保留的中文修改');
 assert.equal(await english.inputValue(),'Keep this English paragraph as part of the draft.');
 await page.getByRole('button',{name:'我的书架',exact:true}).click();
 await card.waitFor({state:'detached'});
 await page.goBack();
 await saveCopy.waitFor();
 await page.reload();
 await saveCopy.waitFor();
 await saveCopy.click();
 await page.locator('#family-story-editor').waitFor({state:'detached'});
 assert.equal(writes.length,1);
 assert.equal(writes[0].story.id,undefined);
 assert.equal(writes[0].story.en.paragraphs[0].text,'Keep this English paragraph as part of the draft.');
});

test('a delayed shelf response preserves a recent save and deletion',{timeout:25000},async t=>{
 const {base,page,catalog}=await fixture(t,{viewport:{width:390,height:844},serviceWorkers:'block'});
 const source=catalog.stories.find(story=>story.id==='fox');
 const item=(id,title,version=1)=>({story:{...source,id,title,source:'cloud'},version,progress:null,lastReadAt:0,progressVersion:0});
 const removed=item('removed-locally','刚刚删除的旧故事');
 const shared=item('other-story','列表中的另一个故事');
 const lateShared=item('other-story','已处理的其他云端更新',2);
 let sharedItems=[removed,shared],hold=false,release,requested;
 const pending=new Promise(resolve=>{release=resolve;});
 const received=new Promise(resolve=>{requested=resolve;});
 t.after(release);
 await page.route('**/api/session',route=>route.fulfill({json:{authenticated:true,aiEnabled:true,account:{username:'slowSnapshotParent'}}}));
 await page.route('**/api/stories/generate',route=>route.fulfill({json:{story:{...source,title:'用来保存的新故事'}}}));
 await page.route('**/api/library',async route=>{
  if(route.request().method()==='GET'){
   if(hold){
    hold=false;
    requested();
    await pending;
    return route.fulfill({json:{items:[removed,lateShared]}});
   }
   return route.fulfill({json:{items:sharedItems}});
  }
  const body=route.request().postDataJSON();
  const created={...item('saved-recently',body.story.title),story:{...body.story,id:'saved-recently',source:'cloud'}};
  sharedItems.push(created);
  return route.fulfill({json:created});
 });
 await page.route('**/api/library/removed-locally',route=>{
  assert.equal(route.request().method(),'DELETE');
  sharedItems=sharedItems.filter(entry=>entry.story.id!=='removed-locally');
  return route.fulfill({json:{ok:true}});
 });
 await page.goto(base+'/#library');
 await page.locator('[data-cloud-delete="removed-locally"]').waitFor();
 await page.getByRole('button',{name:'写一个新故事',exact:true}).click();
 await page.getByRole('button',{name:'生成故事',exact:true}).click();
 await page.getByRole('button',{name:'保存到家庭书架',exact:true}).waitFor();
 hold=true;
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await received;
 await page.getByRole('button',{name:'保存到家庭书架',exact:true}).click();
 await page.locator('#family-story-editor').waitFor({state:'detached'});
 await page.getByRole('button',{name:'我的书架',exact:true}).click();
 await page.locator('[data-cloud-edit="saved-recently"]').waitFor();
 page.once('dialog',dialog=>dialog.accept());
 const deleteButton=page.locator('[data-cloud-delete="removed-locally"]');
 await deleteButton.click();
 await deleteButton.waitFor({state:'detached'});
 release();
 await page.getByRole('button',{name:lateShared.story.title,exact:true}).waitFor();
 assert.equal(await deleteButton.count(),0);
 assert.equal(await page.locator('[data-cloud-edit="saved-recently"]').count(),1);
});

test('a slow full-track lookup keeps the first play request active in the background',async t=>{
 const {fox}=JSON.parse(await readFile(resolve(dist,'audio/continuous/manifest.json'),'utf8'));
 const {base,page,requests}=await fixture(t,{serviceWorkers:'block'},new Map([
  ['/audio/continuous/manifest.json',async(_request,response)=>{
   await new Promise(resolve=>setTimeout(resolve,1500));
   response.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({fox}));
  }],
 ]));
 await observeBackgroundNarration(page);
 await page.goto(base);
 await detail(page,'fox');
 await page.locator('[data-listen-pack="fox"]').click();
 await page.locator('#listen-button.is-active').waitFor();
 await page.evaluate(()=>setNarrationBackground(true));
 await page.waitForFunction(file=>window.testNarration?.src.endsWith(file)&&testNarration.currentTime>0.25,fox.modes.zh.file);
 assert.deepEqual(requests,[]);

 // Simulate the platform interrupting audio while the page is hidden.
 const interruptedAt=await page.evaluate(()=>{
  testNarration.pause();
  return testNarration.currentTime;
 });
 assert.equal(await page.locator('#listen-button').getAttribute('aria-label'),'暂停旁白');
 await page.evaluate(()=>setNarrationBackground(false));
 await page.waitForFunction(time=>testNarration.currentTime>time+0.25,interruptedAt);

 await page.locator('#listen-button').click();
 await page.evaluate(()=>{
  setNarrationBackground(true);
  setNarrationBackground(false);
 });
 assert.equal(await page.evaluate(()=>testNarration.paused),true);
 assert.match(await page.locator('#voice-status').innerText(),/旁白已暂停/);
});

test('replaying a finished story triggers its sound effects again',async t=>{
 const {base,page}=await fixture(t);
 await page.addInitScript(()=>{
  const play=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(){
   if(this.src.startsWith('blob:'))this.playbackRate=4;
   return play.call(this);
  };
 });
 await page.goto(base);
 await page.evaluate(async()=>{
  const {Soundscape}=await import('./audio.js');
  const play=Soundscape.prototype.play;
  window.storyCues=[];
  Soundscape.prototype.play=function(cue){window.storyCues.push(cue);return play.call(this,cue);};
 });
 await detail(page,'whale');
 await page.locator('[data-listen-pack="whale"]').click();
 const finished=page.locator('#voice-status').filter({hasText:'故事播完了'});
 await finished.waitFor();
 const cues=['ocean','bubbles','chime','ocean','sparkle'];
 assert.deepEqual(await page.evaluate(()=>window.storyCues),cues);
 await page.getByRole('button',{name:'重听故事'}).click();
 await page.locator('#voice-status').filter({hasText:'朗读中'}).waitFor();
 await finished.waitFor();
 assert.deepEqual(await page.evaluate(()=>window.storyCues),[...cues,...cues]);
});

test('a stale tab saving a favorite preserves another tab’s offline download',async t=>{
 const {base,page,context}=await fixture(t);
 const stale=await context.newPage();
 // A background tab can act before a queued storage event is delivered.
 await stale.addInitScript(()=>window.addEventListener('storage',event=>event.stopImmediatePropagation(),true));
 await stale.goto(base);
 const favorite=stale.locator('.story-card [data-favorite="whale"]');
 await favorite.waitFor();
 await page.goto(base);
 await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
 await detail(page,'fox');
 await page.locator('[data-download-audio="fox"]').click();
 await page.locator('[data-download-audio="fox"]').filter({hasText:'中文已保存到本机'}).waitFor();
 await closeDetail(page);
 await favorite.click();
 assert.deepEqual(await stale.evaluate(()=>{
  const {downloads,favorites}=JSON.parse(localStorage.getItem('story-island-prefs'));
  return {downloads,favorites};
 }),{downloads:['fox'],favorites:['whale']});
 await context.setOffline(true);
 await page.goto(base+'/#library');
 await page.locator('[data-library="downloads"]').click();
 await page.locator('[data-offline-story="fox"]').filter({hasText:'中文可离线听'}).waitFor();
 await detail(page,'fox');
 await page.locator('[data-listen-pack="fox"]').click();
 await page.locator('#voice-status').filter({hasText:'中文朗读中'}).waitFor();
});

test('browser Back closes the activity before the story detail',async t=>{
 const {base,page}=await fixture(t);
 await page.goto(base);
 await detail(page,'whale');
 const storyDialog=page.locator('#detail-dialog[open][data-story="whale"]');
 const activity=page.locator('[data-activity="whale"]');
 const activityDialog=page.locator('#info-dialog');
 await activity.click();
 await activityDialog.waitFor();
 await page.goBack();
 await activityDialog.waitFor({state:'hidden'});
 await storyDialog.waitFor();
 assert.equal(await activity.evaluate(button=>document.activeElement===button),true);

 await page.goForward();
 await activityDialog.waitFor();
 await page.reload();
 await activityDialog.waitFor();
 await page.keyboard.press('Escape');
 await activityDialog.waitFor({state:'hidden'});
 await storyDialog.waitFor();

 await activity.click();
 await activityDialog.getByRole('button',{name:'关闭',exact:true}).click();
 await activityDialog.waitFor({state:'hidden'});
 await storyDialog.waitFor();
 await page.goBack();
 await storyDialog.waitFor({state:'hidden'});
});
