import {clamp} from './model.js';

const idlePurr=.10, fullPurr=1.35;
const meowGain=2,tailGain=4;

export class CatAudio{
  constructor(){this.enabled=false;this.ctx=null;this.lastMeow=-99;this.voice=null;}
  get ready(){return this.enabled&&this.ctx?.state==='running';}
  async setEnabled(on){
    if(on&&!this.ctx){
      const Context=window.AudioContext||window.webkitAudioContext;
      if(!Context)throw new Error('当前浏览器不支持声音');
      const ctx=this.ctx=new Context(),master=this.master=ctx.createGain();master.gain.value=0;master.connect(ctx.destination);
      const buffer=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate),d=buffer.getChannelData(0);
      let low=0;
      for(let i=0;i<d.length;i++){const t=i/ctx.sampleRate;low=low*.91+(Math.random()*2-1)*.09;const wave=Math.sin(t*Math.PI*2*25.5);d[i]=(.19*wave+.13*Math.sin(t*Math.PI*2*51)+low*.5)*(.55+.45*Math.sin(t*Math.PI*.7)**2);}
      const src=ctx.createBufferSource();src.buffer=buffer;src.loop=true;const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=420;src.connect(filter);
      this.purr=ctx.createGain();this.purr.gain.value=0;filter.connect(this.purr).connect(master);src.start();
    }
    // Apply the preference before waiting. A hover-initiated resume can stay
    // pending until a click, by which time the user may have muted the page.
    if(this.enabled!==on){
      this.enabled=on;
      this.master.gain.setTargetAtTime(on?.7:0,this.ctx.currentTime,on?.045:.06);
    }
    if(on&&!this.ready)await this.ctx.resume();
  }
  update(contact,quiet=false){
    if(this.ctx?.state!=='running')return;
    const volume=idlePurr+(fullPurr-idlePurr)*clamp(contact);
    this.purr.gain.setTargetAtTime(this.enabled&&!quiet?volume:0,this.ctx.currentTime,quiet?.07:.18);
  }
  vocalize(kind){
    if(!this.ready)return;
    const ctx=this.ctx,t=ctx.currentTime,tail=kind==='tail';
    if(!tail){
      if(t-this.lastMeow<1.8)return;
      this.lastMeow=t;
    }
    // Let a protest cut a greeting short without layering two voices.
    if(this.voice){
      const {gain}=this.voice;
      gain.cancelScheduledValues(t);
      gain.setTargetAtTime(0,t,.012);
    }
    const source=ctx.createOscillator(),body=ctx.createGain(),filter=ctx.createBiquadFilter(),vowel=ctx.createBiquadFilter();
    this.voice=body;
    source.type='sawtooth';filter.type='bandpass';filter.Q.value=3.8;
    vowel.type='lowpass';vowel.frequency.value=tail?2900:2400;
    body.gain.setValueAtTime(0,t);
    if(tail){
      // Short, throaty "mrrp": a little catch in the rising pitch, then a quick fall.
      source.frequency.setValueCurveAtTime(new Float32Array([430,490,560,535,670,805,825,790,730,655,555,485]),t,.34);
      filter.frequency.setValueAtTime(930,t);
      filter.frequency.exponentialRampToValueAtTime(1720,t+.14);
      filter.frequency.exponentialRampToValueAtTime(840,t+.34);
      body.gain.linearRampToValueAtTime(tailGain*.048,t+.036);
      body.gain.linearRampToValueAtTime(tailGain*.033,t+.085);
      body.gain.linearRampToValueAtTime(tailGain*.077,t+.16);
      body.gain.linearRampToValueAtTime(tailGain*.054,t+.26);
      body.gain.exponentialRampToValueAtTime(tailGain*.001,t+.38);
    }else{
      source.frequency.setValueAtTime(620,t);
      source.frequency.exponentialRampToValueAtTime(860,t+.13);
      source.frequency.exponentialRampToValueAtTime(410,t+.68);
      filter.frequency.setValueAtTime(1500,t);
      filter.frequency.exponentialRampToValueAtTime(700,t+.68);
      body.gain.linearRampToValueAtTime(meowGain*.065,t+.065);
      body.gain.linearRampToValueAtTime(meowGain*.06,t+.28);
      body.gain.exponentialRampToValueAtTime(meowGain*.001,t+.8);
    }
    source.connect(filter).connect(vowel).connect(body).connect(this.master);
    source.start(t);source.stop(t+(tail?.40:.85));
    source.onended=()=>{
      if(this.voice===body)this.voice=null;
      source.disconnect();filter.disconnect();vowel.disconnect();body.disconnect();
    };
  }
}
