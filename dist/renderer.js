import {appearance,prepareHead} from './coat.js?v=2';
import {clamp,lerp,follow,Tail,REACTIONS,IdleMotion} from './model.js';
import {CoatSurface,PettingHand,Glance,armChoice} from './contact.js?v=2';
import {Gaze,EyeRig} from './gaze.js';
import {TailRibbon,tailSocket} from './tail-renderer.js';
import {GuardHairs,HairGPU} from './guard-hairs.js?v=2';
const surface=(w,h)=>{const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c;};
const image=src=>new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(new Error('无法加载素材 '+src));i.src=src;});
function cut(image,x,y,w,h,trim=true){
  const c=surface(w,h),ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,x,y,w,h,0,0,c.width,c.height);
  if(!trim)return c;
  const p=ctx.getImageData(0,0,c.width,c.height).data;let l=c.width,r=0,t=c.height,b=0;
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){if(p[(y*c.width+x)*4+3]>30){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}}
  l=Math.max(0,l-3);t=Math.max(0,t-3);r=Math.min(c.width-1,r+3);b=Math.min(c.height-1,b+3);
  const out=surface(r-l+1,b-t+1);out.getContext('2d').drawImage(c,l,t,out.width,out.height,0,0,out.width,out.height);return out;
}
function fitPixels(width,height,ratio,maxPixels){
  const scale=Math.min(ratio,Math.sqrt(maxPixels/Math.max(1,width*height)),4096/Math.max(1,width,height));
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale)),scale};
}
function hitMask(sprite){
  const mask=surface(Math.min(320,sprite.width),Math.min(320,sprite.width)*sprite.height/sprite.width);
  const g=mask.getContext('2d',{willReadFrequently:true});g.drawImage(sprite,0,0,mask.width,mask.height);
  return g.getImageData(0,0,mask.width,mask.height);
}

// Project the rendered silhouette onto the cushion. Use a small mask for
// soft shadows, and let only the lifted end move away from the contact spot.
class CushionShadow{
  constructor(body){
    const h=Math.round(224*body.height/body.width)+24;
    this.mask=surface(248,h);this.penumbra=surface(248,h);
    this.context=this.mask.getContext('2d');
    this.blur=this.penumbra.getContext('2d');
    const ramp=this.context.createLinearGradient(0,0,190,0);
    ramp.addColorStop(0,'#000');ramp.addColorStop(.32,'#000');
    ramp.addColorStop(.80,'rgba(0,0,0,0)');ramp.addColorStop(1,'rgba(0,0,0,0)');
    this.ramp=ramp;
    this.update(body,0);
  }
  update(body,height){
    const {mask,context:c,blur:g}=this,w=mask.width,h=mask.height;
    c.clearRect(0,0,w,h);
    c.drawImage(body,12,12,w-24,h-24);
    c.globalCompositeOperation='source-in';c.fillStyle='#000';c.fillRect(0,0,w,h);
    c.globalCompositeOperation='source-over';
    g.clearRect(0,0,w,h);
    g.filter='blur(2px)';g.drawImage(mask,0,0);g.filter='none';
    if(height>0){
      g.globalCompositeOperation='destination-out';g.globalAlpha=height;
      g.fillStyle=this.ramp;g.fillRect(0,0,w,h);
      g.globalCompositeOperation='source-over';
      c.globalCompositeOperation='destination-in';c.fillStyle=this.ramp;c.fillRect(0,0,w,h);
      c.globalCompositeOperation='source-over';
      g.globalAlpha=height*.83;g.filter='blur(3.5px)';
      g.drawImage(mask,2.5*height,4.5*height);g.globalAlpha=1;
    }
    g.filter='none';
    this.height=height;
  }
  draw(g,body,rendered,b,field,frame){
    const {neck,mesh,cols,rows}=field;
    const height=clamp(neck.extension*.8+neck.load*.2);
    const i=(Math.round(.74*rows)*(cols+1)+Math.round(.14*cols))*5;
    // Keep the shadow when movement is subpixel at mask resolution.
    if((height||this.height)&&(frame!==this.frame||Math.abs(height-this.height)>.055||
      Math.abs(mesh[i]-this.x)>.003||Math.abs(mesh[i+1]-this.y)>.005||!height)){
      this.update(height?rendered:body,height);
      this.frame=frame;this.x=mesh[i];this.y=mesh[i+1];
    }
    const padX=b.w*12/224,padY=b.h*12/(this.mask.height-24);
    g.save();g.globalAlpha=.23;
    g.drawImage(this.penumbra,b.x-padX+b.w*.005,b.y-padY+b.w*.013,b.w+2*padX,b.h+2*padY);
    g.restore();
  }
}
export class ElasticSurface {
  constructor(){
    this.canvas=surface(900,450);
    this.cols=82;this.rows=46;
    try{
      this.gl=this.canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:false,powerPreference:'low-power'});
      if(!this.gl){this.useCanvas();return;}
      this.initGL();
    }catch(error){
      this.warning=error.message;
      console.warn('猫咪绘图已切换到兼容模式：',error.message);
      this.useCanvas();
    }
  }
  useCanvas(){
    this.canvas=surface(900,450);this.gl=null;this.ctx=this.canvas.getContext('2d');
  }
  initGL(){
    const gl=this.gl;
    const vertex=`
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      attribute vec2 aUV, delta, nap; attribute float shade;
      uniform float breath, jaw;
      varying vec2 uv, pile; varying float light;
      void main(){
        uv=aUV; pile=nap; light=shade;
        vec2 pos=aUV+delta;
        pos.y+=(aUV.y-.52)*breath*sin(3.14159*aUV.x);
        vec2 muzzle=(aUV-vec2(.103,.845))*vec2(15.,13.);
        pos.y+=jaw*.026*exp(-dot(muzzle,muzzle));
        gl_Position=vec4(pos.x*2.-1.,1.-pos.y*2.,0.,1.);
      }`;
    const fragment=`
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      uniform sampler2D tex, fibers;
      uniform float fiberOpacity;
      varying vec2 uv,pile; varying float light;
      void main(){
        vec2 flow=pile*vec2(.003,.0045);
        vec4 color=texture2D(tex,clamp(uv-flow,0.,1.));
        if(fiberOpacity>0.){
          vec4 strands=texture2D(fibers,uv)*fiberOpacity;
          color.rgb=color.rgb*(1.-strands.a)+strands.rgb*color.a;
        }
        vec3 detail=texture2D(tex,clamp(uv-flow*.62,0.,1.)).rgb;
        float sheen=dot(pile,vec2(.083,-.092));
        float gloss=max(0.,sheen)*.43*color.a;
        color.rgb=color.rgb*(1.+light+sheen)+(color.rgb-detail)*min(length(pile)*.36,.42)+gloss;
        color.rgb=clamp(color.rgb,vec3(0.),vec3(color.a));
        gl_FragColor=color;
      }`;
    const program=gl.createProgram();
    for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(type);gl.shaderSource(shader,src);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const uv=[],indices=[],{cols,rows}=this;
    for(let y=0;y<=rows;y++)for(let x=0;x<=cols;x++){
      uv.push(x/cols,y/rows);
      if(x<cols&&y<rows){const a=y*(cols+1)+x;indices.push(a,a+1,a+cols+1,a+1,a+cols+2,a+cols+1);}
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(uv),gl.STATIC_DRAW);
    const attr=(name,size,stride,offset)=>{
      const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc,size,gl.FLOAT,false,stride,offset);
    };
    attr('aUV',2,0,0);
    this.dynamic=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.dynamic);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(uv.length/2*5),gl.DYNAMIC_DRAW);
    attr('delta',2,20,0);attr('shade',1,20,8);attr('nap',2,20,12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);this.count=indices.length;
    this.texUniform=gl.getUniformLocation(program,'tex');this.breath=gl.getUniformLocation(program,'breath');this.jaw=gl.getUniformLocation(program,'jaw');
    this.fiberUniform=gl.getUniformLocation(program,'fibers');
    this.opacity=gl.getUniformLocation(program,'fiberOpacity');
    this.fiberSource=null;
    this.texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.texture);
    for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);
    for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
    if(this.listenersInstalled)return;
    this.listenersInstalled=true;
    this.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.lost=true;this.source=null;});
    this.canvas.addEventListener('webglcontextrestored',()=>{try{this.initGL();this.lost=false;}catch{this.useCanvas();}});
  }
  draw(sprite,state,time,reduced,pixels){
    const w=pixels?.width??sprite.width*2,h=pixels?.height??sprite.height*2;
    if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;}
    const breath=reduced?0:.007*Math.sin(time*1.55),field=state.field;
    const active=field?.active||field?.earActive||field?.headActive;
    if(!this.gl||this.lost){
      const target=this.gl?(this.fallback??=surface(w,h)):this.canvas;
      if(target.width!==w||target.height!==h){target.width=w;target.height=h;}
      const c=target.getContext('2d');c.imageSmoothingQuality='high';c.clearRect(0,0,w,h);
      // Scale only once. Clearing a fractional rectangle over the scaled body
      // leaves a hairline seam around a moving ear on the 2D fallback.
      const body=field&&(active||state.jaw)?this.canvasPose(sprite,field,state.jaw||0):sprite;
      c.save();c.translate(0,-h*breath*.48);c.scale(1,1+breath);c.drawImage(body,0,0,w,h);
      c.restore();
      return target;
    }
    const g=this.gl;
    g.viewport(0,0,w,h);g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT);
    // Attach resting strands to the same grid as the coat. The independent
    // hair renderer takes over only when the fingers bend individual tips.
    if(state.fibers&&this.fiberSource!==state.fibers){
      g.activeTexture(g.TEXTURE1);
      if(!this.fiberSource){
        this.fiberTexture=g.createTexture();g.bindTexture(g.TEXTURE_2D,this.fiberTexture);
        for(const k of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,k,g.LINEAR);
        for(const k of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,k,g.CLAMP_TO_EDGE);
        g.uniform1i(this.fiberUniform,1);
      }
      g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
      g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,state.fibers.restingLayer());
      this.fiberSource=state.fibers;
      g.activeTexture(g.TEXTURE0);
    }
    g.uniform1f(this.opacity,state.fibers?.67:0);
    const base=sprite.base||sprite;
    if(this.source!==base||this.uploadedFrame!==sprite.poseFrame||this.uploadedHead!==sprite.headPixels){
      g.bindTexture(g.TEXTURE_2D,this.texture);g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
      if(this.source!==base||!sprite.headPixels){
        g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,base);
      }
      if(sprite.headPixels)g.texSubImage2D(g.TEXTURE_2D,0,0,0,g.RGBA,g.UNSIGNED_BYTE,sprite.headPixels);
      this.source=base;this.uploadedFrame=sprite.poseFrame;this.uploadedHead=sprite.headPixels;
    }
    if(sprite.eyes)for(const {x,y,pixels} of sprite.eyes){
      g.texSubImage2D(g.TEXTURE_2D,0,x,y,g.RGBA,g.UNSIGNED_BYTE,pixels);
    }
    if(field&&(active||this.wasActive)){
      g.bindBuffer(g.ARRAY_BUFFER,this.dynamic);g.bufferSubData(g.ARRAY_BUFFER,0,field.mesh);
    }
    this.wasActive=!!active;
    g.uniform1i(this.texUniform,0);g.uniform1f(this.breath,breath);g.uniform1f(this.jaw,state.jaw||0);
    g.drawElements(g.TRIANGLES,this.count,g.UNSIGNED_SHORT,0);return this.canvas;
  }
  canvasPose(sprite,field,jaw){
    // Warp just the contacted area; the untouched fur stays at full resolution.
    const sw=sprite.width,sh=sprite.height;
    if(!this.cpu||this.cpu.width!==sw||this.cpu.height!==sh){
      this.cpu=surface(sw,sh);this.cpuContext=this.cpu.getContext('2d');
      this.cpuPixels=this.cpuContext.createImageData(sw,sh);
      this.pixelSource=null;
    }
    if(this.pixelSource!==sprite||this.pixelFrame!==sprite.poseFrame){
      this.pixelSource=sprite;this.pixelFrame=sprite.poseFrame;
      this.srcPixels=sprite.getContext('2d').getImageData(0,0,sw,sh);
      this.cpuContext.putImageData(this.srcPixels,0,0);
    }else{
      if(sprite.eyes)for(const {x,y,pixels} of sprite.eyes){
        const stride=pixels.width*4;
        for(let row=0;row<pixels.height;row++){
          this.srcPixels.data.set(pixels.data.subarray(row*stride,(row+1)*stride),((y+row)*sw+x)*4);
        }
        this.cpuContext.putImageData(pixels,x,y);
      }
      if(this.dirty)this.cpuContext.putImageData(this.srcPixels,0,0,...this.dirty);
    }
    this.dirty=null;
    const out=this.cpuPixels.data,src=this.srcPixels.data,{cols,rows,mesh}=field,stride=(cols+1)*5;
    let x0=cols,x1=0,y0=rows,y1=0;
    for(let y=0;y<=rows;y++)for(let x=0;x<=cols;x++){
      const i=(y*(cols+1)+x)*5;
      if(Math.abs(mesh[i+2])+Math.abs(mesh[i])+Math.abs(mesh[i+1])+Math.abs(mesh[i+3])+Math.abs(mesh[i+4])<.0002)continue;
      x0=Math.min(x0,x-1);x1=Math.max(x1,x+1);y0=Math.min(y0,y-1);y1=Math.max(y1,y+1);
    }
    if(jaw){x0=0;x1=Math.max(x1,.27*cols);y0=Math.min(y0,.60*rows);y1=rows;}
    if(x1<=x0||y1<=y0)return sprite;
    // Also bound the work on unusually large displays without downsampling the rest of the cat.
    x0=Math.max(0,Math.floor(x0*sw/cols));x1=Math.min(sw,Math.ceil(x1*sw/cols));
    y0=Math.max(0,Math.floor(y0*sh/rows));y1=Math.min(sh,Math.ceil(y1*sh/rows));
    for(let y=y0;y<y1;y++){
      const gy=y*rows/sh,iy=Math.floor(gy),fy=gy-iy;
      for(let x=x0;x<x1;x++){
        const gx=x*cols/sw,ix=Math.floor(gx),fx=gx-ix,j=iy*stride+ix*5;
        const interpolate=k=>lerp(lerp(mesh[j+k],mesh[j+5+k],fx),lerp(mesh[j+stride+k],mesh[j+stride+5+k],fx),fy);
        const napX=interpolate(3),napY=interpolate(4);
        const sx=clamp(x-(interpolate(0)+.003*napX)*sw,0,sw-1);
        const jawOffset=jaw&&x<sw*.27&&y>sh*.60?jaw*.026*Math.exp(-(((x/sw-.103)*15)**2+((y/sh-.845)*13)**2)):0;
        const sy=clamp(y-(interpolate(1)+.0045*napY+jawOffset)*sh,0,sh-1);
        const xx=Math.floor(sx),yy=Math.floor(sy),rx=sx-xx,ry=sy-yy;
        const k=(yy*sw+xx)*4,to=(y*sw+x)*4,kx=xx<sw-1?4:0,ky=yy<sh-1?sw*4:0;
        const sheen=.083*napX-.092*napY,shade=1+interpolate(2)+sheen,gloss=Math.max(0,sheen)*110;
        // Blend in premultiplied space to keep moving whiskers and the outline clean.
        const a=(1-rx)*(1-ry)*src[k+3],b=rx*(1-ry)*src[k+kx+3];
        const d=(1-rx)*ry*src[k+ky+3],e=rx*ry*src[k+kx+ky+3];
        const alpha=a+b+d+e;out[to+3]=alpha;
        if(alpha)for(let n=0;n<3;n++){
          const j=k+n;
          out[to+n]=(a*src[j]+b*src[j+kx]+d*src[j+ky]+e*src[j+kx+ky])*shade/alpha+gloss;
        }
      }
    }
    this.dirty=[x0,y0,x1-x0,y1-y0];
    this.cpuContext.putImageData(this.cpuPixels,0,0,...this.dirty);
    return this.cpu;
  }
}
export class CatRoom {
  constructor(canvas){
    this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false});
    this.elastic=new ElasticSurface();this.tail=new Tail();this.hand=new PettingHand();
    this.arms=new Map();
    if(this.elastic.gl){try{this.hairGPU=new HairGPU();}catch{this.hairGPU=null;}}
    this.field=new CoatSurface(this.elastic.cols,this.elastic.rows);this.glance=new Glance();
    this.idle=new IdleMotion();
    this.cache=new Map();this.poseCache=new Map();
    this.state={load:0,field:this.field};this.night=0;this.particles=[];this.ready=false;
  }
  async load(style){
    const preferred=armChoice(style);
    const [cats,arm,room,short,long,tail,...glances]=await Promise.all([
      image('./assets/cats.png'),this.setArm(preferred).catch(()=>this.setArm(preferred==='pearl'?'watch':'pearl')),image('./assets/room.png'),
      ...['fur-0','fur-1','fur-tail','glance-0','glance-1','glance-2'].map(name=>image('./assets/'+name+'.webp'))
    ]);
    const cw=cats.width/3,ch=cats.height/2;
    this.bodies=[short,long,cut(cats,2*cw,0,cw,ch)];
    this.tailSprite=tail;this.bareTail=cut(cats,2*cw,ch,cw,ch);
    this.glances=glances;
    this.room=room;this.ready=true;
    return arm;
  }
  async setArm(value){
    const style=armChoice(value);
    this.requestedArm=style;
    if(!this.arms.has(style)){
      const atlas=image('./assets/'+style+'-hand.webp');
      const sleeve=image(style==='pearl'?'./assets/ivory-sleeve.webp':'./assets/knit-sleeve.webp');
      this.arms.set(style,Promise.all([atlas,sleeve]).catch(error=>{
        this.arms.delete(style);
        throw error;
      }));
    }
    let atlas,sleeve;
    try{
      [atlas,sleeve]=await this.arms.get(style);
    }catch(error){
      if(this.requestedArm===style)this.requestedArm=this.hand.style;
      throw error;
    }
    // A slower request must never overwrite a more recent choice.
    if(this.requestedArm!==style)return;
    this.handAtlas=atlas;this.sleeve=sleeve;this.hand.setStyle(style);
    return style;
  }
  prepareGlance(){
    if(this.preparing)return this.preparing;
    const {coat,poseCache:cache,rest}=this,{width,height}=this.sprites.body;
    this.preparing=new Promise(resolve=>{
      let worker;
      const stop=()=>{worker?.terminate();worker=null;};
      this.cancelPreparation=()=>{stop();resolve();};
      const fallback=()=>{
        stop();
        if(typeof window.requestIdleCallback!=='function'){resolve();return;}
        let frame=1;
        const build=()=>{
          if(cache!==this.poseCache){resolve();return;}
          if(!cache.has(frame))cache.set(frame,prepareHead(this.glances[coat.shape],coat,frame,width,height,false,rest));
          if(++frame<=20)window.requestIdleCallback(build,{timeout:100});
          else resolve();
        };
        window.requestIdleCallback(build,{timeout:100});
      };
      if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined'){fallback();return;}
      try{
        worker=new Worker(new URL('./pose-worker.js?v=2',import.meta.url),{type:'module'});
        worker.onerror=fallback;
        worker.onmessage=({data})=>{
          if(data.fallback){fallback();return;}
          cache.set(data.frame,data.pixels);
          if(data.frame===20){stop();resolve();}
        };
        worker.postMessage({coat,width,height,rest});
      }catch{fallback();}
    });
    return this.preparing;
  }
  select(coat){
    this.coat=coat;this.tail.reset(coat.id==='silver'?-1:1);this.field.reset();this.hand.reset();this.glance=new Glance();
    this.gaze=new Gaze();this.eyeRig=null;
    this.idle.reset();
    this.cancelPreparation?.();this.preparing=null;
    if(!this.cache.has(coat.id)){
      if(this.cache.size===3)this.cache.delete(this.cache.keys().next().value);
      this.cache.set(coat.id,{body:appearance(this.bodies[coat.shape],coat),tail:appearance(coat.shape===2?this.bareTail:this.tailSprite,coat,'tail')});
    }
    this.sprites=this.cache.get(coat.id);this.hair=coat.shape===2?0:coat.shape===1?1.45:1;
    this.fibers=this.hair?(this.sprites.fibers??=new GuardHairs(this.sprites.body,coat.shape===1)):null;
    this.poseCache=new Map();this.turnSprite=null;this.activeHead=null;this.state.load=0;
    this.restAlpha=hitMask(this.sprites.body);
    const base=this.sprites.body;
    this.rest=base.getContext('2d').getImageData(0,0,Math.ceil(base.width*.57),base.height);
    this.sprites.shadow??=new CushionShadow(base);
    this.prepareGlance();
    this.ribbon=new TailRibbon(this.sprites.tail,coat.shape,this.sprites.body);
  }
  pose(frame){
    const base=this.sprites.body;
    if(!frame){this.activeHead=null;return base;}
    if(!this.turnSprite){
      this.turnSprite=surface(base.width,base.height);this.turnSprite.base=base;
    }
    // An immediate greeting can arrive before the full-size sheet has decoded.
    if(!this.poseCache.has(frame))this.poseCache.set(frame,prepareHead(
      this.glances[this.coat.shape],this.coat,frame,base.width,base.height,false,this.rest));
    const pixels=this.poseCache.get(frame);
    this.turnSprite.eyes=null;
    if(frame===20){
      if(this.eyeRig?.source!==pixels)this.eyeRig=new EyeRig(pixels,this.coat.shape,base.width);
      this.turnSprite.eyes=this.eyeRig.draw(this.gaze,this.glance.value,this.night);
    }
    if(!this.elastic.gl||this.elastic.lost){
      if(!this.turnSprite.composed){
        this.turnCtx=this.turnSprite.getContext('2d',{willReadFrequently:true});
        this.turnCtx.drawImage(base,0,0);
      }
      if(this.turnSprite.composed!==pixels){
        this.turnCtx.putImageData(pixels,0,0);
        this.turnSprite.composed=pixels;
        this.elastic.pixelSource=null;
      }
      if(this.turnSprite.eyes)for(const {x,y,pixels} of this.turnSprite.eyes)this.turnCtx.putImageData(pixels,x,y);
    }
    this.turnSprite.poseFrame=frame;
    this.activeHead=this.turnSprite.headPixels=pixels;
    return this.turnSprite;
  }
  layout(width,height,size=1,roundness=1){
    this.w=width;this.h=height;
    const backing=fitPixels(width,height,window.devicePixelRatio||1,8_000_000);
    this.dpr=backing.scale;this.canvas.width=backing.width;this.canvas.height=backing.height;
    this.ctx.imageSmoothingQuality='high';
    const bw=Math.min(width*(width<height?.64:.63)*size,height*1.48*size,width*.77);
    const bh=bw*this.sprites.body.height/this.sprites.body.width*roundness*(this.coat.shape===2?1:.92);
    this.body={x:width*.39-bw/2,y:height*.55-bh/2,w:bw,h:bh};
    this.bodyPixels=fitPixels(bw,bh,this.dpr,4_000_000);
    this.root={x:this.body.x+bw*tailSocket.x,y:this.body.y+bh*tailSocket.y};
    this.field.clearContact();this.hand.reset();
  }
  hit(x,y){
    const b=this.body;if(!b||!this.restAlpha)return null;
    const {u,v}=this.field.surfacePoint((x-b.x)/b.w,(y-b.y)/b.h);
    if(u>=0&&u<=1&&v>=0&&v<=1){
      const head=this.activeHead,px=u*this.sprites.body.width;
      const onHead=head&&px<head.width,mask=onHead?head:this.restAlpha;
      const ix=Math.min(mask.width-1,Math.floor(onHead?px:u*mask.width)),iy=Math.min(mask.height-1,Math.floor(v*mask.height));
      if(mask.data[(iy*mask.width+ix)*4+3]>45)return {u,v,zone:u<.29?'head':'back',x,y};
    }
    const t=this.tail.closest((x-this.root.x)/b.w,(y-this.root.y)/b.w);
    if(t.d<.053&&t.t>.08)return {u,v,zone:'tail',x,y,t:t.t};
    return null;
  }
  addHeart(x,y){this.particles.push({x,y,age:0,vx:(Math.random()-.5)*16,spin:(Math.random()-.5)*.4});}
  draw(dt,time,input,{night=false,reaction=null,reactionId=null,reduced=false,preview=null}={}){
    if(!this.ready||!this.sprites)return;
    const {ctx:g,w,h,body:b,hand}=this;
    if(input?.zone==='tail'){
      // Keep the palm and the tail together even if the pointer goes past
      // the tip. Let the last few percent of travel soften under tension.
      const x=input.x-this.root.x,y=input.y-this.root.y;
      const distance=Math.hypot(x,y)/b.w,limit=this.tail.length;
      if(distance>limit){
        const scale=(limit+.026*Math.tanh((distance-limit)/.026))/distance;
        input={...input,x:this.root.x+x*scale,y:this.root.y+y*scale};
      }
    }
    // The fitting preview only poses the arm. It never strokes the cat or moves the tail.
    hand.update(dt,input||preview,b);
    const contact=input&&input.zone!=='tail';
    this.state.load=follow(this.state.load,contact?(input.pressed?1:.82):0,dt,contact?29:12);
    const busy=input||preview||reaction||this.glance.value>0||this.tail.held||this.tail.releasing;
    this.idle.step(dt,busy,reduced);
    this.field.step(dt,contact?hand.pads(b):null,this.state.load,{x:hand.vx,y:hand.vy},b.h/b.w,this.hair,reduced);
    const target=input?.zone==='tail'?{x:(hand.x-this.root.x)/b.w,y:(hand.y-this.root.y)/b.w,t:input.t}:null;
    this.tail.step(dt,time,target,reduced,this.idle);
    this.night=follow(this.night,night?1:0,dt,3.5);
    const look=this.glance.step(time,reaction?(reactionId??reaction):null,reduced,reaction==='tail');
    this.gaze.step(dt,this.glance,time-this.glance.start,reaction,input,b,reduced);
    const ear=this.gaze.ear;
    this.field.poseEar(this.coat.shape,ear?(reaction==='tail'?1:0):this.idle.side,ear||this.idle.ear,b.h/b.w);
    const pose=look*20;
    this.field.poseHead(this.gaze,b.h/b.w,this.coat.shape,pose,dt,reduced);
    const cue=REACTIONS[reaction];
    const syllable=cue?.jawDuration?clamp((time-this.glance.start-cue.voiceAt)/cue.jawDuration):0;
    this.state.jaw=syllable>0&&syllable<1?Math.sin(Math.PI*syllable)**2*(reduced?.5:1):0;
    const body=this.pose(Math.round(pose));
    g.setTransform(this.dpr,0,0,this.dpr,0,0);g.clearRect(0,0,w,h);
    const cover=Math.max(w/this.room.width,h/this.room.height);
    g.drawImage(this.room,(w-this.room.width*cover)/2,(h-this.room.height*cover)/2,this.room.width*cover,this.room.height*cover);
    // Older cached coats can still render strands in the separate hair pass below.
    const sharedLayer=this.elastic.gl&&!this.elastic.lost&&!this.field.hairBounds
      && typeof this.fibers?.restingLayer==='function';
    this.state.fibers=sharedLayer?this.fibers:null;
    const rendered=this.elastic.draw(body,this.state,time,reduced,this.bodyPixels);
    this.sprites.shadow.draw(g,this.sprites.body,rendered,b,this.field,body.poseFrame??0);
    this.ribbon.draw(g,this.tail.nodes,this.root,b.w,this.dpr,this.tail.gripPosition,hand.curl);
    g.drawImage(rendered,b.x,b.y,b.w,b.h);
    if(this.fibers&&!this.state.fibers&&!this.hairGPU?.draw(this.fibers,this.field,this.bodyPixels,g,b,time,reduced)){
      this.fibers.draw(g,b,this.field,time,reduced);
    }
    this.ribbon.drawRoot(g);
    if(hand.alpha>.01)this.drawHand(g);
    this.drawHearts(g,dt,reduced);
    if(this.night>.001){
      g.save();g.globalCompositeOperation='multiply';g.globalAlpha=this.night*.86;g.fillStyle='#375471';g.fillRect(0,0,w,h);
      g.globalCompositeOperation='source-over';g.globalAlpha=this.night*.22;g.fillStyle='#111c29';g.fillRect(0,0,w,h);g.restore();
    }
  }
  drawHand(g){
    const h=this.hand,atlas=this.handAtlas,sw=atlas.width/5,sh=atlas.height/5;
    const sx=(h.frame%5)*sw,sy=Math.floor(h.frame/5)*sh;
    const texture=this.sleeve,first=h.armRow(0,this.h),end=h.armRow(1,this.h);
    const count=Math.max(12,Math.ceil((end.y-first.y)/7));
    g.save();g.globalAlpha=h.alpha;
    // Each band follows the curve's local tangent. Subpixel overlap covers
    // the outside of bends, and the top rows sit underneath the textured cuff.
    let a=first;
    for(let i=0;i<count;i++){
      const b=h.armRow((i+1)/count,this.h),angle=(a.angle+b.angle)*.5;
      const width=(a.width+b.width)*.5,length=Math.hypot(b.x-a.x,b.y-a.y);
      const overlap=1/this.dpr+width*Math.abs(b.angle-a.angle)*.55;
      g.save();g.translate((a.x+b.x)*.5,(a.y+b.y)*.5);g.rotate(angle);
      g.drawImage(texture,0,i/count*texture.height,texture.width,texture.height/count,
        -width*.5,-length*.5-overlap*.5,width,length+overlap);
      g.restore();a=b;
    }
    g.translate(h.x,h.y);g.rotate(h.angle);
    g.shadowColor='rgba(30,19,12,.28)';g.shadowBlur=h.width*.021*this.dpr;
    g.shadowOffsetX=h.width*.008*this.dpr;g.shadowOffsetY=h.width*.013*this.dpr;
    g.drawImage(atlas,sx,sy,sw,sh,-220*h.scaleX,-h.anchorY*h.scaleY,h.width,h.height);
    g.restore();
  }
  drawHearts(g,dt,reduced){
    this.particles=this.particles.filter(p=>p.age<1.7);
    for(const p of this.particles){p.age+=dt;p.x+=p.vx*dt;if(!reduced)p.y-=25*dt;
      g.save();g.globalAlpha=Math.sin(Math.PI*p.age/1.7)*.8;g.translate(p.x,p.y);g.rotate(p.spin);g.scale(8,8);
      g.fillStyle='#f4edd7';g.beginPath();g.moveTo(0,.8);g.bezierCurveTo(-2,-.4,-1.6,-1.6,-.65,-1.5);g.bezierCurveTo(-.25,-1.5,0,-1.1,0,-.9);g.bezierCurveTo(.4,-2,2.1,-1.5,1.4,-.2);g.bezierCurveTo(1.1,.2,.4,.7,0,1);g.fill();g.restore();
    }
  }
}
