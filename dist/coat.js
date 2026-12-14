import {clamp,lerp} from './model.js';

const surface=(w,h)=>{
  if(typeof document==='undefined')return new OffscreenCanvas(w,h);
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  return canvas;
};
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const noise=(x,y)=>{const z=Math.sin(x*127.1+y*311.7)*43758.5453;return z-Math.floor(z);};
// Eye landmarks in resting, listening and looking poses, in the registered head atlas.
const eyes=[
  [[.104,.762,.038,.676],[.132,.758,.040,.594],[.204,.722,.067,.591]],
  [[.098,.708,.042,.642],[.149,.714,.047,.603],[.218,.677,.097,.565]],
  [[.098,.810,.037,.73],[.147,.791,.034,.621],[.182,.770,.051,.625]]
];
export function appearance(source,coat,part='body',bodyWidth=source.width,pose=0){
  const c=surface(source.width,source.height),g=c.getContext('2d',{willReadFrequently:true});g.drawImage(source,0,0);
  const data=g.getImageData(0,0,c.width,c.height),p=data.data,base=rgb(coat.base),dark=rgb(coat.dark),cream=[230,222,200],ginger=[181,115,53];
  const tail=part==='tail',keys=eyes[coat.shape],stage=pose<.5?0:1,blend=pose*2-stage;
  const gaze=keys[stage].map((value,i)=>lerp(value,keys[stage+1][i],blend));
  const shaded=coat.pattern===4||coat.pattern===5;
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
    const j=(y*c.width+x)*4;if(!p[j+3])continue;
    // Narrow diffuse matte halos while retaining low-coverage individual hairs.
    const coverage=p[j+3]/255;
    const edge=clamp((coverage-.19)/.64);
    const contour=coat.shape===1?.60:.89;
    p[j+3]=255*lerp(coverage,edge*edge*(3-2*edge),contour);
    const u=x/bodyWidth,v=y/c.height,r=p[j],green=p[j+1],blue=p[j+2];
    // Keep the local colours and contrast of the photographed eyes across coats.
    let irisMix=0;
    if(pose>0&&!tail&&u<.33&&v>.4){
      for(let eye=0;eye<4;eye+=2){
        const ex=(u-gaze[eye])/.038,ey=(v-gaze[eye+1])/.047;
        const tint=clamp((green-blue-5)/12)*clamp((green-r+15)/12);
        const pupil=clamp((52-Math.max(r,green,blue))/25);
        irisMix=Math.max(irisMix,clamp((1-ex*ex-ey*ey)*2.4)*Math.max(tint,pupil)*clamp(pose*2));
      }
    }
    const light=(p[j]*.25+p[j+1]*.6+p[j+2]*.15)/255;
    const bu=tail?.82+u*.32:u,bv=.5+(v-.5)*.8;
    let mix=0,color=base;
    if(coat.pattern===2){const blobs=Math.sin(bu*13+Math.cos(bv*9)*2)+Math.sin(bv*13-bu*5);if(blobs>.25){mix=clamp((blobs-.25)*2);color=bu>.53?ginger:dark;}else color=cream;}
    if(coat.pattern===3){const white=(Math.sin(bu*12+bv*4)>0.65&&bv>.42)||bu<.08;color=white?cream:base;}
    if(coat.pattern===4){mix=clamp((Math.sin(bu*43+bv*28)+Math.sin(bv*30-bu*13)-.35)*1.1);mix*=.6+.4*noise(u*22,v*12);}
    if(coat.pattern===5)mix=tail?.86:clamp((.34-bu)*4.8)+clamp((Math.abs(bv-.5)-.28)*2)*.25;
    // A broad window light grazes the upper flank. Preserve highlights in
    // pale coats and give dark fibres a neutral reflection above the pigment.
    const ridge=tail?.24:.29+.085*Math.sin(u*7.4);
    const across=(v-ridge)/(tail?.26:.21);
    const silk=1/(1+across*across);
    const darkFur=clamp((117-color[1])/75);
    const gain=(.31+light*1.46)*(1.01-.135*v+.069*silk);
    const glint=darkFur*(.43+silk)*Math.max(0,light-.24)**2*129;
    for(let k=0;k<3;k++){
      let b=color[k];
      if(shaded)b=lerp(b,dark[k],clamp(mix));
      if(coat.pattern===2)b=lerp(cream[k],color[k],mix);
      const value=b*gain+glint;
      const tone=coat.shape===2?p[j+k]*.97:value<209?value:209+46*(value-209)/(value-163);
      p[j+k]=lerp(tone,p[j+k],irisMix);
    }
  }
  g.putImageData(data,0,0);return c;
}

// The pose sheets and the base share the same pixel coordinates at full
// resolution. Only the changing left half is stored, one coat at a time.
export function prepareHead(atlas,coat,frame,width,height,hd){
  const cols=hd?4:7,cell=hd?frame%7:frame;
  const w=atlas.width/cols,h=atlas.height/(hd?2:3);
  const slice=surface(w,h),g=slice.getContext('2d',{willReadFrequently:true});
  g.drawImage(atlas,cell%cols*w,Math.floor(cell/cols)*h,w,h,0,0,w,h);
  const head=appearance(slice,coat,'body',width*h/height,frame/20);
  if(h===height)return head.getContext('2d').getImageData(0,0,w,h);
  const scaled=surface(Math.round(w*height/h),height);
  const ctx=scaled.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(head,0,0,scaled.width,height);
  return ctx.getImageData(0,0,scaled.width,height);
}
