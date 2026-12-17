// Surface coordinates are UV. Distances and brush velocities use body widths.
import {Neck} from './neck.js';
import {clamp,follow,lerp} from './model.js';

// Root and tip of the far and near pinnae in the three resting poses.
// The signed angle lets the two ears swivel in opposite directions.
const ears=[
  [[.125,.355,.060,.175,.20],[.202,.595,.299,.755,-.16]],
  [[.127,.368,.072,.202,.22],[.200,.574,.294,.711,-.17]],
  [[.110,.419,.038,.165,.17],[.193,.675,.296,.855,-.15]]
];

export class CoatSurface {
  constructor(cols=82,rows=46){
    this.cols=cols;this.rows=rows;this.neck=new Neck();
    const count=(cols+1)*(rows+1);
    for(const key of ['depth','napX','napY','weight','touch','released'])this[key]=new Float32Array(count);
    // Screen displacement, directional shading, and two grooming directions per vertex.
    this.mesh=new Float32Array(count*5);
    this.horizontal=new Float32Array(count);
    this.pressure=new Float32Array(count);
    this.reset();
  }
  reset(){
    this.neck.reset();this.clearContact();
  }
  clearContact(){
    for(const buffer of [this.depth,this.napX,this.napY,this.weight,this.touch,this.released,this.mesh])buffer.fill(0);
    this.lastPads=null;this.active=false;this.earActive=false;this.headActive=false;this.hairBounds=null;
  }
  poseEar(shape,side,amount,aspect){
    // Start the pose layer on a clean contact grid, including at rest.
    const {cols,rows,mesh}=this;
    if((this.earActive||this.headActive)&&!this.active)mesh.fill(0);
    this.headActive=false;
    this.earActive=Math.abs(amount)>.001;
    if(!this.earActive)return;
    const [x0,y0,tx,ty,angle]=ears[shape][side];
    const dx=tx-x0,dy=(ty-y0)*aspect,length=Math.hypot(dx,dy);
    const ax=dx/length,ay=dy/length;
    for(let y=0;y<=rows;y++)for(let x=0;x<cols*.39;x++){
      const u=x/cols,v=y/rows,rx=u-x0,ry=(v-y0)*aspect;
      const along=(rx*ax+ry*ay)/length,across=rx*ay-ry*ax;
      // The base and cheek stay still. The rim folds a little more than the bowl.
      if(along<=0||along>=1.8)continue;
      const width=.098-.012*clamp(along);
      if(Math.abs(across)>=width)continue;
      // Feather before the neck, where the independent guard hairs begin.
      const mask=side?ease((.39-u)/.08)*ease((v-.40)/.12):ease((.55-v)/.10);
      const weight=mask*ease(along/.81)*ease((1.8-along)/.8)*ease(1-Math.abs(across)/width);
      const bend=amount*weight*Math.min(1,.11/Math.hypot(rx,ry));
      const theta=angle*bend;
      const cos=Math.cos(theta)-1,sin=Math.sin(theta);
      const fold=.065*bend*length*clamp(along);
      const i=(y*(cols+1)+x)*5;
      mesh[i]+=rx*cos-ry*sin-ax*fold;
      mesh[i+1]+=(rx*sin+ry*cos-ay*fold)/aspect;
      mesh[i+2]+=.085*bend*across/width;
    }
  }
  poseHead(gaze,aspect,shape,pose,dt=1/60,reduced=false){
    const {neck}=this;
    if(!pose&&!neck.load&&!neck.extension&&!neck.turn)return;
    neck.step(dt,pose/20,gaze,reduced);
    if(reduced)return;
    neck.apply(this,gaze,aspect,shape,pose);
  }
  surfacePoint(u,v){
    if(!this.headActive&&!this.earActive)return {u,v};
    const {mesh,cols,rows}=this,stride=(cols+1)*5;
    // Invert the local displacement before testing the head's alpha mask.
    let a=u,b=v;
    for(let pass=0;pass<4;pass++){
      const gx=clamp(a)*cols,gy=clamp(b)*rows;
      const x=Math.min(cols-1,Math.floor(gx)),y=Math.min(rows-1,Math.floor(gy));
      const i=y*stride+x*5,fx=gx-x,fy=gy-y;
      const sample=j=>lerp(lerp(mesh[j],mesh[j+5],fx),lerp(mesh[j+stride],mesh[j+stride+5],fx),fy);
      a=u-sample(i);b=v-sample(i+1);
    }
    return {u:a,v:b};
  }
  step(dt,pads,pressure,velocity,aspect,hair=1,reduced=false){
    if(!pads&&!this.active)return;
    const {cols,rows,weight,depth,napX,napY,mesh}=this,stride=cols+1;
    weight.fill(0);
    if(pads){
      for(let k=0;k<pads.length;k++){
        const pad=pads[k],from=this.lastPads?.[k]||pad;
        const dist=Math.hypot(pad.x-from.x,(pad.y-from.y)*aspect);
        const samples=dist>.22?1:Math.min(9,1+Math.floor(dist/.018));
        for(let s=1;s<=samples;s++){
          const f=s/samples,px=lerp(from.x,pad.x,f),py=lerp(from.y,pad.y,f);
          const rx=pad.radius,ry=rx*pad.stretch/aspect;
          const x0=Math.max(0,Math.floor((px-rx)*cols)),x1=Math.min(cols,Math.ceil((px+rx)*cols));
          const y0=Math.max(0,Math.floor((py-ry)*rows)),y1=Math.min(rows,Math.ceil((py+ry)*rows));
          for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
            const a=(x/cols-px)/rx,b=(y/rows-py)/ry,d=1-a*a-b*b;
            if(d<=0)continue;
            const i=y*stride+x;
            weight[i]=Math.max(weight[i],d*d*(3-2*d)*pressure*pad.force*(.64+.36*f));
          }
        }
      }
    }
    // Each finger combs its own footprint. The wider pressure on the body
    // below the fur should not turn the rest of that area into a brush.
    this.touch.set(weight);
    // The body beneath the short pile yields over a wider area. This carries a
    // palm near the spine through to the visible silhouette above the fingers.
    if(pads?.length>1){
      const palm=pads[pads.length-1];
      let px=0,py=0;
      for(let i=0;i<pads.length-1;i++){px+=pads[i].x;py+=pads[i].y;}
      px/=pads.length-1;py/=pads.length-1;
      // The knuckles bridge the finger pads and the palm. The broad pressure
      // follows the wrist's rotation even as the fingertips fan on reversal.
      const reach=.208,low=Math.min(palm.x,px)-reach,high=Math.max(palm.x,px)+reach;
      for(let y=0;y<=rows;y++){
        const v=y/rows,t=clamp((palm.y-v)/Math.max(.01,palm.y-py));
        const center=lerp(palm.x,px,t*t*(3-2*t));
        const dy=(v-lerp(palm.y,py,.66))*aspect;
        const spread=Math.max(0,1-dy*dy/.128);
        const column=spread*spread*pressure*.59;
        for(let x=Math.max(0,Math.floor(low*cols));x<=Math.min(cols,Math.ceil(high*cols));x++){
          const side=(x/cols-center)/reach;
          if(Math.abs(side)>=1)continue;
          const i=y*stride+x;
          weight[i]=Math.max(weight[i],column*(1-side*side)**2);
        }
      }
    }
    this.lastPads=pads;
    const load=1-Math.exp(-dt*42),unload=1-Math.exp(-dt*(hair>1?10:14));
    const speed=Math.hypot(velocity.x,velocity.y);
    const travel=speed>.009?1-Math.exp(-speed*9):0;
    const vx=travel*velocity.x/(speed||1),vy=travel*velocity.y/(speed||1);
    const settle=reduced?1.05:hair>1?2.5:1.85;
    let peak=0;
    for(let i=0;i<depth.length;i++){
      const force=weight[i],d=depth[i];
      depth[i]=lerp(d,force,force>d?load:unload);
      const touch=this.touch[i];
      if(hair&&touch>.004){
        this.released[i]=0;
        const sweep=1-Math.exp(-dt*(39+Math.min(3,speed)*51)*touch*travel);
        napX[i]=lerp(napX[i],vx,sweep);
        napY[i]=lerp(napY[i],vy,sweep);
      }else{
        // Smoothstep starts with a gentle lift, then tapers as the tip settles.
        const age=this.released[i],next=Math.min(settle,age+dt);
        const a=Math.min(1,age/settle),b=next/settle;
        const left=(1-a)*(1-a)*(1+2*a),right=(1-b)*(1-b)*(1+2*b);
        const decay=left>1e-6?right/left:0;
        napX[i]*=decay;napY[i]*=decay;this.released[i]=next;
      }
      peak=Math.max(peak,depth[i],Math.abs(napX[i]),Math.abs(napY[i]));
    }
    // A finger can comb a narrow track, but cannot fold the skin into it.
    // Separate the smooth, wider displacement from the five fine nap tracks.
    const tmp=this.horizontal,p=this.pressure;
    for(let y=0;y<=rows;y++)for(let x=0;x<=cols;x++){
      const i=y*stride+x;
      tmp[i]=(depth[i]*6+4*(depth[i-Math.min(x,1)]+depth[i+Math.min(cols-x,1)])+
        depth[i-Math.min(x,2)]+depth[i+Math.min(cols-x,2)])/16;
    }
    for(let y=0;y<=rows;y++){
      const up=Math.min(y,1)*stride,down=Math.min(rows-y,1)*stride;
      const up2=Math.min(y,2)*stride,down2=Math.min(rows-y,2)*stride;
      for(let i=y*stride;i<(y+1)*stride;i++){
        p[i]=(tmp[i]*6+4*(tmp[i-up]+tmp[i+down])+tmp[i-up2]+tmp[i+down2])/16;
      }
    }
    const strength=(reduced?.48:1)*(hair===0?.7:1);
    let left=cols,top=rows,right=-1,bottom=-1;
    for(let y=0;y<=rows;y++)for(let x=0;x<=cols;x++){
      const i=y*stride+x,j=i*5,d=p[i],v=y/rows;
      const gx=(p[i+(x<cols?1:0)]-p[i-(x>0?1:0)])*cols*.5;
      const gy=(p[i+(y<rows?stride:0)]-p[i-(y>0?stride:0)])*rows*.5/aspect;
      // At the outline pressure draws the coat inward. On the back it parts
      // the fur at the edges of each pad and draws the pile along the stroke.
      const rim=.5-v;
      const slope=gx*.56+gy*.83;
      mesh[j]=strength*(napX[i]*d*.005+gx*.00016);
      mesh[j+1]=strength*(napY[i]*d*.005+rim*.102*d+gy*.00013+.005*d)/Math.max(.50,aspect);
      mesh[j+2]=strength*clamp(slope*.018-d*.115,-.29,.24);
      mesh[j+3]=napX[i]*hair*strength;mesh[j+4]=napY[i]*hair*strength;
      if(hair&&x/cols>.27&&(d>.004||Math.abs(napX[i])+Math.abs(napY[i])>.004)){
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
    }
    this.hairBounds=right<left?null:{left:(left-1)/cols,right:(right+1)/cols,top:(top-1)/rows,bottom:(bottom+1)/rows};
    this.active=peak>.001;
    if(!this.active)this.clearContact();
  }
}

// Wrist and fingertip landmarks are in the local coordinates of each atlas.
// Both styles use the same 25 poses from spread fingers through a closed grip.
const armStyles={
  watch:{
    width:1,length:1,height:552,cuffY:533,cuffWidth:173,
    tips:[
      [[58,224],[92,77],[196,41],[277,62],[363,137]],
      [[46,227],[73,96],[112,79],[169,82],[254,131]],
      [[135,222],[171,198],[233,195],[287,201],[335,222]]
    ]
  },
  pearl:{
    width:.82,length:.95,height:600,cuffY:584,cuffWidth:186,
    tips:[
      [[50,223],[75,68],[187,33],[274,55],[364,137]],
      [[45,219],[70,95],[112,74],[171,76],[260,137]],
      [[135,217],[173,192],[233,189],[285,194],[341,222]]
    ]
  }
};
export const armChoice=value=>value==='pearl'?'pearl':'watch';
export class PettingHand{
  constructor(style){this.setStyle(style);this.reset();}
  setStyle(style){
    this.style=armChoice(style);
    this.profile=armStyles[this.style];
  }
  reset(){
    this.x=0;this.y=0;this.alpha=0;this.curl=0;this.grasp=0;this.reach=0;this.vx=0;this.vy=0;
    this.stroke=.50;this.strokeTarget=.50;this.forearm=.50;this.elbow=.50;this.frame=6;this.turnX=null;this.heading=0;this.angle=-.32;
  }
  steer(input,span,dt){
    // Integrate signed travel from the most recent reversal. This responds to a
    // slow stroke and holds the fingers steady through a pause or pointer jitter.
    if(this.turnX===null)this.turnX=input.x;
    if(this.heading===0&&Math.abs(input.x-this.turnX)>span*.003){
      this.heading=Math.sign(input.x-this.turnX);
    }
    if(this.heading!==0){
      const advance=(input.x-this.turnX)*this.heading/span;
      if(advance>0){
        this.turnX=input.x;
        this.strokeTarget=clamp(this.strokeTarget+this.heading*advance/.075);
      }else if(advance<-.006){
        this.heading=-this.heading;
        this.strokeTarget=clamp(this.strokeTarget+this.heading*(-advance-.006)/.075);
        this.turnX=input.x;
      }
    }
    this.stroke=follow(this.stroke,this.strokeTarget,dt,21);
  }
  update(dt,input,body){
    const tail=input?.zone==='tail';
    if(input){
      if(this.alpha<.025){this.x=input.x;this.y=input.y;this.turnX=null;this.heading=0;}
      const lastX=this.x,lastY=this.y;
      this.x=follow(this.x,input.x,dt,49);this.y=follow(this.y,input.y,dt,49);
      const elapsed=Math.max(dt,.001);
      this.vx=follow(this.vx,clamp((this.x-lastX)/(body.w*elapsed),-2.5,2.5),dt,19);
      this.vy=follow(this.vy,clamp((this.y-lastY)/(body.w*elapsed),-2.5,2.5),dt,19);
      if(!tail)this.steer(input,body.w,dt);
    }else{this.vx=follow(this.vx,0,dt,14);this.vy=follow(this.vy,0,dt,14);}
    if(!input||tail){this.turnX=null;this.heading=0;}
    this.grasp=clamp(this.grasp+dt*(tail?7.6:-5.9));
    this.curl=ease(this.grasp);
    const reach=clamp((this.x-(body.x||0))/body.w-.54,-.5,.88);
    this.reach=follow(this.reach,reach,dt,7.4);
    const wrist=lerp(-.61,-.025,this.stroke);
    this.angle=follow(this.angle,lerp(wrist,-.035+.10*clamp(this.vy,-1,1),this.curl),dt,20);
    this.alpha=follow(this.alpha,input?1:0,dt,input?28:12);
    this.forearm=follow(this.forearm,this.stroke,dt,12);
    this.elbow=follow(this.elbow,this.forearm,dt,6.8);
    this.frame=Math.round(12*lerp(this.stroke,2,this.curl));
    const scale=body.w*.236/378;
    this.scaleX=scale*this.profile.width;this.scaleY=scale*this.profile.length;
    this.width=496*this.scaleX;this.height=this.profile.height*this.scaleY;
    this.anchorY=lerp(lerp(157,176,this.stroke),224,this.curl);
  }
  point(u,v){
    const dx=(u-220)*this.scaleX,dy=(v-this.anchorY)*this.scaleY;
    const c=Math.cos(this.angle),s=Math.sin(this.angle);
    return {x:this.x+c*dx-s*dy,y:this.y+s*dx+c*dy};
  }
  pads(body){
    const {tips:fingertipKeys,width,length}=this.profile;
    const phase=this.frame/12,key=Math.min(1,Math.floor(phase)),f=phase-key;
    const pad=(u,v,r,stretch,force)=>{
      const p=this.point(u,v);
      return {x:(p.x-body.x)/body.w,y:(p.y-body.y)/body.h,radius:r*width,stretch:stretch*length/width,force};
    };
    const tips=fingertipKeys[key].map(([x,y],i)=>{
      const next=fingertipKeys[key+1][i];
      return pad(lerp(x,next[0],f),lerp(y,next[1],f)+9,.031,1.25,.96);
    });
    return [...tips,pad(229,296,.102,1.03,.84)];
  }
  armRow(t,sceneHeight){
    const cuff=this.point(264,this.profile.cuffY);
    const span=Math.max(this.width*.97,sceneHeight-cuff.y+this.width*.24);
    // Slopes in screen space from cuff to elbow. The bend at mid-forearm and
    // the slower elbow response remain visible even at the reversal point.
    const upper=lerp(.54,-.012,this.forearm)*(1-this.curl)-.07*this.reach;
    const lower=lerp(.08,-.105,this.elbow)*(1-this.curl)-.23*this.reach;
    const belly=lerp(.12,-.045,this.elbow)*(1-this.curl);
    const x=cuff.x+span*(upper*t+(lower-upper)*t*t*.5+belly*t*t*(1-t));
    const slope=upper+(lower-upper)*t+belly*(2*t-3*t*t);
    const angle=lerp(this.angle,-Math.atan(slope),clamp(t*4));
    const width=this.scaleX*this.profile.cuffWidth*(1+.54*Math.sin(t*1.6))*(1+.035*Math.sin(t*18)*Math.sin(t*Math.PI));
    return {x,y:cuff.y+span*t,width,angle};
  }
}

const ease=t=>(t=clamp(t),t*t*(3-2*t));
export class Glance{
  constructor(){this.value=0;this.start=0;this.initial=0;this.event=null;}
  step(time,event,reduced,alert=false){
    if(event!==this.event){
      this.event=event;this.start=time;this.initial=this.value;
    }
    const age=time-this.start;
    if(event!=null){
      const pause=reduced?0:alert?.03:.10,raise=reduced?.53:alert?.56:.96;
      this.value=lerp(this.initial,1,ease((age-pause)/raise));
    }else this.value=this.initial*(1-ease(age/(reduced?.32:.87)));
    return this.value;
  }
}
