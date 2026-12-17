import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CatRoom,ElasticSurface} from '../dist/renderer.js';
import {Gaze} from '../dist/gaze.js';

function canvasFactory(contextFactory){
  return ()=>{
    const contexts=new Map();
    return {width:0,height:0,addEventListener(){},getContext(type){
      if(!contexts.has(type))contexts.set(type,contextFactory(type));
      return contexts.get(type);
    }};
  };
}
function context2D(){
  return {draws:0,clearRect(){},save(){},restore(){},translate(){},scale(){},drawImage(){this.draws++;}};
}
function mockGL(){
  const g={VERTEX_SHADER:1,FRAGMENT_SHADER:2,COMPILE_STATUS:3,LINK_STATUS:4,ARRAY_BUFFER:5,ELEMENT_ARRAY_BUFFER:6,STATIC_DRAW:7,FLOAT:8,TEXTURE_2D:9,TEXTURE_MIN_FILTER:10,TEXTURE_MAG_FILTER:11,LINEAR:12,TEXTURE_WRAP_S:13,TEXTURE_WRAP_T:14,CLAMP_TO_EDGE:15};
  g.createProgram=()=>({shaders:[]});g.createShader=type=>({type});g.shaderSource=(s,source)=>s.source=source;
  g.compileShader=()=>{};g.getShaderParameter=()=>true;g.attachShader=(p,s)=>p.shaders.push(s);
  g.linkProgram=p=>{
    const precisions=p.shaders.map(s=>s.source.match(/precision\s+(\w+)\s+float/)?.[1]||'highp');
    p.linked=precisions[0]===precisions[1];
  };
  g.getProgramParameter=p=>p.linked;g.getProgramInfoLog=()=>"Precisions of uniform 'pressure' differ between VERTEX and FRAGMENT shaders.";
  for(const name of ['useProgram','bindBuffer','bufferData','enableVertexAttribArray','vertexAttribPointer','bindTexture','texParameteri'])g[name]=()=>{};
  for(const name of ['createBuffer','createTexture'])g[name]=()=>({});
  g.getAttribLocation=()=>0;g.getUniformLocation=()=>({});
  return g;
}
test('shader stages declare matching float precision and keep GPU rendering enabled',t=>{
  const gl=mockGL();
  t.mock.method(console,'warn',()=>{});
  const previous=globalThis.document;
  globalThis.document={createElement:canvasFactory(type=>type==='webgl'?gl:context2D())};
  t.after(()=>{globalThis.document=previous;});
  const renderer=new ElasticSurface();assert.equal(renderer.gl,gl);assert.equal(renderer.warning,undefined);
});
test('GPU initialization errors fall back to a new 2D canvas and still draw the cat',t=>{
  const contexts=[],previous=globalThis.document;
  globalThis.document={createElement:canvasFactory(type=>{
    if(type==='webgl')throw new Error('GPU unavailable');
    const c=context2D();contexts.push(c);return c;
  })};
  t.after(()=>{globalThis.document=previous;});t.mock.method(console,'warn',()=>{});
  const renderer=new ElasticSurface();assert.equal(renderer.gl,null);
  const result=renderer.draw({width:100,height:50},{load:.3},0,false);
  assert.equal(result,renderer.canvas);assert.equal(contexts[0].draws,1);
});
test('first frame with a cached hair module still paints the body and separate strands',t=>{
  const previous=globalThis.document;
  globalThis.document={createElement:canvasFactory(()=>null)};
  t.after(()=>{globalThis.document=previous;});
  const ctx={...context2D(),setTransform(){}};
  const room=new CatRoom({getContext:()=>ctx});
  const passes=[];
  Object.assign(room,{
    ready:true,w:600,h:400,dpr:1,room:{width:600,height:400},
    coat:{shape:0},gaze:new Gaze(),hair:1,body:{x:50,y:100,w:400,h:200},
    sprites:{body:{},shadow:{draw(){}}},ribbon:{draw(){},drawRoot(){}},
    elastic:{gl:{},draw(body,state){passes.push(state.fibers?'combined':'body');return body;}},
    fibers:{draw(){passes.push('strands');}}
  });
  room.draw(1/60,0,null);
  assert.deepEqual(passes,['body','strands']);
  room.fibers.restingLayer=()=>({});
  room.draw(1/60,1/60,null);
  assert.deepEqual(passes,['body','strands','combined']);
});

test('a lost GPU context uses a correctly sized backup canvas',t=>{
  const gl=mockGL(),contexts=[],previous=globalThis.document;
  globalThis.document={createElement:canvasFactory(type=>{
    if(type==='webgl')return gl;
    const c=context2D();contexts.push(c);return c;
  })};t.after(()=>{globalThis.document=previous;});
  const renderer=new ElasticSurface();renderer.lost=true;
  const result=renderer.draw({width:200,height:80},{load:0},0,true);
  assert.equal(result.width,400);assert.equal(result.height,160);assert.equal(contexts[0].draws,1);
});

test('curved tail triangles cover both sides of every joint at Retina scale',async t=>{
  const {TailRibbon}=await import('../dist/tail-renderer.js');
  const {Tail}=await import('../dist/model.js');
  const previous=globalThis.document;
  globalThis.document={createElement:canvasFactory(()=>({
    createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),
    putImageData(){}
  }))};t.after(()=>{globalThis.document=previous;});
  const w=160,h=36,opaque=new Uint8ClampedArray(w*h*4).fill(255);
  const texture={width:w,height:h,getContext:()=>({getImageData:()=>({data:opaque})})};
  const ribbon=new TailRibbon(texture,0),tail=new Tail();
  let left,top;
  const ctx={drawImage(_canvas,_sx,_sy,_sw,_sh,x,y){left=x;top=y;}};
  const bodyWidth=680,dpr=2;
  for(const target of [{x:.23,y:.025,t:.84},{x:.42,y:-.08,t:.84},null]){
    for(let i=0;i<50;i++)tail.step(1/60,i/60,target);
    ribbon.draw(ctx,tail.nodes,{x:0,y:0},bodyWidth,dpr);
    for(let i=2;i<tail.n-2;i++){
      const a=tail.nodes[i-1],b=tail.nodes[i],c=tail.nodes[i+1];
      const tx=c.x-a.x,ty=c.y-a.y,len=Math.hypot(tx,ty);
      for(const side of [-.038,0,.038]){
        const x=Math.floor(((b.x-side*ty/len)*bodyWidth-left)*dpr);
        const y=Math.floor(((b.y+side*tx/len)*bodyWidth-top)*dpr);
        assert.equal(ribbon.buffer.data[(y*ribbon.buffer.width+x)*4+3],255);
      }
    }
  }
});

test('turning the head refreshes a reused GPU texture even with the same canvas',t=>{
  const gl=mockGL(),previous=globalThis.document;
  for(const method of ['viewport','clearColor','clear','pixelStorei','uniform1i','uniform1f','drawElements'])gl[method]=()=>{};
  const frames=[];gl.texImage2D=(...args)=>frames.push(args.at(-1).poseFrame);
  globalThis.document={createElement:canvasFactory(type=>type==='webgl'?gl:context2D())};
  t.after(()=>{globalThis.document=previous;});
  const sprite={width:48,height:24},renderer=new ElasticSurface();
  for(const frame of [1,1,2,8,8,1]){
    sprite.poseFrame=frame;renderer.draw(sprite,{},1,true);
  }
  assert.deepEqual(frames,[1,2,8,1]);
});

test('precomputed poses update only the head region until the base is restored',t=>{
  const gl=mockGL(),previous=globalThis.document;
  for(const method of ['viewport','clearColor','clear','pixelStorei','uniform1i','uniform1f','drawElements'])gl[method]=()=>{};
  const uploads=[];
  gl.texImage2D=(...args)=>uploads.push(args.at(-1).name);
  gl.texSubImage2D=(...args)=>uploads.push(args.at(-1).name);
  globalThis.document={createElement:canvasFactory(type=>type==='webgl'?gl:context2D())};
  t.after(()=>{globalThis.document=previous;});
  const base={width:1320,height:717,name:'base'},renderer=new ElasticSurface();
  const first={...base,base,poseFrame:1,headPixels:{name:'first'}};
  const second={...base,base,poseFrame:2,headPixels:{name:'second'}};
  for(const sprite of [base,first,first,second,base,base])renderer.draw(sprite,{},1,true);
  assert.deepEqual(uploads,['base','first','second','base']);
});

test('fixations refresh only eye patches and lowering the head replaces them',t=>{
  const gl=mockGL(),previous=globalThis.document;
  for(const method of ['viewport','clearColor','clear','pixelStorei','uniform1i','uniform1f','drawElements'])gl[method]=()=>{};
  const updates=[];
  gl.texImage2D=()=>{};
  gl.texSubImage2D=(_target,_level,x,y,_format,_type,pixels)=>updates.push([x,y,pixels.name]);
  globalThis.document={createElement:canvasFactory(type=>type==='webgl'?gl:context2D())};
  t.after(()=>{globalThis.document=previous;});
  const renderer=new ElasticSurface(),base={width:1320,height:717};
  const sprite={...base,base,poseFrame:20,headPixels:{name:'face'},
    eyes:[{x:18,y:355,pixels:{name:'far'}},{x:224,y:448,pixels:{name:'near'}}]};
  renderer.draw(sprite,{},1,false);
  renderer.draw(sprite,{},1.2,false);
  sprite.poseFrame=19;sprite.headPixels={name:'lower'};sprite.eyes=null;
  renderer.draw(sprite,{},1.3,false);
  assert.deepEqual(updates,[[0,0,'face'],[18,355,'far'],[224,448,'near'],
    [18,355,'far'],[224,448,'near'],[0,0,'lower']]);
});
