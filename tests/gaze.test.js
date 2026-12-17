import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CoatSurface,Glance} from '../dist/contact.js';
import {Gaze,EyeRig} from '../dist/gaze.js';
import {REACTIONS} from '../dist/model.js';

const body={x:40,y:12,w:1000,h:520};
const right={x:930,y:285,zone:'back'};
const left={x:70,y:110,zone:'head'};
function scene(fps=60){
  const dt=1/fps,gaze=new Gaze(()=>.5),glance=new Glance();
  function frame(time,kind='look',input=null,id=0,reduced=false){
    glance.step(time,kind?id:null,reduced,kind==='tail');
    gaze.step(dt,glance,time-glance.start,kind,input,body,reduced);
  }
  return {frame,gaze,glance,dt};
}

test('ear leads the lift, eyes refocus before the neck, and the head settles fully',()=>{
  for(const fps of [30,60,120]){
    const {frame,gaze,glance}=scene(fps);
    frame(0);frame(.08);
    assert.ok(gaze.ear>.32);assert.equal(glance.value,0);
    for(let i=3;i<=fps*3;i++)frame(i/fps,'look',right);
    assert.ok(gaze.dx>.9&&gaze.x>.008);
    for(let i=1;i<=fps/15;i++)frame(3+i/fps,'look',left);
    assert.ok(gaze.dx<.08&&gaze.x>.006);
    for(let i=1;i<=fps;i++)frame(3.1+i/fps,'look');
    assert.ok(gaze.dy>.5&&glance.value===1);
    for(let i=0;i<=fps;i++)frame(4.2+i/fps,null);
    assert.equal(glance.value,0);
    for(const k of ['x','y','roll','dx','dy','blink','ear'])assert.equal(gaze[k],0);
  }
});

test('calm reactions blink once and a tail touch opens the eyes without restarting the lift',()=>{
  for(const fps of [30,60,120])for(const kind of ['meow','look','tail']){
    const {frame,gaze}=scene(fps);
    let blinks=0,closed=false,peak=0;
    for(let i=0;i<fps*REACTIONS[kind].duration;i++){
      frame(i/fps,kind);
      if(!closed&&gaze.blink>.5)blinks++;
      closed=gaze.blink>.5;
      peak=Math.max(peak,gaze.blink);
    }
    assert.equal(blinks,kind==='tail'?0:1);
    assert.ok(kind==='tail'?peak===0:peak>.98);
  }
  const {frame,gaze,glance}=scene();
  for(let i=0;i<=134;i++)frame(i/60);
  assert.ok(gaze.blink>.95);
  const oldRoll=gaze.roll;
  for(let i=0;i<10;i++){
    frame((135+i)/60,'tail',right,2.25);
    assert.equal(glance.value,1);
    if(i===0)assert.ok(Math.abs(gaze.roll-oldRoll)<.005);
  }
  assert.ok(gaze.alert>.8&&gaze.blink<.01);
});

test('reduced motion disables independent tracking, blink, ear and neck movement',()=>{
  const {frame,gaze}=scene();
  for(let i=0;i<220;i++){
    frame(i/60,'look',right,0,true);
    for(const k of ['x','y','roll','dx','dy','blink','ear'])assert.equal(gaze[k],0);
  }
});

test('neck motion reaches the shoulders, tapers before the pelvis and leaves no residue',()=>{
  for(const shape of [0,1,2]){
    const field=new CoatSurface(),{mesh,cols,rows}=field;
    const {frame,gaze,glance}=scene();
    const stride=(cols+1)*5;
    let peak=0;
    for(let i=0;i<=220;i++){
      frame(i/60,i<126?'tail':null,right);
      field.step(1/60,null,0,{x:0,y:0},.4);
      field.poseEar(shape,1,gaze.ear,.4);
      field.poseHead(gaze,.4,shape,20*glance.value);
      for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
        const j=y*stride+x*5;
        if(x/cols>=.70&&(mesh[j]||mesh[j+1]||mesh[j+2]))assert.fail('pelvis moved');
        if(x===Math.round(cols*.48)&&y===Math.round(rows*.34)){
          peak=Math.max(peak,Math.hypot(mesh[j],mesh[j+1]*.4));
        }
        const xx=1+(mesh[j+5]-mesh[j])*cols,xy=(mesh[j+6]-mesh[j+1])*cols;
        const yx=(mesh[j+stride]-mesh[j])*rows,yy=1+(mesh[j+stride+1]-mesh[j+1])*rows;
        if(!(xx*yy-xy*yx>.25))assert.fail('grid folded '+[shape,i,x,y]);
      }
    }
    assert.ok(peak>.004&&peak<.04);
    assert.ok(mesh.every(v=>v===0));
    const at=pose=>{
      field.poseEar(shape,0,0,.5);field.poseHead(gaze,.5,shape,pose,0);
      return mesh[(Math.round(.73*rows)*(cols+1)+Math.round(.20*cols))*5];
    };
    const step=shape===2?.003:.007;
    assert.ok(Math.abs(at(17.49)-(at(17.51)+step))<.0003);
  }
});

test('eye patches restore the source on release, preserve alpha and do not mutate cached poses',t=>{
  const old=globalThis.ImageData;
  globalThis.ImageData=class{
    constructor(width,height){
      this.width=width;this.height=height;this.data=new Uint8ClampedArray(width*height*4);
    }
  };
  t.after(()=>{if(old)globalThis.ImageData=old;else delete globalThis.ImageData;});
  for(const [shape,width,height] of [[0,1320,717],[1,1377,825],[2,440,215]]){
    const src=new ImageData(Math.round(width*.45),height);
    for(let i=0;i<src.data.length;i++)src.data[i]=i%251;
    const copy=src.data.slice(),rig=new EyeRig(src,shape,width),gaze=new Gaze();
    const patches=rig.draw(gaze,1,0);
    const originals=patches.map(p=>p.pixels.data.slice());
    gaze.blink=1;rig.draw(gaze,1,0);
    for(const [n,{x,y,pixels}] of patches.entries()){
      assert.ok(x>=0&&y>=0&&x+pixels.width<=src.width&&y+pixels.height<=src.height);
      assert.ok(pixels.data.some((v,i)=>v!==originals[n][i]));
      assert.ok(pixels.data.every((v,i)=>i%4!==3||v===originals[n][i]));
    }
    rig.draw(gaze,.975,0);
    for(const {x,y,pixels} of patches){
      for(let row=0;row<pixels.height;row++){
        const offset=((y+row)*src.width+x)*4,w=pixels.width*4;
        assert.deepEqual(pixels.data.subarray(row*w,row*w+w),copy.subarray(offset,offset+w));
      }
    }
    assert.deepEqual(src.data,copy);
  }
});
