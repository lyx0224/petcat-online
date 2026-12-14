const ease=value=>{const t=Math.min(1,Math.max(0,value));return t*t*(3-2*t);};
export const tailSocket={x:.93,y:.52};
// The two triangles on either side of a joint share the same pair of vertices.
// Drawing into one pixel buffer also avoids antialiased clip seams on Canvas 2D.
export class TailRibbon {
  constructor(sprite,shape,body){
    const {width:w,height:h}=sprite;
    this.width=w;this.height=h;
    this.texture=sprite.getContext('2d').getImageData(0,0,w,h).data;
    this.blendRoot=Boolean(body);
    this.thickness=[.106,.132,.046][shape];
    this.centers=new Float32Array(w);
    for(let x=0;x<w;x++){
      let moment=0,mass=0;
      for(let y=0;y<h;y++){
        const alpha=this.texture[(y*w+x)*4+3];
        if(shape===2){
          // A tapered, rounded skin texture follows the same ribbon as the fur.
          const t=x/(w-1),radius=(h*.48)*(1-.76*t)*Math.sqrt(Math.min(1,(1-t)*38));
          const v=(y-(h-1)*.5)/(radius||.01),light=Math.sqrt(Math.max(0,1-v*v))*.13-v*.055;
          const j=(y*w+x)*4;
          this.texture[j]=159*(1+light);this.texture[j+1]=139*(1+light);this.texture[j+2]=134*(1+light);
          this.texture[j+3]=Math.round(255*Math.max(0,Math.min(1,(1-Math.abs(v))*radius+.45)));
        }
        moment+=y*alpha;mass+=alpha;
      }
      this.centers[x]=shape===2||mass===0?(h-1)*.5:moment/mass;
    }
    if(body){
      // Match the illumination and colour at the socket, preserving the tail's own hairs.
      const sample=document.createElement('canvas');sample.width=120;sample.height=72;
      const g=sample.getContext('2d');g.drawImage(body,0,0,120,72);
      const rump=g.getImageData(Math.floor(tailSocket.x*120),Math.floor(tailSocket.y*72),1,1).data;
      const center=Math.round(this.centers[Math.floor(w*.19)]);
      const mean=[0,0,0];let count=0;
      for(let x=Math.floor(w*.12);x<w*.26;x++)for(let y=center-4;y<=center+4;y++){
        const j=(y*w+x)*4;
        if(this.texture[j+3]<200)continue;
        for(let k=0;k<3;k++)mean[k]+=this.texture[j+k];
        count++;
      }
      for(let x=0;x<w;x++){
        const blend=1-ease((x/w-.12)/.46);
        for(let y=0;y<h;y++)for(let k=0;k<3;k++){
          this.texture[(y*w+x)*4+k]+=(rump[k]-mean[k]/Math.max(1,count))*blend;
        }
      }
    }
  }
  draw(ctx,nodes,root,bodyWidth,dpr,grip=null,curl=0){
    const scale=Math.min(bodyWidth*dpr,2048),radius=scale*this.thickness*.53;
    // Reuse the two compositing layers until a resting tail has actually
    // moved a fraction of a display pixel. Always redraw while held.
    const prev=this.prev;
    if(grip===null&&prev&&prev.scale===scale&&prev.x===root.x&&prev.y===root.y&&prev.unit===bodyWidth/scale&&
       nodes.every((p,i)=>Math.hypot(prev.nodes[i].x-p.x,prev.nodes[i].y-p.y)*scale<.30)){
      ctx.drawImage(this.canvas,...prev.rect);return;
    }
    // Subdivide cross-sections too: a wide root taper mapped onto only two
    // triangles per segment introduces visible chevrons in individual hairs.
    const lanes=8,stride=lanes+1;
    const vertices=[];
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(let i=0;i<nodes.length;i++){
      const p=nodes[i],a=nodes[Math.max(0,i-1)],b=nodes[Math.min(nodes.length-1,i+1)];
      const tx=b.x-a.x,ty=b.y-a.y,len=Math.hypot(tx,ty);
      const t=i/(nodes.length-1),u=t*(this.width-1),v=this.centers[Math.round(u)];
      // The broad first section stays embedded in the rump. Turning its
      // normal with a sharply lifted tip used to expose the square end cap.
      const bend=this.blendRoot?ease(t/.29):1;
      const angle=len>1e-7?Math.atan2(ty,tx)*bend:0;
      const nx=-Math.sin(angle),ny=Math.cos(angle);
      const pinch=grip===null?0:.14*curl*(1-ease(Math.abs(i-grip)/6))*bend;
      const flare=(this.blendRoot?1+.68*(1-ease(t/.32))**2:1)*(1-pinch);
      const cx=this.blendRoot?p.x*bend+p.restX*(1-bend):p.x;
      const cy=this.blendRoot?p.y*bend+p.restY*(1-bend):p.y;
      for(let lane=0;lane<=lanes;lane++){
        const side=2*lane/lanes-1;
        const x=cx*scale+side*radius*nx*flare,y=cy*scale+side*radius*ny*flare;
        vertices.push({x,y,u,v:v+side*this.height*.53});
        minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
      }
    }
    const left=Math.floor(minX)-1,top=Math.floor(minY)-1;
    const width=Math.ceil(maxX)-left+2,height=Math.ceil(maxY)-top+2;
    if(!this.canvas){this.canvas=document.createElement('canvas');this.context=this.canvas.getContext('2d');}
    if(!this.buffer||this.canvas.width<width||this.canvas.height<height){
      this.canvas.width=Math.max(this.buffer?.width||0,Math.ceil(width/64)*64);
      this.canvas.height=Math.max(this.buffer?.height||0,Math.ceil(height/64)*64);
      this.buffer=this.context.createImageData(this.canvas.width,this.canvas.height);
    }
    this.buffer.data.fill(0,0,this.buffer.width*height*4);
    for(const p of vertices){p.x-=left;p.y-=top;}
    if(this.blendRoot){
      // Only the proximal section crosses the rump. Keep the rest of the tail behind it.
      const count=(Math.ceil((nodes.length-1)*.40)+1)*stride,section=vertices.slice(0,count);
      const x=Math.floor(Math.min(...section.map(p=>p.x))),y=Math.floor(Math.min(...section.map(p=>p.y)));
      const rw=Math.ceil(Math.max(...section.map(p=>p.x)))-x+1,rh=Math.ceil(Math.max(...section.map(p=>p.y)))-y+1;
      if(!this.rootCanvas){this.rootCanvas=document.createElement('canvas');this.rootCtx=this.rootCanvas.getContext('2d');}
      if(!this.rootPixels||rw>this.rootCanvas.width||rh>this.rootCanvas.height){
        this.rootCanvas.width=Math.ceil(rw/32)*32;this.rootCanvas.height=Math.ceil(rh/32)*32;
        this.rootPixels=this.rootCtx.createImageData(this.rootCanvas.width,this.rootCanvas.height);
      }
      this.rootPixels.data.fill(0,0,rh*this.rootPixels.width*4);
      this.socket={x,y,rw,rh};
    }
    for(let i=0;i<nodes.length-1;i++)for(let lane=0;lane<lanes;lane++){
      const j=i*stride+lane;
      this.triangle(vertices[j],vertices[j+1],vertices[j+stride]);
      this.triangle(vertices[j+1],vertices[j+stride],vertices[j+stride+1]);
    }
    this.context.putImageData(this.buffer,0,0,0,0,width,height);
    const unit=bodyWidth/scale;
    const rect=[0,0,width,height,root.x+left*unit,root.y+top*unit,width*unit,height*unit];
    this.prev=grip===null?{nodes:nodes.map(({x,y})=>({x,y})),rect,x:root.x,y:root.y,scale,unit}:null;
    ctx.drawImage(this.canvas,...rect);
    if(this.socket){
      const {x,y,rw,rh}=this.socket;
      this.rootCtx.putImageData(this.rootPixels,0,0,0,0,rw,rh);
      this.rootRect=[0,0,rw,rh,root.x+(left+x)*unit,root.y+(top+y)*unit,rw*unit,rh*unit];
    }
  }
  drawRoot(ctx){
    if(this.rootRect)ctx.drawImage(this.rootCanvas,...this.rootRect);
  }
  triangle(a,b,c){
    const bx=b.x-a.x,by=b.y-a.y,cx=c.x-a.x,cy=c.y-a.y,det=bx*cy-by*cx;
    if(Math.abs(det)<1e-6)return;
    const x0=Math.ceil(Math.min(a.x,b.x,c.x)-.5),x1=Math.floor(Math.max(a.x,b.x,c.x)-.5);
    const y0=Math.ceil(Math.min(a.y,b.y,c.y)-.5),y1=Math.floor(Math.max(a.y,b.y,c.y)-.5);
    const src=this.texture,w=this.width,h=this.height,out=this.buffer.data;
    for(let y=y0;y<=y1;y++){
      const sx=x0+.5-a.x,sy=y+.5-a.y;
      let s=(sx*cy-sy*cx)/det,t=(sy*bx-sx*by)/det;
      for(let x=x0;x<=x1;x++,s+=cy/det,t-=by/det){
        if(s<-.00001||t<-.00001||s+t>1.00001)continue;
        const u=Math.max(0,Math.min(w-1,a.u+s*(b.u-a.u)+t*(c.u-a.u)));
        const v=a.v+s*(b.v-a.v)+t*(c.v-a.v);
        if(v<0||v>h-1)continue;
        const ix=Math.floor(u),iy=Math.floor(v),fx=u-ix,fy=v-iy;
        const j=(iy*w+ix)*4,jx=ix<w-1?4:0,jy=iy<h-1?w*4:0;
        const l0=(1-fx)*(1-fy)*src[j+3],l1=fx*(1-fy)*src[j+jx+3];
        const l2=(1-fx)*fy*src[j+jy+3],l3=fx*fy*src[j+jx+jy+3],alpha=l0+l1+l2+l3;
        const k=(y*this.buffer.width+x)*4;
        if(alpha<1||alpha<out[k+3])continue;
        for(let channel=0;channel<3;channel++){
          const p=j+channel;
          out[k+channel]=(l0*src[p]+l1*src[p+jx]+l2*src[p+jy]+l3*src[p+jx+jy])/alpha;
        }
        out[k+3]=alpha;
        if(this.socket&&u<w*.4){
          const s=this.socket,rx=x-s.x,ry=y-s.y;
          if(rx<0||rx>=s.rw||ry<0||ry>=s.rh)continue;
          const side=Math.abs(v-this.centers[ix])/(h*.5);
          const fade=ease((u/w-.015)/.115)*ease((.4-u/w)/.12)*ease((1-side)/.65);
          // Keep the centre of the blend continuous across the rump silhouette.
          // A body-alpha mask here would imprint its edge a second time.
          const coverage=alpha*fade;
          const dst=(ry*this.rootPixels.width+rx)*4,overlay=this.rootPixels.data;
          if(coverage<=overlay[dst+3])continue;
          overlay[dst]=out[k];overlay[dst+1]=out[k+1];overlay[dst+2]=out[k+2];overlay[dst+3]=coverage;
        }
      }
    }
  }
}
