import {prepareHead} from './coat.js?v=2';

// Decode one sheet at a time. Transfer CPU buffers so drawing a pose never
// needs to read pixels back from a busy WebGL canvas on the main thread.
self.onmessage=async({data:{coat,width,height,rest}})=>{
  try{
    const hd=coat.shape!==2;
    for(let i=0;i<(hd?3:1);i++){
      const file=hd?'fur-glance-'+coat.shape+'-'+i:'glance-'+coat.shape;
      const response=await fetch('./assets/'+file+'.webp');
      if(!response.ok)throw new Error(file);
      const sheet=await createImageBitmap(await response.blob());
      try{
        for(let frame=Math.max(1,i*7);frame<(hd?(i+1)*7:21);frame++){
          const pixels=prepareHead(sheet,coat,frame,width,height,hd,rest);
          self.postMessage({frame,pixels},[pixels.data.buffer]);
        }
      }finally{sheet.close();}
    }
  }catch{self.postMessage({fallback:true});}
};
