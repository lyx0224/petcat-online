import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PettingHand,armChoice} from '../dist/contact.js';
import {CatRoom} from '../dist/renderer.js';

test('saved arm choice defaults to the original male sleeve for legacy preferences',()=>{
  for(const value of [null,undefined,'unknown','watch',{}])assert.equal(armChoice(value),'watch');
  const hand=new PettingHand('pearl');
  hand.reset();
  assert.equal(hand.style,'pearl');
});

test('switching styles preserves grip and the wrist follows the matching cuff',()=>{
  const body={x:40,y:100,w:850,h:420},hand=new PettingHand();
  const grip={x:880,y:280,zone:'tail'};
  for(let i=0;i<40;i++)hand.update(1/60,grip,body);
  const width=hand.width,pads=hand.pads(body);
  assert.equal(hand.frame,24);
  for(const [style,cuffY] of [['pearl',584],['watch',533]]){
    hand.setStyle(style);
    hand.update(1/60,grip,body);
    assert.equal(hand.frame,24);
    assert.deepEqual(hand.point(220,224),{x:grip.x,y:grip.y});
    const row=hand.armRow(0,710),point=hand.point(264,cuffY);
    assert.equal(row.x,point.x);assert.equal(row.y,point.y);
    assert.equal(row.angle,hand.angle);
    assert.ok(hand.armRow(1,710).y>710);
    if(style==='pearl'){
      assert.ok(hand.width<width);
      assert.ok(hand.pads(body).every((pad,i)=>pad.radius<pads[i].radius));
    }else assert.equal(hand.width,width);
  }
});

function mockRoom(t){
  const previous=globalThis.Image;
  const assets=new Map();
  globalThis.Image=class{
    set src(value){assets.set(value.split('/').pop(),this);}
  };
  t.after(()=>{if(previous)globalThis.Image=previous;else delete globalThis.Image;});
  const room=Object.assign(Object.create(CatRoom.prototype),{arms:new Map(),hand:new PettingHand()});
  return {room,assets};
}

test('delayed downloads cannot mix sleeves or override the most recent selection',async t=>{
  const {room,assets}=mockRoom(t);
  const slow=room.setArm('pearl'),latest=room.setArm('watch');
  assets.get('watch-hand.webp').onload();
  assets.get('knit-sleeve.webp').onload();
  assert.equal(await latest,'watch');
  assets.get('pearl-hand.webp').onload();
  assets.get('ivory-sleeve.webp').onload();
  assert.equal(await slow,undefined);
  assert.equal(room.handAtlas,assets.get('watch-hand.webp'));
  assert.equal(room.sleeve,assets.get('knit-sleeve.webp'));
  const cached=assets.get('pearl-hand.webp');
  assert.equal(await room.setArm('pearl'),'pearl');
  assert.equal(room.handAtlas,cached);
  assert.equal(room.sleeve,assets.get('ivory-sleeve.webp'));
});

test('a failed sleeve leaves the active arm intact and can be retried',async t=>{
  const {room,assets}=mockRoom(t);
  const initial=room.setArm('watch');
  assets.get('watch-hand.webp').onload();
  assets.get('knit-sleeve.webp').onload();
  await initial;
  const failed=room.setArm('pearl');
  assets.get('pearl-hand.webp').onload();
  assets.get('ivory-sleeve.webp').onerror();
  await assert.rejects(failed,/ivory-sleeve/);
  assert.equal(room.hand.style,'watch');
  assert.equal(room.requestedArm,'watch');
  assert.equal(room.sleeve,assets.get('knit-sleeve.webp'));
  const retry=room.setArm('pearl');
  assets.get('pearl-hand.webp').onload();
  assets.get('ivory-sleeve.webp').onload();
  assert.equal(await retry,'pearl');
});
