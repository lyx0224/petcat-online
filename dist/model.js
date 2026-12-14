export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const lerp=(a,b,t)=>a+(b-a)*t;
export const follow=(a,b,dt,rate=10)=>lerp(a,b,1-Math.exp(-rate*dt));
export function spring(value,velocity,target,dt,stiffness=110,damping=16){
  const steps=Math.max(1,Math.ceil(dt/.008)),h=dt/steps;
  for(let i=0;i<steps;i++){velocity+=((target-value)*stiffness-velocity*damping)*h;value+=velocity*h;}
  return [value,velocity];
}
export const COATS=[
  {id:'black',name:'小煤球',kind:'黑猫',note:'看起来酷，其实很黏人',base:'#29292b',dark:'#17171a',pattern:0,shape:0,swatch:'linear-gradient(120deg,#1c1c20,#474649)'},
  {id:'orange',name:'橘子',kind:'橘猫',note:'一摸就融化',base:'#d79349',dark:'#985520',pattern:0,shape:0,swatch:'linear-gradient(120deg,#e8b875,#bd8145)'},
  {id:'calico',name:'三花',kind:'三花猫',note:'今天也很有主见',base:'#ede2ca',dark:'#2b2e27',pattern:2,shape:0,swatch:'conic-gradient(from 30deg,#f0e4ce,#efdfbe 30%,#b67838 32%,#b67838 52%,#363832 55%,#363832 80%,#f0e4ce 83%)'},
  {id:'white',name:'雪球',kind:'白猫',note:'像一小团晒过的云',base:'#eeeae1',dark:'#e0dccf',pattern:0,shape:0,swatch:'linear-gradient(140deg,#fffef7,#d6d5ca)'},
  {id:'silver',name:'小银',kind:'银灰猫',note:'晒太阳时会泛银光',base:'#b2b7b0',dark:'#555e55',pattern:0,shape:0,swatch:'linear-gradient(130deg,#cbd0c9,#979e99)'},
  {id:'tuxedo',name:'小礼服',kind:'奶牛猫',note:'穿得正式，躺得随意',base:'#303934',dark:'#f0ecdf',pattern:3,shape:0,swatch:'conic-gradient(#303934 0deg 200deg,#f2ecdc 210deg 285deg,#303934 300deg)'},
  {id:'tortie',name:'玳玳',kind:'玳瑁猫',note:'独一份的小花纹',base:'#3d3b30',dark:'#bb7a3e',pattern:4,shape:0,swatch:'radial-gradient(ellipse at 30% 30%,#b98643 0 15%,transparent 21%),radial-gradient(ellipse at 70% 70%,#b88a51 0 22%,#3f3d31 32%)'},
  {id:'gray',name:'灰灰',kind:'纯灰猫',note:'专业的午睡选手',base:'#89958f',dark:'#717b76',pattern:0,shape:0,swatch:'linear-gradient(130deg,#a6b0a8,#79867d)'},
  {id:'tabby',name:'小麦',kind:'麦色短毛猫',note:'看似野生，实则爱撒娇',base:'#a4895d',dark:'#52432f',pattern:0,shape:0,swatch:'linear-gradient(125deg,#c6ab7a,#99805b)'},
  {id:'siamese',name:'可可',kind:'暹罗猫',note:'一杯会呼噜的拿铁',base:'#d8c8a6',dark:'#4f4239',pattern:5,shape:0,swatch:'radial-gradient(ellipse at 60% 55%,#e4d4ae,#8b7253 60%,#493f37)'},
  {id:'ragdoll',name:'布丁',kind:'布偶猫',note:'抱起来会变长的云朵',base:'#e0d8c5',dark:'#7a746e',pattern:5,shape:1,swatch:'radial-gradient(ellipse at 60% 40%,#eeebdd,#c9c6b7 55%,#797c74)'},
  {id:'siberian',name:'松露',kind:'西伯利亚猫',note:'来自森林的毛茸茸',base:'#b7a48a',dark:'#676451',pattern:0,shape:1,swatch:'linear-gradient(130deg,#d0c0a4,#a18c73)'},
  {id:'norwegian',name:'北北',kind:'挪威森林猫',note:'自带一条柔软围巾',base:'#c4c9be',dark:'#687267',pattern:0,shape:1,swatch:'linear-gradient(130deg,#dedfd0,#a6b1a2)'},
  {id:'sphynx',name:'桃桃',kind:'斯芬克斯猫',note:'暖乎乎的小桃子',base:'#d5b7a6',dark:'#b99a8d',pattern:0,shape:2,swatch:'repeating-linear-gradient(100deg,#d3b5a0 0 6px,#bf9e89 8px,#dfc3ad 12px)'}
];
export class Companion {
  constructor(total=0){this.total=total;this.affection=0;this.travel=0;this.lastReaction=-20;this.reaction=null;this.until=0;this.combo=0;this.quiet=0;this.enabled=true;}
  stroke(distance,dt,time,zone='back'){
    if(!Number.isFinite(distance)||distance<0)return false;
    this.quiet=0;
    this.affection=clamp(this.affection+Math.min(distance,.12)*.14);
    this.travel+=Math.min(distance,.12);let counted=false;
    while(this.travel>=.2){this.total++;this.combo++;this.travel-=.2;counted=true;}
    if(this.enabled&&time-this.lastReaction>10&&this.combo>=4){this.react(zone==='head'?'look':this.combo%3===0?'meow':'look',time);this.combo=0;}
    return counted;
  }
  react(kind,time,forced=false){
    if(!forced&&(!this.enabled||time-this.lastReaction<7))return false;
    this.reaction=kind;this.until=time+(kind==='meow'?3.4:4.2);this.lastReaction=time;return true;
  }
  tick(dt,time){
    this.quiet+=dt;
    if(this.quiet>6)this.affection=Math.max(0,this.affection-dt*.0015);
    if(this.reaction&&time>this.until){this.reaction=null;return true;}return false;
  }
}
export class Tail {
  constructor(n=32){this.n=n;this.reset();}
  reset(side=1){
    this.held=false;this.gripPosition=null;this.gripIndex=null;this.releaseAge=5;this.releasing=false;
    const radius=.132,straight=.095,arc=2.72;
    this.length=straight+radius*arc;
    this.nodes=Array.from({length:this.n},(_,i)=>{
      const distance=i/(this.n-1)*this.length,angle=Math.max(0,distance-straight)/radius;
      const x=Math.min(straight,distance)+radius*Math.sin(angle),y=side*radius*(1-Math.cos(angle));
      return {x,y,restX:x,restY:y};
    });
  }
  step(dt,time,target=null,reduced=false){
    const nodes=this.nodes,last=nodes.length-1,segment=this.length/last;
    const distance=target?Math.hypot(target.x,target.y):0;
    const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
    if(!target||distance>.67){
      if(this.held){
        this.releaseAge=0;this.releasing=true;
        // Capture the tangents, not just the tip. Blending positions here
        // would shorten the tail halfway through the return.
        const flip=!reduced&&this.extension>.85;
        for(let i=1;i<=last;i++){
          const n=nodes[i],a=nodes[i-1];
          n.angle=Math.atan2(n.y-a.y,n.x-a.x);
          n.span=Math.hypot(n.x-a.x,n.y-a.y);
          if(flip)n.restY=-n.restY;
        }
      }
      this.held=false;this.gripIndex=null;this.gripPosition=null;this.releaseAge+=dt;
      const delay=reduced?0:.33,duration=reduced?.56:1.85;
      for(let i=1;i<=last;i++){
        const n=nodes[i],a=nodes[i-1],u=i/last;
        const sway=reduced?0:.062*u*u*Math.sin(time*1.24-u*2.7);
        const rx=n.restX-a.restX,ry=n.restY-a.restY;
        const rest=Math.atan2(ry,rx)+sway;
        const f=this.releasing?smooth((this.releaseAge-delay-.28*(1-u))/duration):1;
        const angle=f===1?rest:lerp(n.angle,rest,f);
        const span=f===1?Math.hypot(rx,ry):lerp(n.span,Math.hypot(rx,ry),f);
        n.x=a.x+Math.cos(angle)*span;n.y=a.y+Math.sin(angle)*span;
      }
      if(this.releaseAge>=duration+delay+.28)this.releasing=false;
      return;
    }

    if(!this.held){
      this.initialGrip=clamp(Math.round((target.t??1)*last),2,last);
      this.startRadius=distance;
      this.slack=Math.max(0,this.initialGrip-distance/segment);
      this.extension=0;
      this.tipDirection=Math.atan2(target.y,target.x);
      // A new stroke can catch a tail still in the process of uncurling.
      for(let i=1;i<=last;i++){
        const n=nodes[i],a=nodes[i-1];
        n.startAngle=Math.atan2(n.y-a.y,n.x-a.x);
      }
    }
    this.held=true;this.releasing=false;
    const drawn=smooth((distance-this.startRadius)/.285);
    this.extension=Math.max(this.extension,drawn,smooth((distance-.28)/.12));
    const pull=this.extension;
    // Only the straightening is retained. The grip itself slides BOTH ways
    // so drawing the hand back exposes more free tail beyond the knuckles.
    const slide=clamp(distance/segment,2,last);
    const loose=lerp(slide,this.initialGrip,smooth(this.slack/3));
    const position=this.gripPosition=lerp(loose,slide,pull);
    const grip=this.gripIndex=clamp(Math.round(position),2,last);
    // Redistribute the fraction of a link under the hand. Otherwise the
    // visible tip jumps one link every time the nearest index changes.
    const freeScale=grip===last?1:(last-position)/(last-grip);
    const direction=Math.atan2(target.y,target.x);
    this.tipDirection=follow(this.tipDirection,direction,dt,8);
    const lag=clamp(this.tipDirection-direction,-.46,.46)*pull;
    let x=0,y=0;
    for(let i=1;i<=last;i++){
      const n=nodes[i],u=i/grip;
      const along=Math.min(1,i/Math.max(1,position));
      const curve=n.startAngle*(1-pull)*(1-pull*along);
      // Keep a little give at the root and allow the unsupported end to follow late.
      const angle=curve+(i<=grip?direction*.28*(Math.min(1,u)-1)*pull:
        (lag+Math.sign(nodes[last].restY)*.18*pull)*smooth((i-position)/10));
      x+=Math.cos(angle)*segment;y+=Math.sin(angle)*segment;
      n.localX=x;n.localY=y;
    }
    const anchor=nodes[grip],chord=Math.hypot(anchor.localX,anchor.localY);
    const angle=direction-Math.atan2(anchor.localY,anchor.localX);
    const c=Math.cos(angle),s=Math.sin(angle),scale=distance/Math.max(chord,1e-8);
    const blend=1-Math.exp(-dt*35);
    for(let i=1;i<=last;i++){
      const n=nodes[i],held=i<=grip;
      const dx=held?n.localX*scale:(n.localX-anchor.localX)*freeScale;
      const dy=held?n.localY*scale:(n.localY-anchor.localY)*freeScale;
      n.x=lerp(n.x,(held?0:target.x)+dx*c-dy*s,blend);
      n.y=lerp(n.y,(held?0:target.y)+dx*s+dy*c,blend);
    }
  }
  closest(x,y){
    let hit={d:Infinity,t:0};
    for(let i=1;i<this.n;i++){
      const a=this.nodes[i-1],b=this.nodes[i],dx=b.x-a.x,dy=b.y-a.y;
      const f=clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1));
      const d=Math.hypot(x-a.x-dx*f,y-a.y-dy*f);
      if(d<hit.d)hit={d,t:(i-1+f)/(this.n-1)};
    }
    return hit;
  }
}
