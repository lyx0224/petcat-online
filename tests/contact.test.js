import test from 'node:test';
import assert from 'node:assert/strict';
import {CoatSurface,PettingHand,Glance} from '../dist/contact.js';
import {Tail} from '../dist/model.js';

test('a stroke pushes the touched outline inward and leaves a directional wake that recovers',()=>{
  const surface=new CoatSurface(80,40),i=8*81+40;
  const pad={x:.5,y:.20,radius:.1,stretch:1,force:1};
  for(let k=0;k<18;k++)surface.step(1/60,[pad],1,{x:.8,y:0},.5);
  assert.ok(surface.depth[i]>.95);assert.ok(surface.mesh[i*5+1]>.04);
  assert.ok(surface.napX[i]>.5);assert.equal(surface.depth[i+16],0);
  const d=surface.depth[i],pile=surface.napX[i];
  for(let k=0;k<10;k++)surface.step(1/60,null,0,{x:0,y:0},.5);
  assert.ok(surface.depth[i]/d<surface.napX[i]/pile);
  for(let k=0;k<200;k++)surface.step(1/60,null,0,{x:0,y:0},.5);
  assert.equal(surface.active,false);assert.ok(surface.mesh.every(v=>v===0));
});

test('fast strokes cover intermediate locations and finger pads are separate from palm',()=>{
  const surface=new CoatSurface(80,40),pad={x:.4,y:.5,radius:.026,stretch:1,force:1};
  surface.step(.016,[pad],1,{x:1,y:0},.5);
  surface.step(.016,[{...pad,x:.58}],1,{x:1,y:0},.5);
  assert.ok(surface.weight[20*81+39]>.35);
  const hand=new PettingHand(),body={x:0,y:0,w:600,h:300};
  hand.update(.016,{x:240,y:150,zone:'back'},body);
  const pads=hand.pads(body);
  assert.equal(pads.length,6);assert.ok(pads.slice(0,5).every(p=>p.radius<pads[5].radius));
  assert.ok(pads[1].y<pads[5].y);
});

test('a tail stroke closes and opens the hand through intermediate poses',()=>{
  const hand=new PettingHand(),body={w:600,h:300};
  const point={x:200,y:140,zone:'tail'};
  hand.update(1/60,point,body);assert.ok(hand.curl>0&&hand.curl<.2);
  for(let k=0;k<20;k++)hand.update(1/60,point,body);
  assert.equal(hand.curl,1);
  hand.update(1/60,{...point,zone:'back'},body);assert.ok(hand.curl>.8&&hand.curl<1);
});

test('a grasp starts near the contact segment, slides outward and releases without teleporting',()=>{
  const t=new Tail(),n=t.nodes[10],target={x:n.x,y:n.y,t:10/(t.n-1)};
  t.step(1/60,0,target);
  assert.ok(t.gripIndex<15);
  for(let i=1;i<=45;i++)t.step(1/60,i/60,{x:target.x+.36*i/45,y:target.y,t:target.t});
  assert.ok(t.gripIndex>20);
  const before={...t.nodes.at(-1)};
  t.step(1/60,.8,null);const after=t.nodes.at(-1);
  assert.ok(Math.hypot(after.x-before.x,after.y-before.y)<.03);
  for(let i=0;i<480;i++)t.step(1/60,1+i/60,null,true);
  assert.ok(Math.hypot(after.x-after.restX,after.y-after.restY)<.08);
});

test('a glance lifts continuously, holds, then eases back from its current pose',()=>{
  const g=new Glance();g.step(0,7,false);
  assert.equal(g.step(.08,7,false),0);
  assert.ok(g.step(.35,7,false)<.5);
  assert.ok(g.step(.54,7,false)<.45);assert.equal(g.step(.58,7,false),.5);
  assert.ok(g.step(.62,7,false)>.55);
  assert.equal(g.step(1.2,7,false),1);assert.equal(g.step(4,null,false),1);
  assert.ok(g.step(4.5,null,false)<.5);assert.equal(g.step(5,null,false),0);
});

test('a tail glance lifts promptly even at time zero and settles from its current pose',()=>{
  const g=new Glance();
  g.step(0,0,false,true);
  assert.ok(g.step(.3,0,false,true)>.45);
  assert.equal(g.step(.7,0,false,true),1);
  assert.equal(g.step(2.1,null,false),1);
  const halfway=g.step(2.6,null,false);
  assert.ok(halfway>0&&halfway<1);
  assert.equal(g.step(2.65,2.65,false,true),halfway);
  assert.equal(g.step(3.35,2.65,false,true),1);
  g.step(4.8,null,false);
  assert.equal(g.step(5.7,null,false),0);
});

test('grasping a curled tail near the root does not accordion its centerline',()=>{
  const tail=new Tail(),grip=26,p=tail.nodes[grip];
  // Move the near-tip contact inward, hold it there, then reverse the drag.
  for(const target of [{x:p.x,y:p.y},{x:.23,y:.025},{x:.42,y:-.08},{x:.12,y:.17}]){
    for(let i=0;i<45;i++)tail.step(1/60,i/60,{...target,t:grip/(tail.n-1)});
    for(let i=1;i<tail.nodes.length-1;i++){
      const [a,b,c]=tail.nodes.slice(i-1,i+2);
      const dx=b.x-a.x,dy=b.y-a.y,ex=c.x-b.x,ey=c.y-b.y;
      const similarity=(dx*ex+dy*ey)/(Math.hypot(dx,dy)*Math.hypot(ex,ey));
      assert.ok(similarity>.92,'neighboring segments should follow a smooth arc');
    }
    assert.ok(Math.hypot(tail.nodes[tail.gripIndex].x-target.x,tail.nodes[tail.gripIndex].y-target.y)<.002);
  }
});

test('slow forward and return strokes use different fingers and wrists at the same point',()=>{
  const body={x:0,y:0,w:1000,h:500};
  for(const fps of [30,60,120]){
    const hand=new PettingHand(),dt=1/fps;
    const move=(start,end,seconds)=>{
      const frames=Math.round(seconds*fps);
      for(let i=0;i<=frames;i++)hand.update(dt,{x:start+(end-start)*i/frames,y:240,zone:'back'},body);
    };
    move(350,500,2);
    assert.equal(hand.frame,12);assert.ok(Math.abs(hand.angle)<.06);
    const narrow=hand.pads(body);
    move(500,585,.6);move(585,500,1.5);move(500,500,.5);
    assert.equal(hand.frame,0);assert.ok(hand.angle<-.55);
    const wide=hand.pads(body);
    const span=pads=>Math.hypot(pads[4].x-pads[1].x,(pads[4].y-pads[1].y)*body.h/body.w);
    assert.ok(span(wide)>1.3*span(narrow));
    for(let i=0;i<fps;i++)hand.update(dt,{x:500+Math.sin(i)*1.2,y:240+i/fps*20,zone:'back'},body);
    assert.equal(hand.frame,0);
  }
});

test('forearm has changing tangents, follows the cuff, and the elbow settles after a reversal',()=>{
  const hand=new PettingHand(),body={x:0,y:0,w:800,h:400};
  const sample=x=>hand.update(1/60,{x,y:160,zone:'back'},body);
  for(let i=0;i<65;i++)sample(500-i*3);
  for(const height of [500,844]){
    const start=hand.armRow(0,height),mid=hand.armRow(.5,height),end=hand.armRow(1,height);
    const cuff=hand.point(264,533);
    assert.equal(start.x,cuff.x);assert.equal(start.y,cuff.y);
    assert.ok(end.y>height);assert.ok(end.x>start.x);
    assert.ok(mid.x-(start.x+end.x)/2>(end.y-start.y)*.045,'a bent forearm deviates from the wrist-elbow chord');
    const upper=(mid.x-start.x)/(mid.y-start.y),lower=(end.x-mid.x)/(end.y-mid.y);
    assert.ok(upper>lower+.15);
  }
  for(let i=0;i<12;i++)sample(308+i*6);
  assert.ok(hand.stroke>hand.forearm&&hand.forearm>hand.elbow+.08);
  for(let i=0;i<90;i++)sample(375);
  assert.ok(hand.elbow>.98);
  const forward=hand.armRow(1,500),cuff=hand.armRow(0,500);
  assert.ok(Math.abs((forward.x-cuff.x)/(forward.y-cuff.y))<.10);
});

test('a slow stroke combs only the contacted fibers, holds under a still finger, then settles',()=>{
  for(const fps of [30,60,120]){
    const field=new CoatSurface(80,40),dt=1/fps,i=20*81+40;
    const pad={x:.5,y:.5,radius:.06,stretch:1,force:1};
    for(let k=0;k<fps;k++)field.step(dt,[pad],1,{x:.085,y:0},.5);
    const brushed=field.napX[i];assert.ok(brushed>.48);
    assert.equal(field.napX[i+9],0);
    for(let k=0;k<fps/2;k++)field.step(dt,[pad],1,{x:0,y:0},.5);
    assert.equal(field.napX[i],brushed);
    for(let k=0;k<Math.round(fps*.6);k++)field.step(dt,null,0,{x:0,y:0},.5);
    assert.ok(field.napX[i]>brushed*.68&&field.napX[i]<brushed*.86);
    assert.ok(field.depth[i]<.002);
    for(let k=0;k<fps*2;k++)field.step(dt,null,0,{x:0,y:0},.5);
    assert.equal(field.napX[i],0);assert.equal(field.hairBounds,null);
  }
});

test('the same guard hair bends with stroke direction and returns to its resting tip',async()=>{
  const {bendHair}=await import('../dist/guard-hairs.js');
  const hair={x:21,y:35,dx:.8,dy:.6,length:10,flex:.9};
  const [forward,side]=bendHair(hair,1,0),[backward]=bendHair(hair,-1,0);
  assert.ok(forward>8&&side<0&&backward<0);
  assert.ok(bendHair(hair,.3,0)[0]<forward);
  assert.deepEqual(bendHair(hair,0,0),[0,0]);
  assert.equal(hair.x,21);assert.equal(hair.y,35);
});

test('sliding a closed hand back exposes a free tip without shortening or stepping',()=>{
  for(const fps of [30,60,120]){
    const tail=new Tail(),dt=1/fps;
    tail.reset(-1);
    const step=x=>tail.step(dt,0,{x,y:0,t:.17});
    for(let i=0;i<=fps;i++)step(.075+.345*i/fps);
    for(let i=0;i<fps/3;i++)step(.42);
    const outer=tail.gripPosition;
    let last=tail.nodes.at(-1).x;
    for(let i=0;i<=fps;i++){
      step(.42-.15*i/fps);
      const tip=tail.nodes.at(-1);
      assert.ok(Math.abs(tip.x-last)<.001,'tail tip should stay still while the hand slides over it');
      last=tip.x;
    }
    assert.ok(outer-tail.gripPosition>9);
    assert.ok(last-.27>.17);
    for(let i=0;i<fps*3;i++){
      tail.step(dt,i/fps);
      const length=tail.nodes.slice(1).reduce((sum,n,i)=>
        sum+Math.hypot(n.x-tail.nodes[i].x,n.y-tail.nodes[i].y),0);
      assert.ok(Math.abs(length-tail.length)<.003);
      if(i/fps<.25)assert.ok(tail.nodes.at(-1).x>.44);
    }
    assert.ok(tail.nodes.at(-1).y>.2);
  }
});

test('a light touch on a curled tip does not pull it straight',()=>{
  const t=new Tail(),tip=t.nodes.at(-1),x=tip.x,y=tip.y;
  for(let n=0;n<60;n++)t.step(1/60,n/60,{x,y,t:1});
  assert.ok(Math.hypot(tip.x-x,tip.y-y)<.002);
  assert.ok(t.nodes[15].x>.18);
});

test('fast oblique strokes do not invert the contact mesh near the spine',()=>{
  for(const [fps,aspect,hair] of [[30,.39,1],[60,.5,1],[120,.5,1],[60,.64,1.45]]){
    const field=new CoatSurface(),hand=new PettingHand(),b={w:1000,h:1000*aspect,x:0,y:0};
    const {mesh:m,cols,rows}=field,stride=(cols+1)*5;
    for(let f=0;f<fps*3;f++){
      const t=f*60/fps;
      hand.update(1/fps,{zone:'back',x:550+320*Math.sin(t*.045),y:b.h*(.32+.31*Math.sin(t*.084))},b);
      field.step(1/fps,hand.pads(b),1,{x:hand.vx,y:hand.vy},aspect,hair);
      for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
        const lo=y*stride+x*5;
        for(let sign=-1;sign<=1;sign+=2){
          const j=sign===1?lo:lo+stride+5;
          const xx=1+(m[j+sign*5]-m[j])*cols*sign,xy=(m[j+sign*5+1]-m[j+1])*cols*sign;
          const yx=(m[j+sign*stride]-m[j])*rows*sign,yy=1+(m[j+sign*stride+1]-m[j+1])*rows*sign;
          if(xx*yy-xy*yx<=0)assert.fail('inverted triangle at '+[x,y,f,fps]);
        }
      }
    }
  }
});
