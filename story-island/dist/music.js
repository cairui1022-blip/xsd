// Four-bar themes, arranged per story and rendered locally on demand.
const scores={
 rain:{bpm:66,chords:[[48,55,59,64],[45,52,55,60],[41,48,52,57],[43,50,55,62]],melody:[[76,74,71],[72,69,64],[69,72,77],[74,71,67]]},
 lullaby:{bpm:56,chords:[[50,57,62,66],[47,54,59,62],[43,50,55,59],[45,52,57,64]],melody:[[69,66,62],[66,62,59],[67,66,62],[64,62,57]]},
 forest:{bpm:72,chords:[[43,50,55,59],[52,59,64,67],[48,55,60,64],[50,57,62,66]],melody:[[71,74,79],[76,71,67],[72,76,81],[78,74,69]]},
 journey:{bpm:78,chords:[[48,55,60,64],[52,59,64,67],[41,48,53,57],[43,50,55,62]],melody:[[72,76,79],[76,79,83],[81,77,72],[74,79,71]]},
 stars:{bpm:63,chords:[[45,52,57,64],[41,48,53,60],[48,55,60,67],[43,50,55,62]],melody:[[76,72,69],[77,72,69],[79,76,72],[74,71,67]]}
};
const categories={'晚安时光':'lullaby','情绪与成长':'rain','自然探索':'forest','勇气冒险':'journey','历史故事':'journey','世界文化':'journey','科学发现':'stars'};
export function musicForStory(story){
 const theme=Object.hasOwn(scores,story.musicId)?story.musicId:
  (Object.hasOwn(categories,story.category)?categories[story.category]:'lullaby');
 const identity=String(story.id||story.title);
 let seed=2166136261;
 for(const character of identity)seed=Math.imul(seed^character.codePointAt(0),16777619)>>>0;
 return {key:theme+':'+identity,theme,seed};
}

function note(context,midi,start,end,volume){
 const oscillator=context.createOscillator(),envelope=context.createGain();
 oscillator.type='sine';
 oscillator.frequency.value=440*2**((midi-69)/12);
 envelope.gain.setValueAtTime(0,start);
 envelope.gain.linearRampToValueAtTime(volume,start+.045);
 envelope.gain.exponentialRampToValueAtTime(.0001,end-.035);
 envelope.gain.linearRampToValueAtTime(0,end);
 oscillator.connect(envelope);
 envelope.connect(context.destination);
 oscillator.start(start);
 oscillator.stop(end);
}

async function renderScore({theme,seed}){
 const Context=window.OfflineAudioContext||window.webkitOfflineAudioContext;
 if(!Context)throw new Error('此浏览器无法播放背景音乐。');
 const {bpm,chords,melody}=scores[theme];
 const beat=60/(bpm+(seed%11)-5),rate=22050;
 const transpose=(seed>>>8)%5-2;
 const context=new Context(1,Math.ceil(beat*16*rate),rate);
 chords.forEach((chord,bar)=>{
  const start=bar*4*beat;
  chord.forEach((pitch,index)=>{
   note(context,pitch+transpose,start+index*.14*beat,start+3.9*beat,.025);
  });
  const variation=(seed>>>(12+bar*4))&15;
  melody[bar].forEach((_,index)=>{
   const pitch=melody[bar][(index+variation%3)%3]+transpose;
   const at=start+(.4+index*1.02+(variation>>2)*.06)*beat;
   note(context,pitch,at,at+1.19*beat,.052);
   note(context,pitch+12,at,at+.52*beat,.011);
  });
 });
 return context.startRendering();
}

 export class StoryMusic{
  constructor(sounds){
   this.sounds=sounds;
   this.buffers=new Map();
   this.request=0;
   this.key=null;
   this.volumeMultiplier=0.7;
   this.fadeMultiplier=1;
  }
  setVolumeMultiplier(multiplier){
   const n=Number(multiplier);
   this.volumeMultiplier=Number.isFinite(n)?Math.max(0,Math.min(1,n)):0.7;
   this.setLevel();
  }
  setFadeMultiplier(multiplier){
   const n=Number(multiplier);
   this.fadeMultiplier=Number.isFinite(n)?Math.max(0,Math.min(1,n)):1;
   this.setLevel();
  }
  async play(score,ducked){
   const {key}=score;
   this.ducked=ducked;
   if(this.key===key&&this.track?.context.state!=='closed'){
    if(this.track&&this.track.context.state!=='running')await this.sounds.init();
    this.setLevel();
    return;
   }
   this.stop();
   this.key=key;
   const request=this.request;
   try{
    // Resume the existing context in the same tap as the playback request.
    const context=await this.sounds.init();
    if(request!==this.request)return;
    let rendering=this.buffers.get(key);
    this.buffers.delete(key);
    if(!rendering)rendering=renderScore(score).catch(error=>{
     if(this.buffers.get(key)===rendering)this.buffers.delete(key);
     throw error;
    });
    this.buffers.set(key,rendering);
    if(this.buffers.size>8)this.buffers.delete(this.buffers.keys().next().value);
    const buffer=await rendering;
    if(request!==this.request)return;
    const source=context.createBufferSource(),gain=context.createGain();
    source.buffer=buffer;
    source.loop=true;
    gain.gain.value=0;
    source.connect(gain);
    gain.connect(context.destination);
    source.onended=()=>{source.disconnect();gain.disconnect();};
    source.start();
    this.track={source,gain,context};
    this.connectRecording();
    this.setLevel();
   }catch(error){
    if(request!==this.request)return;
    this.stop();
    throw error;
   }
  }
  connectRecording(){
   if(this.sounds.recordingDestination)this.track?.gain.connect(this.sounds.recordingDestination);
  }
  setLevel(){
   if(!this.track)return;
   const {context,gain}=this.track;
   const base=this.ducked ? .11 : .30;
   gain.gain.setTargetAtTime(base*this.volumeMultiplier*this.fadeMultiplier,context.currentTime,.14);
  }
  stop(){
   this.request++;
   this.key=null;
   if(!this.track)return;
   const {source,gain}=this.track;
   this.track=null;
   gain.disconnect();
   source.stop();
  }
 }
