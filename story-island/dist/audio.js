export class Soundscape {
 constructor(){this.context=null;this.recordingDestination=null;this.volume=0.45;this.active=new Set();this.events=[];this.playGeneration=0;}
 async init(){
  if(!this.context||this.context.state==='closed'){
   const Context=window.AudioContext||window.webkitAudioContext;
   if(!Context)throw new Error('此浏览器无法播放故事声音，请使用 Safari 或 Chrome。');
   this.context=new Context();
   this.recordingDestination=null;
   this.bus=this.context.createGain();
   this.bus.gain.value=this.volume;
   this.bus.connect(this.context.destination);
  }
  if(this.context.state!=='running')await this.context.resume();
  return this.context;
 }
 prepareRecording(){
  if(!this.recordingDestination){
   this.recordingDestination=this.context.createMediaStreamDestination();
   this.bus.connect(this.recordingDestination);
  }
  return this.recordingDestination;
 }
 setVolume(v){this.volume=v;if(this.bus)this.bus.gain.setTargetAtTime(v,this.context.currentTime,.08);}
 tone(freq,at,duration=.3,gain=.15,type='sine',endFreq){const c=this.context,o=c.createOscillator(),g=c.createGain();o.type=type;o.frequency.setValueAtTime(freq,at);if(endFreq)o.frequency.exponentialRampToValueAtTime(endFreq,at+duration);g.gain.setValueAtTime(.001,at);g.gain.linearRampToValueAtTime(gain,at+.015);g.gain.exponentialRampToValueAtTime(.001,at+duration);o.connect(g);g.connect(this.bus);o.start(at);o.stop(at+duration+.02);this.active.add(o);o.onended=()=>this.active.delete(o);}
 noise(at,duration,gain=.12,filter='lowpass',frequency=800){const c=this.context,b=c.createBuffer(1,Math.ceil(c.sampleRate*duration),c.sampleRate),data=b.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;const s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=b;f.type=filter;f.frequency.value=frequency;g.gain.setValueAtTime(.001,at);g.gain.linearRampToValueAtTime(gain,at+.1);g.gain.exponentialRampToValueAtTime(.001,at+duration);s.connect(f);f.connect(g);g.connect(this.bus);s.start(at);this.active.add(s);s.onended=()=>this.active.delete(s);}
 async play(kind){const generation=this.playGeneration;await this.init();if(generation!==this.playGeneration)return false;const t=this.context.currentTime;this.events.push({kind,at:performance.now()});
  if(kind==='rain'){this.noise(t,4,.16,'lowpass',3500);for(let i=0;i<18;i++)this.tone(900+Math.random()*900,t+Math.random()*3,.04,.025);}
  if(kind==='wind')this.noise(t,4,.15,'bandpass',380);
  if(kind==='ocean'){for(let i=0;i<3;i++)this.noise(t+i*1.2,2,.22,'lowpass',500);}
  if(kind==='knock'){for(let i=0;i<3;i++)this.tone(160,t+i*.28,.13,.4,'triangle',65);}
  if(kind==='steps'){for(let i=0;i<5;i++)this.noise(t+i*.34,.12,.24,'lowpass',450);}
  if(kind==='birds'){for(let i=0;i<5;i++){this.tone(1400,t+i*.35,.13,.08,'sine',2600);this.tone(2000,t+i*.35+.15,.1,.06,'sine',1600);}}
  if(kind==='bubbles'){for(let i=0;i<8;i++)this.tone(280+Math.random()*260,t+i*.2,.15,.15,'sine',900);}
  if(kind==='applause'){for(let i=0;i<28;i++)this.noise(t+i*.07,.12,.15,'highpass',1300);}
  if(kind==='chime'||kind==='sparkle'){[523,659,784,1047,1319].forEach((f,i)=>this.tone(f,t+i*.16,kind==='chime'?1.2:.8,.11));}
  return true;
 }
 stop(){this.playGeneration++;for(const n of this.active){try{n.stop();}catch{}}this.active.clear();}
}
