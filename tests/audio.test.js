import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CatAudio} from '../dist/audio.js';

function suspendedAudio(){
  const audio=new CatAudio();
  const unlock=Promise.withResolvers();
  audio.ctx={
    state:'suspended',currentTime:0,
    async resume(){await unlock.promise;this.state='running';}
  };
  audio.master={gain:{setTargetAtTime(value){this.value=value;}}};
  return {audio,unlock:unlock.resolve};
}

test('a saved preference cannot mark a suspended audio context as ready',async()=>{
  const {audio,unlock}=suspendedAudio();
  const hover=audio.setEnabled(true);
  assert.equal(audio.ready,false);
  const click=audio.setEnabled(true);
  unlock();
  await Promise.all([hover,click]);
  assert.equal(audio.ready,true);
  assert.ok(audio.master.gain.value>0);
  audio.ctx.state='interrupted';
  assert.equal(audio.ready,false);
  await audio.setEnabled(true);
  assert.equal(audio.ready,true);
});

test('muting while the browser waits for a gesture survives the late resume',async()=>{
  const {audio,unlock}=suspendedAudio();
  const hover=audio.setEnabled(true);
  await audio.setEnabled(false);
  unlock();
  await hover;
  assert.equal(audio.ready,false);
  assert.equal(audio.master.gain.value,0);
});
