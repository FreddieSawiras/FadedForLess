// Two keyframes per edit, processed on the device. No tracking or face IDs.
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
  if(width/height<.35||width/height>1.65||pixels.length<width*height*.32||
     left<1||right>=W-1||top<1||bottom>=H-1||face<pixels.length*.07)return null;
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

function layer(photo,shape){
  const {alpha,x,y,width,height}=shape;
  const mask=surface(W,H),g=mask.getContext('2d',{willReadFrequently:true});
  const mat=g.createImageData(W,H);
  for(let j=0;j<alpha.length;j++)mat.data[4*j+3]=255*alpha[j];
  g.putImageData(mat,0,0);
  const scale=photo.width/W;
  const pad=4, sw=Math.ceil((width+pad*2)*scale),sh=Math.ceil((height+pad*2)*scale);
  const head=surface(sw,sh), h=head.getContext('2d');
  const dx=sw/2-x*scale,dy=sh/2-y*scale;
  h.drawImage(photo,dx,dy);
  h.globalCompositeOperation='destination-in';
  h.filter='blur('+Math.max(1,scale*.55)+'px)';
  h.drawImage(mask,dx,dy,photo.width,photo.height);
  // Erase the original silhouette on the fixed plate. Diffuse nearby colors
  // inward at mask resolution, leaving all pixels outside the patch intact.
  g.drawImage(photo,0,0,W,H);
  const patch=g.getImageData(0,0,W,H), rgb=patch.data;
  const distance=new Int16Array(W*H);distance.fill(-1);
  const q=new Int32Array(W*H);
  let count=0;
  for(let j=0;j<alpha.length;j++){
    if(!alpha[j])continue;
    const col=j%W;
    for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){
      const k=j+a*W+b;
      if(col+b>=0&&col+b<W&&k>=0&&k<alpha.length)distance[k]=-2;
    }
  }
  for(let j=0;j<distance.length;j++){
    if(distance[j]===-1){distance[j]=0;q[count++]=j;rgb[4*j+3]=0}
  }
  const steps=[-1,1,-W,W];
  function neighbor(j,d){
    return !(d===-1&&j%W===0||d===1&&j%W===W-1)&&j+d>=0&&j+d<W*H;
  }
  for(let i=0;i<count;i++){
    const p=q[i];
    for(const d of steps){
      const j=p+d;
      if(!neighbor(p,d)||distance[j]!==-2)continue;
      distance[j]=distance[p]+1;q[count++]=j;
      let r=0,b=0,green=0,num=0;
      for(const step of steps){
        const k=j+step;
        if(!neighbor(j,step)||distance[k]<0||distance[k]>=distance[j])continue;
        r+=rgb[k*4];green+=rgb[k*4+1];b+=rgb[k*4+2];num++;
      }
      rgb[j*4]=r/num;rgb[j*4+1]=green/num;rgb[j*4+2]=b/num;
      rgb[j*4+3]=distance[j]===1?145:255;
    }
  }
  g.putImageData(patch,0,0);
  const plate=photo.getContext('2d');
  plate.drawImage(mask,0,0,photo.width,photo.height);
  return {head,photo,x:x*6,y:y*6,w:sw*6/scale,h:sh*6/scale};
}

export async function prepare(photos){
  const base=new URL('.',import.meta.url);
  const wasm=await FilesetResolver.forVisionTasks(new URL('wasm',base).href);
  const segmenter=await ImageSegmenter.createFromOptions(wasm,{
    baseOptions:{modelAssetPath:new URL('selfie.tflite',base).href,delegate:'CPU'},
    runningMode:'IMAGE',outputCategoryMask:true,outputConfidenceMasks:false
  });
  try{
    const shapes=[];
    for(const photo of photos){
      const sample=surface(W,H);
      sample.getContext('2d').drawImage(photo,0,0,W,H);
      const result=segmenter.segment(sample);
      try{
        const mask=result.categoryMask;
        if(!mask||mask.width!==W||mask.height!==H)return null;
        const shape=isolate(mask.getAsUint8Array());
        if(!shape)return null;
        shapes.push(shape);
      }finally{result.close()}
    }
    const [a,b]=shapes;
    if(Math.abs(a.x-b.x)>W*.25||Math.abs(a.y-b.y)>H*.22||
       Math.max(a.width,b.width)>1.65*Math.min(a.width,b.width))return null;
    return photos.map((photo,i)=>layer(photo,shapes[i]));
  }finally{segmenter.close()}
}
