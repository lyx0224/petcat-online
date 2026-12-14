import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Companion,Tail,spring,COATS,resolveCoat} from '../dist/model.js';
test('eleven distinct coats cover short, long and hairless cats',()=>{
  assert.equal(COATS.length,11);assert.equal(new Set(COATS.map(c=>c.id)).size,11);
  assert.deepEqual([...new Set(COATS.map(c=>c.shape))].sort(),[0,1,2]);
});
test('retired selections fall back to orange and available coats keep their identity',()=>{
  for(const id of ['calico','tuxedo','tortie',undefined]){
    assert.equal(resolveCoat(id).id,'orange');
  }
  for(const coat of COATS)assert.equal(resolveCoat(coat.id),coat);
});
test('formerly striped coats use a solid material and a matching swatch',()=>{
  for(const id of ['orange','silver','tabby','siberian','norwegian']){
    const coat=COATS.find(c=>c.id===id);
    assert.equal(coat.pattern,0,id);
    assert.doesNotMatch(coat.swatch,/repeating-/);
  }
});
test('stationary contact does not inflate pet count; actual travel does',()=>{
  const c=new Companion(13);for(let n=0;n<1000;n++)c.stroke(0,1/60,n/60);
  assert.equal(c.total,13);for(let n=0;n<40;n++)c.stroke(.025,1/60,20+n/60);
  assert.ok(c.total>=17&&c.total<=18);assert.ok(c.affection>0);
});
test('automatic reactions obey cooldown and the preference, manual greeting still works',()=>{
  const c=new Companion();assert.equal(c.react('look',0),true);
  assert.equal(c.react('meow',1),false);c.tick(5,5);assert.equal(c.reaction,null);
  c.enabled=false;assert.equal(c.react('look',20),false);
  assert.equal(c.react('meow',20,true),true);assert.equal(c.reaction,'meow');
});
test('elastic body returns to rest without oscillation runaway after a slow frame',()=>{
  let value=0,velocity=0;for(let n=0;n<100;n++)[value,velocity]=spring(value,velocity,1,.016);
  assert.ok(Math.abs(value-1)<.01);
  [value,velocity]=spring(value,velocity,0,.075);
  for(let n=0;n<200;n++)[value,velocity]=spring(value,velocity,0,.016);
  assert.ok(Math.abs(value)<.001);assert.ok(Number.isFinite(velocity));
});
test('tail stays anchored and finite while dragged and after release',()=>{
  const t=new Tail();
  for(let i=0;i<200;i++)t.step(.016,i*.016,{x:.5,y:-.08});
  assert.equal(t.nodes[0].x,0);assert.equal(t.nodes[0].y,0);assert.equal(t.held,true);
  for(let i=0;i<200;i++)t.step(.016,4+i*.016);
  assert.equal(t.held,false);
  assert.ok(t.nodes.every(n=>Number.isFinite(n.x)&&Number.isFinite(n.y)));
  assert.ok(Math.hypot(t.nodes.at(-1).x,t.nodes.at(-1).y)<.55);
  t.step(.016,8,{x:2,y:0});assert.equal(t.held,false);
});
