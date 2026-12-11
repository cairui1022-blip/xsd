import {StoryNarrator,audioKey,audioTextKey,packEntry,packClips,serviceURL,isVivianNarration,storyAudioTrack,storyWAV} from './tts.js';
import {localizeStory,hasEnglish,categoryEnglish} from './locale.js';
import {stories,categories,cueNames} from './data.js';
import {philosophyStories} from './philosophy-stories.js';
import {illustration} from './art.js';
import {FollowEngine} from './engine.js';
import {Soundscape} from './audio.js';
import {StoryMusic,musicForStory} from './music.js';
import {OfflineSpeech,MODEL_REVISION,deadline} from './speech.js';
import {PREFS_KEY,loadPrefs,savePrefs,recordingStore,protectStorage,storageInfo} from './storage.js';
import {isAppleMobile,recordingMime} from './mobile.js';
import {CreativeWorkspace} from './creative.js';
import {FamilyCloud} from './family-cloud.js';
import {requestJSON} from './cloud-ui.js';
import {normalizeAccountPhone,normalizeAccountEmail} from './account-identity.js';
import {ContinuousPlayer,activateNarrationAudio,continuousTextHash} from './continuous-player.js';

const icons={compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2 6-6 2 2-6Z"/>',books:'<path d="M4 4h4v16H4zM10 4h4v16h-4zM16 5l4-1 4 15-4 1z"/>',mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M6 11v2a6 6 0 0 0 12 0v-2M12 19v3M8 22h8"/>',settings:'<path d="m9 3-1 3-3 1-2 3 2 2-1 3 3 2 2-1 3 2 3-1 1-3 3-1 1-3-2-2 1-3-3-2-3 1Z"/><circle cx="11" cy="11" r="3"/>',search:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4M12 17h.01"/>',heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',play:'<path d="m9 5 11 7-11 7Z"/>',pause:'<path d="M8 5v14M16 5v14"/>',arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',back:'<path d="M19 12H5m5-5-5 5 5 5"/>',chevron:'<path d="m9 5 7 7-7 7"/>',download:'<path d="M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5"/>',check:'<path d="m5 12 4 4L19 6"/>',shield:'<path d="m12 3 8 3v6q-1 7-8 10-7-3-8-10V6Z"/><path d="m8 12 3 3 5-6"/>',headphones:'<path d="M4 14v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="12" width="4" height="8" rx="2"/><rect x="17" y="12" width="4" height="8" rx="2"/>',sparkle:'<path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z"/>',moon:'<path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',print:'<path d="M7 8V3h10v5M7 17H4V9h16v8h-3M7 14h10v8H7Z"/><path d="M17 11h.01"/>',sound:'<path d="m11 4-6 5H2v6h3l6 5ZM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 1v2M12 21v2M1 12h2M21 12h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',share:'<path d="M12 16V2m-5 5 5-5 5 5M5 11H3v11h18V11h-2"/>',leaf:'<path d="M4 19Q-1 3 21 3q0 20-14 15M4 22 17 8"/>',stop:'<rect x="6" y="6" width="12" height="12" rx="2"/>'};
const icon=name=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name]||icons.sparkle}</svg>`;
const $=s=>document.querySelector(s);
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const AI_PAGE='create/ai';
const APP_CACHE='story-island-app-v68';
let readerControlsObserver,manualReadingTimer,lastReaderScrollTop=0,readerClosing=false;
let recordingTimerInterval=null,recordingStartedAt=0,searchDebounceTimer=null,searchComposing=false,lastRenderedPage='';
const prefersReducedMotion=()=>Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const routes=['explore','library','create',AI_PAGE,'bedtime','recordings','settings'];
let prefs=loadPrefs(),page='explore',category='全部故事',age='all',query='',libraryTab='all';
let readSource=null,readingMode='zh',languageSwitchBusy=false,readerNarrationProvider=null;
let preferredReadingMode='zh',narrationNotice='';
let narrationRetry=null;
let narrationAudio,continuousPlayer=null,currentParagraphAudio=null;
let continuousTracks=null,continuousReady,readerTextHashes;
function loadContinuousTracks({refresh=false}={}){
 if(!navigator.onLine)return;
 if(continuousReady)return continuousReady;
 if(continuousTracks&&!refresh)return;
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),4000);
 continuousReady=fetch('./audio/continuous/manifest.json',{cache:'no-cache',signal:abort.signal}).then(async response=>{
  if(!response.ok)return;
  const manifest=await response.json();
  if(manifest&&typeof manifest==='object'&&!Array.isArray(manifest)&&
   Object.values(manifest).every(entry=>entry?.modes&&(entry.textHashes||entry.text)))continuousTracks=manifest;
 }).catch(()=>{}).finally(()=>{clearTimeout(timer);continuousReady=null;});
 return continuousReady;
}
let readerPackPlan=null;
let detailOrigin=null,detailAudioRequest=0,detailExitRequested=false,activityExitRequested=false;
let readerOrigin=null,readerOpenRequest=0,readerCloseTask=null,readerExitRequest=null;
let readStory=null,engine=null,readSession=0,narrating=false,narrationToken=0;
let stream=null,micPromise=null,follow=null;
let recorder=null,recordingPromise=null;
const qwen=new StoryNarrator(),storyNarrator=new StoryNarrator({pack:'story-pack'}); // Used to remove older offline downloads.
let qwenToken='',qwenServiceDraft=prefs.qwenServiceURL||'',qwenStatus='尚未检查 Qwen 语音包或 Mac 服务。',qwenChecking=false,narrationAbort=null;
const narrationJobs=new Map();
const sounds=new Soundscape(),speech=new OfflineSpeech();sounds.setVolume(prefs.volume);
const music=new StoryMusic(sounds);music.setVolumeMultiplier(prefs.musicVolume??0.7);
let readerMusicEnabled=true;
let afterStoryAutoTimer=null;
let detailRecordingUrls=[];
let pageDeparting=false;
let recordingUrls=[],storageStatus='正在检查本机存储…',toastTimer,modelBusy=false,deferredInstall=null;
let refreshRecordingBackups;
const recordingBackupsInProgress=new Set();
const creative=new CreativeWorkspace({getStories:()=>stories,addStory,onSave:queueCreatedNarration,openReader,toast,refresh:()=>{if(page==='create'||page==='bedtime')render();}});
const bundledStories=[...stories];
let home={primaryId:'fox',featuredIds:['whale','seed','paper']};
let catalogRequest=0;
const publicStories=()=>stories.filter(story=>story.source!=='cloud');
function addStory(story){
 const index=stories.findIndex(item=>item.id===story.id);
 if(index<0)stories.push(story);
 else stories[index]=story;
}
function removeStory(id){
 narrationJobs.get(id)?.controller.abort();
 const index=stories.findIndex(story=>story.id===id);
 if(index>=0)stories.splice(index,1);
 const dialog=$('#detail-dialog');
 if(dialog.open&&dialog.dataset.story===id)leaveDetail();
}
const family=new FamilyCloud({
 onItem:addStory,onRemove:removeStory,onSave:queueCreatedNarration,notify:toast,
 onSession:previous=>{updateAccountButton();handleSessionChange(previous);},
 refresh:(surface,editorChanged)=>{
  if(readStory)return;
  if(page==='library'||(page==='explore'&&surface==='library')||(page===AI_PAGE&&(surface!=='library'||editorChanged)))render();
 }
});
async function loadOnlineStories({refreshVoices=false}={}){
 const request=++catalogRequest;
 const catalog=requestJSON('catalog').then(result=>{
  if(request!==catalogRequest)return;
  const local=stories.filter(story=>story.source==='local'||story.source==='cloud');
  const onlineIds=new Set(result.stories.map(story=>story.id));
  const supplemental=philosophyStories.filter(story=>!onlineIds.has(story.id));
  stories.splice(0,stories.length,...result.stories,...supplemental,...local);
  home=result.home;
  if(!readStory&&(page==='explore'||page==='library'))render();
 }).catch(()=>{});
 if(refreshVoices)void catalog.then(refreshOnlineStoryPacks);
 await Promise.all([family.load(),catalog]);
}
function handleSessionChange(previous){
 if(previous===family.progressScope())return;
 for(const job of narrationJobs.values())if(job.story.source==='cloud')job.controller.abort();
 if(readSource?.source==='cloud')void leaveReader({savePosition:false});
 if(page==='recordings')render();
}
async function refreshAccountSession(){
 const previous=family.progressScope();
 if(!await family.refreshSession()||!family.progressScope())return;
 if(previous!==family.progressScope()||!family.loaded||family.libraryError)await family.loadLibrary();
 else await family.retryProgress();
}
let accountBusy=false;
const accountMethodLabels={phone:'手机号',email:'邮箱',username:'用户名'};
function availableAccountMethods(session,mode){
 const methods=[];
 if(session?.phoneAuthAvailable===true||session?.internationalPhoneAuthAvailable===true)methods.push('phone');
 if(session?.emailAuthAvailable===true)methods.push('email');
 return mode==='register'?methods:[...methods,'username'];
}
function updateAccountButton(){
 const session=family.session;
 if(session?.account?.username)localStorage.setItem('story-island-account-hint',session.account.username);
 else if(session?.authenticated===false)localStorage.removeItem('story-island-account-hint');
 const hint=localStorage.getItem('story-island-account-hint');
 $('#account-button').textContent=session?.localGuest?'本机访客':session?.account?.username||(session?.authenticated?'我的账号':!session&&hint&&!family.sessionError?'恢复 '+hint+'…':'注册 / 登录');
 $('#admin-link').hidden=!session?.admin;
 const dialog=$('#account-dialog'),form=$('#account-form'),mode=dialog.dataset.mode;
 if(dialog.open&&!accountBusy&&['register','login'].includes(mode)){
  const methods=availableAccountMethods(session,mode);
  if(dialog.dataset.methods!==methods.join(',')||dialog.dataset.international!==String(session?.internationalPhoneAuthAvailable===true)){
   const previous=form?.dataset.method;
   const keepMethod=previous&&(previous!=='username'||Array.from(form.querySelectorAll('input')).some(input=>input.value));
   const hadFocus=form?.contains(document.activeElement);
   openAccount(mode,keepMethod?previous:undefined);
   if(hadFocus)$('#account-form input')?.focus({preventScroll:true});
  }
 }
}
function openAccount(mode,method){
 const dialog=$('#account-dialog');
 const session=family.session;
 if(session?.localGuest){showInfo('本机访客模式','<p>可在当前浏览器共读、收藏、离线保存和录音。正式账号和云端书架需要连接原有账号服务。</p>');return;}
 const state=mode||(session?.authenticated?'manage':'login');
 const register=state==='register';
 const methods=availableAccountMethods(session,state);
 const accountMethod=methods.includes(method)?method:methods[0];
 const international=session?.internationalPhoneAuthAvailable===true;
 const identifierValue=$('#account-form')?.elements.namedItem(accountMethod)?.value||'';
 dialog.dataset.mode=state;
 dialog.dataset.methods=methods.join(',');
 dialog.dataset.international=String(international);
 $('#account-title').textContent=state==='manage'?'我的账号':register?'注册小声岛':'登录小声岛';
 $('#account-description').textContent=state==='manage'?'管理当前设备的登录状态。':register?'用邮箱或手机号创建账号，保存家人的共读故事。':'登录后，在不同设备继续你们的共读。';
 $('#account-status').textContent='';
 $('#account-status').classList.remove('is-error');
 if(state==='manage'){
  $('#account-content').innerHTML=session?.account?
   `<p class="account-identity">已登录为 <strong>${escape(session.account.username)}</strong></p><button class="secondary" data-account-action="logout">退出小声岛账号</button>`:
   `<p>请使用小声岛账号登录。</p><button class="secondary" data-account-open="login">登录小声岛账号</button>`;
 }else if(!accountMethod){
  $('#account-content').innerHTML=`<p class="account-identity">${session?'邮箱和手机号注册暂不可用。':'暂未连接账号服务，请联网后重试。'}</p><button type="button" class="text-button" data-account-open="login">已有账号？登录</button>`;
 }else{
  const value=`value="${escape(identifierValue)}" required`;
  let identifier;
  if(accountMethod==='phone'){
   const hint=international?'中国大陆手机号可直接输入。其他地区请加区号，例如 +1 415 555 0123。':'中国大陆 11 位手机号，可带 +86。';
   const pattern=international?'':'pattern="(?:\\+86 *)?1[3-9][0-9]{9}"';
   identifier=`<div class="account-field"><label for="account-identifier">手机号</label><input id="account-identifier" name="phone" type="tel" inputmode="tel" autocomplete="${register?(international?'tel':'tel-national'):'username'}" ${pattern} maxlength="${international?40:20}" placeholder="${international?'+86 13800138000':'13800138000'}" aria-describedby="account-phone-hint" ${value}><small id="account-phone-hint">${hint}</small></div>`;
  }else if(accountMethod==='email'){
   identifier=`<div class="account-field"><label for="account-identifier">邮箱</label><input id="account-identifier" name="email" type="email" inputmode="email" autocomplete="${register?'email':'username'}" autocapitalize="none" spellcheck="false" maxlength="254" placeholder="name@example.com" ${value}></div>`;
  }else{
   identifier=`<div class="account-field"><label for="account-identifier">用户名</label><input id="account-identifier" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="4" maxlength="32" pattern="[A-Za-z][A-Za-z0-9_\\x2D]{3,31}" placeholder="输入已有用户名" ${value}></div>`;
  }
  const methodButtons=methods.map(id=>
   `<button type="button" data-account-open="${state}" data-account-method="${id}" aria-pressed="${accountMethod===id}">${accountMethodLabels[id]}</button>`).join('');
  $('#account-content').innerHTML=`<div id="account-methods" class="account-methods" role="group" aria-label="${register?'注册方式':'登录方式'}" ${methods.length>1?'':'hidden'}>${methodButtons}</div><form id="account-form" data-mode="${state}" data-method="${accountMethod}">
   ${identifier}
   <div class="account-field">
    <label for="account-password">密码</label>
    <div class="account-password">
     <input id="account-password" name="password" type="password" autocomplete="${register?'new-password':'current-password'}" minlength="10" maxlength="128" placeholder="${register?'设置密码':'输入密码'}" ${register?'aria-describedby="account-password-hint"':''} required>
     <button type="button" id="account-password-toggle" aria-controls="account-password" aria-pressed="false">显示</button>
    </div>
    ${register?'<small id="account-password-hint">至少 10 个字符</small>':''}
   </div>
   <button type="submit" class="primary account-submit">${register?'注册并登录':'登录'}</button>
  </form><div class="account-links">
   <button type="button" class="text-button" data-account-open="${register?'login':'register'}" data-account-method="${accountMethod}">${register?'已有账号？登录':'没有账号？注册'}</button>
   ${!register&&session?.wechatAvailable?'<a class="text-button wechat-login" href="./api/account/wechat/start">微信登录</a>':''}
  </div>`;
 }
 if(!dialog.open)dialog.showModal();
}
async function changeAccount(operation,data,button){
 if(accountBusy)return;
 if(family.busy==='save'){$('#account-status').textContent='故事保存完成后即可切换账号。';return;}
 family.cancelGeneration();
 accountBusy=true;
 if(button)button.disabled=true;
 const status=$('#account-status');
 status.textContent=operation==='logout'?'正在退出…':operation==='register'?'正在创建账号…':'正在登录…';
 status.classList.remove('is-error');
 try{
  const result=await requestJSON('account/'+operation,{method:'POST',data});
  family.capture();
  family.clearAccount({keepForm:operation!=='logout'&&!family.progressScope()});
  if(page==='recordings')render();
  if(!await family.refreshSession())throw new Error(family.sessionError||'登录会话暂未确认，请稍后重试。');
  const username=family.session?.account?.username;
  if(operation!=='logout'&&(!family.session?.authenticated||!username||username!==result.account?.username)){
   throw new Error('登录会话未保存。请在浏览器的新标签页打开小声岛后重试。');
  }
  $('#account-dialog').close();
  toast(operation==='logout'?'已退出小声岛账号':'登录成功');
  void family.loadLibrary();
 }catch(error){status.textContent=error.message;status.classList.add('is-error');}
 finally{accountBusy=false;if(button)button.disabled=false;}
}
const modelInstalled=()=>localStorage.getItem('story-island-model-version')===MODEL_REVISION;
function changePrefs(update){
 const latest=loadPrefs();
 update(latest);
 savePrefs(latest);
 prefs=latest;
}
function persist(update){
 try{changePrefs(update);return true;}
 catch{toast('本机存储空间不足，请释放一些空间后重试。');return false;}
}
function updateIcons(root=document){root.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));}
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),3500);}
function applyTheme(){
 document.documentElement.classList.toggle('dark',prefs.dark);
 document.body.classList.toggle('dark',prefs.dark);
 document.documentElement.style.colorScheme=prefs.dark?'dark':'light';
 $('meta[name="theme-color"]').content=prefs.dark?'#181512':'#254c48';
 document.documentElement.style.setProperty('--reading-size',prefs.fontSize+'px');
 const topDark=$('#topbar-dark');
 if(topDark){
  topDark.innerHTML=icon(prefs.dark?'sun':'moon');
  topDark.setAttribute('aria-pressed',String(prefs.dark));
  topDark.setAttribute('aria-label',prefs.dark?'切换回日光纸模式':'切换夜间护眼模式');
  topDark.title=prefs.dark?'切换日光纸模式':'切换暖夜灯护眼模式';
 }
 const readerDark=$('#reader-dark');
 if(readerDark){
  readerDark.innerHTML=icon(prefs.dark?'sun':'moon');
  readerDark.setAttribute('aria-pressed',String(prefs.dark));
  readerDark.setAttribute('aria-label',prefs.dark?'切换日光纸模式':'切换暖夜灯护眼模式');
  readerDark.title=prefs.dark?'日光纸':'暖夜灯';
 }
}
applyTheme();updateIcons();updateAccountButton();

const readingLanguages={zh:'中文',en:'English',dual:'双语对照'};
function storyMode(story){
 const mode=story.source==='cloud'?family.mode(story.id):prefs.storyModes[story.id];
 return ['en','dual'].includes(mode)&&hasEnglish(story)?mode:'zh';
}
function languageOptions(story,mode,surface){
 if(!hasEnglish(story))return story.source==='local'?'<p class="language-hint">中文阅读 · 可在创作小屋补充英文。</p>':'';
 const attribute=surface==='reader'?'data-reading-mode':'data-detail-mode';
 const buttons=Object.entries(readingLanguages).map(([id,label])=>
  `<button type="button" ${attribute}="${id}" aria-pressed="${mode===id}" ${id==='en'?'lang="en"':''}>${label}</button>`
 ).join('');
 return `<div class="${surface}-languages language-options" role="group" aria-label="故事阅读语言">${buttons}</div>`;
}
function sourceNote(story){return story.contentNote?`<aside class="content-note"><strong>${story.language==='en'?'About this story':'内容说明'}</strong><p>${escape(story.contentNote)}</p>${story.sources?.length?`<div>${story.sources.map(ref=>`<a href="${escape(ref.url)}" target="_blank" rel="noopener noreferrer">${escape(ref.title)} ↗</a>`).join(' · ')}</div>`:''}</aside>`:'';}
function heading(kicker,title,description){return `<div class="greeting-row"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1><p class="page-description">${description}</p></div><div class="daily-note">${icon('sun')} 每一个平凡的夜晚，都值得一个好故事</div></div>`;}
function cards(list,{manageOffline=false}={}){return list.length?list.map(s=>{return `<article class="story-card"><button class="story-art" data-detail="${s.id}" aria-label="查看${escape(s.title)}">${illustration(s)}<span class="story-play">${icon('play')}</span></button><button class="fav-button ${prefs.favorites.includes(s.id)?'favorited':''}" data-favorite="${s.id}" aria-label="${prefs.favorites.includes(s.id)?'取消收藏':'收藏'}${escape(s.title)}" aria-pressed="${prefs.favorites.includes(s.id)}">${icon('heart')}</button><h3><button class="story-title" data-detail="${s.id}">${escape(s.title)}</button></h3><p class="story-description">${escape(s.subtitle)}</p>${s.source==='local'?`<span class="edition-badge">${hasEnglish(s)?'中文 / English':'英文待补充'}</span>`:''}<div class="story-meta">${s.age} 岁起 <span class="dot">•</span> ${icon('clock')} ${s.minutes} 分钟 <span class="dot">•</span> ${s.paragraphs.length} 处声音 <span class="dot">•</span> <span class="tag">${escape(s.tags[0])}</span>${prefs.downloads.includes(s.id)?`<span class="story-offline-status" data-offline-story="${s.id}" title="正文可离线阅读">${icon('download')}</span>`:''}${prefs.finished.includes(s.id)?`<span title="已读完">${icon('check')}</span>`:''}</div>
 ${manageOffline?`<div class="offline-story-tools"><span data-offline-size="${escape(s.id)}">正在计算占用…</span><button class="text-button" data-remove-offline="${escape(s.id)}">移除下载</button></div>`:''}</article>`;}).join(''):empty('books','这里还没有故事',query?'换个关键词试试，或清空搜索看看全部故事。':'换个关键词，或者试试其他分类吧。',query?'<button class="secondary" data-clear-search>清空搜索</button>':'');}
function empty(symbol,title,description,action=''){return `<div class="empty">${icon(symbol)}<h3>${title}</h3><p>${description}</p>${action}</div>`;}
function filtered(list,{discovery=true}={}){
 return list.filter(story=>{
  if(discovery&&category!=='全部故事'&&story.category!==category&&!(category==='哲理故事'&&story.tags.includes(category)))return false;
  if(discovery&&age!=='all'&&story.age>Number(age))return false;
  return !query||[story.title,story.subtitle,story.description,story.category,...story.tags,story.en?.title,story.en?.subtitle,story.en?.description,...story.en?.tags||[]].join(' ').toLowerCase().includes(query.toLowerCase());
 });
}
function filterBar(){return `<div class="filters" aria-label="故事筛选"><div class="filter-categories" role="group" aria-label="故事分类">${[categories[0],'哲理故事',...categories.slice(1)].map(c=>`<button class="filter ${category===c?'active':''}" data-category="${c}" aria-pressed="${category===c}">${escape(c)}</button>`).join('')}</div><label class="age-filter">适读年龄 <select id="age-filter" aria-label="按年龄筛选"><option value="all" ${age==='all'?'selected':''}>所有年龄</option><option value="3" ${age==='3'?'selected':''}>3 岁起</option><option value="4" ${age==='4'?'selected':''}>4+</option>${[5,6,7,8].map(n=>`<option value="${n}" ${age===String(n)?'selected':''}>${n}+</option>`).join('')}</select></label></div>`;}
function savedParagraph(story){
 const progress=story.source==='cloud'?family.progress(story.id):prefs.progress[story.id];
 if (!Number.isInteger(progress) || progress<0) return null;
 return Math.min(progress,story.paragraphs.length-1);
}
function readingAction(story){
 if (savedParagraph(story)!==null) return '继续共读';
 return prefs.finished.includes(story.id) ? '从头再读' : '开始共读';
}
function renderLastReading(){
 const remote=family.lastReading();
 const useCloud=remote&&(remote.lastReadAt>(prefs.lastReading?.at||0));
 const id=useCloud?remote.story.id:prefs.lastReading?.id;
 const story=storyForView(id,false);
 if (!story) return '';
 const mode=storyMode(story);
 const language=readingLanguages[mode];
 const paragraph=savedParagraph(story);
 const status=paragraph===null?'已读完':`第 ${paragraph+1} / ${story.paragraphs.length} 段`;
 const resume=paragraph===null?'':`<button class="primary" data-read="${story.id}" data-resume-last>${icon('play')} 继续上次</button>`;
 return `<section class="last-reading" aria-labelledby="last-reading-heading"><div><h2 id="last-reading-heading">上次共读</h2><p class="last-reading-title">${escape(story.title)}</p><p class="last-reading-meta">${language} · ${status}</p></div><div class="last-reading-actions">${resume}<button class="${resume?'secondary':'primary'}" data-read="${story.id}" data-resume-last data-start-over>从头再读</button></div></section>`;
}
function migrateReadingProgress(){
 if (prefs.readingProgressVersion===1) return;
 persist(latest=>{
  if(latest.readingProgressVersion===1)return;
  for(const story of stories){
   if(latest.finished.includes(story.id)&&latest.progress[story.id]===story.paragraphs.length-1)delete latest.progress[story.id];
  }
  latest.readingProgressVersion=1;
 });
}
const quickStoryChoices={
 short:{label:'只有 5 分钟',matches:story=>story.minutes<=5},
 feelings:{label:'想聊聊情绪',matches:story=>story.category==='情绪与成长'}
};
function chooseQuickStory(choice,trigger){
 const list=publicStories().filter(quickStoryChoices[choice].matches);
 const unread=list.filter(story=>!prefs.finished.includes(story.id));
 const candidates=unread.length?unread:list;
 if(candidates.length)showDetail(candidates[Math.floor(Math.random()*candidates.length)].id,undefined,false,trigger);
 else toast('这个主题暂时没有故事。');
}
function renderExplore(){
 const s=stories.find(story=>story.id===home.primaryId);
 const featured=home.featuredIds.map(id=>stories.find(story=>story.id===id)).filter(Boolean);
 const matched=filtered(publicStories());
 const hero=!query&&s?`<section class="hero" aria-label="首页推荐"><div class="hero-copy"><div class="hero-label">${icon('sparkle')} 首页推荐</div><h2>${escape(s.title)}</h2><p>${escape(s.description)}</p><div class="hero-meta"><span>${s.age} 岁起</span><span class="dot">•</span><span>${s.minutes} 分钟</span><span class="dot">•</span><span>${escape(s.category)}</span></div><button class="primary" data-read="${s.id}">${icon('play')} ${readingAction(s)} <span>↗</span></button></div><div class="hero-art">${illustration(s,{hero:true})}</div></section>`:'';
 const picks=!query&&featured.length?`<section class="featured-stories" aria-labelledby="featured-heading"><div class="section-heading"><h2 id="featured-heading">精选故事</h2><span>左右滑动或点选试读</span></div><div class="featured-grid">${featured.map(pick=>{
  return `<button class="featured-card" data-detail="${pick.id}"><span class="featured-art">${illustration(pick)}</span><span><strong>${escape(pick.title)}</strong><small>${escape(pick.category)} · ${pick.minutes} 分钟</small></span></button>`;
 }).join('')}</div></section>`:'';
 const quickPicks=query?'':`<div class="quick-picks" role="group" aria-label="按今晚的需要选故事">${Object.entries(quickStoryChoices).map(([id,choice])=>`<button class="secondary" data-quick-story="${id}">${choice.label} ${icon('arrow')}</button>`).join('')}<button class="secondary" data-page="bedtime">${icon('moon')} 睡前共读</button></div>`;
 const entry=!query?`<div class="creative-entry"><div class="creative-entry-copy"><h2>把今天的小事编成故事</h2><div class="creative-starters" role="group" aria-label="睡前故事灵感"><button type="button" class="starter-chip" data-quick-create="今天掉了第一颗小乳牙，既有点紧张又觉得自己长大了">掉了第一颗乳牙</button><button type="button" class="starter-chip" data-quick-create="在公园的石阶旁遇到一只慢慢爬行的小蜗牛">公园里的小蜗牛</button><button type="button" class="starter-chip" data-quick-create="今晚决定抱着小熊，勇敢地自己闭上眼睛睡觉">勇敢自己睡觉</button></div></div><button class="secondary" data-page="create">进入创作小屋</button></div>`:'';
 const searchSummary=query?`<div class="search-result-bar"><span>找到 <strong>${matched.length}</strong> 个与“${escape(query)}”相关的故事</span><button type="button" class="text-button" data-clear-search>清空搜索</button></div>`:'';
 return heading('A LITTLE STORY, A LITTLE CLOSER','今晚，读一个好故事。','你来读故事，让声音点亮想象。把这一刻，留给彼此。')+(!query?renderLastReading():'')+hero+quickPicks+picks+`<section id="all-stories"><div class="section-heading"><h2>${query?'搜索结果':'所有故事'}</h2><span>${query?`共 ${matched.length} 篇`:'中英双语 · 历史、科学与成长'}</span><button class="text-button" id="random-story">随心选一本 ${icon('arrow')}</button></div>${searchSummary}${filterBar()}<div class="story-grid">${cards(matched)}</div></section>`+entry+`<div class="gentle-banner">${icon('moon')}<div><p>孩子最喜欢的讲故事的人，其实就是你。</p><small>不必完美演绎，愿意陪伴的声音，就足够动听。</small></div><button class="text-button" id="reading-guide">开启第一次共读 ${icon('arrow')}</button></div>`;
}
function renderLibrary(){
 const downloaded=downloadedStories();
 const shelf=publicStories();
 const available=new Set(shelf.map(story=>story.id));
 const all=[...shelf,...downloaded.filter(story=>!available.has(story.id))];
 const list=libraryTab==='downloads'?downloaded:all.filter(story=>{
  if(libraryTab==='favorites')return prefs.favorites.includes(story.id);
  if(libraryTab==='finished')return prefs.finished.includes(story.id);
  return story.source==='local'||prefs.favorites.includes(story.id)||prefs.downloads.includes(story.id)||prefs.progress[story.id]!==undefined||prefs.finished.includes(story.id);
 });
 return heading('YOUR LITTLE LIBRARY','把喜欢的故事，留在身边。','收藏一次喜欢，记录每一段一起读过的时光。')+`<div class="stat-row"><div class="stat"><strong>${prefs.finished.length}</strong>一起读完的故事</div><div class="stat"><strong>${prefs.favorites.length}</strong>珍藏的故事</div><div class="stat"><strong>${prefs.downloads.length}</strong>已下载到本机</div></div><button class="shelf-recordings" data-page="recordings" aria-labelledby="shelf-recordings-title" aria-describedby="shelf-recordings-description"><span><strong id="shelf-recordings-title">我们的声音</strong><small id="shelf-recordings-description">收听和管理共读录音</small></span><span class="shelf-recordings-arrow" aria-hidden="true">→</span></button><div class="filters">${[['all','全部书架'],['favorites','我的收藏'],['downloads','离线故事'],['finished','已经读完']].map(([id,t])=>`<button class="filter ${libraryTab===id?'active':''}" data-library="${id}">${t}</button>`).join('')}</div><div class="story-grid">${list.length?cards(filtered(list,{discovery:false}),{manageOffline:libraryTab==='downloads'}):empty('books','书架，等着你们的第一个故事','去发现故事，点击爱心收藏，或下载后离线阅读。','<button class="primary" data-page="explore">去找一个故事</button>')}</div>`+(libraryTab==='all'?family.renderShelf():'');}
const formatBytes=value=>value>=1024*1024?(value/1024/1024).toFixed(1)+' MB':Math.max(1,Math.round(value/1024))+' KB';
function cloudRecordingAudioURL(path){
 if(typeof path!=='string'||!path.startsWith('/api/recordings/'))return null;
 const address=new URL('.'+path,location.href),root=new URL('./api/recordings/',location.href);
 return address.origin===root.origin&&address.pathname.startsWith(root.pathname)?address.href:null;
}
const recordingBackupKey=(scope,id)=>JSON.stringify([scope,id]);
function updateRecordingBackupButton(button,scope){
 const pending=recordingBackupsInProgress.has(recordingBackupKey(scope,button.dataset.backupRecording));
 button.disabled=pending;
 button.setAttribute('aria-busy',String(pending));
 button.setAttribute('aria-label',pending?'正在备份录音':'备份录音到云端');
 if(!button.hidden){
  const location=button.closest('[data-local-recording]').querySelector('[data-recording-location]');
  const label=pending?'正在备份…':'保存在本机';
  if(location.textContent!==label)location.textContent=label;
 }
}
async function renderRecordings(){
 const list=$('#recording-list');
 if(!list)return;
 const revision=family.accountRevision,scope=family.progressScope();
 const active=()=>list.isConnected&&revision===family.accountRevision&&scope===family.progressScope();
 list.innerHTML='<div data-recording-local><p class="page-description">正在打开声音小屋…</p></div><div data-recording-cloud><div data-recording-cloud-status></div><div data-recording-cloud-items></div></div><div data-recording-empty></div>';
 const local=list.querySelector('[data-recording-local]');
 const cloudStatus=list.querySelector('[data-recording-cloud-status]');
 const cloudList=list.querySelector('[data-recording-cloud-items]');
 const emptyState=list.querySelector('[data-recording-empty]');
 let cloudRequest=0,cloudReady=false,localReady=false,items=[],lastCloudMarkup='';

 function updateRecordingCards(){
  const rows=Array.from(local.querySelectorAll('[data-local-recording]'));
  const localIds=new Set(rows.map(row=>row.dataset.localRecording));
  const backed=new Set(items.map(item=>item.id));
  for(const row of rows){
   const saved=backed.has(row.dataset.localRecording);
   const button=row.querySelector('[data-backup-recording]');
   if(button){
    button.hidden=!cloudReady||saved;
    updateRecordingBackupButton(button,scope);
   }
   if(!button||button.hidden){
    const location=row.querySelector('[data-recording-location]');
    const label=saved?'已备份云端':'保存在本机';
    if(location.textContent!==label)location.textContent=label;
   }
  }
  const remote=items.filter(item=>!localIds.has(item.id)).map(record=>{
   const address=cloudRecordingAudioURL(record.url);
   return `<article class="recording-card cloud-recording"><div class="recording-cover">${icon('shield')}</div><div class="recording-info"><h3>${escape(record.name)}</h3><p>${new Date(record.createdAt).toLocaleString('zh-CN')} · ${formatTime(record.duration)} · ${formatBytes(record.size)} · 云端备份</p><audio controls preload="metadata" src="${escape(address??'.'+record.url)}" aria-label="播放${escape(record.name)}"></audio></div><div class="recording-actions">${address?`<button class="secondary" data-restore-cloud-recording="${escape(record.id)}">${icon('download')} 保存到本机</button>`:''}<button class="icon-button" data-delete-cloud-recording="${escape(record.id)}" aria-label="删除云端备份">${icon('trash')}</button></div></article>`;
  }).join('');
  if(remote!==lastCloudMarkup){cloudList.innerHTML=remote;lastCloudMarkup=remote;}
  emptyState.hidden=!(localReady&&!rows.length&&(!scope||cloudReady&&!items.length));
  if(!emptyState.hidden&&!emptyState.firstChild)emptyState.innerHTML=empty('mic','还没有共读录音','打开一本故事，点击「跟读」，再选择「跟读并录音」。','<button class="primary" data-page="explore">选一本故事</button>');
 }
 cloudList.addEventListener('click',event=>{
  const button=event.target.closest('[data-restore-cloud-recording]');
  if(!button||button.disabled||!active())return;
  const record=items.find(item=>item.id===button.dataset.restoreCloudRecording);
  if(record)void restoreCloudRecording(record,button,active);
 });

 refreshRecordingBackups=async({verifyAccount=false}={})=>{
  if(!active()||!scope)return;
  const request=++cloudRequest;
  cloudReady=false;
  if(!navigator.onLine){
   cloudStatus.innerHTML='<p class="page-description">当前离线。联网后会刷新云端备份。</p>';
   updateRecordingCards();
   return;
  }
  cloudStatus.innerHTML='<p class="page-description">正在读取云端备份…</p>';
  updateRecordingCards();
  try{
   if(verifyAccount){
    const sessionReady=await family.refreshSession();
    if(!active()||request!==cloudRequest)return;
    if(!sessionReady)throw new Error(family.sessionError||'没能确认登录状态，请重试。');
   }
   const result=await requestJSON('recordings');
   if(!active()||request!==cloudRequest)return;
   if(!Array.isArray(result.items)||!result.items.every(item=>typeof item?.id==='string'&&typeof item.url==='string'))throw new Error('暂时无法读取云端录音。');
   items=result.items;
   cloudReady=true;
   cloudStatus.replaceChildren();
  }catch(error){
   if(!active()||request!==cloudRequest)return;
   cloudStatus.innerHTML=`<p class="cloud-notice">${escape(error.message)}</p><button class="secondary" data-retry-recording-backups>重试加载云端备份</button>`;
  }
  updateRecordingCards();
 };
 void refreshRecordingBackups();
 let records;
 try{records=await recordingStore('list');}
 catch{
  if(active())local.innerHTML=empty('mic','暂时无法打开录音','请检查浏览器是否允许网站存储数据。');
  return;
 }
 if(!active())return;
 local.innerHTML=records.sort((a,b)=>b.created-a.created).map(record=>{
  const story=stories.find(item=>item.id===record.storyId)||bundledStories[0];
  const url=URL.createObjectURL(record.blob);
  recordingUrls.push(url);
  return `<article class="recording-card" data-local-recording="${escape(record.id)}"><div class="recording-cover">${illustration(story)}</div><div class="recording-info"><h3>${escape(record.name)}</h3><p>${new Date(record.created).toLocaleString('zh-CN')} · ${formatTime(record.duration)} · ${formatBytes(record.blob.size)} · <span data-recording-location>保存在本机</span></p><audio controls preload="metadata" src="${url}" aria-label="播放${escape(record.name)}"></audio></div><div class="recording-actions">${scope?`<button class="icon-button" data-backup-recording="${escape(record.id)}" aria-label="备份录音到云端" hidden>${icon('shield')}</button>`:''}<button class="icon-button" data-share-recording="${escape(record.id)}" aria-label="分享录音">${icon('share')}</button><button class="icon-button" data-export-recording="${escape(record.id)}" aria-label="下载录音">${icon('download')}</button><button class="icon-button" data-delete-recording="${escape(record.id)}" aria-label="删除本机录音">${icon('trash')}</button></div></article>`;
 }).join('');
 localReady=true;
 updateRecordingCards();
}
function qwenSettings(){
 const useMac=prefs.ttsProvider==='qwen-service';
 return `<div class="settings-row qwen-settings"><div><h3>故事旁白</h3><p>「听故事」播放预置旁白。</p><p id="qwen-status" role="status">${escape(qwenStatus)}</p></div><div class="qwen-fields">
 <details ${useMac?'open':''}><summary>高级设置 · Mac 即时合成</summary>
 <label>保存自创故事时生成旁白<select id="tts-provider"><option value="pack" ${useMac?'':'selected'}>关闭</option><option value="qwen-service" ${useMac?'selected':''}>启用 Qwen Mac 服务</option></select></label>
 ${useMac?`<label>Mac 服务地址<input id="qwen-service-url" type="url" placeholder="http://127.0.0.1:8797" value="${escape(qwenServiceDraft)}"></label><label>访问口令<input id="qwen-service-token" type="password" autocomplete="off" value="${escape(qwenToken)}" placeholder="刷新后需重新输入"></label><small>保存故事时，正文会发送到已连接的服务，旁白保存在当前浏览器。口令仅保留在当前页面。</small>`:''}</details>
 <button class="secondary" id="check-qwen" ${qwenChecking?'disabled':''}>${qwenChecking?'正在检查…':useMac?'检查 Mac 服务':'检查预生成 Qwen 旁白'}</button></div></div>`;
}
async function checkQwen(){if(qwenChecking)return;qwenChecking=true;render();try{const result=await qwen.check({provider:prefs.ttsProvider,url:qwenServiceDraft,token:qwenToken});qwenStatus=result.message;}catch(e){qwenStatus=e.message;}finally{qwenChecking=false;if(page==='settings')render();}}
const defaultNarrationProvider=()=>readSource&&!isPublishedStory(readSource)?'qwen-service':'qwen-pack';
const narrationProvider=()=>readerNarrationProvider??defaultNarrationProvider();
const narrationLabels={'qwen-pack':'Qwen 故事旁白','qwen-service':'Qwen 实时朗读'};
const narrationLabel=()=>narrationLabels[narrationProvider()];
function renderSettings(){return heading('MAKE YOURSELF COMFORTABLE','找到最舒服的共读方式。','轻一点的音量，暖一点的光。')+`<section class="settings-panel"><div class="settings-row"><div><h3>暖夜灯夜间共读</h3><p>关灯陪睡时自动降低蓝光与刺眼亮度，阅读器顶栏也可随时一键切换。</p></div><button class="toggle" id="dark-setting" role="switch" aria-label="夜间模式" aria-checked="${prefs.dark}"></button></div><div class="settings-row"><div><h3>阅读字号</h3><p>调节故事正文字号，侧躺或长辈共读也能轻松看清每一行。</p></div><label><span id="font-value">${prefs.fontSize}px</span> <input id="font-setting" type="range" min="18" max="32" step="1" value="${prefs.fontSize}" aria-label="阅读字号"></label></div><div class="settings-row"><div><h3>点击「跟读」时的默认方式</h3><p>记住习惯后，点击跟读可直接开始，不再每次弹窗打断共读节奏。</p></div><select id="follow-mode-setting" aria-label="默认跟读方式"><option value="ask" ${prefs.defaultFollowMode==='ask'?'selected':''}>每次询问是否录音</option><option value="read" ${prefs.defaultFollowMode==='read'?'selected':''}>直接开始仅跟读</option><option value="record" ${prefs.defaultFollowMode==='record'?'selected':''}>直接开始跟读并录音</option></select></div><div class="settings-row"><div><h3>故事音效音量</h3><p>让音效轻轻陪伴，不盖过你的声音。</p></div><label><span id="volume-value">${Math.round(prefs.volume*100)}%</span> <input id="volume-setting" type="range" min="0" max="1" step="0.05" value="${prefs.volume}" aria-label="音效音量"></label></div><div class="settings-row"><div><h3>背景配乐音量</h3><p>可调轻配乐，让父母轻声朗读与孩子轻语始终更清晰。</p></div><label><span id="music-volume-value">${Math.round((prefs.musicVolume??0.7)*100)}%</span> <input id="music-volume-setting" type="range" min="0" max="1" step="0.05" value="${prefs.musicVolume??0.7}" aria-label="背景配乐音量"></label></div><div class="settings-row"><div><h3>离线语音跟读包</h3><p>首次下载约 42 MB（仅需一次）。识别完全在设备本地完成，绝不上传声音。<br>未下载前也可直接边读边手动点按段落音效。</p><div class="model-progress"><span id="model-progress-bar"></span></div><p id="model-status">${speech.lastError?escape(speech.lastError):speech.model?.ready?'离线语音跟读已就绪':modelInstalled()?'离线语音包已下载 · 点击按钮即可启用':'尚未下载离线语音包（约 42 MB）'}</p></div><div class="model-controls"><button class="primary" id="install-model" ${modelBusy?'disabled':''}>${icon('download')} ${speech.model?.ready?'已准备好':modelInstalled()?'准备语音引擎':'下载离线语音包'}</button><button class="secondary" id="import-model" ${modelBusy?'disabled':''}>${icon('download')} 导入本地文件</button><button class="text-button" id="repair-model" ${modelBusy?'disabled':''}>重新下载修复</button><input id="model-file" type="file" accept=".gz,.tar.gz,application/gzip" hidden></div></div><div class="settings-row"><div><h3>离线故事与应用</h3><p>保存故事正文，断网也能阅读和播放配乐。在故事详情用「保存到本机」可同时下载旁白。</p></div><button class="secondary" id="cache-all">${icon('download')} 下载全部正文</button></div><div class="settings-row"><div><h3>把小声岛放到手机桌面</h3><p>使用 Safari 或 Chrome 打开即可共读。<br>添加到主屏幕，下一次轻轻一点就能回来。</p></div><button class="secondary" id="install-app">${icon('download')} 添加到主屏幕</button></div><div class="settings-row"><div><h3>第一次共读小指南</h3><p>查看如何开启语音跟读、手动触发音效与保存家庭录音。</p></div><button class="secondary" id="settings-guide">${icon('help')} 查看共读指南</button></div><div class="settings-row"><div><h3>本机录音存储</h3><p id="storage-status">${escape(storageStatus)}</p><p>可申请持久存储降低浏览器自动清理风险；重要录音仍建议下载或登录后手动云备份。</p></div><button class="secondary" id="protect-storage">${icon('shield')} 保护本机录音</button></div><div class="settings-row"><div><h3>录音云端备份</h3><p>${family.session?.authenticated?'进入「我们的声音」，点击盾牌按钮备份指定录音。云端备份不会自动上传。':'登录后可选择需要备份的录音，不会自动上传孩子声音。'}</p></div>${icon('shield')}</div></section><details class="dev-settings" ${prefs.ttsProvider==='qwen-service'?'open':''}><summary>进阶与开发者选项 · 旁白服务检查</summary><section class="settings-panel">${qwenSettings()}</section></details><button class="text-button" id="about-settings">了解这个版本 ${icon('arrow')}</button>`;}
function syncSearchClear(){
 const clearBtn=$('#search-clear');
 if(clearBtn)clearBtn.hidden=!$('#search')?.value;
}
function render(){
 refreshRecordingBackups=null;
 recordingUrls.forEach(URL.revokeObjectURL);
 recordingUrls=[];
 syncSearchClear();
 const section=page===AI_PAGE?'create':page;
 document.querySelectorAll('.nav-item').forEach(button=>{
  const active=button.dataset.page===(section==='bedtime'?'explore':section==='recordings'?'library':section);
  button.classList.toggle('active',active);
  button.setAttribute('aria-current',active?'page':'false');
 });
 const main=$('#main');
 main.innerHTML=section==='explore'?renderExplore():section==='library'?renderLibrary():
  section==='create'?creative.render(page===AI_PAGE?family.renderCreate():null):
  section==='bedtime'?creative.renderBedtime():
  section==='settings'?renderSettings():heading('THE VOICES WE KEEP','我们的声音','录音默认保存在当前浏览器，登录后可选择备份到云端。')+'<button class="text-button" data-page="library">'+icon('back')+' 返回书架</button><div id="recording-list" aria-live="polite"></div>';
 if(lastRenderedPage&&lastRenderedPage!==page){
  main.classList.remove('page-enter');
  void main.offsetWidth;
  main.classList.add('page-enter');
 }
 lastRenderedPage=page;
 if(page==='recordings')void renderRecordings();
 if(page==='settings')void refreshStorageStatus();
 if(page==='library'){
  updateOfflineStoryBadges();
  if(libraryTab==='downloads')updateOfflineStorySizes();
 }
}
function changePage(next){
 if(page===AI_PAGE&&next!==page)family.capture();
 if((page==='create'||page==='bedtime')&&next!==page)creative.onLeave();
 page=next;
}
function navigate(next,{tab}={}){
 changePage(next);
 query='';
 $('#search').value='';
 syncSearchClear();
 if(location.hash!=='#'+next)location.hash=next;
 render();
 if(tab)$(`[data-creative-mode="${tab}"]`)?.focus({preventScroll:true});
 else window.scrollTo({top:0,behavior:'instant'});
 if(next===AI_PAGE)void refreshAccountSession();
}
function routeFromHash(){
 const route=location.hash.slice(1);
 if(route==='ai'){
  window.history.replaceState(null,'','#'+AI_PAGE);
  return AI_PAGE;
 }
 return routes.includes(route)?route:'explore';
}

function showInfo(title,body,button='知道了'){const d=$('#info-dialog');d.innerHTML=`<button class="icon-button close-dialog" data-close="info-dialog" aria-label="关闭">${icon('close')}</button><div class="info-icon">☾</div><h2>${title}</h2>${body}<button class="primary" data-close="info-dialog">${button}</button>`;if(!d.open)d.showModal();}
function showStoryActivity(source,mode){
 const story=localizeStory(source,mode);
 $('#info-dialog').dataset.storyActivity=story.id;
 showInfo('把故事，带进生活里。',`<p><strong>今日亲子小活动：</strong>${escape(story.discussion)}</p><p>和孩子一起画一张属于这个故事的明信片，在背面写下想送给谁、想说什么。也可以从故事阅读器打印正文，一起读纸上的故事。</p>`);
}
function leaveInfo(){
 if(!history.state?.storyIslandActivity){$('#info-dialog').close();return;}
 if(activityExitRequested)return;
 activityExitRequested=true;
 history.back();
}
function guide(){showInfo('故事，从你的声音开始。',`<ol><li>挑选一本故事，点击「听故事」播放预置旁白，或点击「跟读」一起读。</li><li>选择「仅跟读」或「跟读并录音」。首次准备中文识别模型时，可以先点段落下的音效。</li><li>跟读结束后，录音可在「我的书架 → 我们的声音」播放和下载。</li></ol><p>耳机能减少配乐对识别的干扰。录音默认保存在当前浏览器。</p>`);}
function about(){
 showInfo('关于小声岛','<p>小声岛是独立的中英双语亲子共读应用。可以自己读、听旁白，也可以把朗读和音效录下来。</p><p>选择「保存到本机」可同时保存所选语言的正文和旁白。中文跟读首次需要准备离线语音模型。</p><p>小声岛账号可同步云端书架里的故事进度，并备份你选中的录音。登录后可在创作小屋使用已启用的 AI 写故事服务。</p>');
}
function printStory(source,mode=storyMode(source)){
 const story=localizeStory(source,mode==='en'?'en':'zh');
 const parallel=mode==='dual'&&hasEnglish(source);
 let preview=$('#print-story-preview');
 if(!preview){
  preview=document.createElement('article');
  preview.id='print-story-preview';
  preview.className='reader';
  preview.hidden=true;
  document.body.append(preview);
 }
 preview.lang=story.language==='en'?'en':'zh-CN';
 preview.innerHTML=`<div class="reader-container"><h1>${escape(story.title)}</h1>
 ${parallel?`<p class="parallel-title" lang="en">${escape(source.en.title)}</p>`:''}
 <p class="reader-subtitle">${escape(story.subtitle)}</p>${sourceNote(story)}
 ${story.paragraphs.map((paragraph,index)=>`<section class="story-paragraph"><p>${escape(paragraph.text)}</p>${parallel?`<p class="parallel-text" lang="en">${escape(source.en.paragraphs[index].text)}</p>`:''}</section>`).join('')}
 <div class="reading-end"><p>${escape(story.discussion)}</p>${parallel?`<p class="parallel-text" lang="en">${escape(source.en.discussion)}</p>`:''}</div></div>`;
 window.addEventListener('afterprint',()=>preview.remove(),{once:true});
 window.print();
}
function storyAudioParts(source,mode){
 const languages=mode==='dual'?['zh','en']:[mode==='en'?'en':'zh'];
 return languages.flatMap(language=>localizeStory(source,language).paragraphs.map(({text})=>({language,text})));
}
function generatedNarrationOptions(signal){
 const enabled=prefs.ttsProvider==='qwen-service';
 const options={provider:'qwen-service',url:enabled?qwenServiceDraft:'',token:enabled?qwenToken:'',signal,saveOffline:true};
 let connection;
 return {...options,connect:()=>connection??=qwen.check(options)};
}
function queueCreatedNarration(story){
 const previous=narrationJobs.get(story.id);
 previous?.controller.abort();
 if(prefs.ttsProvider!=='qwen-service'||!qwenServiceDraft||!qwenToken.trim())return;
 const controller=new AbortController(),options=generatedNarrationOptions(controller.signal);
 const job={story,controller,task:null};
 narrationJobs.set(story.id,job);
 job.task=(async()=>{
  try{
   for(const {text,language} of storyAudioParts(story,hasEnglish(story)?'dual':'zh'))await qwen.audio(text,language,options);
   if(!controller.signal.aborted)toast(`《${story.title}》旁白已生成，可在阅读器下载。`);
  }catch(error){
   if(!controller.signal.aborted)toast(`故事已保存。旁白生成中断，可在阅读器重试。${error.message}`);
  }finally{
   if(narrationJobs.get(story.id)===job)narrationJobs.delete(story.id);
  }
 })();
}
async function exportCreatedNarration(button){
 const story=readSource,mode=readingMode,session=readSession;
 button.disabled=true;
 button.textContent='正在准备音频…';
 const controller=new AbortController();
 const options=generatedNarrationOptions(controller.signal);
 try{
  await narrationJobs.get(story.id)?.task;
  const parts=storyAudioParts(story,mode);
  const ordered=mode==='dual'?story.paragraphs.flatMap((_,i)=>[parts[i],parts[i+story.paragraphs.length]]):parts;
  const audio=await storyWAV(ordered,async ({text,language},index)=>{
   if(session!==readSession||readerClosing)controller.abort();
   button.textContent=`正在准备 ${index+1}/${ordered.length}…`;
   return qwen.audio(text,language,options);
  });
  if(session!==readSession||readerClosing)return;
  const link=document.createElement('a'),url=URL.createObjectURL(audio);
  link.href=url;
  link.download=`${story.title.replace(/[<>:"/\\|?*]/g,'-')} · ${audioLanguage(mode)}.wav`;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
 }catch(error){
  if(session===readSession&&!readerClosing)toast(error.message||'旁白导出失败，请重试。');
 }finally{
  button.disabled=false;
  button.textContent='下载旁白音频';
 }
}
const manifestChecks=new Map();
const nextManifestRefresh=new Map();
function checkStoryPack(narrator,refresh=false){
 const pending=manifestChecks.get(narrator);
 if(pending&&(!refresh||pending.refresh))return pending.promise;
 const request={refresh,promise:null};
 const check=()=>narrator.check();
 const result=pending?pending.promise.then(check,check):check();
 request.promise=result.finally(()=>{
  if(manifestChecks.get(narrator)===request)manifestChecks.delete(narrator);
 });
 manifestChecks.set(narrator,request);
 return request.promise;
}
const offlineVoiceKey='story-island-offline-voices';
function savedVoiceClips(){
 try{return JSON.parse(localStorage.getItem(offlineVoiceKey)||'{}')??{};}catch{return {};}
}
const sameClip=(a,b)=>a?.file===b?.file&&a?.sha256===b?.sha256&&a?.size===b?.size;
function rememberVoicePlan(story,plan){
 const provider='qwen-pack',voices=savedVoiceClips();
 const previous=voices[story.id]??{},clips=previous[provider]??{};
 if(plan.every(({key,entry})=>sameClip(clips[key],entry)&&sameClip(clips[key]?.mobile,entry.mobile)))return;
 voices[story.id]={...previous,[provider]:{...clips,...Object.fromEntries(plan.map(part=>[part.key,part.entry]))}};
 localStorage.setItem(offlineVoiceKey,JSON.stringify(voices));
}
function validStoredClip(entry,narrator){
 if(!entry||typeof entry.file!=='string')return null;
 const key=entry.file.split('.')[0];
 const extension=entry.file.endsWith('.mp3')?'mp3':narrator.profile.extension;
 return /^[a-f0-9]{64}$/.test(key)?packEntry({entries:{[key]:entry}},key,extension):null;
}
function prefersSavedVoice(story){
 return !navigator.onLine||story!==stories.find(item=>item.id===story.id);
}
const isPublishedStory=source=>source.source!=='local'&&source.source!=='cloud';
async function storyAudioPlan(source,mode,{refreshOnMissing=true}={}){
 if((mode==='en'||mode==='dual')&&!hasEnglish(source))return null;
 const provider='qwen-pack',narrator=qwen;
 const downloaded=source.source!=='cloud'&&prefs.downloads.includes(source.id);
 const preferSaved=downloaded&&prefersSavedVoice(source);
 const saved=downloaded?savedVoiceClips()[source.id]?.[provider]:null;
 let configurations;
 const cachedConfigurations=()=>configurations??=narrator.cachedConfigurations();
 const parts=await Promise.all(storyAudioParts(source,mode).map(async part=>{
  const key=await audioTextKey(part.text,part.language);
  const pinned=validStoredClip(saved?.[key],narrator);
  let entry=null;
  if(pinned){
   for(const config of await cachedConfigurations()){
    if(isVivianNarration(config,part.language)&&pinned.file.split('.')[0]===await audioKey(config,part.text,part.language)){
     if(await narrator.hasOfflinePack([pinned]))entry=pinned;
     break;
    }
   }
  }
  return {...part,key,entry};
 }));
 const fullySaved=parts.length>0&&parts.every(part=>part.entry);
 if(preferSaved&&fullySaved)return parts;
 if(!narrator.manifest||manifestChecks.has(narrator)){
  try{await checkStoryPack(narrator);}
  catch(error){
   if(fullySaved)return parts;
   if(!downloaded&&!narrator.manifest)throw error;
  }
 }
 const plan=await Promise.all(parts.map(async part=>{
  if(preferSaved&&part.entry)return part;
  const published=narrator.config
   ?packEntry(narrator.manifest,await audioKey(narrator.config,part.text,part.language),narrator.profile.extension)
   :null;
  if(published&&(!preferSaved||await narrator.hasOfflinePack([published])))return {...part,entry:published};
  if(downloaded&&!part.entry){
   for(const config of await cachedConfigurations()){
    if(!isVivianNarration(config,part.language))continue;
    const entry=await narrator.cachedPackEntry(await audioKey(config,part.text,part.language));
    if(entry)return {...part,entry};
   }
  }
  return {...part,entry:published??part.entry};
 }));
 if(plan.length&&plan.every(part=>part.entry))return plan;
 // A cached manifest can cover an earlier story while missing a later publication.
 if(refreshOnMissing&&navigator.onLine&&isPublishedStory(source)&&Date.now()>=(nextManifestRefresh.get(narrator)??0)){
  nextManifestRefresh.set(narrator,Date.now()+10000);
  try{await checkStoryPack(narrator,true);}catch{return null;}
  return storyAudioPlan(source,mode,{refreshOnMissing:false});
 }
 return null;
}
async function hasSavedStoryAudio(story,mode,plan){
 plan??=await storyAudioPlan(story,mode);
 const available=Boolean(plan&&await qwen.hasOfflinePack(plan.map(part=>part.entry)));
 if(available&&story.source!=='cloud'&&prefs.downloads.includes(story.id)&&prefersSavedVoice(story)){
  try{rememberVoicePlan(story,plan);}catch{}
 }
 return available;
}
async function offlineReadingMode(story,preferred){
 if(navigator.onLine||!prefs.downloads.includes(story.id))return preferred;
 const saved=mode=>hasSavedStoryAudio(story,mode).catch(()=>false);
 if(await saved(preferred))return preferred;
 const [chinese,english]=await Promise.all([saved('zh'),saved('en')]);
 return chinese?'zh':english?'en':preferred;
}
function updateOfflineStoryBadges(){
 for(const badge of document.querySelectorAll('#main [data-offline-story]')){
  badge.textContent='正文可离线读';
  const story=storyForView(badge.dataset.offlineStory,true);
  if(!story)continue;
  const saved=mode=>hasSavedStoryAudio(story,mode).catch(()=>false);
  Promise.all([saved('zh'),saved('en')]).then(([chinese,english])=>{
   if(!badge.isConnected)return;
   badge.textContent=chinese&&english?'中英均可离线听':chinese?'中文可离线听':english?'英文可离线听':'正文可离线读';
   badge.title=badge.textContent;
  });
 }
}
const audioDownloads=new Map();
const textDownloads=new Set();
let removingOfflineStory=false;
const offlineDownloadKey=(id,mode)=>id+':'+mode;
const audioLanguage=mode=>mode==='en'?'英文':mode==='dual'?'中英双语':'中文';
function updateAudioDownload(button,id,mode,plan,saved){
 const progress=audioDownloads.get(offlineDownloadKey(id,mode));
 delete button.dataset.retryAudio;
 button.disabled=saved||Boolean(progress);
 const size=plan.reduce((total,{entry})=>total+(entry.mobile??entry).size,0);
 button.textContent=progress?`正在保存 ${progress.done}/${progress.total}`:saved?
  audioLanguage(mode)+'已保存到本机':`保存到本机 · ${audioLanguage(mode)} · ${formatBytes(size)}`;
}
function rememberStoryFocus(element){
 if(!element?.matches('button,a[href],input,select,textarea,[tabindex]'))return null;
 const key=['data-detail','data-quick-story','data-read'].find(name=>element?.hasAttribute(name));
 const selector=element?.id?'#'+CSS.escape(element.id):key?`[${key}="${CSS.escape(element.getAttribute(key))}"]`:null;
 const match=selector?[...document.querySelectorAll(selector)].indexOf(element):-1;
 return {element,selector,match};
}
function restoreStoryFocus(target){
 const replacement=target?.selector?document.querySelectorAll(target.selector)[target.match]:null;
 const element=target?.element?.isConnected?target.element:replacement??$('#main');
 element.focus({preventScroll:true});
}
function captureStoryOrigin(trigger){
 return {focus:rememberStoryFocus(trigger),scrollY:window.scrollY,url:location.href,libraryTab,category,age,query};
}
function saveStoryOrigin(origin){
 const focus=origin.focus;
 return {...origin,focus:focus?.selector?{selector:focus.selector,match:focus.match}:null};
}
function restoreStoryView(origin){
 if(origin?.url!==location.href)return;
 const changed=libraryTab!==origin.libraryTab||category!==origin.category||age!==origin.age||query!==origin.query;
 ({libraryTab,category,age,query}=origin);
 $('#search').value=query;
 syncSearchClear();
 return changed;
}
function returnToStoryOrigin(origin){
 const samePage=origin?.url===location.href;
 if(samePage)window.scrollTo({top:origin.scrollY,behavior:'instant'});
 restoreStoryFocus(samePage?origin.focus:null);
}
// Opening the reader from a detail replaces the overlay entry, so Back returns to the list in one step.
function recordStoryHistory(name,details){
 const {storyIslandDetail,storyIslandReader,...base}=history.state??{};
 const state={...base,[name]:details};
 if(storyIslandDetail||storyIslandReader)history.replaceState(state,'');
 else history.pushState(state,'');
}
function showDetail(id,mode,languageSelected=false,trigger=document.activeElement){
 const source=storyForView(id);
 if(!source)return;
 mode??=storyMode(source);
 const s=localizeStory(source,mode==='en'?'en':'zh');
 const d=$('#detail-dialog');
 const wasOpen=d.open;
 const scroll=d.querySelector('.detail-layout')?.scrollTop??0;
 const focus=wasOpen?rememberStoryFocus(d.contains(document.activeElement)?document.activeElement:null):null;
 if(!wasOpen)detailOrigin=history.state?.storyIslandDetail?.origin??captureStoryOrigin(trigger);
 recordStoryHistory('storyIslandDetail',{id,mode,languageSelected,origin:saveStoryOrigin(detailOrigin)});
 const shared=source.source!=='cloud';
 const category=s.language==='en'?categoryEnglish[s.category]||s.category:s.category;
 d.dataset.story=id;
 d.dataset.mode=mode;
 d.dataset.languageSelected=String(languageSelected);
 d.innerHTML=`<span class="sheet-handle" aria-hidden="true"></span><button class="icon-button close-dialog" id="detail-close" data-close="detail-dialog" aria-label="关闭故事详情">${icon('close')}</button>
 <div class="detail-layout"><div class="detail-art">${illustration(s)}</div><div class="detail-copy">
  <div class="eyebrow">${escape(category)}</div><h2 id="detail-title" lang="${s.language==='en'?'en':'zh-CN'}">${escape(s.title)}</h2>
  ${mode==='dual'?`<div class="detail-parallel-title" lang="en">${escape(source.en.title)}</div>`:''}
  ${languageOptions(source,mode,'detail')}
  <div class="detail-tags">${s.tags.map(t=>`<span>${escape(t)}</span>`).join('')}</div>
  <p lang="${s.language==='en'?'en':'zh-CN'}">${escape(s.description)}</p>
  ${mode==='dual'?`<p class="detail-parallel-description" lang="en">${escape(source.en.description)}</p>`:''}
  ${sourceNote(s)}
  <div class="detail-meta"><span>${s.age} 岁 +</span>·<span>${s.minutes} 分钟共读</span>·<span>${s.paragraphs.length} 处音效</span></div>
  <div id="detail-family-recordings" class="detail-family-recordings" hidden></div>
  <div class="detail-tools"><button data-print-story="${id}">${icon('print')} 打印故事</button><button data-activity="${id}">${icon('leaf')} 亲子活动</button></div>
 </div></div>
 <footer class="detail-footer">
  <div class="detail-actions"><button class="primary" data-read="${id}">${icon('play')} ${readingAction(s)}</button>
   <button class="secondary" data-listen-pack="${id}">${icon('headphones')} 听故事</button>
   ${shared?`<button class="secondary" data-favorite="${id}" aria-label="${prefs.favorites.includes(id)?'取消收藏':'收藏'}${escape(s.title)}">${icon('heart')}</button>`:''}
  </div>${shared?`<div class="detail-downloads">
   <button class="save-to-phone" data-download-audio="${id}" aria-live="polite" disabled>正在检查${audioLanguage(mode)}离线旁白…</button>
   <button class="text-button" data-download="${id}">${icon(prefs.downloads.includes(id)?'check':'download')} ${prefs.downloads.includes(id)?'更新离线正文':'仅保存正文'}</button>
  </div>`:''}
 </footer>`;
 if(!wasOpen){
  d.showModal();
  $('#detail-close').focus({preventScroll:true});
 }else{
  d.querySelector('.detail-layout').scrollTop=scroll;
  if(focus?.selector)restoreStoryFocus(focus);
 }
 if(isPublishedStory(source))void loadContinuousTracks();
 void refreshDetailAudio();
 void refreshDetailRecordings(id);
}
async function refreshDetailRecordings(storyId){
 detailRecordingUrls.forEach(URL.revokeObjectURL);
 detailRecordingUrls=[];
 const box=$('#detail-family-recordings');
 if(!box)return;
 try{
  const list=(await recordingStore('list')).filter(r=>r.storyId===storyId).sort((a,b)=>b.created-a.created);
  if(!box.isConnected||$('#detail-dialog')?.dataset.story!==storyId||!list.length)return;
  const latest=list[0];
  const url=URL.createObjectURL(latest.blob);
  detailRecordingUrls.push(url);
  box.innerHTML=`<div class="detail-family-header">${icon('mic')}<strong>家人的声音版本</strong><span>共 ${list.length} 段录音 · ${formatTime(latest.duration)}</span></div><audio controls preload="metadata" src="${url}" aria-label="播放家人录制的${escape(latest.name)}"></audio>`;
  box.hidden=false;
 }catch{}
}
async function refreshDetailAudio(){
 const d=$('#detail-dialog');
 if(!d.open)return;
 const {story:id,mode}=d.dataset;
 const source=storyForView(id);
 if(!source)return;
 const download=d.querySelector('[data-download-audio]');
 if(!download)return;
 const request=++detailAudioRequest;
 let plan=null,cached=false,failed=false,offlineMode=mode;
 delete download.dataset.retryAudio;
 download.disabled=true;
 download.textContent=`正在检查${audioLanguage(mode)}离线旁白…`;
 try{
  plan=await storyAudioPlan(source,mode);
  if(plan&&(!navigator.onLine||prefs.downloads.includes(id)))cached=await hasSavedStoryAudio(source,mode,plan);
  if(!cached&&!navigator.onLine&&d.dataset.languageSelected!=='true')offlineMode=await offlineReadingMode(source,mode);
 }catch{failed=true;}
 if(request!==detailAudioRequest||!d.open||!download.isConnected)return;
 const listenBtn=d.querySelector('[data-listen-pack]');
 if(listenBtn){
  listenBtn.innerHTML=`${icon('headphones')} 听故事`;
  listenBtn.title=offlineMode===mode?'':`可离线播放${audioLanguage(offlineMode)}旁白`;
 }
 const available=Boolean(plan&&(navigator.onLine||cached));
 if(available){updateAudioDownload(download,id,mode,plan,prefs.downloads.includes(id)&&cached);return;}
 if(navigator.onLine&&failed){
  download.dataset.retryAudio='true';
  download.disabled=false;
  download.textContent='重试检查离线旁白';
  return;
 }
 download.textContent=prefs.downloads.includes(id)?'正文可离线 · 待补齐 Qwen 旁白':`待补齐${audioLanguage(mode)} Qwen 旁白`;
 if(listenBtn&&offlineMode===mode&&!(qwenServiceDraft&&qwenToken.trim())){
  listenBtn.innerHTML=`${icon('headphones')} 待补齐 Qwen 旁白`;
  listenBtn.title='可在共读设置连接 Qwen 服务，或运行脚本生成离线 Qwen 音轨';
 }
}
function detailMode(button){
 const dialog=button.closest('#detail-dialog');
 return dialog?.open?dialog.dataset.mode:undefined;
}
function refreshDetail(id){
 const dialog=$('#detail-dialog');
 if(dialog.open&&dialog.dataset.story===id)showDetail(id,dialog.dataset.mode,dialog.dataset.languageSelected==='true');
}
function toggleFavorite(id){
 if(!persist(latest=>{
  const index=latest.favorites.indexOf(id);
  if(index<0)latest.favorites.push(id);
  else latest.favorites.splice(index,1);
 }))return;
 toast(prefs.favorites.includes(id)?'已把喜欢的故事放进书架':'已取消收藏');
 render();refreshDetail(id);if(readStory)updateReaderFavorite();
}
async function waitForOfflineShell(){
 const workers=navigator.serviceWorker;
 if(!workers||!window.caches)throw new Error('当前浏览器无法保存离线故事，请使用新版浏览器。');
 await new Promise((resolve,reject)=>{
  const check=async()=>{
   try{
    if(workers.controller&&await caches.match(new URL('./index.html',location.href),{cacheName:APP_CACHE})){
     cleanup();
     resolve();
    }
   }catch(error){cleanup();reject(error);}
  };
  const cleanup=()=>{
   clearTimeout(timer);
   workers.removeEventListener('controllerchange',check);
  };
  const timer=setTimeout(()=>{
   cleanup();
   reject(new Error('离线组件还在准备，请联网刷新后重试。'));
  },15000);
  workers.addEventListener('controllerchange',check);
  void check();
 });
}
const offlineCatalogKey='story-island-offline-editions';
function savedEditions(){
 try{return JSON.parse(localStorage.getItem(offlineCatalogKey)||'{}')??{};}catch{return {};}
}
function savedStoryCopy(id,editions=savedEditions()){
 return editions[id]?.id===id?editions[id]:bundledStories.find(story=>story.id===id);
}
function storyForView(id,preferSaved=page==='library'&&libraryTab==='downloads'){
 const current=stories.find(item=>item.id===id);
 if((preferSaved||!navigator.onLine||!current)&&prefs.downloads.includes(id)){
  return savedStoryCopy(id)??current;
 }
 return current;
}
function downloadedStories(){
 const editions=savedEditions();
 return prefs.downloads.map(id=>savedStoryCopy(id,editions)??stories.find(story=>story.id===id&&story.source!=='cloud')).filter(Boolean);
}
async function offlineAudioResources(editions){
 const resources=new Map();
 const saved=savedVoiceClips();
 const include=(narrator,file)=>{
  const name=narrator.profile.cache;
  if(!resources.has(name))resources.set(name,new Set());
  resources.get(name).add(narrator.audioURL(file));
 };
 for(const story of editions){
  if(!story)continue;
  for(const narrator of [qwen,storyNarrator]){
   for(const candidate of Object.values(saved[story.id]?.[narrator.pack]??{})){
    const entry=validStoredClip(candidate,narrator);
    if(entry)for(const clip of packClips(entry))include(narrator,clip.file);
   }
   if(!window.caches||!await caches.has(narrator.profile.cache))continue;
   await narrator.configure().catch(()=>{});
   const configurations=await narrator.cachedConfigurations();
   const parts=storyAudioParts(story,hasEnglish(story)?'dual':'zh');
   for(const config of configurations){
    for(const {language,text} of parts){
     const key=await audioKey(config,text,language);
     for(const file of narrator.packFiles(key))include(narrator,file);
    }
   }
  }
 }
 return resources;
}
function updateOfflineStorySizes(){
 const editions=savedEditions();
 for(const label of document.querySelectorAll('[data-offline-size]')){
  const id=label.dataset.offlineSize,story=stories.find(item=>item.id===id);
  const edition=savedStoryCopy(id,editions)??story;
  offlineAudioResources([...new Set([edition,story])]).then(async resources=>{
   let bytes=new Blob([JSON.stringify(edition)]).size;
   for(const [name,urls] of resources){
    const cache=await caches.open(name);
    for(const url of urls){
     const response=await cache.match(url);
     if(!response)continue;
     const length=Number(response.headers.get('Content-Length'));
     bytes+=Number.isSafeInteger(length)&&length>0?length:(await response.blob()).size;
    }
   }
   if(label.isConnected)label.textContent='约 '+formatBytes(bytes);
  }).catch(()=>{if(label.isConnected)label.textContent='暂无法计算占用';});
 }
}
async function removeOfflineStory(id,button){
 if(removingOfflineStory||audioDownloads.size||textDownloads.size){toast('请等离线资源处理完成后再试。');return;}
 if(!prefs.downloads.includes(id))return;
 if(!window.confirm('移除这本故事下载的正文和旁白？联网后可以重新下载。'))return;
 removingOfflineStory=true;
 button.disabled=true;
 try{
  const editions=savedEditions();
  const story=stories.find(item=>item.id===id);
  const resources=await offlineAudioResources(new Set([savedStoryCopy(id,editions),story]));
  if(resources.size){
   const otherIds=new Set(loadPrefs().downloads.filter(item=>item!==id));
   const retainedEditions=new Set(stories.filter(item=>otherIds.has(item.id)));
   for(const other of otherIds)retainedEditions.add(savedStoryCopy(other,editions));
   const retained=await offlineAudioResources(retainedEditions);
   for(const [name,urls] of resources){
    const cache=await caches.open(name);
    for(const url of urls)if(!retained.get(name)?.has(url))await cache.delete(url);
   }
  }
  changePrefs(latest=>{latest.downloads=latest.downloads.filter(item=>item!==id);});
  const latestEditions=savedEditions();
  if(Object.hasOwn(latestEditions,id)){
   delete latestEditions[id];
   localStorage.setItem(offlineCatalogKey,JSON.stringify(latestEditions));
  }
  const voices=savedVoiceClips();
  if(Object.hasOwn(voices,id)){
   delete voices[id];
   localStorage.setItem(offlineVoiceKey,JSON.stringify(voices));
  }
  toast('已移除这本故事的离线资源。');
 }catch(error){toast('离线资源清理未完成，请重试。');}
 finally{
  removingOfflineStory=false;
  button.disabled=false;
  render();
 }
}
function saveOfflineEdition(story){
 if(story.source==='local')return true;
 if(story.source==='cloud')return false;
 try{
  const cache=savedEditions();
  cache[story.id]=story;
  localStorage.setItem(offlineCatalogKey,JSON.stringify(cache));
  return true;
 }catch{return false;}
}
function restoreOfflineEditions(){
 for(const [id,story] of Object.entries(savedEditions()))if(prefs.downloads.includes(id)&&story?.id===id)addStory(story);
}
function saveStoryText(story){
 if(!saveOfflineEdition(story))throw new Error('未能保存正文，请检查本机存储。');
 try{changePrefs(latest=>{if(!latest.downloads.includes(story.id))latest.downloads.push(story.id);});}
 catch{throw new Error('本机空间不足，无法完成离线保存。');}
}
async function downloadStory(id,button){
 if(removingOfflineStory){toast('正在移除离线资源，请稍后再保存。');return;}
 if(textDownloads.has(id))return;
 const story=storyForView(id,false);
 if(!story)return;
 textDownloads.add(id);
 button.disabled=true;
 try{
  toast('正在保存正文…');
  await waitForOfflineShell();
  saveStoryText(story);
  toast('正文已保存，可离线阅读。');
  render();
  refreshDetail(id);
 }catch(error){toast(error.message);}
 finally{
  textDownloads.delete(id);
  button.disabled=false;
 }
}
async function downloadStoryAudio(id,mode,button){
 if(removingOfflineStory){toast('正在移除离线资源，请稍后再保存。');return;}
 const story=storyForView(id);
 if(!story)return;
 mode??=storyMode(story);
 const key=offlineDownloadKey(id,mode);
 if(audioDownloads.has(key))return;
 const progress={done:0,total:0};
 audioDownloads.set(key,progress);
 button.disabled=true;
 try{
  await waitForOfflineShell();
  saveStoryText(story);
  const plan=await storyAudioPlan(story,mode);
  if(!plan)throw new Error('这本故事还没有所选语言的完整旁白。');
  const provider='qwen-pack',narrator=qwen;
  progress.total=plan.length;
  const updateProgress=()=>{
   const detail=$('#detail-dialog'),active=detail.querySelector('[data-download-audio]');
   if(detail.dataset.story===id&&detail.dataset.mode===mode&&active)updateAudioDownload(active,id,mode,plan,false);
  };
  updateProgress();
  for(const {text,language,entry} of plan){
   await narrator.audio(text,language,{provider,saveOffline:true,packClip:entry});
   progress.done++;
   updateProgress();
  }
  rememberVoicePlan(story,plan);
  persist(latest=>{if(!Object.hasOwn(latest.storyModes,id))latest.storyModes[id]=mode;});
  toast(audioLanguage(mode)+'正文和旁白已保存，可离线播放。');
 }catch(error){toast(error.message);}
 finally{
  button.disabled=false;
  audioDownloads.delete(key);
  if(!readStory)render();
  refreshDetail(id);
 }
}
function formatTime(seconds){return Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');}
function paragraphMarkup(p,i){const highlight=para=>{if(!para?.text)return '<span class="translation-missing">英文待补充：请在创作小屋编辑对应段落。</span>';const at=para.text.indexOf(para.anchor);return at<0?escape(para.text):escape(para.text.slice(0,at))+'<strong>'+escape(para.anchor)+'</strong>'+escape(para.text.slice(at+para.anchor.length));};const parallel=readSource.en?.paragraphs?.[i];return `<section class="story-paragraph" data-paragraph="${i}"><p lang="${readStory.language==='en'?'en':'zh-CN'}">${highlight(p)}</p>${readingMode==='dual'?`<p class="parallel-text" lang="en">${highlight(parallel)}</p>`:''}<div class="paragraph-bottom"><button class="cue-button" data-cue="${i}" aria-label="播放${escape(p.label)}">${icon('sound')} ${escape(p.label)}</button><button class="seek-button" data-seek="${i}">${readingMode==='en'?'Start here':'从这一段开始'}</button></div></section>`;}
function updateReaderFavorite(){const b=$('#reader-favorite');if(b){b.innerHTML=icon('heart');b.setAttribute('aria-pressed',prefs.favorites.includes(readStory.id));b.style.color=prefs.favorites.includes(readStory.id)?'#bc785d':'';}}
function readerToolState(button,glyph,label,name=label){
 button.innerHTML=`${icon(glyph)}<span>${label}</span>`;
 button.setAttribute('aria-label',name);
 button.title=name;
}
function readerVoiceStatus(message=''){
 const status=$('#voice-status');
 if(status&&status.textContent!==message)status.textContent=message;
 const wave=$('#listen-wave');
 if(wave)wave.hidden=!Boolean(follow?.recognizing&&!recordingActive());
 const indicator=$('#voice-indicator');
 if(indicator)indicator.hidden=!message&&afterStoryMode()==='stop'&&!recordingActive();
}
function startRecordingTimer(){
 clearInterval(recordingTimerInterval);
 recordingStartedAt=Date.now();
 const live=$('#rec-live'),timerEl=$('#rec-timer'),indicator=$('#voice-indicator');
 if(live)live.hidden=false;
 if(timerEl)timerEl.textContent='0:00';
 if(indicator)indicator.hidden=false;
 recordingTimerInterval=setInterval(()=>{
  if(!recordingActive()){stopRecordingTimer();return;}
  const el=$('#rec-timer');
  if(el)el.textContent=formatTime((Date.now()-recordingStartedAt)/1000);
 },500);
}
function stopRecordingTimer(){
 clearInterval(recordingTimerInterval);
 recordingTimerInterval=null;
 const live=$('#rec-live');
 if(live)live.hidden=true;
 const indicator=$('#voice-indicator');
 if(indicator&&!$('#voice-status')?.textContent&&afterStoryMode()==='stop')indicator.hidden=true;
}
function setReaderFocusMode(enabled){
 const reader=$('#reader');
 if(!reader||reader.hidden)return;
 if(enabled&&(!$('#reader-options')?.hidden||recordingActive()))return;
 reader.classList.toggle('focus-mode',Boolean(enabled));
}
async function playReaderCue(paragraph,index,manual=false){
 const session=readSession,activeEngine=engine;
 const current=()=>session===readSession&&engine===activeEngine&&!readerClosing;
 updateReaderAudioSession();
 try{
  if(!await sounds.play(paragraph.cue)||!current())return;
  activeEngine.fired.add(index);
  const cueBtn=$(`[data-cue="${index}"]`);
  if(cueBtn){
   cueBtn.classList.add('played','cue-playing');
   setTimeout(()=>cueBtn.classList.remove('cue-playing'),420);
  }
  const anchor=$(`[data-paragraph="${index}"] strong`);
  if(anchor){
   anchor.classList.remove('cue-glow');
   void anchor.offsetWidth;
   anchor.classList.add('cue-glow');
   setTimeout(()=>anchor.classList.remove('cue-glow'),1350);
  }
  if(manual)toast(paragraph.label);
 }catch{
  if(manual&&current())toast('音效暂时无法播放，请重试。');
 }
}
async function updateReaderMusic(){
 const button=$('#reader-music');
 if(!button)return;
 updateReaderAudioSession();
 button.setAttribute('aria-pressed',String(readerMusicEnabled));
 button.textContent=readerMusicEnabled?'背景音乐 · 开':'背景音乐 · 关';
 if(!readerMusicEnabled||!readSource||readerClosing||pageDeparting){
  music.stop();
  return;
 }
 const session=readSession;
 try{await music.play(musicForStory(readSource),Boolean(narrating||follow?.recognizing||recordingActive()));}
 catch(error){
  if(session!==readSession||!readerMusicEnabled||document.hidden)return;
  if(narrating||follow)toast(error.message||'无法播放背景音乐。');
 }
}
const afterStoryLabels={
 stop:'',
 bedtime:'播完自动关配乐',
 next:'播完续播下一篇',
 loop:'单篇轻声循环',
};
const afterStoryToasts={
 stop:'已设为：播完本篇停止',
 bedtime:'已设为：本篇播完后自动关闭配乐',
 next:'已设为：本篇播完后自动续播下一篇',
 loop:'已设为：单篇轻声循环播放',
};
function afterStoryMode(){
 return ['stop','bedtime','next','loop'].includes(prefs.afterStoryMode)?prefs.afterStoryMode:'stop';
}
function clearAfterStoryAuto(){
 clearTimeout(afterStoryAutoTimer);
 afterStoryAutoTimer=null;
 music.setFadeMultiplier(1);
 continuousPlayer?.setVolume(1);
}
function updateAfterStoryUI(){
 const mode=afterStoryMode();
 const select=$('#reader-after-story');
 if(select)select.value=mode;
 const badge=$('#after-story-badge');
 const indicator=$('#voice-indicator');
 if(!badge)return;
 if(mode==='stop'){
  badge.hidden=true;
  badge.textContent='';
  if(indicator&&!$('#voice-status')?.textContent&&!recordingActive())indicator.hidden=true;
  return;
 }
 if(indicator)indicator.hidden=false;
 badge.hidden=false;
 badge.textContent=afterStoryLabels[mode];
}
function setAfterStoryMode(mode){
 const next=['stop','bedtime','next','loop'].includes(mode)?mode:'stop';
 if(!persist(latest=>{latest.afterStoryMode=next;}))return;
 clearAfterStoryAuto();
 updateAfterStoryUI();
 toast(afterStoryToasts[next]);
}
function nextStoryForAutoplay(){
 const base=filtered(stories,{discovery:page==='explore'});
 const list=base.length>1?base:stories;
 const currentIndex=list.findIndex(s=>s.id===readSource?.id);
 const ordered=currentIndex>=0?[...list.slice(currentIndex+1),...list.slice(0,currentIndex)]:list.filter(s=>s.id!==readSource?.id);
 const published=ordered.filter(s=>isPublishedStory(s));
 if(!published.length)return null;
 if(continuousTracks){
  const withAudio=published.find(s=>Boolean(continuousTracks[s.id]?.modes?.[readingMode]||continuousTracks[s.id]?.modes?.zh));
  if(withAudio)return withAudio;
 }
 return published[0];
}
function readerControls(story){
 const created=!isPublishedStory(readSource);
 const rate=prefs.playbackRate??1;
 const musicPct=Math.round((prefs.musicVolume??0.7)*100);
 const afterMode=afterStoryMode();
 return `<div class="focus-progress-rail" aria-hidden="true"><span id="focus-progress"></span></div><div class="reader-controls">
  <div class="controls-inner">
   <div class="reading-progress" aria-hidden="true"><span id="reading-progress"></span></div>
   <div class="voice-indicator" id="voice-indicator" hidden>
    <span id="rec-live" class="rec-live" hidden><span class="rec-wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span id="rec-timer">0:00</span></span>
    <span id="listen-wave" class="listen-wave" aria-hidden="true" hidden><i></i><i></i><i></i><i></i></span>
    <span id="voice-status" role="status"></span>
    <span id="after-story-badge" class="after-story-badge" hidden></span>
   </div>
   <div class="reader-options" id="reader-options" hidden>
    <div class="reader-options-head">
     <span>第 <span id="paragraph-number">1 / ${story.paragraphs.length}</span> 段 · 点击正文可切换专注模式</span>
     ${created?'<button class="secondary" id="reader-narration-export">下载旁白音频</button>':''}
    </div>
    <div class="reader-options-grid">
     <div class="reader-option-card">
      <div class="reader-option-row"><span class="reader-option-card-title">背景配乐</span><span id="reader-music-vol-val" class="reader-option-card-title">${musicPct}%</span></div>
      <button class="secondary" id="reader-music" aria-pressed="true">背景音乐 · 开</button>
      <input id="reader-music-volume" type="range" min="0" max="1" step="0.05" value="${prefs.musicVolume??0.7}" aria-label="背景音乐音量">
     </div>
     <div class="reader-option-card">
      <span class="reader-option-card-title">语速与播完后</span>
      <select id="reader-speed" aria-label="旁白语速"><option value="0.85" ${rate===0.85?'selected':''}>语速 · 0.85x 轻缓</option><option value="1" ${rate===1?'selected':''}>语速 · 1.0x 标准</option><option value="1.15" ${rate===1.15?'selected':''}>语速 · 1.15x 稍快</option></select>
      <select id="reader-after-story" aria-label="本篇播完后"><option value="stop" ${afterMode==='stop'?'selected':''}>播完 · 停止</option><option value="bedtime" ${afterMode==='bedtime'?'selected':''}>播完 · 自动关配乐（晚安）</option><option value="next" ${afterMode==='next'?'selected':''}>播完 · 自动续播下一篇</option><option value="loop" ${afterMode==='loop'?'selected':''}>播完 · 单篇轻声循环</option></select>
     </div>
    </div>
    <small id="voice-transcript"></small>
   </div>
   <div class="reader-toolbar" role="group" aria-label="共读控制">
    <button class="reader-tool reader-step" id="previous-paragraph" aria-label="上一段" title="上一段">${icon('back')}</button>
    <button class="reader-tool reader-listen" id="listen-button" aria-label="听故事 · ${narrationLabel()}" title="${narrationLabel()}">${icon('headphones')}<span>听故事</span></button>
    <button class="reader-tool" id="follow-button" aria-label="开始跟读">${icon('sound')}<span>跟读</span></button>
    <button class="reader-tool" id="reader-more" aria-expanded="false" aria-controls="reader-options">${icon('settings')}<span>更多</span></button>
    <button class="reader-tool reader-step" id="next-paragraph" aria-label="下一段" title="下一段">${icon('arrow')}</button>
   </div>
  </div>
 </div>`;
}
async function openReader(id,mode,{startOver=false,playMusic=true,preferOfflineAudio=true,trigger=document.activeElement,resumeParagraph=null,restoreCloudProgress=false}={}){
 const request=++readerOpenRequest;
 const source=storyForView(id);
 if(!source)return false;
 let saveProgress=!restoreCloudProgress;
 const dialog=$('#detail-dialog');
 const origin=readerOrigin??history.state?.storyIslandReader?.origin??(dialog.open?detailOrigin:null)??captureStoryOrigin(trigger);
 const savedParagraphIndex=Number.isInteger(resumeParagraph)&&resumeParagraph>=0
  ?Math.min(resumeParagraph,source.paragraphs.length-1):null;
 const preferred=hasEnglish(source)?(mode??storyMode(source)):'zh';
 mode=preferOfflineAudio?await offlineReadingMode(source,preferred):preferred;
 const s=localizeStory(source,mode==='en'?'en':'zh');
 if(request!==readerOpenRequest)return false;
 await creative.pauseCalm();
 if(request!==readerOpenRequest)return false;
 await closeReader(false);
 if(request!==readerOpenRequest)return false;
 readerOrigin=origin;
 recordStoryHistory('storyIslandReader',{id,mode:preferred,preferOfflineAudio,origin:saveStoryOrigin(origin)});
 dialog.close();
 readSource=source;readingMode=mode;preferredReadingMode=preferred;readStory=s;narrationNotice='';readerNarrationProvider=null;readSession++;$('#reader').innerHTML=`<header class="reader-header"><button class="reader-back" id="reader-close">${icon('back')} 返回故事</button><span class="reader-header-title">小声岛 · 亲子共读</span><span class="reader-network-status" id="reader-network-status" role="status" ${navigator.onLine?'hidden':''}>离线</span><div class="reader-header-tools"><button class="icon-button" id="reader-dark" aria-label="${prefs.dark?'切换日光纸模式':'切换暖夜灯护眼模式'}" aria-pressed="${prefs.dark}" title="${prefs.dark?'日光纸':'暖夜灯'}">${icon(prefs.dark?'sun':'moon')}</button><button class="icon-button" id="reader-font" aria-label="调整字号" title="调整字号">Aa</button>${source.source==='cloud'?'':`<button class="icon-button" id="reader-favorite" aria-label="收藏当前故事">${icon('heart')}</button>`}<button class="icon-button" id="reader-print" aria-label="打印故事">${icon('print')}</button></div></header><div class="reader-container"><div class="reader-kicker">${escape(mode==='en'?categoryEnglish[s.category]||s.category:s.category)} · ${s.age} 岁 + · ${s.minutes} 分钟</div><h1 lang="${mode==='en'?'en':'zh-CN'}">${escape(s.title)}</h1>${mode==='dual'&&source.en?.title?`<div class="parallel-title" lang="en">${escape(source.en.title)}</div>`:''}${languageOptions(source,mode,'reader')}<div class="reader-subtitle">${escape(s.subtitle)}</div><div class="reading-hint">${icon('headphones')}<span>${mode==='en'?'英文跟读时，可手动点音效，并选择是否录音。':'点「跟读」开始共读，可选择是否录音。中文跟读准备好后会自动播放音效，也可随时轻点段落音效按钮。'}</span></div>${sourceNote(s)}<div class="story-content">${s.paragraphs.map(paragraphMarkup).join('')}</div><div class="reading-end"><span>✧</span><h3>故事读完了，陪伴还在继续。</h3><p>${escape(s.discussion)}</p>${mode==='dual'&&source.en?.discussion?`<p class="parallel-text" lang="en">${escape(source.en.discussion)}</p>`:''}<button class="primary" id="finish-story">${icon('check')} 读完了，聊一聊</button></div></div>${readerControls(s)}`;
 $('#reader').dataset.readerMode=mode;
 $('#reader').classList.remove('focus-mode','reader-enter');
 $('#reader').hidden=false;
 void $('#reader').offsetWidth;
 $('#reader').classList.add('reader-enter');
 document.body.style.overflow='hidden';
 $('.app-body').inert=true;
 $('.sidebar').inert=true;
 engine=new FollowEngine(s.paragraphs,(paragraph,index)=>void playReaderCue(paragraph,index),i=>positionChanged(i,saveProgress),(index,ratio)=>{
  const el=$(`[data-paragraph="${index}"]`);
  if(el)el.style.setProperty('--follow-progress',Math.round(ratio*100)+'%');
 });
 const start=startOver?0:(savedParagraphIndex??savedParagraph(source)??0);
 engine.seek(start);
 saveProgress=true;
 readerControlsObserver?.disconnect();
 const controls=$('.reader-controls');
 function reserveControlsSpace(){
  if(controls.isConnected&&!$('#reader').hidden){
   document.body.style.setProperty('--reader-controls-height',Math.ceil(controls.getBoundingClientRect().height)+'px');
  }
 }
 reserveControlsSpace();
 if(typeof ResizeObserver==='function'){
  readerControlsObserver=new ResizeObserver(reserveControlsSpace);
  readerControlsObserver.observe(controls);
 }
 updateReaderFavorite();
 updateAfterStoryUI();
 refreshReaderAudio();
 if(isPublishedStory(source)){
  const languages=mode==='dual'?['zh','en']:[mode];
  readerTextHashes=Promise.all(languages.map(async language=>[
   language,await continuousTextHash(localizeStory(source,language).paragraphs,language)
  ])).catch(()=>null);
  void loadContinuousTracks();
 }else readerTextHashes=null;
 readerMusicEnabled=playMusic;
 void updateReaderMusic();
 $('#reader').scrollTop=0;
 $('#reader-close').focus({preventScroll:true});
 if(start>0)scrollToReaderParagraph(start,{smooth:false});
 lastReaderScrollTop=$('#reader').scrollTop;
 if(mode!==preferred)toast('已切换到可离线播放的'+audioLanguage(mode)+'旁白。');
 return true;
}
function refreshReaderAudio(){
 if(!readStory||readerClosing)return;
 const source=readSource,mode=readingMode;
 readerPackPlan=storyAudioPlan(source,mode).then(async plan=>
  plan&&(navigator.onLine||await hasSavedStoryAudio(source,mode,plan))?plan:null
 ).catch(()=>null);
}
function positionChanged(i,saveProgress){
 const state=history.state,active=state?.storyIslandReader;
 if(active?.id===readStory.id&&active.paragraph!==i){
  try{history.replaceState({...state,storyIslandReader:{...active,paragraph:i}},'');}catch{}
 }
 document.querySelectorAll('.story-paragraph').forEach((p,n)=>p.classList.toggle('current',n===i));
 $('#paragraph-number').textContent=`${i+1} / ${readStory.paragraphs.length}`;
 $('#reading-progress').style.width=((i+1)/readStory.paragraphs.length*100)+'%';
 $('#previous-paragraph').disabled=i===0;
 $('#next-paragraph').disabled=i===readStory.paragraphs.length-1;
 if(saveProgress){
  if(readSource.source==='cloud')family.syncProgress(readStory.id,i,preferredReadingMode);
  else persist(latest=>{
   latest.progress[readStory.id]=i;
   latest.storyModes[readStory.id]=preferredReadingMode;
   latest.lastReading={id:readStory.id,mode:preferredReadingMode,at:Date.now()};
  });
 }
 if(!document.hidden&&(follow||narrating))scrollToReaderParagraph(i);
}
function scrollToReaderParagraph(index,{smooth=true}={}){
 clearTimeout(manualReadingTimer);
 const behavior=smooth&&!prefersReducedMotion()?'smooth':'instant';
 $(`[data-paragraph="${index}"]`)?.scrollIntoView({behavior,block:'center'});
 lastReaderScrollTop=$('#reader').scrollTop;
}
function saveManualReadingPosition(){
 clearTimeout(manualReadingTimer);
 if(!engine||readerClosing||narrating||follow)return;
 const reader=$('#reader');
 if(reader.scrollTop===lastReaderScrollTop)return;
 lastReaderScrollTop=reader.scrollTop;
 const header=$('.reader-header').getBoundingClientRect();
 const footer=$('.reader-controls').getBoundingClientRect();
 const readingLine=(header.bottom+footer.top)/2;
 const paragraphs=Array.from(reader.querySelectorAll('.story-paragraph'));
 const visible=paragraphs.findIndex(paragraph=>paragraph.getBoundingClientRect().bottom>=readingLine);
 const index=visible===-1?paragraphs.length-1:visible;
 if(index!==engine.current){
  if(narrationRetry)stopNarration();
  engine.seek(index,{replay:true});
 }
}
$('#reader').addEventListener('scroll',()=>{
 if(!engine||readerClosing||narrating||follow)return;
 clearTimeout(manualReadingTimer);
 manualReadingTimer=setTimeout(saveManualReadingPosition,350);
},{passive:true});
function seek(index,replay=false){
 if(!engine)return;
 stopNarration();
 engine.seek(Math.max(0,Math.min(readStory.paragraphs.length-1,index)),{replay});
 scrollToReaderParagraph(engine.current);
}
function recordingActive(){return Boolean(recorder&&recorder.state!=='inactive');}
function updateReaderAudioSession(entering=false){
 const session=navigator.audioSession;
 if(!session)return;
 const recording=follow?.recognizing||follow?.startingRecording||recordingActive();
 const type=recording?'play-and-record':entering||readStory&&!readerClosing&&!pageDeparting?'playback':'auto';
 try{if(session.type!==type)session.type=type;}catch{}
}
function primeReaderAudio(entering=false){
 updateReaderAudioSession(entering);
 void sounds.init().catch(()=>{});
}
function releaseMic(){
 if(!follow?.recognizing&&!follow?.startingRecording&&!recordingActive()){
  stream?.getTracks().forEach(track=>track.stop());
  stream=null;
 }
 updateReaderAudioSession();
}
async function getMic(){
 if(stream?.active)return stream;
 if(!navigator.mediaDevices?.getUserMedia)throw new Error('此浏览器无法使用麦克风，请使用 HTTPS 地址和新版浏览器。');
 if(!micPromise){
  micPromise=navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1},video:false})
   .then(acquired=>{stream=acquired;releaseMic();return acquired;})
   .finally(()=>{micPromise=null;});
 }
 return deadline(micPromise,15000,'等待麦克风权限超时。可先手动点音效。');
}
function friendlyError(e){return e.name==='NotAllowedError'?'麦克风未获允许，请在网站设置中授权。':e.name==='NotFoundError'?'没有找到麦克风。':e.message||'操作未完成，请重试。';}
function toggleFollow(){
 if(follow){stopFollow();return;}
 if(recorder)return;
 if(prefs.defaultFollowMode==='read'||prefs.defaultFollowMode==='record'){
  void beginFollow(prefs.defaultFollowMode==='record',{fromPref:true});
  return;
 }
 const remember=$('#follow-remember');
 if(remember)remember.checked=false;
 $('#follow-description').textContent=readingMode==='en'?'可以边读边点音效。选择录音后才会启用麦克风。':'可先共读并手动点音效。离线语音包就绪后会自动识别触发词。录音默认保存在本机。';
 $('#follow-dialog').showModal();
}
function followStatus(request,message=request.status){
 if(follow!==request)return;
 request.status=message;
 readerVoiceStatus(recordingActive()?'正在录音 · '+message:message);
}
async function beginFollow(record,{fromPref=false}={}){
 const dialog=$('#follow-dialog');
 if((!fromPref&&!dialog.open)||!readStory||readerClosing||follow||recorder)return;
 if(!fromPref&&$('#follow-remember')?.checked){
  persist(latest=>{latest.defaultFollowMode=record?'record':'read';});
 }
 if(dialog.open)dialog.close();
 saveManualReadingPosition();
 stopNarration();
 const request={recognizing:readingMode!=='en',startingRecording:record,status:''};
 follow=request;
 primeReaderAudio();
 const button=$('#follow-button');
 button.classList.add('is-active');
 readerToolState(button,'stop','结束跟读','结束跟读');
 if(record)void startFollowRecording(request);
 void updateReaderMusic();
 if(!request.recognizing){followStatus(request,'英文跟读中，可手动点音效');return;}
 // Start the browser audio context in the consent tap, while model work proceeds independently.
 const audioReady=deadline(speech.primeAudio(),8000,'语音采集启动超时。').then(()=>null,error=>error);
 followStatus(request,'正在检查中文模型，可先共读并手动点音效');
 try{
  await speech.load((_,state)=>followStatus(request,state.message));
  if(follow!==request)return;
  const audioError=await audioReady;
  if(follow!==request)return;
  if(audioError)throw audioError;
  followStatus(request,'正在等待麦克风权限…');
  const mic=await getMic();
  if(follow!==request)return;
  const listening=await deadline(speech.start(mic,text=>{
   if(follow!==request)return;
   $('#voice-transcript').textContent=text;
   engine.feed(text);
  }),8000,'语音识别启动超时。');
  if(follow!==request)return;
  if(!listening)throw new Error('语音识别未启动。');
  followStatus(request,'正在跟随你的声音');
 }catch(error){
  if(follow!==request)return;
  request.recognizing=false;
  speech.stop();
  releaseMic();
  void updateReaderMusic();
  followStatus(request,`${friendlyError(error)} 可继续共读，手动点音效。`);
 }
}
function stopFollow(){
 $('#follow-dialog').close();
 if(!follow)return;
 follow=null;
 speech.stop();
 const button=$('#follow-button');
 button.classList.remove('is-active');
 $('#voice-transcript').textContent='';
 readerVoiceStatus();
 if(recorder)void stopRecording();
 else readerToolState(button,'sound','跟读','开始跟读');
 releaseMic();
 void updateReaderMusic();
}
async function startFollowRecording(request){
 const story=readStory,button=$('#follow-button');
 const current=()=>follow===request;
 let micSource;
 try{
  if(!window.MediaRecorder)throw new Error('当前浏览器不支持录音，请使用新版 Chrome 或 Safari。');
  const [capacity]=await Promise.all([deadline(protectStorage(),8000,'检查录音空间超时。'),deadline(sounds.init(),8000,'录音音频启动超时。')]);
  if(!current())return;
  if(capacity.quota&&capacity.remaining<20*1024*1024)throw new Error('本机可用空间不足 20 MB，请先导出并删除部分录音。');
  const mic=await getMic();
  if(!current())return;
  const destination=sounds.prepareRecording();
  music.connectRecording();
  micSource=sounds.context.createMediaStreamSource(mic);
  micSource.connect(destination);
  const mime=recordingMime();
  const activeRecorder=mime?new MediaRecorder(destination.stream,{mimeType:mime}):new MediaRecorder(destination.stream);
  const chunks=[],startedAt=performance.now();
  let errorTimer,finalized=false,recordingError=false;
  activeRecorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  recordingPromise=new Promise(resolve=>{
   const finalize=async()=>{
    if(finalized)return;
    finalized=true;
    clearTimeout(errorTimer);
    micSource.disconnect();
    releaseMic();
    try{
     if(!chunks.length)throw new Error(recordingError?'录音中断，没有可保存的内容。':'录音为空，没有保存。');
     const duration=(performance.now()-startedAt)/1000,blob=new Blob(chunks,{type:activeRecorder.mimeType});
     await recordingStore('put',{id:crypto.randomUUID(),storyId:story.id,name:story.title+' · 我们的声音',created:Date.now(),duration,blob});
     toast(recordingError?'录音已中断，可用片段已保存到「我们的声音」。':'录音已保存到「我的书架 → 我们的声音」');
    }catch(error){toast('录音保存失败：'+error.message);}
    finally{
     stopRecordingTimer();
     recorder=null;
     recordingPromise=null;
     releaseMic();
     button.disabled=false;
     button.classList.remove('recording');
     if(current()){
      readerToolState(button,'stop','结束跟读','结束跟读');
      followStatus(request);
     }else readerToolState(button,'sound','跟读','开始跟读');
     void updateReaderMusic();
     resolve();
    }
   };
   activeRecorder.onstop=finalize;
   activeRecorder.onerror=()=>{
    if(finalized)return;
    recordingError=true;
    errorTimer||=setTimeout(finalize,800);
    if(!current())showSavingRecording();
    try{if(activeRecorder.state!=='inactive')activeRecorder.stop();}catch{}
    releaseMic();
   };
  });
  try{activeRecorder.start(500);}catch(error){recordingPromise=null;throw error;}
  recorder=activeRecorder;
  setReaderFocusMode(false);
  startRecordingTimer();
  button.classList.add('recording');
  readerToolState(button,'stop','结束并保存','结束跟读并保存录音');
  followStatus(request);
  void updateReaderMusic();
 }catch(error){
  micSource?.disconnect();
  if(current())toast('未开始录音：'+friendlyError(error));
 }finally{
  request.startingRecording=false;
  releaseMic();
 }
}
function showSavingRecording(){
 const button=$('#follow-button');
 button.disabled=true;
 readerToolState(button,'download','保存中','正在保存录音');
}
async function stopRecording(){
 if(!recorder)return;
 showSavingRecording();
 if(recordingActive()){
  try{recorder.stop();}catch{recorder.onerror?.();}
 }
 releaseMic();
 await recordingPromise;
}
function updateIdleNarrationButton(){
 const button=$('#listen-button');
 if(!button)return;
 button.classList.remove('is-active');
 const provider=defaultNarrationProvider();
 const retry=narrationRetry?.provider===provider?narrationRetry:null;
 const label=retry||narrationNotice==='paused'&&narrationProvider()===provider?'继续播放':narrationNotice==='finished'?'重听故事':'听故事';
 const action=retry?`从第 ${retry.i+1} 段继续`:label;
 readerToolState(button,'headphones',label,action+' · '+narrationLabels[provider]);
}
function showNarrationPaused(){
 narrationNotice='paused';
 updateIdleNarrationButton();
 readerVoiceStatus('旁白已暂停，可从当前段继续。');
}
function mediaSessionState(state){
 updateReaderAudioSession();
 if(!navigator.mediaSession)return;
 navigator.mediaSession.playbackState=state;
 if(state==='none'){
  navigator.mediaSession.metadata=null;
  for(const action of ['play','pause']){
   try{navigator.mediaSession.setActionHandler(action,null);}catch{}
  }
 }
}
function pauseNarration(){
 if(!narrating)return;
 if(continuousPlayer){
  continuousPlayer.pause();
  narrating=false;
  mediaSessionState('paused');
  void updateReaderMusic();
 }else{
  const retry=currentParagraphAudio;
  stopNarration();
  narrationRetry=retry;
 }
 showNarrationPaused();
}
function showNarrationRetry(job,message='旁白播放中断。'){
 narrationRetry={i:job.i,language:job.language,provider:job.provider??narrationProvider()};
 narrationNotice='retry';
 updateIdleNarrationButton();
 readerVoiceStatus(`${message.replace(/[。！？]+$/,'')}。可从第 ${job.i+1} 段继续播放。`);
}
function finishNarration(){
 const mode=afterStoryMode(),session=readSession,keepMusic=readerMusicEnabled,currentMode=readingMode;
 stopNarration();
 if(mode==='bedtime'){
  readerMusicEnabled=false;
  void updateReaderMusic();
  narrationNotice='finished';
  updateIdleNarrationButton();
  readerVoiceStatus('本篇故事播完了，配乐已自动停止。晚安 ☾');
  return;
 }
 if(mode==='loop'){
  readerVoiceStatus('本篇播完了，即将轻声重播…');
  afterStoryAutoTimer=setTimeout(()=>{
   afterStoryAutoTimer=null;
   if(session!==readSession||!readStory||readerClosing)return;
   resetNarrationEffects();
   engine?.seek(0);
   void toggleNarration();
  },1800);
  return;
 }
 if(mode==='next'){
  const next=nextStoryForAutoplay();
  if(next){
   readerVoiceStatus(`即将续播下一篇：《${next.title}》…`);
   afterStoryAutoTimer=setTimeout(async()=>{
    afterStoryAutoTimer=null;
    if(session!==readSession||!readStory||readerClosing)return;
    const opened=await openReader(next.id,currentMode,{startOver:true,playMusic:keepMusic});
    if(opened&&!readerClosing)void toggleNarration();
   },1800);
   return;
  }
 }
 narrationNotice='finished';
 updateIdleNarrationButton();
 readerVoiceStatus('故事播完了，可以一起聊一聊。');
 if(document.hidden)return;
 const discussion=$('#finish-story');
 discussion.scrollIntoView({behavior:'instant',block:'center'});
 lastReaderScrollTop=$('#reader').scrollTop;
 discussion.focus({preventScroll:true});
}
function stopNarration(){
 clearAfterStoryAuto();
 if(narrating||narrationNotice)readerVoiceStatus();
 narrating=false;
 narrationNotice='';
 narrationRetry=null;
 narrationToken++;
 narrationAbort?.abort();
 narrationAbort=null;
 if(continuousPlayer){
  continuousPlayer.destroy();
  continuousPlayer=null;
  mediaSessionState('none');
 }
 currentParagraphAudio=null;
 updateIdleNarrationButton();
 void updateReaderMusic();
}
function continuousTrack(source,mode,textHashes){
 if(!navigator.onLine||!isPublishedStory(source))return null;
 const entry=continuousTracks?.[source.id],track=entry?.modes?.[mode];
 if(entry?.voice!=='Vivian'||!track||!/^[a-z0-9-]+\.mp3$/.test(track.file)||!track.segments?.length)return null;
 return textHashes?.every(([language,hash])=>entry.textHashes?.[language]===hash)?track:null;
}
function resetNarrationEffects(){
 engine.reset();
 $('#reader').querySelectorAll('.cue-button.played').forEach(button=>button.classList.remove('played'));
}
function markNarrating(message){
 stopFollow();
 narrating=true;
 const button=$('#listen-button');
 button.classList.add('is-active');
 readerToolState(button,'pause','暂停旁白','暂停旁白');
 readerVoiceStatus(message);
 void updateReaderMusic();
}
function startContinuousNarration(track,retry){
 const provider=narrationProvider(),label='Qwen';
 if(!continuousPlayer){
  const session=readSession;
  let last=null;
  const getSegment=time=>track.segments.findLast(segment=>segment[0]<=Math.round(time*1000))??track.segments[0];
  const current=()=>continuousPlayer===player&&session===readSession&&!readerClosing;
  const player=new ContinuousPlayer(track,narrationAudio??=new Audio(),{
   playbackRate:prefs.playbackRate??1,
   onWaiting:()=>{if(current())readerVoiceStatus('正在缓冲旁白，配乐继续播放…');},
   onProgress:time=>{
    if(!current()||!narrating)return;
    const part=getSegment(time),[,i,language]=part;
    readerVoiceStatus(`${label} · ${audioLanguage(language)}朗读中`);
    if(last===part)return;
    const newParagraph=last?.[1]!==i;
    last=part;
    engine.seek(i);
    if(newParagraph&&!document.hidden)engine.trigger(i);
   },
   onPause:()=>{if(current())pauseNarration();},
   onEnded:()=>{
    if(!current())return;
    engine.seek(track.segments.at(-1)[1]);
    if(track.interruption){
     stopNarration();
     showNarrationRetry(track.interruption.job,track.interruption.error.message);
    }else finishNarration();
   },
   onError:(error,missing)=>{
    if(!current())return;
    const [,i,language]=getSegment(player.audio.currentTime);
    if(missing&&track.file){
     stopNarration();
     void startPackNarration({i,language,provider});
     return;
    }
    pauseNarration();
    readerVoiceStatus(error.message);
   }
  });
  continuousPlayer=player;
  if(navigator.mediaSession&&typeof MediaMetadata==='function'){
   navigator.mediaSession.metadata=new MediaMetadata({title:readStory.title,artist:'小声岛 · 故事旁白'});
   try{
    navigator.mediaSession.setActionHandler('play',()=>{if(current()&&!narrating)startContinuousNarration(track);});
    navigator.mediaSession.setActionHandler('pause',()=>{if(current())pauseNarration();});
   }catch{}
  }
 }
 markNarrating('正在缓冲旁白…');
 narrationNotice='';
 narrationRetry=null;
 mediaSessionState('playing');
 const paragraph=retry?.i??engine.current;
 const initial=track.segments.find(([,i,language])=>i===paragraph&&(!retry?.language||language===retry.language));
 void continuousPlayer.play(continuousPlayer.started?undefined:(initial?.[0]??0)/1000);
 continuousPlayer.started=true;
}
async function startPackNarration(retry=null){
 if(recorder){toast('请先结束跟读并保存录音。');return;}
 if(readingMode==='dual'&&!hasEnglish(readSource)){toast('英文尚未补齐，请先切换中文朗读。');return;}
 const token=++narrationToken,session=readSession,source=readSource,languages=readingMode==='dual'?['zh','en']:[readStory.language],start=retry?.i??engine.current;
 const provider=narrationProvider();
 const live=provider==='qwen-service';
 narrationAbort=new AbortController();
 const signal=narrationAbort.signal,options=live?generatedNarrationOptions(signal):{provider,signal};
 markNarrating(live?'正在准备故事旁白…':'正在查找故事旁白…');
 let unfinished={i:start,language:retry?.language??languages[0],provider};
 currentParagraphAudio=unfinished;
 try{
  if(live)await narrationJobs.get(source.id)?.task;
  const plan=live?null:await readerPackPlan;
  if(signal.aborted||token!==narrationToken||session!==readSession)return;
  if(!live&&!plan){
   if(qwenServiceDraft&&qwenToken.trim()){
    stopNarration();
    readerNarrationProvider='qwen-service';
    await startPackNarration(retry);
    return;
   }
   const message=!navigator.onLine
    ?'所选语言的 Qwen 旁白尚未保存，请联网后重试。'
    :'这篇新故事尚未打包 Qwen Vivian 旁白，请在 Mac 运行生成脚本或在「共读设置」连接 Qwen 服务。';
   stopNarration();
   narrationNotice='unavailable';
   readerVoiceStatus(message);
   return;
  }
  const firstLanguage=retry?Math.max(0,languages.indexOf(retry.language)):0;
  const clips=Object.fromEntries(languages.map(language=>[
   language,plan?.filter(part=>part.language===language)??null
  ]));
  const versions=Object.fromEntries(languages.map(language=>[language,localizeStory(source,language)]));
  const jobs=[];
  for(let i=start;i<source.paragraphs.length;i++){
   for(let n=i===start?firstLanguage:0;n<languages.length;n++){
    const language=languages[n];
    jobs.push({i,language,provider,text:versions[language].paragraphs[i].text,entry:clips[language]?.[i]?.entry});
   }
  }
  // Assemble the available clips so playback can cross paragraph boundaries while scripts are suspended.
  const {blob,starts,error}=await storyAudioTrack(jobs,(job,index)=>{
   if(signal.aborted)throw new DOMException('已停止朗读','AbortError');
   unfinished=job;
   readerVoiceStatus(`正在准备旁白 ${index+1}/${jobs.length}…`);
   return qwen.audio(job.text,job.language,{...options,packClip:job.entry});
  },{keepPrefix:true});
  if(signal.aborted||token!==narrationToken||session!==readSession)return;
  const segments=starts.map((time,index)=>[time,jobs[index].i,jobs[index].language]);
  const interruption=error?{job:unfinished,error}:null;
  startContinuousNarration({blob,segments,interruption},retry);
 }catch(e){
  if(token!==narrationToken)return;
  stopNarration();
  if(e.name!=='AbortError')showNarrationRetry({...unfinished,provider},e.message);
 }
}
async function toggleNarration(provider=defaultNarrationProvider()){
 if(narrating&&narrationProvider()===provider){pauseNarration();return;}
 if(recorder){toast('请先结束跟读并保存录音。');return;}
 if(continuousPlayer&&narrationProvider()===provider){startContinuousNarration(continuousPlayer.track);return;}
 saveManualReadingPosition();
 const retry=narrationRetry?.provider===provider?narrationRetry:narrationNotice==='finished'?{i:0}:null;
 if(narrationNotice==='finished')resetNarrationEffects();
 const previousAttempt=Boolean(narrationNotice||narrating);
 stopNarration();
 readerNarrationProvider=provider;
 if(provider!=='qwen-service'){
  const request=narrationToken,source=readSource,mode=readingMode;
  currentParagraphAudio={i:retry?.i??engine.current,language:retry?.language??(mode==='en'?'en':'zh'),provider};
  markNarrating('正在查找故事旁白…');
  const hashes=await readerTextHashes;
  let track=continuousTrack(source,mode,hashes);
  if(!track&&navigator.onLine&&isPublishedStory(source)){
   await (continuousReady??loadContinuousTracks({refresh:true}));
   track=continuousTrack(source,mode,hashes);
  }
  if(request!==narrationToken||!readSource||readerClosing)return;
  if(track){startContinuousNarration(track,retry);return;}
 }
 if(previousAttempt&&navigator.onLine&&provider!=='qwen-service')refreshReaderAudio();
 await startPackNarration(retry);
}
function closeReader(returnFocus=true,{savePosition=true}={}){
 if(readerCloseTask)return readerCloseTask;
 if(!readStory)return Promise.resolve();
 const origin=readerOrigin;
 readerCloseTask=(async()=>{
  if(savePosition)saveManualReadingPosition();
  readerClosing=true;
  clearTimeout(manualReadingTimer);
  clearAfterStoryAuto();
  stopRecordingTimer();
  readerMusicEnabled=false;
  music.stop();
  readSession++;
  stopFollow();
  stopNarration();
  sounds.stop();
  await stopRecording();
  readStory=null;
  readSource=null;
  engine=null;
  readerNarrationProvider=null;
  readerPackPlan=null;
  $('#reader').classList.remove('focus-mode','reader-enter');
  $('#reader').hidden=true;
  readerControlsObserver?.disconnect();
  document.body.style.removeProperty('--reader-controls-height');
  document.body.style.overflow='';
  $('.app-body').inert=false;
  $('.sidebar').inert=false;
  readerClosing=false;
  releaseMic();
  if(returnFocus){
   readerOrigin=null;
   render();
   returnToStoryOrigin(origin);
  }
 })().finally(()=>{readerCloseTask=null;});
 return readerCloseTask;
}
function leaveReader({savePosition=true}={}){
 if(readerExitRequest)return readerExitRequest.done;
 if(!history.state?.storyIslandReader)return closeReader(true,{savePosition});
 const exit={savePosition,resolve:null};
 exit.done=new Promise(resolve=>{exit.resolve=resolve;});
 readerExitRequest=exit;
 history.back();
 return exit.done;
}
function leaveDetail(){
 const dialog=$('#detail-dialog');
 if(!dialog.open||detailExitRequested)return;
 if(!history.state?.storyIslandDetail){dialog.close();return;}
 detailExitRequested=true;
 history.back();
}
async function restoreStoryHistory(state,catalogReady){
 const name=state?.storyIslandReader?'storyIslandReader':'storyIslandDetail';
 const target=state?.[name];
 if(!target)return;
 if(!storyForView(target.id)&&catalogReady)await catalogReady;
 if(history.state?.[name]?.id!==target.id)return;
 const source=storyForView(target.id);
 if(!source){
  toast('这本故事暂时无法打开。');
  history.back();
  return;
 }
 if(restoreStoryView(target.origin))render();
 if(name==='storyIslandReader'){
  const restoreCloudProgress=source.source==='cloud';
  await openReader(target.id,restoreCloudProgress?undefined:target.mode,{
   preferOfflineAudio:target.preferOfflineAudio,
   resumeParagraph:catalogReady&&!restoreCloudProgress?target.paragraph:null,
   restoreCloudProgress
  });
 }else{
  showDetail(target.id,target.mode,target.languageSelected);
  if(state.storyIslandActivity)showStoryActivity(source,target.mode);
 }
}
window.addEventListener('popstate',event=>{
 detailExitRequested=false;
 activityExitRequested=false;
 const target=event.state;
 const info=$('#info-dialog'),activityOpen=Boolean(info.dataset.storyActivity);
 if(activityOpen&&!target?.storyIslandActivity){
  delete info.dataset.storyActivity;
  info.close();
 }
 const detail=$('#detail-dialog'),storyDetail=target?.storyIslandDetail;
 if((activityOpen||target?.storyIslandActivity)&&detail.open&&storyDetail?.id===detail.dataset.story&&storyDetail.mode===detail.dataset.mode){
  if(target.storyIslandActivity){
   const story=storyForView(storyDetail.id);
   if(story)showStoryActivity(story,storyDetail.mode);
  }
  return;
 }
 if(target?.storyIslandReader){
  if(!readStory||readerClosing||readSource.id!==target.storyIslandReader.id)void restoreStoryHistory(target);
  return;
 }
 readerOpenRequest++;
 const exit=readerExitRequest;
 readerExitRequest=null;
 if(!target?.storyIslandDetail)$('#detail-dialog').close();
 void closeReader(true,{savePosition:exit?.savePosition??true}).finally(()=>{
  exit?.resolve();
  if(target?.storyIslandDetail)void restoreStoryHistory(target);
 });
});
async function finishStory(){const s=readStory;let ritualFinished;try{ritualFinished=await creative.readingFinished(s);}catch(e){toast('仪式进度暂未保存，请重试。');return;}if(readSource.source==='cloud')family.syncProgress(s.id,null,preferredReadingMode);else persist(latest=>{if(!latest.finished.includes(s.id))latest.finished.push(s.id);delete latest.progress[s.id];});await leaveReader({savePosition:false});if(ritualFinished){navigate('bedtime');return;}showInfo('一个小问题，一起想一想。',`<p lang="${s.language==='en'?'en':'zh-CN'}">${escape(s.question)}</p><div class="quiz-options">${s.answers.map((a,i)=>`<button class="quiz-option" data-answer="${i}" data-story="${s.id}">${String.fromCharCode(65+i)}. ${escape(a)}</button>`).join('')}</div><div class="quiz-feedback" id="quiz-feedback" aria-live="polite"></div><p><strong>再聊一聊：</strong>${escape(s.discussion)}</p>`,'把这份晚安收好');}
async function installModel(file=null,repair=false){
 if(modelBusy)return;modelBusy=true;const b=$('#install-model');if(b)b.disabled=true;
 const progress=(percent,state)=>{const bar=$('#model-progress-bar'),status=$('#model-status');if(bar)bar.style.width=percent+'%';if(status)status.textContent=state.message;};
 try{if(repair)await speech.reset();if(file)await speech.importFile(file,progress);await speech.load(progress);toast('中文离线模型已就绪，可以开始共读');}
 catch(e){speech.lastError=e.message;speech.phase='error';toast(e.message);}
 finally{modelBusy=false;if(page==='settings')render();}
}
async function addToHomeScreen(){
 if(window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone){toast('已经在桌面应用中啦');return;}
 if(deferredInstall){const prompt=deferredInstall;deferredInstall=null;await prompt.prompt();await prompt.userChoice;return;}
 const guide=isAppleMobile()?'<p>1. 使用 <strong>Safari</strong> 打开小声岛，并用同一账号登录。</p><p>2. 点击工具栏的<strong>分享按钮</strong>。</p><p>3. 选择<strong>添加到主屏幕</strong>，再点击「添加」。</p>':'<p>1. 使用 <strong>Chrome</strong> 打开小声岛，并用同一账号登录。</p><p>2. 打开右上角菜单，选择<strong>安装应用</strong>或<strong>添加到主屏幕</strong>。</p><p>3. 按照系统提示完成添加。</p>';
 showInfo('让故事，住进手机桌面。',guide+'<p>首次使用请允许麦克风，并在共读设置下载中文模型。录音只保存在当前浏览器或桌面应用中，请及时导出备份。</p>');
}
async function pauseForBackground(exiting){
 saveManualReadingPosition();
 if(exiting)music.stop();
 if(!readStory)return;
 if(narrating&&exiting)pauseNarration();
 if(!follow&&!recorder)return;
 stopFollow();
 sounds.stop();
 await stopRecording();
 releaseMic();
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;});
window.addEventListener('appinstalled',()=>{deferredInstall=null;toast('已添加小声岛，可以从手机桌面打开');});
let returningFromBackground=false,foregroundRefresh=null;
function suspendPage(exiting=false){
 if(exiting)pageDeparting=true;
 returningFromBackground=true;
 family.capture();
 void pauseForBackground(exiting);
}
function resumePage(){
 pageDeparting=false;
 if(document.visibilityState==='visible'&&readStory){
  updateReaderAudioSession();
  continuousPlayer?.resumeWhenVisible();
  void updateReaderMusic();
 }
 if(document.visibilityState!=='visible'||foregroundRefresh)return;
 updateNetworkStatus();
 if(!navigator.onLine||accountBusy)return;
 returningFromBackground=false;
 foregroundRefresh=family.load().catch(error=>toast(error.message)).finally(()=>{
  foregroundRefresh=null;
  if(returningFromBackground)resumePage();
 });
}
window.addEventListener('pagehide',()=>suspendPage(true));
window.addEventListener('pageshow',event=>{if(event.persisted)resumePage();});
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='hidden')suspendPage();
 else resumePage();
});

async function refreshStorageStatus(protect=false){
 const info=protect?await protectStorage():await storageInfo();
 storageStatus=info.quota?`已使用 ${formatBytes(info.usage)}，剩余约 ${formatBytes(info.remaining)}${info.persisted===true?' · 已启用持久存储':info.persisted===false?' · 尚未获得持久存储':''}`:'当前浏览器没有提供容量信息，请及时导出重要录音。';
 const element=$('#storage-status');if(element)element.textContent=storageStatus;return info;
}
async function backupRecording(id){
 const scope=family.progressScope(),revision=family.accountRevision;
 if(!scope){openAccount('login');return;}
 const active=()=>scope===family.progressScope()&&revision===family.accountRevision;
 const key=recordingBackupKey(scope,id);
 if(recordingBackupsInProgress.has(key))return;
 const refreshButton=()=>{
  const button=$(`[data-backup-recording="${CSS.escape(id)}"]`);
  if(button&&scope===family.progressScope())updateRecordingBackupButton(button,scope);
 };
 const controller=new AbortController();
 let deadline;
 recordingBackupsInProgress.add(key);
 refreshButton();
 try{
  const record=(await recordingStore('list')).find(item=>item.id===id);if(!record)throw new Error('找不到本机录音。');
  if(!active())return;
  if(record.blob.size>15*1024*1024)throw new Error('录音超过 15 MB，请先下载到本机保存。');
  const form=new FormData();
  for(const [field,value] of Object.entries({id:record.id,storyId:record.storyId,name:record.name,duration:String(record.duration),createdAt:String(record.created)}))form.append(field,value);
  form.append('audio',record.blob,record.name);
  deadline=setTimeout(()=>controller.abort(),120000);
  const response=await fetch('./api/recordings',{method:'POST',credentials:'same-origin',body:form,signal:controller.signal,redirect:'error'});
  const result=await response.json().catch(()=>null);
  if(controller.signal.aborted)throw new Error('录音备份超时');
  clearTimeout(deadline);
  if(!active())return;
  if(!response.ok)throw new Error(result?.error?.message||'云端备份失败，请稍后重试。');
  toast('录音已安全备份到你的账号');await refreshRecordingBackups?.();
 }catch(error){
  if(!active())return;
  if(controller.signal.aborted){
   toast('备份超时，录音仍在本机。正在确认云端备份状态。');
   await refreshRecordingBackups?.();
  }else toast(error instanceof TypeError?'暂时无法连接云端，录音仍在本机。请检查网络后重试。':error.message);
 }finally{
  clearTimeout(deadline);
  recordingBackupsInProgress.delete(key);
  refreshButton();
 }
}
async function deleteCloudRecording(id,button){
 if(!window.confirm('删除这段录音的云端备份？删除后将无法从云端恢复。'))return;
 const revision=family.accountRevision;
 button.disabled=true;
 try{
  await requestJSON('recordings/'+id,{method:'DELETE'});
  if(revision!==family.accountRevision)return;
  toast('录音的云端备份已删除。');
  await refreshRecordingBackups?.();
 }catch(error){if(revision===family.accountRevision)toast(error.message);}
 finally{if(button.isConnected)button.disabled=false;}
}
async function recordingMediaType(blob){
 const type=blob.type.split(';')[0];
 if(type.startsWith('audio/')||['video/mp4','video/webm'].includes(type))return blob.type;
 if(type&&type!=='application/octet-stream')return null;
 const bytes=new Uint8Array(await blob.slice(0,16).arrayBuffer());
 const signature=String.fromCharCode(...bytes);
 if(signature.startsWith('RIFF')&&signature.slice(8,12)==='WAVE')return 'audio/wav';
 if(signature.slice(4,8)==='ftyp')return 'audio/mp4';
 if(bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3)return 'audio/webm';
 if(signature.startsWith('OggS'))return 'audio/ogg';
 if(signature.startsWith('ID3')||(bytes[0]===0xff&&(bytes[1]&0xe0)===0xe0))return 'audio/mpeg';
 return null;
}
async function restoreCloudRecording(record,button,active){
 if(!navigator.onLine){toast('联网后即可保存云端录音。');return;}
 const address=cloudRecordingAudioURL(record.url);
 if(!address)return;
 button.disabled=true;
 button.setAttribute('aria-busy','true');
 button.textContent='正在保存…';
 const controller=new AbortController();
 const deadline=setTimeout(()=>controller.abort(),90000);
 try{
  const response=await fetch(address,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
  if(!response.ok)throw new Error(response.status===401?'请重新登录后保存录音。':'暂时无法读取云端录音，请重试。');
  const file=await response.blob();
  const type=file.size?await recordingMediaType(file):null;
  if(!active())return;
  if(!type)throw new Error('这段云端录音的格式无法识别。');
  const blob=file.type===type?file:new Blob([file],{type});
  clearTimeout(deadline);
  try{
   await recordingStore('add',{id:record.id,storyId:record.storyId,name:record.name,created:record.createdAt,duration:record.duration,blob});
  }catch(error){if(error.name!=='ConstraintError')throw error;}
  if(!active())return;
  render();
  toast('录音已保存到本机，可以离线播放。');
 }catch(error){
  if(active())toast(controller.signal.aborted?'保存录音超时，请重试。':error instanceof TypeError?'无法连接云端，请检查网络后重试。':error.message);
 }finally{
  clearTimeout(deadline);
  if(button.isConnected){
   button.disabled=false;
   button.removeAttribute('aria-busy');
   button.innerHTML=icon('download')+' 保存到本机';
  }
 }
}
async function exportRecording(id,share=false){
 try{
  const record=(await recordingStore('list')).find(item=>item.id===id);
  if(!record)return;
  const type=record.blob.type.split(';')[0];
  const extensions={'audio/mp4':'m4a','video/mp4':'m4a','audio/m4a':'m4a','audio/x-m4a':'m4a','audio/mpeg':'mp3','audio/wav':'wav','audio/x-wav':'wav','audio/wave':'wav','audio/ogg':'ogg'};
  const file=new File([record.blob],record.name+'.'+(extensions[type]||'webm'),{type:record.blob.type});
  if(share&&navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:record.name});return;}
  const link=document.createElement('a'),url=URL.createObjectURL(record.blob);
  link.href=url;
  link.download=file.name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
  if(share)toast('当前设备不支持直接分享，已改为下载录音');
 }catch(error){if(error.name!=='AbortError')toast('导出录音失败，请重试。');}
}

document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||b.disabled)return;
 if(b.dataset.beginFollow){await beginFollow(b.dataset.beginFollow==='record');return;}
 if(b.hasAttribute('data-retry-recording-backups')){void refreshRecordingBackups?.({verifyAccount:true});return;}
 if(b.id==='account-password-toggle'){
  const input=$('#account-password'),visible=input.type==='password';
  input.type=visible?'text':'password';
  b.textContent=visible?'隐藏':'显示';
  b.setAttribute('aria-pressed',String(visible));
  return;
 }
 if(b.hasAttribute('data-account-open')){
  if(!accountBusy){
   openAccount(b.dataset.accountOpen,b.dataset.accountMethod);
   if(b.dataset.accountMethod)$('#account-form input')?.focus({preventScroll:true});
  }
  return;
 }
 if(b.dataset.accountAction==='logout'){void changeAccount('logout',{},b);return;}
 if(b.dataset.creativeMode){
  const tab=b.dataset.creativeMode;
  navigate(tab==='ai'?AI_PAGE:'create',{tab});
  return;
 }
 if(creative.handleClick(b)||family.handleClick(b,navigate))return;
 if(b.dataset.detailMode){
  const dialog=b.closest('#detail-dialog'),mode=b.dataset.detailMode;
  dialog.dataset.languageSelected='true';
  if(dialog.dataset.mode!==mode){
   showDetail(dialog.dataset.story,mode,true);
   dialog.querySelector(`[data-detail-mode="${mode}"]`)?.focus({preventScroll:true});
  }
  return;
 }
 if(b.dataset.readingMode&&readStory){
  const mode=b.dataset.readingMode;
  if(languageSwitchBusy||mode===readingMode)return;
  languageSwitchBusy=true;
  const wasNarrating=narrating,wasPaused=narrationNotice==='paused',provider=narrationProvider();
  if(wasNarrating)primeReaderAudio();
  try{
   const opened=await openReader(readStory.id,mode,{
    playMusic:readerMusicEnabled,
    preferOfflineAudio:false
   });
   if(!opened)return;
   $(`[data-reading-mode="${mode}"]`)?.focus({preventScroll:true});
   if(wasNarrating)void toggleNarration(provider);
   else if(wasPaused)showNarrationPaused();
  }finally{languageSwitchBusy=false;}
  return;
 }
 if(b.dataset.page){navigate(b.dataset.page);return;}
 if(Object.hasOwn(quickStoryChoices,b.dataset.quickStory)){chooseQuickStory(b.dataset.quickStory,b);return;}
 if(b.dataset.detail){showDetail(b.dataset.detail,undefined,false,b);return;}
 if(b.dataset.listenPack){
  b.disabled=true;
  try{
   primeReaderAudio(true);
   narrationAudio=activateNarrationAudio(narrationAudio);
   const source=storyForView(b.dataset.listenPack);
   if(!source)return;
   const dialog=b.closest('#detail-dialog');
   const opened=await openReader(source.id,detailMode(b),{preferOfflineAudio:dialog?.dataset.languageSelected!=='true',trigger:b});
   if(opened)await toggleNarration();
  }catch(error){toast(error.message);}
  finally{b.disabled=false;}
  return;
 }
 if(b.dataset.read){
  primeReaderAudio(true);
  const dialog=b.closest('#detail-dialog');
  await openReader(b.dataset.read,detailMode(b),{
   startOver:b.hasAttribute('data-start-over'),
   preferOfflineAudio:dialog?.dataset.languageSelected!=='true',trigger:b
  });
  return;
 }
 if(b.dataset.favorite){toggleFavorite(b.dataset.favorite);return;}
 if(b.dataset.download){await downloadStory(b.dataset.download,b);return;}
 if(b.dataset.removeOffline){await removeOfflineStory(b.dataset.removeOffline,b);return;}
 if(b.dataset.downloadAudio){
  if(b.dataset.retryAudio)await refreshDetailAudio();
  else await downloadStoryAudio(b.dataset.downloadAudio,detailMode(b),b);
  return;
 }
 if(b.dataset.close){
  if(b.dataset.close==='detail-dialog')leaveDetail();
  else if(b.dataset.close==='info-dialog')leaveInfo();
  else $('#'+b.dataset.close).close();
  return;
 }
 if(b.dataset.category){category=b.dataset.category;render();return;}
 if(b.dataset.library){libraryTab=b.dataset.library;render();return;}
 if(b.dataset.printStory){
  const story=storyForView(b.dataset.printStory);
  if(story)printStory(story,detailMode(b));
  return;
 }
 if(b.dataset.activity){
  const source=storyForView(b.dataset.activity);
  if(!source)return;
  history.pushState({...history.state,storyIslandActivity:true},'');
  showStoryActivity(source,detailMode(b));
  return;
 }
 if(b.dataset.cue!==undefined&&readStory){const i=Number(b.dataset.cue);await playReaderCue(readStory.paragraphs[i],i,true);return;}
 if(b.dataset.seek!==undefined){seek(Number(b.dataset.seek),true);return;}
 if(b.dataset.answer!==undefined){const s=storyForView(b.dataset.story);if(!s)return;const group=b.closest('.quiz-options');group?.querySelectorAll('.quiz-option').forEach(btn=>btn.classList.remove('correct','incorrect'));const correct=Number(b.dataset.answer)===s.correct;b.classList.add(correct?'correct':'incorrect');const isEn=b.closest('#info-dialog')?.querySelector('p[lang="en"]')!==null;const feedback=$('#quiz-feedback');if(feedback)feedback.textContent=correct?(isEn?'Nice listening! Ask your child what they think too.':'答对啦！你听得真认真。也听听孩子自己的想法吧。'):(isEn?'Try again, or look back at the story for a clue.':'再想一想，也可以回到故事里找找线索。');return;}
 if(b.dataset.exportRecording){await exportRecording(b.dataset.exportRecording);return;}
 if(b.dataset.shareRecording){await exportRecording(b.dataset.shareRecording,true);return;}
 if(b.dataset.backupRecording){await backupRecording(b.dataset.backupRecording);return;}
 if(b.dataset.deleteCloudRecording){await deleteCloudRecording(b.dataset.deleteCloudRecording,b);return;}
 if(b.dataset.deleteRecording){const id=b.dataset.deleteRecording;showInfo('要删除这段录音吗？','<p>录音仅保存在当前设备。删除后无法恢复，请先下载需要保留的声音。</p>','先保留');const d=$('#info-dialog'),confirm=document.createElement('button');confirm.className='secondary';confirm.textContent='确认删除录音';confirm.style.marginTop='10px';confirm.style.width='100%';confirm.onclick=async()=>{try{await recordingStore('delete',id);d.close();render();toast('录音已删除');}catch{toast('删除失败，请重试。');}};d.append(confirm);return;}
 if(b.hasAttribute('data-clear-search')||b.id==='search-clear'){
  clearTimeout(searchDebounceTimer);
  query='';
  $('#search').value='';
  syncSearchClear();
  render();
  if(b.id==='search-clear')$('#search').focus({preventScroll:true});
  return;
 }
 if(b.dataset.quickCreate){
  const idea=b.dataset.quickCreate;
  creative.draft.event=idea;
  navigate('create');
  const input=document.querySelector('[name=event]');
  if(input){input.value=idea;input.focus({preventScroll:true});}
  return;
 }
 switch(b.id){
  case 'help-button':case 'reading-guide':case 'settings-guide':guide();break;
  case 'about-button':case 'about-settings':about();break;
  case 'topbar-dark':case 'reader-dark':if(!persist(latest=>{latest.dark=!latest.dark;}))break;applyTheme();toast(prefs.dark?'已开启暖夜灯护眼模式':'已切换回日光纸模式');if(page==='settings')render();break;
  case 'random-story':{const list=filtered(publicStories());if(list.length)showDetail(list[Math.floor(Math.random()*list.length)].id,undefined,false,b);else toast('当前筛选没有故事，换个分类试试。');break;}
  case 'reader-close':await leaveReader();break;
  case 'reader-favorite':toggleFavorite(readStory.id);break;
  case 'reader-font':if(!persist(latest=>{latest.fontSize=latest.fontSize>=30?18:latest.fontSize+2;}))break;applyTheme();toast('字号已调整为 '+prefs.fontSize+'px');break;
  case 'reader-print':printStory(readSource,readingMode);break;
  case 'previous-paragraph':seek(engine.current-1);break;
  case 'next-paragraph':seek(engine.current+1);break;
  case 'follow-button':setReaderFocusMode(false);toggleFollow();break;
  case 'reader-narration-export':await exportCreatedNarration(b);break;
  case 'listen-button':
   if(narrating)pauseNarration();
   else{
    if(!recorder){
     primeReaderAudio();
     narrationAudio=activateNarrationAudio(narrationAudio);
    }
    await toggleNarration();
   }
   break;
  case 'reader-music':
   readerMusicEnabled=!readerMusicEnabled;
   await updateReaderMusic();
   break;
  case 'reader-more':{
   const options=$('#reader-options');
   options.hidden=!options.hidden;
   if(!options.hidden)setReaderFocusMode(false);
   b.setAttribute('aria-expanded',String(!options.hidden));
   break;
  }
  case 'finish-story':await finishStory();break;
  case 'install-app':await addToHomeScreen();break;
  case 'install-model':await installModel();break;
  case 'check-qwen':await checkQwen();break;
  case 'import-model':if(!modelBusy)$('#model-file').click();break;
  case 'repair-model':await installModel(null,true);break;
  case 'dark-setting':if(!persist(latest=>{latest.dark=!latest.dark;}))break;applyTheme();b.setAttribute('aria-checked',prefs.dark);break;
  case 'cache-all':
   b.disabled=true;
   try{
    await waitForOfflineShell();
    const list=publicStories();
    let saved=0;
    for(const story of list){saveStoryText(story);saved++;}
    toast(`已保存 ${saved} 本故事的正文，可离线阅读。`);
    render();
   }catch(error){toast(error.message);}
   finally{b.disabled=false;}
   break;
  case 'protect-storage':try{b.disabled=true;await refreshStorageStatus(true);toast(storageStatus.includes('已启用')?'本机录音已获得持久存储保护':'已检查存储状态，请同时下载重要录音备份');}finally{b.disabled=false;}break;
 }
});
function applySearchInput(value){
 query=value.trim();
 syncSearchClear();
 if(page!=='explore'&&page!=='library'){
  changePage('explore');
  location.hash='explore';
 }
 render();
}
$('#search').addEventListener('compositionstart',()=>{searchComposing=true;});
$('#search').addEventListener('compositionend',e=>{
 searchComposing=false;
 clearTimeout(searchDebounceTimer);
 applySearchInput(e.target.value);
});
$('#search').addEventListener('input',e=>{
 syncSearchClear();
 if(searchComposing)return;
 clearTimeout(searchDebounceTimer);
 const value=e.target.value;
 searchDebounceTimer=setTimeout(()=>applySearchInput(value),140);
});
document.addEventListener('change',e=>{
 if(e.target.id==='tts-provider'){
  persist(latest=>{latest.ttsProvider=e.target.value;});
  qwenStatus='请选择并检查对应的 Qwen 声音来源。';
  render();
 }
 if(e.target.id==='age-filter'){age=e.target.value;render();}
 if(e.target.id==='follow-mode-setting'){if(persist(latest=>{latest.defaultFollowMode=e.target.value;}))toast('已更新默认跟读方式');}
 if(e.target.id==='reader-speed'){
  if(!persist(latest=>{latest.playbackRate=Number(e.target.value)||1;}))return;
  continuousPlayer?.setRate(prefs.playbackRate);
  toast(`旁白语速已调整为 ${prefs.playbackRate}x`);
 }
 if(e.target.id==='reader-after-story'){setAfterStoryMode(e.target.value);}
});
document.addEventListener('input',e=>{
 const {id,value}=e.target;
 if(id==='qwen-service-url'){
  qwenServiceDraft=value.trim();
  try{serviceURL(qwenServiceDraft);persist(latest=>{latest.qwenServiceURL=qwenServiceDraft;});}catch{}
 }
 if(id==='qwen-service-token')qwenToken=value;
 if(id==='volume-setting'&&persist(latest=>{latest.volume=Number(value); })){
  sounds.setVolume(prefs.volume);
  $('#volume-value').textContent=Math.round(prefs.volume*100)+'%';
 }
 if((id==='music-volume-setting'||id==='reader-music-volume')&&persist(latest=>{latest.musicVolume=Number(value); })){
  music.setVolumeMultiplier(prefs.musicVolume);
  const label=Math.round(prefs.musicVolume*100)+'%';
  for(const selector of ['#music-volume-value','#reader-music-vol-val']){
   const element=$(selector);
   if(element)element.textContent=label;
  }
 }
 if(id==='font-setting'&&persist(latest=>{latest.fontSize=Number(value); })){
  $('#font-value').textContent=prefs.fontSize+'px';
  applyTheme();
 }
});
$('#reader').addEventListener('click',e=>{
 if(!readStory||readerClosing)return;
 if(!e.target.closest('.reader-container'))return;
 if(e.target.closest('button,a,input,select,label,summary,audio,.language-options'))return;
 if(window.getSelection?.().toString().trim())return;
 const options=$('#reader-options');
 if(options&&!options.hidden){
  options.hidden=true;
  $('#reader-more')?.setAttribute('aria-expanded','false');
  return;
 }
 setReaderFocusMode(!$('#reader').classList.contains('focus-mode'));
});
$('#reader').addEventListener('keydown',e=>{
 if(e.key==='Escape'){
  e.preventDefault();
  if($('#reader').classList.contains('focus-mode')){
   setReaderFocusMode(false);
   return;
  }
  const options=$('#reader-options');
  if(!options.hidden){
   const more=$('#reader-more');
   more.click();
   more.focus({preventScroll:true});
  }else void leaveReader();
  return;
 }
 if(e.target.closest('button,input,select'))return;
 if(e.key==='ArrowRight'){e.preventDefault();seek(engine.current+1);}
 if(e.key==='ArrowLeft'){e.preventDefault();seek(engine.current-1);}
});
// Mobile Bottom Sheet swipe-down to close on #detail-dialog
{
 const detail=$('#detail-dialog');
 let sheetStartX=0,sheetStartY=0,sheetDragging=false;
 const resetSheet=()=>{sheetDragging=false;detail.style.transform='';};
 detail.addEventListener('touchstart',e=>{
  if(window.innerWidth>560||e.touches.length!==1)return;
  const layout=detail.querySelector('.detail-layout');
  if(layout&&layout.scrollTop>4)return;
  sheetStartX=e.touches[0].clientX;
  sheetStartY=e.touches[0].clientY;
  sheetDragging=true;
 },{passive:true});
 detail.addEventListener('touchmove',e=>{
  if(!sheetDragging||e.touches.length!==1)return;
  const dx=Math.abs(e.touches[0].clientX-sheetStartX);
  const dy=e.touches[0].clientY-sheetStartY;
  if(dx>dy&&dx>12){resetSheet();return;}
  if(dy>0)detail.style.transform=`translateY(${Math.min(dy*0.55,140)}px)`;
 },{passive:true});
 detail.addEventListener('touchend',e=>{
  if(!sheetDragging)return;
  const dy=(e.changedTouches[0]?.clientY??sheetStartY)-sheetStartY;
  resetSheet();
  if(dy>78)leaveDetail();
 },{passive:true});
 detail.addEventListener('touchcancel',resetSheet,{passive:true});
}
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{
 if(event.target!==dialog)return;
 const bounds=dialog.getBoundingClientRect();
 if(event.clientX>=bounds.left&&event.clientX<=bounds.right&&event.clientY>=bounds.top&&event.clientY<=bounds.bottom)return;
 if(dialog.id==='detail-dialog')leaveDetail();
 else if(dialog.id==='info-dialog')leaveInfo();
 else dialog.close();
}));
$('#info-dialog').addEventListener('cancel',event=>{
 if(!history.state?.storyIslandActivity)return;
 event.preventDefault();
 leaveInfo();
});
$('#detail-dialog').addEventListener('cancel',event=>{
 event.preventDefault();
 leaveDetail();
});
$('#detail-dialog').addEventListener('close',event=>{
 if(event.currentTarget.open)return;
 detailAudioRequest++;
 detailRecordingUrls.forEach(URL.revokeObjectURL);
 detailRecordingUrls=[];
 const origin=detailOrigin;
 detailOrigin=null;
 if(!readStory&&origin)returnToStoryOrigin(origin);
});
window.addEventListener('hashchange',()=>{
 const next=routeFromHash();
 if(next!==page){
  changePage(next);
  query='';
  $('#search').value='';
  render();
 }
});
window.addEventListener('storage',event=>{
 if(event.storageArea!==localStorage||event.key!==PREFS_KEY)return;
 const latest=loadPrefs();
 if(qwenServiceDraft===prefs.qwenServiceURL)qwenServiceDraft=latest.qwenServiceURL;
 prefs=latest;
 applyTheme();sounds.setVolume(prefs.volume);music.setVolumeMultiplier(prefs.musicVolume);
 if(readStory){updateReaderFavorite();return;}
 if(page==='explore'||page==='library')render();
 const detail=$('#detail-dialog');
 if(detail.open&&!$('#info-dialog').open)refreshDetail(detail.dataset.story);
});
window.addEventListener('focus',()=>{
 if(document.visibilityState!=='visible'||!navigator.onLine||accountBusy||foregroundRefresh)return;
 if(returningFromBackground){resumePage();return;}
 if(!family.busy&&(family.sessionError||Date.now()-family.sessionCheckedAt>5*60*1000))void refreshAccountSession();
 else void family.retryProgress();
});
window.addEventListener('beforeunload',e=>{if(recordingActive()){e.preventDefault();e.returnValue='';}});
function updateNetworkStatus(){
 const status=$('#network-status');
 if(!status)return;
 status.hidden=navigator.onLine;
 document.body.classList.toggle('is-offline',!navigator.onLine);
 const readerStatus=$('#reader-network-status');
 if(readerStatus)readerStatus.hidden=navigator.onLine;
 void refreshDetailAudio();
 refreshReaderAudio();
}
function refreshOnlineStoryPacks(){
 if(!navigator.onLine)return;
 if(qwen.config||manifestChecks.has(qwen))void checkStoryPack(qwen,true).catch(()=>{});
 void refreshDetailAudio();
 refreshReaderAudio();
}
window.addEventListener('online',()=>{
 if(continuousTracks||continuousReady||readStory||detailOrigin)void loadContinuousTracks({refresh:true});
 updateNetworkStatus();
 if(narrationRetry)showNarrationRetry(narrationRetry,'网络已恢复。');
 toast('网络已恢复，内容将继续同步。');
 void refreshRecordingBackups?.({verifyAccount:true});
 void loadOnlineStories({refreshVoices:true});
});
window.addEventListener('offline',()=>{
 updateNetworkStatus();
 void refreshRecordingBackups?.();
});
updateNetworkStatus();
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js?v=68',{updateViaCache:'none'}).then(reg=>{
 reg.addEventListener('updatefound',()=>{
  const worker=reg.installing;
  worker?.addEventListener('statechange',()=>{
   if(worker.state==='installed'&&navigator.serviceWorker.controller)toast('小声岛已准备好新版本，刷新页面即可体验。');
  });
 });
}).catch(()=>toast('离线缓存暂未启用，在线共读仍可使用。'));
page=routeFromHash();
await creative.init();
restoreOfflineEditions();
migrateReadingProgress();
const initialStoryHistory=history.state;
restoreStoryView(initialStoryHistory?.storyIslandReader?.origin??initialStoryHistory?.storyIslandDetail?.origin);
render();
const initialCatalog=loadOnlineStories();
void restoreStoryHistory(initialStoryHistory,initialCatalog);
document.addEventListener('submit',event=>{
 if(event.target.id==='account-form'){
  event.preventDefault();
  const form=event.target,{method,mode}=form.dataset;
  if(accountBusy)return;
  if(!availableAccountMethods(family.session,mode).includes(method)){openAccount(mode);return;}
  const field=form.elements.namedItem(method);
  let identifier=field.value;
  if(method==='phone')identifier=normalizeAccountPhone(identifier,{international:family.session?.internationalPhoneAuthAvailable===true});
  if(method==='email')identifier=normalizeAccountEmail(identifier);
  if(!identifier){
   field.setCustomValidity(method==='phone'?'请输入有效的手机号。中国大陆以外号码请加区号。':'请输入有效的邮箱地址。');
   field.reportValidity();
   return;
  }
  const data={[method]:identifier,password:form.elements.password.value};
  form.elements.password.value='';
  void changeAccount(mode,data,form.querySelector('[type="submit"]'));
 }
 if(['family-generate','family-story-editor'].includes(event.target.id)){event.preventDefault();void family.submit(event.target);}
});

document.addEventListener('input',event=>{
 if(event.target.form?.id==='account-form')event.target.setCustomValidity('');
});

document.addEventListener('change',async e=>{if(e.target.id==='model-file'&&e.target.files?.[0])await installModel(e.target.files[0]);});
for(const eventName of ['input','change'])document.addEventListener(eventName,event=>{
 if(['family-generate','family-story-editor'].includes(event.target.form?.id))family.capture({defer:true});
});
