import {clamp,follow,lerp,REACTIONS,spring} from './model.js';

const smooth=t=>(t=clamp(t),t*t*(3-2*t));
const pulse=(age,start,close,hold,open)=>{
  const t=age-start;
  return smooth(t/close)*(1-smooth((t-close-hold)/open));
};

// Eye direction is relative to a camera above the cat. The neck follows
// the fixation more slowly than the pupils, even when the hand reverses.
export class Gaze {
  constructor(random=Math.random){
    this.random=random;
    this.event=null;
    this.pause=0;this.tilt=1;
    this.reset();
  }
  reset(){
    this.ear=0;
    this.dx=this.dy=this.blink=this.alert=0;
    this.x=this.y=this.roll=this.vx=this.vy=this.spin=0;
  }
  step(dt,glance,age,kind,input,body,reduced){
    if(glance.event!==this.event){
      this.event=glance.event;
      if(kind){
        this.pause=(this.random()-.5)*.32;
        this.tilt=this.random()<.5?-1:1;
      }
    }
    const lift=glance.value;
    const tail=kind==='tail',call=kind==='meow';
    if(reduced||(!lift&&!kind)){this.reset();return;}
    // Orient one ear toward the touch before the resting pose changes.
    this.ear=kind?(tail?.69:.46)*pulse(age,0,.095,.02,.24)*(1-smooth(lift/.27)):0;
    const remaining=kind?REACTIONS[kind].duration-age:0;
    const away=smooth(1-remaining/.52);
    const focus=tail?.85:call?1.02:1.19;
    const blinkAt=(call?1.54:2.02)+this.pause;
    const squint=input?.zone==='head' ? .18 : 0;
    const blink=kind&&!tail?Math.max(squint,pulse(age,blinkAt,.17,.07,call?.28:.4)):0;
    this.blink=follow(this.blink,blink,dt,42);
    this.alert=follow(this.alert,tail?1:0,dt,12);

    // Notice the hand, make eye contact, then check back after the slow blink.
    const attention=smooth((age-focus)/.13)*(1-smooth((age-blinkAt-.34)/.16));
    const tracking=tail?1-.7*attention:1-.88*attention;
    const handX=input?clamp(((input.x-body.x)/body.w-.18)*1.55,-1,1):tail?.94:.58*this.tilt;
    const handY=input?clamp(((input.y-body.y)/body.h-.53)*1.9,-1,1):-.18;
    const x=lerp(handX*tracking,-.48,away),y=lerp(handY*tracking,.81,away);
    this.dx=follow(this.dx,x,dt,26);
    this.dy=follow(this.dy,y,dt,26);

    const strength=smooth(lift/.72);
    const liftPeak=kind?pulse(age,tail?.21:.44,tail?.27:.46,.045,.48):0;
    const dip=.012*this.blink+.009*away;
    const lean=(tail?-.033:.032*this.tilt*(1-.78*attention))*(1-away);
    [this.x,this.vx]=spring(this.x,this.vx,strength*(.011*this.dx+.004*liftPeak),dt,98,17);
    [this.y,this.vy]=spring(this.y,this.vy,strength*(.011*this.dy+dip-.016*liftPeak),dt,126,19);
    [this.roll,this.spin]=spring(this.roll,this.spin,strength*(lean-.028*this.dx+.021*liftPeak),dt,86,16);
  }
}

// Corners in a 1500-wide body atlas. Heights are signed distances from
// the corner-to-corner axis in units of eye width, far eye first.
const eyes=[
  [[73,446,133,511,-.115,.323],[265,586,370,597,-.22,.276]],
  [[119,476,177,550,-.130,.22],[295,602,392,611,-.235,.318]],
  [[33,420,92,489,-.115,.25],[224,560,316,563,-.21,.29]]
];

class Eye {
  constructor(source,scale,[x0,y0,x1,y1,upper,lower],near){
    const dx=(x1-x0)*scale,dy=(y1-y0)*scale,len=Math.hypot(dx,dy);
    const pad=Math.ceil(.71*len);
    this.x=Math.max(0,Math.floor(x0*scale)-Math.ceil(.71*dy));
    this.y=Math.max(0,Math.floor(y0*scale)-pad);
    const w=Math.min(source.width,Math.ceil(x1*scale+.71*dy))-this.x;
    const h=Math.min(source.height,Math.ceil(y1*scale)+pad)-this.y;
    this.pixels=new ImageData(w,h);
    this.dx=dx;this.dy=dy;this.len=len;this.near=near;
    this.upper=upper;this.lower=lower;
    this.points=[];
    // Store only texels under the eyelids. The rest of the patch never changes.
    for(let y=0;y<h;y++){
      const start=((this.y+y)*source.width+this.x)*4;
      this.pixels.data.set(source.data.subarray(start,start+w*4),y*w*4);
      for(let x=0;x<w;x++){
        const rx=x+this.x-x0*scale,ry=y+this.y-y0*scale;
        const u=(rx*dx+ry*dy)/(len*len),v=(ry*dx-rx*dy)/(len*len);
        if(u<=0||u>=1)continue;
        const arch=(4*u*(1-u))**.76;
        if(v<upper*arch-.43||v>lower*arch+.36)continue;
        this.points.push({i:(y*w+x)*4,x:this.x+x,y:this.y+y,u,v,arch,mask:smooth(arch/.75)});
      }
    }
  }
  draw(source,gaze,amount,night){
    const {dx,dy,len,near,upper,lower}=this;
    const {data:src,width}=source,out=this.pixels.data;
    const gx=(gaze.dx*.093+(near?-.013:.011))*amount;
    const gy=(.048+gaze.dy*.061)*amount;
    const du=(gx*dx+gy*dy)/len,dv=(gy*dx-gx*dy)/len;
    const blink=gaze.blink*amount,open=(.033+.047*gaze.alert)*amount;
    const dilation=(.16+.13*night+.09*gaze.alert)*amount;
    const pupilU=near?.51:.50,pupilV=near?-.056:-.066;
    for(const {i,x,y,u,v,arch,mask} of this.points){
      const top0=upper*arch,base0=lower*arch;
      const top=lerp(top0-open*arch,.115*arch,blink);
      const base=lerp(base0,.115*arch,blink);
      let a=0,b=0,shade=1,light=0;
      if(v<=top||v>=base){
        // A blink draws fur over the eye. The iris keeps its size behind it.
        const above=v<=top,d=above?top-v:v-base;
        const fold=above?top0-top-.048*blink*arch:base0-base+.044*blink*arch;
        b=fold*smooth(1-d/(above?.42:.34));
        shade-=(.10*amount+.59*blink)*arch*smooth(1-d/.041);
      }else{
        const pu=u-pupilU-du,pv=v-pupilV-dv;
        const radius=pu*pu+pv*pv;
        const pupil=smooth(1-radius/.14)*dilation;
        const turn=mask*smooth(1-radius/.20);
        a=-(du*turn+pu*pupil*mask);
        b=-(dv*turn+pv*pupil*mask);
        // The upper part of the cornea is hidden in the atlas. Continue
        // the iris around its equator instead of stretching lid colours.
        const inside=Math.max(0,4*(u+a)*(1-u-a))**.76;
        const equator=pupilV*inside;
        const sy=v+b,visible=equator+Math.abs(sy-equator);
        const reflected=Math.min(visible,(lower-.076)*inside);
        const reveal=smooth((equator-sy)/.061)*smooth(1-Math.abs(pu)/.47+.43);
        b=lerp(b,lerp(Math.min(sy,(lower-.015)*inside),reflected,reveal)-v,amount*mask);
        const edge=Math.min(v-top,base-v);
        shade-=mask*((.28*amount+.45*blink)*smooth(1-edge/.052)+.30*amount*smooth(1-(v-top)/.184));
        const hx=pu+.054*dx/len+.052*dy/len,hy=pv+.052*dx/len-.054*dy/len;
        const d=hx*hx+hy*hy;
        light=amount*smooth(edge/.045)*(.73*smooth(1-d/.0016)+.18*smooth(1-d/.009));
      }
      const sx=x+a*dx-b*dy,sy=y+a*dy+b*dx;
      const ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy;
      const k=(iy*width+ix)*4,l=k+width*4;
      for(let c=0;c<3;c++){
        const tone=lerp(lerp(src[k+c],src[k+c+4],fx),lerp(src[l+c],src[l+c+4],fx),fy);
        out[i+c]=lerp(tone*shade,248,light);
      }
    }
  }
}

// Source frames are shared with the worker cache and hit testing. Only two
// small reusable rectangles are uploaded during a fixation.
export class EyeRig {
  constructor(source,shape,width){
    this.source=source;
    this.patches=eyes[shape].map((corners,i)=>new Eye(source,width/1500,corners,i===1));
  }
  draw(gaze,lift,night){
    const amount=smooth((lift-.975)/.025);
    for(const eye of this.patches)eye.draw(this.source,gaze,amount,night);
    return this.patches;
  }
}
