import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CoatSurface,Glance,PettingHand} from '../dist/contact.js';
import {Gaze} from '../dist/gaze.js';
import {joinCoat} from '../dist/coat.js';

const neutral={x:0,y:0,dx:0,roll:0};

test('shoulders lag the neck on both lift and release at different frame rates',()=>{
  for(const fps of [30,60,120]){
    const f=new CoatSurface(),{neck}=f,dt=1/fps;
    function draw(pose,reduced=false){
      f.poseEar(0,0,0,.5);
      f.poseHead(neutral,.5,0,pose,dt,reduced);
    }
    for(let i=0;i<fps*.2;i++)draw(20);
    assert.ok(neck.extension>neck.load&&neck.load>.1);
    for(let i=0;i<fps;i++)draw(20);
    assert.ok(neck.load>.99);
    f.clearContact();
    assert.ok(neck.load>.99);
    for(let i=0;i<fps*.2;i++)draw(0);
    assert.ok(neck.extension<neck.load&&neck.load>.12);
    for(let i=0;i<fps;i++)draw(0);
    assert.ok(!f.headActive&&f.mesh.every(v=>v===0));
    draw(20);draw(20,true);
    assert.ok(!f.headActive&&neck.load===0&&f.mesh.every(v=>v===0));
  }
});

test('pressing the upper shoulder during a turn preserves both grid triangles',()=>{
  for(const [shape,aspect,fps] of [[0,.39,30],[1,.50,60],[1,.675,120],[2,.38,60]]){
    const f=new CoatSurface(),glance=new Glance(),gaze=new Gaze(()=>0),hand=new PettingHand();
    const b={x:0,y:0,w:1000,h:aspect*1000},dt=1/fps;
    const {cols,rows,mesh}=f,stride=(cols+1)*5;
    for(let i=0;i<fps*3;i++){
      const t=i*dt,kind=t<2.1?'tail':null;
      const input={x:300+150*Math.sin(6*t),y:b.h*(.44+.37*Math.sin(8*t)),zone:'back'};
      hand.update(dt,input,b);glance.step(t,kind,false,true);
      gaze.step(dt,glance,t-glance.start,kind,input,b,false);
      f.step(dt,hand.pads(b),1,{x:hand.vx,y:hand.vy},aspect,[1,1.45,0][shape]);
      f.poseEar(shape,1,gaze.ear,aspect);
      f.poseHead(gaze,aspect,shape,20*glance.value,dt);
      for(let y=0;y<rows;y++)for(let x=0;x<cols*.7;x++){
        const k=y*stride+x*5;
        for(let sign=-1;sign<=1;sign+=2){
          const j=sign===1?k:k+stride+5;
          const xx=1+(mesh[j+sign*5]-mesh[j])*cols*sign;
          const xy=(mesh[j+sign*5+1]-mesh[j+1])*cols*sign;
          const yx=(mesh[j+sign*stride]-mesh[j])*rows*sign;
          const yy=1+(mesh[j+sign*stride+1]-mesh[j+1])*rows*sign;
          if(!(xx*yy-xy*yx>0))assert.fail('fold at '+[shape,i,x,y]);
        }
      }
    }
  }
});

test('hit testing follows the moving jaw, neck and shoulder',()=>{
  const f=new CoatSurface();
  for(let i=0;i<60;i++){
    f.poseEar(0,0,0,.5);f.poseHead({...neutral,roll:.024},.5,0,20);
  }
  for(const [x,y] of [[9,36],[18,24],[27,16],[35,27],[43,11],[65,24]]){
    const u=x/f.cols,v=y/f.rows,j=(y*(f.cols+1)+x)*5;
    const p=f.surfacePoint(u+f.mesh[j],v+f.mesh[j+1]);
    assert.ok(Math.hypot(p.u-u,p.v-v)<.0006);
  }
});

test('animated collar preserves the face, drops thin ear artifacts and meets the same shoulder on every pose',()=>{
  const image=(width,tone)=>({width,height:100,data:new Uint8ClampedArray(width*400).fill(tone)});
  const rest=image(114,86);
  for(let i=3;i<rest.data.length;i+=4)rest.data[i]=255;
  const reference=rest.data.slice();
  for(const shape of [0,1,2])for(const frame of [1,5,10,15,20]){
    const pose=image(110,178);
    for(let i=3;i<pose.data.length;i+=4)pose.data[i]=255;
    for(let x=0;x<10;x++)pose.data[4*(20*110+x)+3]=x===5?255:0;
    joinCoat(pose,rest,shape,frame,200);
    assert.equal(pose.data[4*(20*110+5)+3],0);
    for(let y=0;y<100;y++){
      assert.equal(pose.data[4*(y*110+30)],178);
      assert.equal(pose.data[4*(y*110+109)],86);
    }
  }
  assert.deepEqual(rest.data,reference);
});
