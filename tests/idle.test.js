import test from 'node:test';
import assert from 'node:assert/strict';
import {IdleMotion,Tail} from '../dist/model.js';
import {CoatSurface} from '../dist/contact.js';

test('idle gestures have separate quiet intervals at different frame rates',()=>{
  for(const fps of [30,60,120]){
    const idle=new IdleMotion(()=>.5),events=[];
    let end=0;
    for(let i=0;i<20*fps;i++){
      const before=idle.action;
      idle.step(1/fps,false);
      if(before&&!idle.action)end=i/fps;
      if(!before&&idle.action){
        assert.ok(i/fps-end>1);
        events.push(idle.action);
      }
      if(idle.action!=='tail')assert.equal(idle.tailBend(1),0);
      if(idle.action!=='ear')assert.equal(idle.ear,0);
    }
    assert.deepEqual(events.slice(0,4),['ear','tail','ear','tail']);
  }
});

test('brief input settles the current twitch, sustained contact and reduced motion prevent new ones',()=>{
  const idle=new IdleMotion(()=>.1);
  for(let i=0;i<240&&idle.ear<.6;i++)idle.step(1/60,false);
  const before=idle.ear;
  idle.step(1/60,true);
  assert.ok(idle.ear>0&&idle.ear<before);
  for(let i=0;i<60;i++)idle.step(1/60,false);
  assert.equal(idle.ear,0);
  for(let i=0;i<900;i++){
    idle.step(1/60,i<450,i>=450);
    assert.equal(idle.action,null);
  }
  idle.step(1/60,false);
  assert.equal(idle.action,null);
});

test('the tail tip moves while the socket and segment lengths stay fixed on either side',()=>{
  for(const side of [-1,1]){
    const idle=new IdleMotion(()=>.45),tail=new Tail();
    tail.reset(side);
    const tip=tail.nodes.at(-1),travel=()=>Math.hypot(tip.x-tip.restX,tip.y-tip.restY);
    let peak=0;
    for(let i=0;i<540;i++){
      idle.step(1/60,false);tail.step(1/60,i/60,null,false,idle);
      peak=Math.max(peak,travel());
      for(let j=1;j<tail.n;j++){
        const n=tail.nodes[j],p=tail.nodes[j-1];
        if(j<=9)assert.ok(Math.hypot(n.x-n.restX,n.y-n.restY)<1e-8);
        const rest=Math.hypot(n.restX-p.restX,n.restY-p.restY);
        assert.ok(Math.abs(Math.hypot(n.x-p.x,n.y-p.y)-rest)<1e-8);
      }
    }
    assert.ok(peak>.035&&peak<.07);
    assert.ok(travel()<1e-8);
  }
});

test('both ears move locally without folding the grid or leaving a dent',()=>{
  for(const shape of [0,1,2])for(const side of [0,1])for(const aspect of [.37,.5,.68]){
    const field=new CoatSurface(),{mesh,cols,rows}=field;
    field.poseEar(shape,side,1,aspect);
    const stride=(cols+1)*5;
    let peak=0;
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
      const i=y*stride+5*x;
      const travel=Math.hypot(mesh[i],mesh[i+1]*aspect);
      if(x/cols>.39||(side===0?y/rows>.55:y/rows<.40))assert.equal(travel,0);
      peak=Math.max(peak,travel);
      for(const sign of [-1,1]){
        const j=sign===1?i:i+stride+5;
        const xx=1+(mesh[j+5*sign]-mesh[j])*cols*sign;
        const xy=(mesh[j+5*sign+1]-mesh[j+1])*cols*sign;
        const yx=(mesh[j+stride*sign]-mesh[j])*rows*sign;
        const yy=1+(mesh[j+stride*sign+1]-mesh[j+1])*rows*sign;
        assert.ok(xx*yy-xy*yx>.5);
      }
    }
    assert.ok(peak>.015&&peak<.03);
    field.poseEar(shape,side,0,aspect);
    assert.equal(field.active,false);
    assert.ok(mesh.every(value=>value===0));
  }
});
