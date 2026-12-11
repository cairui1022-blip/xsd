const DB='story-island-v1';
export function openDB(){return new Promise((resolve,reject)=>{let blocked=false;const r=indexedDB.open(DB,3);r.onupgradeneeded=()=>{for(const name of ['recordings','creations','series','rituals','progressOutbox'])if(!r.result.objectStoreNames.contains(name))r.result.createObjectStore(name,{keyPath:name==='progressOutbox'?'key':'id'});};r.onsuccess=()=>{if(blocked){r.result.close();return;}r.result.onversionchange=()=>r.result.close();resolve(r.result);};r.onerror=()=>reject(r.error);r.onblocked=()=>{blocked=true;reject(new Error('请关闭其他小声岛页面后刷新，以更新本机书架。'));};});}
async function recordingTransaction(action,value){
 const db=await openDB();
 return new Promise((resolve,reject)=>{
  let tx,request,settled=false;
  const finish=error=>{if(settled)return;settled=true;db.close();error?reject(error):resolve(request.result);};
  try{
   tx=db.transaction('recordings',action==='list'?'readonly':'readwrite');
   tx.oncomplete=()=>finish();
   tx.onerror=event=>finish(event.target.error||tx.error||new Error('录音存储失败，请重试。'));
   tx.onabort=()=>finish(tx.error||new Error('录音保存已中止，请重试。'));
   const store=tx.objectStore('recordings');
   switch(action){
    case 'list':request=store.getAll();break;
    case 'delete':request=store.delete(value);break;
    case 'add':request=store.add(value);break;
    default:request=store.put(value);
   }
  }catch(error){try{tx?.abort();}catch{}finish(error);}
 });
}
export async function recordingStore(action,value){
 if(action==='list'){
  const records=await recordingTransaction(action,value);
  return records.map(record=>{
   if(!record.audioBytes)return record;
   const {audioBytes,audioType,...fields}=record;
   return {...fields,blob:new Blob([audioBytes],{type:audioType})};
  });
 }
 try{return await recordingTransaction(action,value);}
 catch(error){
  if(!['put','add'].includes(action)||!(value?.blob instanceof Blob)||!['UnknownError','DataCloneError'].includes(error.name))throw error;
  // Some WebKit environments cannot store a Blob directly in IndexedDB.
  const {blob,...fields}=value;
  return recordingTransaction(action,{...fields,audioBytes:await blob.arrayBuffer(),audioType:blob.type});
 }
}
export const PREFS_KEY='story-island-prefs';
export function loadPrefs(){
 const defaults={ttsProvider:'pack',qwenServiceURL:'',storyModes:{},favorites:[],downloads:[],finished:[],progress:{},volume:0.45,musicVolume:0.7,playbackRate:1,afterStoryMode:'stop',defaultFollowMode:'ask',fontSize:22,dark:false};
 try{
  const stored=JSON.parse(localStorage.getItem(PREFS_KEY)||'{}');
  const modes={...stored.storyModes};
  const last=stored.lastReading;
  if(last?.id&&['zh','en','dual'].includes(last.mode)&&!Object.hasOwn(modes,last.id)){
   modes[last.id]=last.mode;
  }
  const {channel,readerMode,narrationSpeed,storyMusicChoices,...prefs}=stored;
  if(prefs.ttsProvider!=='qwen-service')prefs.ttsProvider='pack';
  if(!['ask','read','record'].includes(prefs.defaultFollowMode))prefs.defaultFollowMode='ask';
  if(![0.85,1,1.15].includes(Number(prefs.playbackRate)))prefs.playbackRate=1;
  if(!['stop','bedtime','next','loop'].includes(prefs.afterStoryMode))prefs.afterStoryMode='stop';
  return {...defaults,...prefs,storyModes:modes};
 }catch{return defaults;}
}
export function savePrefs(prefs){localStorage.setItem(PREFS_KEY,JSON.stringify(prefs));}
export async function localStore(name,action,value){if(!['creations','series','rituals'].includes(name))throw new Error('Unknown local store');const db=await openDB();return new Promise((resolve,reject)=>{const tx=db.transaction(name,action==='list'||action==='get'?'readonly':'readwrite'),s=tx.objectStore(name);const r=action==='list'?s.getAll():action==='get'?s.get(value):s.put(value);tx.oncomplete=()=>{resolve(r.result);db.close();};tx.onerror=()=>{reject(tx.error);db.close();};tx.onabort=()=>{reject(tx.error||new Error('本机保存未完成，请重试。'));db.close();};});}
export async function progressOutbox(action,value){
 const db=await openDB();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('progressOutbox',action==='list'?'readonly':'readwrite');
  const store=tx.objectStore('progressOutbox');
  let result=false;
  const request=action==='list'?store.getAll():store.get(value.key);
  request.onsuccess=()=>{
   const stored=request.result;
   if(action==='list'){result=stored;return;}
   if(action==='put'&&(!stored||stored.updatedAt<=value.updatedAt)){
    store.put(value);
    result=true;
   }
  const sameEntry=stored&&stored.token===value.token&&stored.updatedAt===value.updatedAt&&stored.paragraph===value.paragraph&&stored.mode===value.mode;
  if(action==='ack'&&sameEntry){store.delete(value.key);result=true;}
  if(action==='rebase'&&sameEntry){
   if(!(stored.baseVersion>=value.baseVersion))store.put({...stored,baseVersion:value.baseVersion});
   result=true;
  }
  };
  tx.oncomplete=()=>{resolve(result);db.close();};tx.onerror=()=>{reject(tx.error||new Error('阅读进度暂存失败。'));db.close();};tx.onabort=()=>{reject(tx.error||new Error('阅读进度暂存已中止。'));db.close();};
 });
}
export async function storageInfo(nav=navigator){
 let persisted=null,usage=0,quota=0;
 try{persisted=typeof nav.storage?.persisted==='function'?await nav.storage.persisted():null;}catch{}
 try{const estimate=await nav.storage?.estimate?.();usage=Number(estimate?.usage)||0;quota=Number(estimate?.quota)||0;}catch{}
 return {persisted,usage,quota,remaining:Math.max(0,quota-usage)};
}
export async function protectStorage(nav=navigator){
 if(typeof nav.storage?.persist!=='function')return storageInfo(nav);
 try{await nav.storage.persist();}catch{}
 return storageInfo(nav);
}
