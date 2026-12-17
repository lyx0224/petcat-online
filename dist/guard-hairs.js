// A fixed population of guard hairs in coat coordinates. The root rides the skin
// mesh; the middle and tip bend by different amounts as the finger passes.
import {clamp,lerp} from './model.js';

function canvas(width,height){
  const c=document.createElement('canvas');c.width=width;c.height=height;return c;
}
function smooth(x){x=clamp(x);return x*x*(3-2*x);}

export function bendHair(h,nx,ny){
  const load=clamp(Math.hypot(nx,ny));
  // When already brushing with the grain, the arched shaft extends in projection.
  const force=1.31/Math.max(1,Math.hypot(nx,ny));
  const dx=h.length*(nx*force-load*h.dx*.46)*h.flex;
  const dy=h.length*(ny*force-load*h.dy*.70)*h.flex;
  return [dx,dy];
}

export class GuardHairs{
  constructor(sprite,long){
    const w=this.width=Math.min(1400,sprite.width),h=this.height=Math.round(w*sprite.height/sprite.width);
    const sw=256,sh=Math.round(h/w*sw),sample=canvas(sw,sh).getContext('2d');
    sample.drawImage(sprite,0,0,sw,sh);
    const rgba=sample.getImageData(0,0,sw,sh).data;
    const lum=i=>(rgba[i]*.28+rgba[i+1]*.56+rgba[i+2]*.16);
    this.tiles=Array.from({length:84},()=>[]);this.styles=[];
    const styles=new Map();
    let seed=long?62731:493717;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    for(let n=0;n<(long?18600:21300);n++){
      const u=.315+random()*.677,v=random(),x=Math.floor(u*sw),y=Math.floor(v*sh);
      if(y<4||y>=sh-4||x>=sw-6)continue;
      const j=(y*sw+x)*4;
      if(rgba[j+3]<240||rgba[j-3*sw*4+3]<230||rgba[j+3*sw*4+3]<230||rgba[j+4*4+3]<230)continue;
      if(random()>smooth((u-.33)/.16))continue;
      let xx=0,xy=0,yy=0;
      for(let sy=-2;sy<=2;sy+=2)for(let sx=-2;sx<=2;sx+=2){
        const i=j+(sy*sw+sx)*4,gx=lum(i+4)-lum(i-4),gy=lum(i+sw*4)-lum(i-sw*4);
        xx+=gx*gx;xy+=gx*gy;yy+=gy*gy;
      }
      const angle=.5*Math.atan2(-2*xy,yy-xx);
      const confidence=Math.min(.74,Math.hypot(xx-yy,2*xy)/(xx+yy+1));
      const grain=Math.atan2((v-.46)*1.50,1)+.08*Math.sin(u*38+v*22);
      const dir=.5*Math.atan2(lerp(Math.sin(2*grain),Math.sin(2*angle),confidence),lerp(Math.cos(2*grain),Math.cos(2*angle),confidence))+(random()-.5)*.43;
      const light=random()<.55;
      const length=(.0045+random()**1.4*.0105)*w*(long?1.54:1);
      const width=(light?.63:.52)+random()*.49;
      const tone=light?26+random()*38:-19-random()*31;
      const color=[0,1,2].map(k=>clamp(Math.round((rgba[j+k]+tone)/14)*14,0,255));
      const band=width>.87?1:0,style=color.join(',')+'/'+band;
      let index=styles.get(style);
      if(index===undefined){index=this.styles.length;styles.set(style,index);this.styles.push({color:'rgb('+color.join(',')+')',rgb:color.map(c=>c/255),width:band?1.09:.73});}
      this.tiles[Math.min(6,Math.floor(v*7))*12+Math.min(11,Math.floor(u*12))].push({
        x:u*w,y:v*h,u,v,dx:Math.cos(dir),dy:Math.sin(dir),length,
        curve:(random()-.5)*.48-.08,flex:.77+random()*.45,style:index
      });
    }
    this.rest=canvas(w,h);this.layer=canvas(w,h);
    this.dirty=null;
  }
  paint(g,box,field){
    const paths=this.styles.map(()=>[]),w=this.width,h=this.height;
    // Long hairs extend beyond their root tile and can cross the dirty rectangle.
    const pad=w*.072;
    for(let row=Math.max(0,Math.floor((box.y-pad)/h*7));row<Math.min(7,Math.ceil((box.bottom+pad)/h*7));row++){
      for(let col=Math.max(0,Math.floor((box.x-pad)/w*12));col<Math.min(12,Math.ceil((box.right+pad)/w*12));col++){
        for(const hair of this.tiles[row*12+col]){
          let x=hair.x,y=hair.y,bx=0,by=0;
          if(field){
            const gx=hair.u*field.cols,gy=hair.v*field.rows,ix=Math.floor(gx),iy=Math.floor(gy);
            const stride=(field.cols+1)*5,j=(iy*(field.cols+1)+ix)*5,fx=gx-ix,fy=gy-iy,m=field.mesh;
            const value=k=>lerp(lerp(m[j+k],m[j+5+k],fx),lerp(m[j+stride+k],m[j+stride+5+k],fx),fy);
            x+=value(0)*w;y+=value(1)*h;
            [bx,by]=bendHair(hair,value(3),value(4));
          }
          const ex=hair.dx*hair.length,ey=hair.dy*hair.length;
          const cx=x+ex*.51-ey*hair.curve+bx*.23,cy=y+ey*.51+ex*hair.curve+by*.23;
          paths[hair.style].push(x,y,cx,cy,x+ex+bx,y+ey+by);
        }
      }
    }
    g.lineCap='round';
    for(let s=0;s<paths.length;s++){
      const p=paths[s];if(!p.length)continue;
      g.beginPath();g.strokeStyle=this.styles[s].color;g.lineWidth=this.styles[s].width;
      for(let j=0;j<p.length;j+=6){g.moveTo(p[j],p[j+1]);g.quadraticCurveTo(p[j+2],p[j+3],p[j+4],p[j+5]);}
      g.stroke();
    }
  }
  restingLayer(){
    const w=this.width,h=this.height;
    if(!this.g){
      this.paint(this.rest.getContext('2d'),{x:0,y:0,right:w,bottom:h},null);
      this.g=this.layer.getContext('2d');this.g.drawImage(this.rest,0,0);
    }
    return this.rest;
  }
  draw(ctx,body,field,time,reduced){
    const w=this.width,h=this.height;
    this.restingLayer();
    if(this.dirty){
      const {x,y,right,bottom}=this.dirty,dw=right-x,dh=bottom-y;
      this.g.clearRect(x,y,dw,dh);this.g.drawImage(this.rest,x,y,dw,dh,x,y,dw,dh);this.dirty=null;
    }
    if(field.headActive||field.hairBounds){
      let bounds=field.hairBounds;
      if(field.headActive)bounds={left:.32,right:Math.max(.70,bounds?.right??0),top:0,bottom:1};
      const margin=w*.06;
      const x=Math.max(0,Math.floor(bounds.left*w-margin)),y=Math.max(0,Math.floor(bounds.top*h-margin));
      const right=Math.min(w,Math.ceil(bounds.right*w+margin)),bottom=Math.min(h,Math.ceil(bounds.bottom*h+margin));
      if(right>x&&bottom>y){
        const g=this.g;this.dirty={x,y,right,bottom};
        g.save();g.beginPath();g.rect(x,y,right-x,bottom-y);g.clip();g.clearRect(x,y,right-x,bottom-y);
        this.paint(g,this.dirty,field);g.restore();
      }
    }
    this.composite(ctx,this.layer,body,time,reduced);
  }
  composite(ctx,image,body,time,reduced){
    const breath=reduced?0:.007*Math.sin(time*1.55);
    ctx.save();ctx.globalAlpha=.67;
    ctx.drawImage(image,body.x,body.y-body.h*.48*breath,body.w,body.h*(1+breath));ctx.restore();
  }
}

// All shafts share a ten-vertex strip. Only the small contact grid changes per frame.
export class HairGPU{
  constructor(){
    this.canvas=canvas(2,2);
    const gl=this.gl=this.canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false,premultipliedAlpha:true});
    if(!gl)throw new Error('WebGL 2 unavailable');
    const vertex=`#version 300 es
      precision highp float;
      layout(location=0) in vec4 strand; // UV root, natural direction
      layout(location=1) in vec4 shape;  // length, curvature, flexibility, diameter
      layout(location=2) in vec3 pigment;
      uniform sampler2D contact;
      uniform vec2 size,display;
      out vec3 color; out float edge,halfWidth;
      void main(){
        vec2 gridSize=vec2(textureSize(contact,0)-1);
        vec2 coord=strand.xy*gridSize;
        ivec2 i=ivec2(coord);vec2 f=fract(coord);
        vec4 field=mix(mix(texelFetch(contact,i,0),texelFetch(contact,i+ivec2(1,0),0),f.x),
                       mix(texelFetch(contact,i+ivec2(0,1),0),texelFetch(contact,i+ivec2(1,1),0),f.x),f.y);
        float t=float(gl_VertexID/2)*.25,side=float(gl_VertexID%2)*2.-1.;
        vec2 dir=strand.zw,perp=vec2(-dir.y,dir.x);
        float load=length(field.zw);
        vec2 comb=field.zw/max(1.,load);
        vec2 bend=shape.x*shape.z*(comb*1.31-min(1.,load)*dir*vec2(.46,.70));
        vec2 mid=shape.x*(dir*.51+perp*shape.y)+bend*.23;
        vec2 tip=shape.x*dir+bend;
        vec2 axis=(2.*(1.-2.*t)*mid+2.*t*tip)*display/size;
        vec2 normal=vec2(-axis.y,axis.x)/max(.001,length(axis));
        halfWidth=.5*shape.w*display.x/size.x*(.14+.86*sin(3.14159265*pow(t,.82)));
        edge=side*(halfWidth+.55);
        vec2 pos=strand.xy+field.xy+(2.*(1.-t)*t*mid+t*t*tip)/size+normal*edge/display;
        gl_Position=vec4(pos*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
        float gleam=dot(comb,vec2(.84,-.54))*(.45+.55*shape.z);
        color=clamp(pigment+vec3(.115,.109,.10)*gleam*sin(3.14159265*t),0.,1.);
      }`;
    const fragment=`#version 300 es
      precision highp float;
      in vec3 color; in float edge,halfWidth; out vec4 result;
      void main(){
        float coverage=clamp(halfWidth+.5-abs(edge),0.,min(1.,2.*halfWidth));
        result=vec4(color*coverage,coverage);
      }`;
    const program=gl.createProgram();
    for(const [type,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(type);gl.shaderSource(shader,code);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    this.buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    for(const [index,count,offset] of [[0,4,0],[1,4,16],[2,3,32]]){
      gl.enableVertexAttribArray(index);gl.vertexAttribPointer(index,count,gl.FLOAT,false,44,offset);gl.vertexAttribDivisor(index,1);
    }
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    for(const mode of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,mode,gl.NEAREST);
    this.size=gl.getUniformLocation(program,'size');this.display=gl.getUniformLocation(program,'display');
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  }
  draw(fur,field,pixels,ctx,body,time,reduced){
    const gl=this.gl;
    if(gl.isContextLost())return false;
    const {width:w,height:h}=pixels;
    // Shoulder roots must follow the neck grid, even with the hand lifted.
    const moving=!!(field.hairBounds||field.headActive);
    if(!moving&&this.restSource===fur&&this.rest?.width===w&&this.rest?.height===h){
      fur.composite(ctx,this.rest,body,time,reduced);
      return true;
    }
    if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;}
    if(this.source!==fur){
      const data=[];
      for(const tile of fur.tiles)for(const hair of tile){
        const style=fur.styles[hair.style];
        data.push(hair.u,hair.v,hair.dx,hair.dy,hair.length,hair.curve,hair.flex,style.width,...style.rgb);
      }
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);this.count=data.length/11;this.source=fur;
    }
    const gw=field.cols+1,gh=field.rows+1;
    if(!this.grid||this.grid.length!==gw*gh*4){
      this.grid=new Float32Array(gw*gh*4);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,gw,gh,0,gl.RGBA,gl.FLOAT,this.grid);
    }
    if(moving||this.wasActive){
      const m=field.mesh;
      for(let i=0,j=0;i<m.length;i+=5,j+=4){
        this.grid[j]=m[i];this.grid[j+1]=m[i+1];this.grid[j+2]=m[i+3];this.grid[j+3]=m[i+4];
      }
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gw,gh,gl.RGBA,gl.FLOAT,this.grid);
    }
    this.wasActive=moving;
    gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT);gl.uniform2f(this.size,fur.width,fur.height);gl.uniform2f(this.display,w,h);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,10,this.count);
    if(!moving){
      this.rest=canvas(w,h);this.rest.getContext('2d').drawImage(this.canvas,0,0);
      this.restSource=fur;
    }
    fur.composite(ctx,this.canvas,body,time,reduced);return true;
  }
}
