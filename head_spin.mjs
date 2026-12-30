// Sample near the cut on the device. No tracking or face IDs.
import {FilesetResolver, ImageSegmenter} from './vision_bundle.mjs';

const W=180, H=320;
function surface(w,h){
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  return c;
}
function isolate(labels){
  // SelfieMulticlass labels 1 and 3 are hair and face skin. Ignore the body,
  // clothing and detached patches. Do not guess between multiple large heads.
  const seen=new Uint8Array(W*H), queue=new Int32Array(W*H);
  let pixels=[],second=0;
  for(let p=0;p<seen.length;p++){
    if(seen[p]||!(labels[p]===1||labels[p]===3))continue;
    let count=0;
    function add(j){
      if(j<0||j>=seen.length||seen[j]||!(labels[j]===1||labels[j]===3))return;
      seen[j]=1;queue[count++]=j;
    }
    add(p);
    for(let n=0;n<count;n++){
      const k=queue[n];
      if(k%W)add(k-1);
      if(k%W<W-1)add(k+1);
      add(k-W);add(k+W);
    }
    if(count>pixels.length){second=pixels.length;pixels=queue.slice(0,count)}
    else second=Math.max(second,count);
  }
  if(pixels.length<W*H*.012||pixels.length>W*H*.56||second>pixels.length*.28)return null;
  const alpha=new Uint8Array(W*H);
  let left=W,right=0,top=H,bottom=0,face=0;
  for(const p of pixels){
    const x=p%W,y=Math.floor(p/W);
    left=Math.min(x,left);right=Math.max(x,right);top=Math.min(top,y);bottom=Math.max(bottom,y);
    if(labels[p]===3)face++;
    alpha[p]=1;
  }
  const width=right-left+1,height=bottom-top+1;
  // A side or back view may be almost all hair. Accept a substantial,
  // head-shaped region even without a visible face, but not a narrow strip.
  const hairOnly=face<pixels.length*.07;
  if(hairOnly&&(height<36||width/height<.52||width/height>1.35||pixels.length<width*height*.5))return null;
  if(width/height<.35||width/height>1.65||pixels.length<width*height*.32||
     left<1||right>=W-1||top<1||bottom>=H-1)return null;
  // Close small internal holes from glasses and other accessories.
  const outside=new Uint8Array(W*H);
  let n=1;queue[0]=0;outside[0]=1;
  function visit(j){
    if(j>=0&&j<W*H&&!alpha[j]&&!outside[j]){outside[j]=1;queue[n++]=j}
  }
  for(let k=0;k<n;k++){
    const j=queue[k];
    if(j%W)visit(j-1);
    if(j%W<W-1)visit(j+1);
    visit(j-W);visit(j+W);
  }
  for(let j=0;j<alpha.length;j++)if(!outside[j])alpha[j]=1;
  return {alpha,x:(left+right+1)/2,y:(top+bottom+1)/2,width,height};
}

// Share the model across edits, then free it when the editor goes idle.
let loading, idle;
export function releaseDetector(){
  clearTimeout(idle);
  const previous=loading;
  loading=null;
  previous?.then(model=>model.close(),()=>{});
}

async function openDetector(){
  const base=new URL('.',import.meta.url);
  const wasm=await FilesetResolver.forVisionTasks(new URL('wasm',base).href);
  return ImageSegmenter.createFromOptions(wasm,{
    baseOptions:{modelAssetPath:new URL('selfie.tflite',base).href,delegate:'CPU'},
    runningMode:'IMAGE',outputCategoryMask:true,outputConfidenceMasks:false
  });
}

function scan(model,photo,square){
  // A second pass with side padding preserves portrait proportions when
  // the model resizes a tall image to its square input.
  const w=square?H:W, offset=(w-W)/2;
  const sample=surface(w,H), ctx=sample.getContext('2d');
  ctx.fillStyle='#777';ctx.fillRect(0,0,w,H);
  ctx.drawImage(photo,offset,0,W,H);
  const result=model.segment(sample);
  try{
    const mask=result.categoryMask;
    if(!mask||mask.width!==w||mask.height!==H)return null;
    const data=mask.getAsUint8Array();
    if(!square)return isolate(data);
    const cropped=new Uint8Array(W*H);
    for(let y=0;y<H;y++){
      const start=y*w+offset;
      cropped.set(data.subarray(start,start+W),y*W);
    }
    return isolate(cropped);
  }finally{result.close()}
}

export async function detectHeads(photos,retrySquare=true){
  const task=loading??=openDetector();
  try{
    const model=await task;
    if(loading!==task)throw new Error('Detector closed');
    clearTimeout(idle);
    idle=setTimeout(releaseDetector,180000);
    return photos.map(photo=>scan(model,photo,false)||
      (retrySquare?scan(model,photo,true):null));
  }catch(error){
    if(loading===task)releaseDetector();
    throw error;
  }
}
