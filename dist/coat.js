import {clamp,lerp} from './model.js';

const surface=(w,h)=>{
  if(typeof document==='undefined')return new OffscreenCanvas(w,h);
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  return canvas;
};
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
// Eye landmarks in resting, listening and looking poses, in the registered head atlas.
const eyes=[
  [[.104,.762,.038,.676],[.132,.758,.040,.594],[.204,.722,.067,.591]],
  [[.098,.708,.042,.642],[.149,.714,.047,.603],[.218,.677,.097,.565]],
  [[.098,.810,.037,.73],[.147,.791,.034,.621],[.182,.770,.051,.625]]
];
export function appearance(source,coat,part='body',bodyWidth=source.width,pose=0){
  const c=surface(source.width,source.height),g=c.getContext('2d',{willReadFrequently:true});g.drawImage(source,0,0);
  const data=g.getImageData(0,0,c.width,c.height),p=data.data,base=rgb(coat.base),dark=rgb(coat.dark);
  const tail=part==='tail',keys=eyes[coat.shape],stage=pose<.5?0:1,blend=pose*2-stage;
  const gaze=keys[stage].map((value,i)=>lerp(value,keys[stage+1][i],blend));
  const shaded=coat.pattern===5;
  const darkFur=clamp((117-base[1])/75);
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
    let mix=0;
    if(shaded){
      const face=clamp((.34-u)*4.8);
      const edgeTint=clamp((Math.abs(v-.5)*.8-.28)*2)*.25;
      mix=tail ? .86 : clamp(face+edgeTint);
    }
    // A broad window light grazes the upper flank. Preserve highlights in
    // pale coats and give dark fibres a neutral reflection above the pigment.
    const ridge=tail?.24:.29+.085*Math.sin(u*7.4);
    const across=(v-ridge)/(tail?.26:.21);
    const silk=1/(1+across*across);
    const gain=(.31+light*1.46)*(1.01-.135*v+.069*silk);
    const glint=darkFur*(.43+silk)*Math.max(0,light-.24)**2*129;
    for(let k=0;k<3;k++){
      const value=lerp(base[k],dark[k],mix)*gain+glint;
      const tone=coat.shape===2?p[j+k]*.97:value<209?value:209+46*(value-209)/(value-163);
      p[j+k]=lerp(tone,p[j+k],irisMix);
    }
  }
  g.putImageData(data,0,0);return c;
}

// The pose sheets and the base share the same pixel coordinates at full
// resolution. Only the changing left half is stored, one coat at a time.
export function prepareHead(atlas,coat,frame,width,height,hd,rest){
  const cols=hd?4:7,cell=hd?frame%7:frame;
  const w=atlas.width/cols,h=atlas.height/(hd?2:3);
  const slice=surface(w,h),g=slice.getContext('2d',{willReadFrequently:true});
  g.drawImage(atlas,cell%cols*w,Math.floor(cell/cols)*h,w,h,0,0,w,h);
  const head=appearance(slice,coat,'body',width*h/height,frame/20);
  const scaled=h===height?head:surface(Math.round(w*height/h),height);
  const ctx=scaled.getContext('2d',{willReadFrequently:true});
  if(scaled!==head)ctx.drawImage(head,0,0,scaled.width,height);
  const pose=ctx.getImageData(0,0,scaled.width,height);
  return joinCoat(pose,rest,coat.shape,frame,width);
}

// Posterior outline of the ear, cheek and ruff at ten equally spaced
// heights. The three columns of poses correspond to rest, listen and turn.
// Outside this curve use the same coat on every frame. It follows the
// shoulder grid, so the fur never slides sideways with a passing ear.
const collars=[
  [[.17,.17,.20,.275,.315,.34,.35,.337,.315,.283,.27],
   [.18,.18,.245,.31,.346,.36,.36,.34,.30,.26,.25],
   [.19,.205,.305,.39,.434,.44,.411,.396,.362,.29,.26]],
  [[.17,.18,.225,.29,.32,.344,.34,.329,.28,.25,.24],
   [.18,.19,.25,.315,.347,.37,.361,.327,.285,.25,.24],
   [.18,.212,.318,.39,.427,.431,.415,.386,.335,.285,.26]],
  [[.14,.15,.20,.247,.281,.297,.312,.32,.315,.298,.265],
   [.15,.16,.195,.245,.287,.32,.332,.326,.302,.255,.245],
   [.15,.18,.238,.32,.381,.401,.396,.345,.301,.248,.23]]
];

const smooth=t=>(t=clamp(t),t*t*(3-2*t));

// Thin vertical slivers from the atlas occasionally stick up through the
// outer ear and temple. Open only the alpha channel across those columns.
function trimEar(pixels,bodyWidth){
  const {data,width,height}=pixels;
  const radius=Math.max(2,Math.round(bodyWidth*.0035)),limit=Math.floor(bodyWidth*.097);
  const low=new Uint8Array(limit+radius);
  for(let y=0;y<height*.57;y++){
    const start=4*width*y+3;
    for(let x=0;x<low.length;x++){
      let a=255;
      for(let k=Math.max(0,x-radius);k<=x+radius&&a;k++)a=Math.min(a,data[start+4*k]);
      low[x]=a;
    }
    for(let x=0;x<limit;x++){
      const j=start+x*4;
      if(!data[j])continue;
      let a=0;
      for(let k=Math.max(0,x-radius);k<=x+radius&&a<255;k++)a=Math.max(a,low[k]);
      data[j]=a;
    }
  }
}

export function joinCoat(pose,rest,shape,frame,bodyWidth){
  const {data:p,width:w,height:h}=pose,src=rest.data;
  const keys=collars[shape],stage=frame<10?0:1,t=frame/10-stage;
  const softness=shape===1?.087:shape===2?.058:.075;
  const radius=Math.max(1,Math.round(bodyWidth/620))*4;
  const stride=w*radius;
  // Mid-turn atlas frames lose more high frequencies than the endpoints.
  // Use the original luminance around each texel, excluding silhouette pixels.
  const gain=shape===2?0:.16+.24*Math.sin(t*Math.PI)**4;
  trimEar(pose,bodyWidth);
  const unfiltered=gain?p.slice():null;
  for(let y=0;y<h;y++){
    const v=y/h,k=Math.floor(v*10);
    const section=key=>lerp(key[k],key[k+1],v*10-k);
    // Never let a row of the seam intersect the moving silhouette twice.
    // The outer edges of the neckline must blend along x alone.
    const interior=smooth((v-.24)/.13)*smooth((.83-v)/.13);
    const edge=lerp(.346,lerp(section(keys[stage]),section(keys[stage+1]),t),interior);
    const start=edge-.016,end=edge+softness;
    const right=Math.min(w,Math.ceil(end*bodyWidth)),tail=(y*w+right)*4;
    const row=y*rest.width*4;
    p.set(src.subarray(row+4*right,row+4*w),tail);
    for(let x=Math.floor(.10*bodyWidth);x<right;x++){
      const i=(y*w+x)*4,j=row+x*4;
      const u=x/bodyWidth;
      if(gain&&p[i+3]>249&&i>stride&&i+stride+3<p.length){
        const q=unfiltered;
        if(Math.min(q[i+3-radius],q[i+3+radius],q[i+3-stride],q[i+3+stride])>248){
          const band=smooth((u-.10)/.16);
          const detail=q[i+1]-(q[i+1-radius]+q[i+1+radius]+q[i+1-stride]+q[i+1+stride])*.25;
          const light=clamp(detail,-40,40)*band*gain;
          for(let c=0;c<3;c++)p[i+c]+=light;
        }
      }
      if(u<start)continue;
      // At the outline keep a single silhouette rather than two ghost edges.
      const a=p[i+3],b=src[j+3];
      let mix=smooth((u-start)/(end-start));
      if(a<245||b<245)mix=smooth((mix-.25)/.5);
      const alpha=lerp(a,b,mix);
      if(alpha>0)for(let c=0;c<3;c++)p[i+c]=lerp(p[i+c],src[j+c],mix*b/alpha);
      p[i+3]=alpha;
    }
  }
  return pose;
}
