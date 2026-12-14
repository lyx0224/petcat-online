import {clamp} from './model.js';

const idlePurr=.10, fullPurr=1.35;
const meowGain=2;

export class CatAudio{
  constructor(){this.enabled=false;this.ctx=null;this.lastMeow=-99;}
  async setup(){
    if(!this.ctx){
      const Context=window.AudioContext||window.webkitAudioContext;
      if(!Context)throw new Error('当前浏览器不支持声音');
      const ctx=this.ctx=new Context(),master=this.master=ctx.createGain();master.gain.value=0;master.connect(ctx.destination);
      const buffer=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate),d=buffer.getChannelData(0);
      let low=0;
      for(let i=0;i<d.length;i++){const t=i/ctx.sampleRate;low=low*.91+(Math.random()*2-1)*.09;const wave=Math.sin(t*Math.PI*2*25.5);d[i]=(.19*wave+.13*Math.sin(t*Math.PI*2*51)+low*.5)*(.55+.45*Math.sin(t*Math.PI*.7)**2);}
      const src=ctx.createBufferSource();src.buffer=buffer;src.loop=true;const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=420;src.connect(filter);
      this.purr=ctx.createGain();this.purr.gain.value=0;filter.connect(this.purr).connect(master);src.start();
    }
    if(this.ctx.state==='suspended')await this.ctx.resume();
  }
  async toggle(){await this.setup();this.enabled=!this.enabled;this.master.gain.setTargetAtTime(this.enabled?.7:0,this.ctx.currentTime,.12);return this.enabled;}
  update(contact,hidden=false){
    if(!this.ctx)return;
    const volume=idlePurr+(fullPurr-idlePurr)*clamp(contact);
    this.purr.gain.setTargetAtTime(this.enabled&&!hidden?volume:0,this.ctx.currentTime,.18);
  }
  meow(soft=false){
    if(!this.ctx||!this.enabled)return;
    const ctx=this.ctx,t=ctx.currentTime;if(t-this.lastMeow<1.8)return;this.lastMeow=t;
    // A voiced downward pitch contour with moving vocal formants, not a notification beep.
    const source=ctx.createOscillator(),body=ctx.createGain(),filter=ctx.createBiquadFilter(),vowel=ctx.createBiquadFilter();
    source.type='sawtooth';source.frequency.setValueAtTime(soft?510:620,t);source.frequency.exponentialRampToValueAtTime(soft?740:860,t+.13);source.frequency.exponentialRampToValueAtTime(soft?350:410,t+.68);
    filter.type='bandpass';filter.Q.value=3.8;filter.frequency.setValueAtTime(1500,t);filter.frequency.exponentialRampToValueAtTime(700,t+.68);
    vowel.type='lowpass';vowel.frequency.value=2400;
    body.gain.setValueAtTime(0,t);
    body.gain.linearRampToValueAtTime(meowGain*(soft?.045:.065),t+.065);
    body.gain.linearRampToValueAtTime(meowGain*(soft?.035:.06),t+.28);
    body.gain.exponentialRampToValueAtTime(meowGain*.001,t+.8);
    source.connect(filter).connect(vowel).connect(body).connect(this.master);source.start(t);source.stop(t+.85);source.onended=()=>{source.disconnect();filter.disconnect();vowel.disconnect();body.disconnect();};
  }
}
