import {COATS,Companion,clamp,resolveCoat} from './model.js';
import {CatRoom} from './renderer.js?v=2';
import {CatAudio} from './audio.js';
import {armChoice} from './contact.js?v=2';
const $=id=>document.getElementById(id);
const storageKey='cat-at-leisure-v1';
let saved={};try{saved=JSON.parse(localStorage.getItem(storageKey))||{};}catch{}
let coat=resolveCoat(saved.coat);
const prefs={coat:coat.id,arm:armChoice(saved.arm),night:!!saved.night,sound:!!saved.sound,reactions:saved.reactions!==false,proportions:typeof saved.proportions==='object'&&saved.proportions?saved.proportions:{}};
const total=Number.isSafeInteger(saved.total)&&saved.total>=0?saved.total:0;
const model=new Companion(total),audio=new CatAudio();
model.enabled=prefs.reactions;
const tailLines=['喵！别摸尾巴嘛。','尾巴不行，摸摸头？','这条尾巴归我管！'];
let tailLine=0;
const scene=$('scene'),canvas=$('world');
const armPicker=$('arm-picker'),armButtons=armPicker.querySelectorAll('button');
let armPreviewUntil=0,armRequest=0;
let room,ready=false,input=null,previous=null,pressed=false,activeId=null,keyboard=null,last=0,time=0,saving=0,reactionSeen=null,bubbleTimer,liveTimer,headTime=0;
let reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',e=>reduced=e.matches);
function persist(){
  clearTimeout(saving);saving=setTimeout(()=>{try{localStorage.setItem(storageKey,JSON.stringify({...prefs,total:model.total}));}catch{}},450);
}
function proportions(){
  const p=prefs.proportions[coat.id]||{size:5,width:5};
  return{size:clamp(Number(p.size)||0,0,10),width:clamp(Number(p.width)||0,0,10)};
}
function announce(text){clearTimeout(liveTimer);liveTimer=setTimeout(()=>$('announcement').textContent=text,100);}
function toast(text,duration=2600,source='scene'){
  $('bubble').dataset.source=source;
  $('bubble').textContent=text;$('bubble').classList.add('show');clearTimeout(bubbleTimer);
  if(duration)bubbleTimer=setTimeout(()=>$('bubble').classList.remove('show'),duration);
  announce(text);
}
function showArmChoice(busy=false){
  armPicker.setAttribute('aria-busy',String(busy));
  for(const button of armButtons){
    button.disabled=!ready;
    button.setAttribute('aria-pressed',String(button.dataset.arm===prefs.arm));
  }
}
async function chooseArm(value){
  if(!ready)return;
  const request=++armRequest;
  showArmChoice(true);
  try{
    const style=await room.setArm(value);
    if(request!==armRequest||!style)return;
    if($('bubble').dataset.source==='arm')$('bubble').classList.remove('show');
    prefs.arm=style;persist();
    if(!input&&!keyboard)armPreviewUntil=time+2.4;
    announce(style==='watch'?'已选择男生手臂，佩戴 Apple Watch。':'已选择女生手臂，佩戴珍珠手链。');
  }catch{
    if(request===armRequest)toast('这款手臂加载失败了，点一下再试。',2600,'arm');
  }finally{
    if(request===armRequest)showArmChoice();
  }
}
for(const button of armButtons)button.addEventListener('click',()=>chooseArm(button.dataset.arm));
function layout(){
  if(!room||!room.sprites)return;
  const rect=scene.getBoundingClientRect(),p=proportions();
  room.layout(rect.width,rect.height,.78+p.size*.044,.78+p.width*.044);
  updatePanelPosition();
}
function theme(){
  document.documentElement.dataset.theme=prefs.night?'night':'day';
  $('theme').setAttribute('aria-pressed',String(prefs.night));$('theme').setAttribute('aria-label',prefs.night?'切换到日光模式':'切换到月光模式');
  $('theme').innerHTML='<svg><use href="#i-'+(prefs.night?'moon':'sun')+'"/></svg><span>'+(prefs.night?'月光陪伴':'日光小憩')+'</span>';
  document.querySelector('meta[name="theme-color"]').content=prefs.night?'#1e2826':'#f6f5ee';
}
function updateRanges(){
  const p=proportions();$('size').value=p.size;$('width').value=p.width;
  $('size-value').textContent=p.size<3?'小小只':p.size>7?'大猫猫':'刚刚好';
  $('width-value').textContent=p.width<3?'苗条':p.width>7?'圆滚滚':'软乎乎';
}
function select(id,initial=false){
  coat=resolveCoat(id);prefs.coat=coat.id;
  if(room?.ready)room.select(coat);
  for(const button of $('cat-choices').children)button.setAttribute('aria-pressed',String(button.dataset.coat===coat.id));
  $('cat-name').textContent=coat.name;$('cat-description').textContent=coat.kind+' · '+coat.note;
  $('cat-name-scene').textContent=coat.name;$('current-dot').style.background=coat.swatch;
  $('coat-position').textContent=String(COATS.indexOf(coat)+1).padStart(2,'0')+' / '+COATS.length;
  scene.setAttribute('aria-label',coat.kind+'小屋，用鼠标或手指抚摸猫咪。空格摸背，T摸尾巴，H换手臂，M喵呜。');
  armPreviewUntil=0;
  updateRanges();leave();model.resetReactions();reactionSeen=null;tailLine=0;
  if(room?.ready)layout();
  if(!initial){persist();toast('今天，陪'+coat.name+'一会儿。');}
}
for(const c of COATS){
  const button=document.createElement('button');button.className='coat-choice';button.dataset.coat=c.id;button.style.setProperty('--coat',c.swatch);
  button.setAttribute('aria-label',c.kind+'，'+c.name);button.setAttribute('aria-pressed','false');button.title=c.kind+' · '+c.name;
  const swatch=document.createElement('span');swatch.className='swatch';swatch.setAttribute('aria-hidden','true');
  const name=document.createElement('span');name.textContent=c.name;button.append(swatch,name);
  button.addEventListener('click',()=>select(c.id));$('cat-choices').append(button);
}
function updatePanelPosition(){
  const rect=$('settings').getBoundingClientRect(),panel=$('settings-panel');
  panel.style.setProperty('--panel-left',Math.max(12,Math.min(innerWidth-312,rect.right-300))+'px');
  panel.style.setProperty('--panel-top',Math.max(12,rect.top-338)+'px');
}
$('settings').addEventListener('click',()=>{
  updatePanelPosition();$('settings-panel').togglePopover();
});
$('settings-panel').addEventListener('toggle',e=>$('settings').setAttribute('aria-expanded',String(e.newState==='open')));
$('close-settings').addEventListener('click',()=>$('settings-panel').hidePopover());
for(const id of ['size','width'])$(id).addEventListener('input',()=>{
  const p=proportions();p[id]=Number($(id).value);prefs.proportions[coat.id]=p;updateRanges();layout();persist();
});
$('reset').addEventListener('click',()=>{prefs.proportions[coat.id]={size:5,width:5};updateRanges();layout();persist();});
$('reactions').checked=prefs.reactions;
$('reactions').addEventListener('change',()=>{
  prefs.reactions=$('reactions').checked;model.enabled=prefs.reactions;
  if(!prefs.reactions){model.resetReactions();reactionSeen=null;$('bubble').classList.remove('show');}
  persist();
});
$('theme').addEventListener('click',()=>{prefs.night=!prefs.night;theme();persist();});
async function unlockAudio(e){
  if(!prefs.sound||audio.ready||e?.target.closest?.('#sound'))return;
  try{await audio.setEnabled(true);}
  catch{
    if(!prefs.sound||audio.ready)return;
    prefs.sound=false;audio.setEnabled(false);updateSound();
    toast('这里暂时播放不了声音，试试其他浏览器。');
  }
}
// A mouse move can start petting before the browser permits playback.
// Retry from a real gesture, including the end of a touch on mobile.
document.addEventListener('pointerdown',unlockAudio,true);
document.addEventListener('pointerup',unlockAudio,true);
document.addEventListener('keydown',unlockAudio,true);
function updateSound(){
  const label=prefs.sound?'关闭声音':'开启声音';
  $('sound').setAttribute('aria-pressed',String(prefs.sound));$('sound').setAttribute('aria-label',label);$('sound').title=label;
  $('sound').innerHTML='<svg><use href="#i-'+(prefs.sound?'sound':'muted')+'"/></svg>';
}
$('sound').addEventListener('click',()=>{
  prefs.sound=!prefs.sound;
  if(prefs.sound){
    unlockAudio();
    if(model.reaction!=='tail')toast('呼噜噜……听见了吗？');
  }else audio.setEnabled(false);
  updateSound();persist();
});
function greet(){
  if(!ready)return;
  model.react('meow',time,true);model.affection=clamp(model.affection+.035);
  reactionSeen=null;announce(coat.name+'转过头，喵呜回应你。');
}
$('call').addEventListener('click',greet);
function leave(){pressed=false;activeId=null;input=previous=null;keyboard=null;headTime=0;scene.classList.remove('interacting');}
function position(e){const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};}
function pointer(e){
  if(!ready||keyboard||e.target.closest('button')||(activeId!==null&&e.pointerId!==activeId))return;
  if(e.pointerType==='touch'&&!pressed)return;
  const p=position(e),b=room.body;let hit=room.hit(p.x,p.y);
  if(input?.zone==='tail'&&hit?.zone!=='back'&&hit?.zone!=='head'){
    const reach=Math.hypot(p.x-room.root.x,p.y-room.root.y)/b.w;
    const step=previous?Math.hypot(p.x-previous.x,p.y-previous.y)/b.w:0;
    if(reach<.58&&(pressed||step<.09)&&p.x>room.root.x)hit={...input,...p,zone:'tail'};
  }
  if(hit){
    if(!input&&!audio.ctx)unlockAudio();
    // Detect entry here so even a short tap between animation frames counts.
    if(hit.zone==='tail'&&(input?.zone!=='tail'||e.type==='pointerdown'))model.react('tail',time);
    let dx=0,dy=0;if(previous){dx=(p.x-previous.x)/b.w;dy=(p.y-previous.y)/b.h;}
    const dist=previous&&input?Math.hypot(dx,dy*.6):0;
    if(dist>.0003&&dist<.18)stroke(dist,1/60,p,hit.zone);
    input={...hit,dx:clamp(dx*32,-1,1),dy:clamp(dy*32,-1,1),pressed};previous=p;scene.classList.add('interacting');
  }else{input=previous=null;scene.classList.remove('interacting');}
}
scene.addEventListener('pointermove',pointer);
scene.addEventListener('pointerenter',pointer);
scene.addEventListener('pointerdown',e=>{
  if(e.target.closest('button')||activeId!==null||e.button!==0)return;
  keyboard=null;pressed=true;activeId=e.pointerId;
  scene.focus({preventScroll:true});try{scene.setPointerCapture(e.pointerId);}catch{}pointer(e);
});
scene.addEventListener('pointerup',e=>{
  if(e.pointerId!==activeId)return;
  pressed=false;activeId=null;if(e.pointerType==='touch'||input?.zone==='tail')leave();else if(input)input.pressed=false;
});
scene.addEventListener('pointercancel',leave);
scene.addEventListener('lostpointercapture',()=>{if(pressed)leave();});
scene.addEventListener('pointerleave',()=>{if(!pressed)leave();});
let keyStart=0;
scene.addEventListener('keydown',e=>{
  if(e.target.closest('button'))return;
  const key=e.code;if(!['Space','KeyT','KeyM'].includes(key))return;e.preventDefault();
  if(key==='KeyM'){if(!e.repeat)greet();return;}if(e.repeat||!ready)return;
  pressed=true;keyboard=key==='KeyT'?'tail':'back';keyStart=time;previous=null;
  if(keyboard==='tail')model.react('tail',time);
});
scene.addEventListener('keyup',e=>{if(['Space','KeyT'].includes(e.code)){e.preventDefault();leave();}});
document.addEventListener('keydown',e=>{
  if(e.code==='Escape'&&scene.classList.contains('expanded')){scene.classList.remove('expanded');setFullscreenLabel();layout();}
  const blocked=e.target.closest('input,textarea,button,dialog');
  if(e.code==='KeyH'&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.shiftKey&&
     !e.target.closest('input,textarea,dialog')&&!$('guide').open){
    e.preventDefault();chooseArm(room?.requestedArm==='pearl'?'watch':'pearl');
  }
  if(e.code==='KeyM'&&!blocked&&e.target!==scene){e.preventDefault();greet();}
});
window.addEventListener('blur',leave);
document.addEventListener('visibilitychange',()=>{if(document.hidden){leave();audio.update(0,true);}last=0;});
function setFullscreenLabel(){$('expand').setAttribute('aria-label',document.fullscreenElement||scene.classList.contains('expanded')?'退出全屏':'进入全屏');}
$('expand').addEventListener('click',async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(scene.classList.contains('expanded'))scene.classList.remove('expanded');
    else if(scene.requestFullscreen)await scene.requestFullscreen();
    else scene.classList.add('expanded');
  }catch{scene.classList.toggle('expanded');}
  setFullscreenLabel();layout();
});
document.addEventListener('fullscreenchange',()=>{setFullscreenLabel();layout();});
const guide=$('guide');
$('help').addEventListener('click',()=>{leave();guide.showModal();});
guide.querySelector('button').addEventListener('click',()=>guide.close());
guide.addEventListener('click',e=>{if(e.target===guide){const r=guide.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)guide.close();}});
function stroke(dist,dt,p,zone){
  if(!model.stroke(dist,dt,time,zone))return;
  persist();$('stroke-count').textContent=model.total;
  if(model.total%4===0&&!reduced&&zone!=='tail'&&model.reaction!=='tail')room.addHeart(p.x,p.y-20);
}
function showReaction(kind){
  if(kind==='tail'){
    // Let the pose end the bubble, even when slow frames stretch the animation.
    toast(tailLines[tailLine++%tailLines.length],0,'tail');
    return;
  }
  toast(kind==='meow'?'喵呜～ 是在叫我吗？':'嗯？你还在呀。',kind==='meow'?3000:3400);
  if(!reduced){const b=room.body;room.addHeart(b.x+b.w*.18,b.y-4);}
}
function mood(){
  if(model.reaction==='meow')return '喵呜，我听见啦';
  if(model.reaction==='tail'||input?.zone==='tail')return '尾巴有点怕痒';
  return model.affection>.7?'已经把你当自己人了':model.affection>.3?'舒服得想一直赖着你':input?'呼噜噜，好喜欢这样':'刚好，你也有空';
}
let uiTimer=0;
function frame(ms){
  requestAnimationFrame(frame);
  if(!ready||document.hidden){last=0;return;}
  const dt=last?Math.min((ms-last)/1000,.05):1/60;last=ms;time+=dt;
  if(keyboard){
    const b=room.body,age=time-keyStart;
    if(keyboard==='back'){
      const u=.23+.56*(.5-.5*Math.cos(age*2.1)),v=.50+.05*Math.sin(age*2.1);
      const p={x:b.x+u*b.w,y:b.y+v*b.h};
      const dist=previous?Math.hypot(p.x-previous.x,(p.y-previous.y)*.6)/b.w:0;
      stroke(dist,dt,p,'back');
      input={...p,u,v,zone:'back',dx:Math.sin(age*2.1)*.8,dy:0,pressed:true};previous=p;
    }else{
      const glide=(start,duration)=>.5-.5*Math.cos(Math.PI*clamp((age-start)/duration));
      const out=glide(.15,.83),back=glide(1.06,.74),swing=glide(1.8,.9);
      const x=.088+.34*out-.145*back+.08*swing;
      const y=-.044*back+.13*swing;
      input={zone:'tail',x:room.root.x+b.w*x,y:room.root.y+b.w*y,t:.194,pressed:true};
      if(age>3)leave();
    }
    scene.classList.add('interacting');
  }else if(input){input.dx*=Math.exp(-dt*7);input.dy*=Math.exp(-dt*7);}
  if(input?.zone==='head'&&prefs.reactions){headTime+=dt;if(headTime>3.4){model.react('look',time);headTime=0;}}else headTime=0;
  model.tick(dt,time);
  if(model.reaction!==reactionSeen){
    reactionSeen=model.reaction;
    if(reactionSeen)showReaction(reactionSeen);
    else if($('bubble').dataset.source==='tail')$('bubble').classList.remove('show');
    uiTimer=.35;
  }
  const voice=model.takeVoice(time,audio.ready);
  if(voice)audio.vocalize(voice);
  if(input)armPreviewUntil=0;
  const b=room.body;
  const preview=time<armPreviewUntil?{zone:'preview',x:b.x+b.w*.58,y:b.y+b.h*.36}:null;
  room.draw(dt,time,input,{night:prefs.night,reaction:model.reaction,reactionId:model.lastReaction,reduced,preview});
  audio.update(input?room.state.load:0,model.reaction==='tail'||input?.zone==='tail');
  uiTimer+=dt;
  if(uiTimer>.35){
    uiTimer=0;$('bond-fill').style.width=(3+model.affection*97)+'%';$('mood').textContent=mood();
    const hint=model.reaction==='tail'&&!audio.ready
      ?(prefs.sound?'点一下画面，听听它的叫声。':'打开扬声器，听听它的叫声。')
      :'把手放上来，慢慢顺着背摸。';
    const caption=$('scene-caption').lastChild;
    if(caption.textContent!==hint)caption.textContent=hint;
  }
}
async function init(){
  ready=false;leave();showArmChoice(true);
  $('loading').classList.remove('done');$('error').hidden=true;
  try{
    room=new CatRoom(canvas);const style=await room.load(prefs.arm);select(prefs.coat,true);layout();
    if(style!==prefs.arm){prefs.arm=style;toast('所选手臂暂时无法加载，已换用另一款。',2600,'arm');}
    room.draw(1/60,time,null,{night:prefs.night,reduced});
    ready=true;showArmChoice();$('loading').classList.add('done');$('scene-caption').innerHTML='<span></span>把手放上来，慢慢顺着背摸。';
  }catch(err){console.error(err);$('loading').classList.add('done');$('error').hidden=false;}
}
// Reload the module graph too. Repeating init() keeps the failed imports alive.
$('retry').addEventListener('click',()=>location.reload());
new ResizeObserver(layout).observe(scene);
window.addEventListener('resize',layout);
window.addEventListener('pagehide',()=>{clearTimeout(saving);try{localStorage.setItem(storageKey,JSON.stringify({...prefs,total:model.total}));}catch{}});
theme();updateSound();select(prefs.coat,true);$('stroke-count').textContent=total;
init();requestAnimationFrame(frame);
