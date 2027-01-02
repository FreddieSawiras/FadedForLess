// Owner-only local editor. All media stays in the browser.
export default function mount({parentElement, data}) {
 const root=parentElement.querySelector('#reel');
 if(root.dispose) return root.dispose;
 // Keep a stable cleanup handle for the host across successive projects.
 let cleanup;
 function restart(){
   cleanup?.();
   cleanup=edit(root,data,restart);
 }
 restart();
 root.dispose=()=>{
   if(!cleanup)return;
   cleanup();cleanup=null;delete root.dispose;
 };
 return root.dispose;
}

function edit(root,data,restart){
 root.classList.remove('blackMode','flipMode');
 const $=s=>root.querySelector(s);
 const all=s=>Array.from(root.querySelectorAll(s));
 const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
 const smooth=x=>clamp(x)**2*(3-2*clamp(x));
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const fps=30, outro=1.6;
 const range=(name,label,min,max,value,step=.01)=>`<label class="control">${label}<output id="${name}Val"></output>
   <input type="range" id="${name}" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
 const styles=['Velocity','Signal loss','Night drive','Match cut','Snap zoom','Whip pan','Split slide','Film burn','Head Spin','Black Transition','Flip Transition'];
 const styleButtons=(lo,hi)=>styles.slice(lo,hi).map((name,j)=>`<button data-look="${lo+j}" aria-pressed="${lo+j===0}">${name}</button>`).join('');
 const upload=(id,label,type)=>`<label class="upload"><b>${label}</b><span id="${id}Name">${type==='video'?'Add videos':'Choose audio'}</span><input id="${id}" type="file" ${type==='video'?'multiple':''} accept="${type}/*"></label>`;
 root.innerHTML=`
 <div class="heading"><h2>Reel Studio</h2><span>9:16 &nbsp; / &nbsp; 30 fps</span></div>
 <div class="editor">
  <div class="monitor">
   <canvas id="frame" width="540" height="960" aria-label="Vertical reel preview"></canvas>
   <div class="transport"><button id="play" disabled>Play</button><input type="range" id="position" aria-label="Scrub reel" min="0" max="1" step=".01" value="0" disabled><output id="clock">0:00</output></div>
  </div>
  <div class="tools">
   <button id="skipModel" hidden>Position heads myself</button>
   <fieldset id="settings">
    <div class="uploads">${upload('before','Before','video')}${upload('after','After','video')}</div>
    <div id="blackInfo" hidden>
     <b>After only · 20.3 s</b>
     <p>Six cuts to black, then one uninterrupted finish. Use 14 seconds of footage for natural speed.</p>
     <label><input type="checkbox" id="blackSound" checked> Synced soundtrack</label>
    </div>
    <div id="sequence" hidden></div>
    <div id="audioBox">${upload('song','Soundtrack · optional','audio')}
     <div id="mix" hidden>
      <canvas id="wave" width="900" height="88" aria-label="Audio waveform with reveal marker"></canvas>
      <label class="quality">Sound FX<select id="fx">
       <option value="auto">Follow style</option><option value="clean">Original</option>
       <option value="tape">Tape slowdown</option><option value="rise">Reverse swell</option>
       <option value="room">Club reverb</option></select></label>
      ${range('start','Track start',0,1,0)}
      <div class="pair"><button id="sync">Find a beat</button><button id="remove">Remove audio</button></div>
      ${range('volume','Volume',0,100,85,1)}
     </div>
    </div>
    <div class="pair auto"><button id="director" disabled>Auto Cut</button><button id="undoCut" hidden>Undo cut</button></div>
    <div class="looks">${styleButtons(0,4)}${styleButtons(8,11)}</div>
    <p id="styleHint" role="status"></p>
    <details hidden id="spinEditor">
      <summary>Adjust Head Spin</summary>
      <button id="retryDetector" hidden>Retry automatic cutout</button>
      <p>Drag each oval over the head. Slide to resize, then preview.</p>
      <div class="spinPair">
        ${['Before','After'].map((name,i)=>`<div>
          <b>${name}</b>
          <canvas width="360" height="640" id="guide${i}" tabindex="0" aria-label="${name} head position. Use arrow keys to move."></canvas>
          <input id="radius${i}" type="range" min="10" max="90" step="1" aria-label="${name} head size">
          <button id="reset${i}">Reset</button>
        </div>`).join('')}
      </div>
    </details>
    <button id="preview" disabled>Preview transition</button>
    <details><summary>Classic transitions &amp; timing</summary>
     <div class="looks">${styleButtons(4,8)}</div>
     ${range('pace','Transition length',.3,1.2,.7,.05)}
    </details>
    <details><summary>Trim &amp; frame</summary>
    <div class="pair"><button id="align" disabled>Match framing</button><button id="undoAlign" hidden>Undo match</button></div>
    <div id="editClips"></div>
    </details>
    <label class="quality">Resolution<select id="quality"><option value="1080">1080 × 1920</option><option value="720">720 × 1280</option></select></label>
    <p>Use clips you have permission to share and music you have rights to use. Files stay on this device. Leaving clears the edit.</p>
    <button id="export" disabled>Export reel</button>
   </fieldset>
   <button id="cancel" hidden>Cancel export</button>
   <progress id="progress" max="1" value="0" hidden></progress>
   <div id="status" role="status">Add Before and After clips, or choose Black Transition for After only. Camera sound is muted.</div>
   <a id="download" hidden>Save reel</a>
   <details id="newEdit" hidden>
     <summary>Reset for next video</summary>
     <p id="resetHint">Finish downloading first. Reset clears this edit and its preview. Your downloaded videos stay on your device.</p>
     <div class="pair">
       <button type="button" id="keepEditing">Keep editing</button>
       <button type="button" id="resetReel" aria-describedby="resetHint">Start new edit</button>
     </div>
   </details>
  </div>
 </div>`;
 const canvas=$('#frame'), ctx=canvas.getContext('2d',{alpha:false});
 const val=id=>Number($('#'+id).value);
 const clips=[null,null], logo=new Image();
 // The clips bordering the reveal keep input IDs 0 and 1 so Auto Cut
 // and shot matching always operate on precisely that pair.
 const groups=[[],[]], labels=['Before','After'];
 const shots=()=>groups.flat();
 // Half-open black intervals measured on the 30 fps reference. The
 // soundtrack advances during gaps, but the After footage does not.
 const black=()=>look===9;
 const flip=()=>look===10;
 const preset=()=>black()||flip();
 // Frame numbers from the source edit, with the Instagram card excluded.
 // Each cut switches sides. The two closing After shots face opposite ways.
 const flipCuts=[4,8,12,19,23,27,32,35,40,43,46,50,54,58,62,65,69,73,78,81,88,94,102,109,118,128,141,154,171,188,196];
 const flipFrames=228;
 function flipShot(t){
   const f=clamp(Math.floor(t*fps+1e-7),0,flipFrames-1);
   const next=flipCuts.findIndex(n=>n>f);
   const i=(next<0?flipCuts.length:next)%2;
   return {i,rotate:f>=171&&f<188,reflect:f>=196};
 }
 // Both sources advance even when hidden. This avoids a decoder startup on
 // every 3-4 frame cut. Short videos repeat only below playable speed.
 function flipClock(v,t){
   const duration=flipFrames/fps;
   const span=Math.min(v.duration,duration*2);
   const rate=span*Math.ceil(.35*duration/span)/duration;
   return {pos:Math.min((Math.min(t,duration-1/fps)*rate)%span,span-.002),rate};
 }

 const gaps=[[31,61],[93,123],[154,187],[220,253],[289,319],[352,385]];
 const lastFrame=609, visibleFrames=lastFrame-gaps.reduce((n,[a,b])=>n+b-a,0);
 const cut=()=>flip()?171/fps:black()?gaps.at(-1)[1]/fps:groups[0].reduce((total,c)=>total+c.len,0);
 const end=()=>flip()?flipFrames/fps:black()?lastFrame/fps:groups[1].reduce((total,c)=>total+c.len,cut());
 const length=()=>end()+(preset()?0:outro);
 function blackShot(t){
   if(!clips[1])return null;
   const f=Math.min(t*fps+1e-7,lastFrame-.001);
   let visible=f, gap=false;
   for(const [a,b] of gaps){
     if(f<a)break;
     visible-=Math.min(b,f)-a;
     if(f<b){gap=true;break}
   }
   const total=groups[1].reduce((n,c)=>n+c.v.duration,0);
   // Very short clips repeat at a playable speed rather than holding a still.
   const repeats=Math.max(1,Math.ceil(.35*visibleFrames/(fps*total)));
   const rate=total*repeats*fps/visibleFrames;
   let pos=(visible*rate/fps)%total;
   for(const c of groups[1]){
     if(pos<c.v.duration||c===groups[1].at(-1)){
       return {c,gap,rate,pos:clamp(pos,0,c.v.duration-.002),repeats};
     }
     pos-=c.v.duration;
   }
 }
 function blackTime(c){
   const duration=groups[1].reduce((n,item)=>n+item.v.duration,0);
   let f=c.v.duration/2;
   for(const item of groups[1]){if(item===c)break;f+=item.v.duration}
   f*=visibleFrames/(duration*blackShot(0).repeats);
   for(const [a,b] of gaps)if(f>=a)f+=b-a;
   return f/fps;
 }

 const main=i=>i?groups[1][0]:groups[0].at(-1);
 function layout(){
   let at=0;
   for(const c of shots()){
     c.start=at;at+=c.len;c.stop=at;
   }
 }
 function shotAt(i,t){
   const group=groups[i];
   return group.find(c=>t<c.stop)||group.at(-1);
 }
 const read=(c,field)=>val(field+c.key);
 const fields=['in','len','zoom','x','y'];
 function remember(){
   for(const c of shots())for(const f of fields)c[f]=read(c,f);
 }
 function uploadLabels(){
   groups.forEach((group,i)=>{
     const input=$(i?'#after':'#before'),count=group.length;
     input.multiple=!flip();
     $('#'+input.id+'Name').textContent=flip()?(main(i)?.name||'Choose video'):
       count?count+' clip'+(count>1?'s':'')+' · Add more':'Add videos';
   });
 }
 function listClips(){
   uploadLabels();
   spin=null;$('#spinEditor').hidden=true;describe();
   layout();
   const list=$('#sequence'), editors=$('#editClips');
   list.replaceChildren();editors.replaceChildren();list.hidden=!shots().length;
   $('#undoAlign').hidden=$('#undoCut').hidden=true;
   let extra=2;
   groups.forEach((group,i)=>{
     clips[i]=main(i)?.v||null;
     const count=group.length;
     group.forEach((c,j)=>{
       const id=c.key=c===main(i)?i:extra++;
       const title=labels[i]+' '+(j+1);
       const row=document.createElement('div');row.className='shot';row.dataset.side=i;
       row.innerHTML=`<button class="jump" data-jump="${id}"><b>${title}</b><span></span></button>
         <button data-move="-1" aria-label="Move ${title} earlier" ${j?'':'disabled'}>↑</button>
         <button data-move="1" aria-label="Move ${title} later" ${j<count-1?'':'disabled'}>↓</button>
         <button data-remove="${id}" aria-label="Remove ${title}">×</button>`;
       row.querySelector('span').textContent=c.name;
       row.onclick=e=>{
         const btn=e.target.closest('button');
         if(!btn||pending||exporting||btn.disabled)return;
         if(btn.dataset.jump!=null){showClip(c);return}
         stop();invalidate();remember();
         group.splice(j,1);
         if(btn.dataset.move)group.splice(j+Number(btn.dataset.move),0,c);
         else release(c.v);
         listClips();update();scrub(0);hint();
       };
       list.append(row);
       const section=document.createElement('section');section.dataset.side=i;
       section.innerHTML=`<h3>${title}<button data-view="${id}">View clip</button></h3>
         <p></p>
         ${range('in'+id,'Start',0,Math.max(0,c.v.duration-c.len),c.in)}
         ${range('len'+id,'Length',.5,Math.min(12,Math.floor(c.v.duration*100)/100),c.len)}
         ${range('zoom'+id,'Zoom',100,220,c.zoom,1)}
         ${range('x'+id,'Left / right',0,100,c.x,1)}${range('y'+id,'Up / down',0,100,c.y,1)}`;
       section.querySelector('p').textContent=c.name;
       section.querySelector('button').onclick=()=>showClip(c);
       editors.append(section);
     });
   });
 }
 function showClip(c){
   scrub(black()?blackTime(c):c.start+c.len/2);
   if(matchMedia('(max-width:700px)').matches)$('.monitor').scrollIntoView({block:'center'});
 }
 let look=0, audio=null, ac=null, sound=null, result=null, pending=false, disposed=false;
 let blackAudio=null,flipAudio=null;
 const activeAudio=()=>flip()?flipAudio:black()?($('#blackSound').checked?blackAudio:null):audio;
 async function loadPresetTrack(){
   const encoded=flip()?data.flipTrack:data.blackTrack;
   if(!encoded)throw Error('Missing soundtrack');
   const source=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
   const decoded=await context().decodeAudioData(source.buffer);
   if(decoded.duration<length()-.05)throw Error('Incomplete soundtrack');
   if(flip())flipAudio=decoded;
   else blackAudio=decoded;
 }
 let finishLive=null, heldKey='';
 const held=document.createElement('canvas'), trail=document.createElement('canvas');
 trail.width=270;trail.height=480;
 const descriptions=[
   'Slow opening, then a speed ramp through the reveal.',
   'Frame skips and torn scan lines lock back into focus.',
   'A moving wash of club lights with a soft echo.',
   'A tight, clean blend for clips from the same angle.'
 ];
 function describe(){
   if(flip()){
     $('#styleHint').textContent='7.6 s · Rapid cuts and an upside-down finish. Use matching camera angles. Tap a clip to replace it.';
     return;
   }
   $('#styleHint').textContent=black()?'Uses full After clips in order. Before clips and custom audio stay saved for other styles.':look===8?'Keep the entire head in view. The first preview loads a model on this device.':descriptions[look]||styles[look]+' · Original timing';
 }
 describe();
 let playing=false, exporting=false, canceled=false, generation=0, cursor=0, raf=0, logoOK=false;
 const status=t=>$('#status').textContent=t;
 const ready=()=>!!((!flip()||flipAudio)&&(black()?(!$('#blackSound').checked||blackAudio):clips[0])&&clips[1]&&logoOK&&!pending);
 function controls(){
   $('#settings').disabled=pending||exporting;
   for(const id of ['play','preview','export','position','align','director'])$('#'+id).disabled=!ready()||exporting;
   if(preset())$('#align').disabled=$('#director').disabled=true;
   $('#cancel').hidden=$('#progress').hidden=!exporting;
   $('#newEdit').hidden=pending||exporting||(!shots().length&&!audio);
   if($('#newEdit').hidden)$('#newEdit').open=false;
 }
 function release(v){
   if(!v)return;
   v.pause();URL.revokeObjectURL(v.src);v.removeAttribute('src');v.load();
 }
 function invalidate(){
   $('#newEdit').open=false;
   if(spin&&spin.key!==spinKey()){spin=null;describe()}
   if(!spin)$('#spinEditor').hidden=true;
   if(result)URL.revokeObjectURL(result);
   result=null;$('#download').hidden=true;$('#download').removeAttribute('href');
 }
 function stop(){
   generation++;playing=false;cancelAnimationFrame(raf);finishLive?.();finishLive=null;
   shots().forEach(c=>c.v.pause());
   if(sound){sound.stop();sound.disconnect();sound=null}
   heldKey='';
   $('#play').textContent='Play';
 }
 function disposeEdit(){
   document.removeEventListener('visibilitychange',visibility);
   logo.onload=logo.onerror=null;
   disposed=canceled=true;spin=null;stop();
   shots().forEach(c=>release(c.v));invalidate();ac?.close();
 }
 $('#keepEditing').onclick=()=>{
   $('#newEdit').open=false;
   $('#newEdit summary').focus();
 };
 $('#resetReel').onclick=()=>{
   if(pending||exporting||disposed)return;
   restart();
   const uploads=root.querySelector('.uploads');
   uploads.querySelector('#before').focus({preventScroll:true});
   uploads.scrollIntoView({block:'center'});
 };
 const time=t=>Math.floor(t/60)+':'+(t%60).toFixed(1).padStart(4,'0');
 function tick(t){
   cursor=t;$('#position').value=t;$('#clock').textContent=time(t)+' / '+time(length());
 }
 function update(){
   $('#position').max=length();
   for(const el of all('.control input')){
     $('#'+el.id+'Val').textContent=/^(zoom|x|y|volume)/.test(el.id)?el.value+'%':Number(el.value).toFixed(2)+'s';
   }
   if(audio&&!preset())wave();
   controls();
 }
 function once(v,event){
   return new Promise((resolve,reject)=>{
     const timer=setTimeout(fail,15000);
     function clean(){clearTimeout(timer);v.removeEventListener(event,ok);v.removeEventListener('error',fail)}
     function ok(){clean();resolve()}
     function fail(){clean();reject(Error('Could not decode this clip. Try an H.264 MP4.'))}
     v.addEventListener(event,ok);v.addEventListener('error',fail);
   });
 }
 async function loadClip(file,i){
   const v=document.createElement('video');
   v.muted=true;v.playsInline=true;v.preload='auto';
   v.src=URL.createObjectURL(file);
   try{
     await once(v,'loadeddata');
     if(!v.videoWidth||!Number.isFinite(v.duration)||v.duration<.55)throw Error('Choose a video at least 0.55 seconds long.');
     if(disposed){release(v);return}
     return {v,name:file.name,in:0,len:Math.min(Math.floor(v.duration*100)/100,i?5:3),zoom:100,x:50,y:50};
   }catch(e){release(v);throw e}
 }
 function trim(c){
   c.len=read(c,'len');
   $('#in'+c.key).max=Math.max(0,c.v.duration-c.len);
   layout();
 }
 function context(){return ac ||= new AudioContext({sampleRate:48000})}
 async function loadSong(file){
   if(file.size>60000000)throw Error('Choose a shorter audio file under 60 MB.');
   const decoded=await context().decodeAudioData(await file.arrayBuffer());
   if(decoded.duration<.5)throw Error('Choose a longer audio file.');
   mixCache=null;audio=decoded;$('#mix').hidden=false;
   $('#start').max=Math.max(0,audio.duration-.1);$('#start').value=0;
   sync();
 }
 // Search nearby transients in 10 ms windows, favoring a strong bass attack.
 function sync(){
   const samples=audio.getChannelData(0), rate=audio.sampleRate, size=Math.round(rate/100);
   const target=val('start')+cut(), low=Math.max(cut(),target-1.5);
   const high=Math.min(target+4,Math.max(cut(),audio.duration-length()+cut()),audio.duration-.05);
   let best=-1, pick=target, prev=0, bass=0;
   for(let j=Math.max(0,Math.floor((low-.16)*rate));j<high*rate;j+=size){
     let energy=0;
     for(let k=j;k<j+size;k++){const s=samples[k];bass+=.026*(s-bass);energy+=s*s+.9*bass*bass}
     const rms=Math.sqrt(energy/size), t=j/rate, score=(rms-prev)/(1+.16*Math.abs(t-target));
     if(t>=low&&score>best){pick=t;best=score}
     prev=.72*prev+.28*rms;
   }
   if(best>.006)$('#start').value=pick-cut();
   return best>.006;
 }
 function wave(){
   const w=$('#wave'), g=w.getContext('2d'), ch=audio.getChannelData(0), r=audio.sampleRate;
   g.clearRect(0,0,900,88);
   const marker=900*cut()/length();
   for(let x=0;x<900;x+=4){
     let amp=0;
     const from=Math.floor((val('start')+x/900*length())*r);
     for(let j=0;j<length()*r/225;j+=16)amp=Math.max(amp,Math.abs(ch[from+j]||0));
     g.fillStyle=x<marker?'#90928f':'#aff8d5';g.fillRect(x,44-amp*40,2,1+amp*80);
   }
   g.fillStyle='white';g.fillRect(marker,0,3,88);
 }
 function resetSong(){mixCache=null;$('#undoCut').hidden=true;audio=null;$('#mix').hidden=true;$('#songName').textContent='Choose audio'}
 for(const [i,id] of ['before','after','song'].entries()){
   $('#'+id).onchange=async e=>{
     const files=Array.from(e.target.files);if(!files.length)return;
     e.target.value='';stop();pending=true;controls();
     try{
       const skipped=[];
       if(i<2){
         remember();
         const added=[];
         for(const file of files){
           status('Reading '+file.name+'…');
           try{
             const clip=await loadClip(file,i);
             if(clip)added.push(clip);
           }catch(err){skipped.push(file.name)}
           if(disposed){added.forEach(c=>release(c.v));return}
         }
         if(!added.length)throw Error('No clips added. Use playable videos at least 0.55 seconds long.');
         if(flip()&&main(i)){
           // Replace just this side of the pair. Keep any other loaded angles.
           const index=groups[i].indexOf(main(i));
           release(groups[i][index].v);
           groups[i][index]=added[0];
         }else groups[i].push(...added);
         listClips();
         if(audio&&i===0&&!preset())sync();
       }else{
         status('Reading audio…');await loadSong(files[0]);
         if(disposed)return;
         $('#songName').textContent=files[0].name;$('#undoCut').hidden=true;
       }
       invalidate();update();await scrub(0);
       pending=false;hint();
       if(skipped.length)status('Skipped unreadable or too short: '+skipped.join(', '));
     }catch(err){status(err.message||'Unable to open this file.')}
     finally{pending=false;controls()}
   };
 }
 function hint(){
   if(!logoOK)return status('Waiting for the shop logo. Reload if it does not appear.');
   if(flip()){
     if(!flipAudio)return status('Soundtrack unavailable. Tap Flip Transition to retry.');
     if(!clips[0]||!clips[1])return status('Choose one Before and one After video.');
     const pair=shots().length>2?'Using the last Before and first After. ':'';
     return status(pair+'Audio synced · Ready to preview');
   }
   if(black()){
     if($('#blackSound').checked&&!blackAudio)return status('Soundtrack unavailable. Tap Black Transition to retry or uncheck the soundtrack for a silent reel.');
     if(!clips[1])return status('Add an After video to start.');
     const {rate,repeats}=blackShot(0);
     return status('After only · '+rate.toFixed(2)+'× speed'+(repeats>1?' · Loops '+repeats+' times':'')+' · '+(activeAudio()?'Audio synced':'Muted'));
   }
   if(!ready())return status('Add both clips, or choose Black Transition for After only.');
   const warnings=[];
   if(audio&&audio.duration-val('start')<length())warnings.push('Audio ends early. Choose an earlier start or a longer track.');
   if(shots().some(({v})=>Math.min(v.videoWidth,v.videoHeight*9/16)<val('quality')))warnings.push('Some footage will be enlarged.');
   status(warnings.join(' ')||'Ready to preview · '+length().toFixed(2)+'s');
 }

 // Compare central edge patterns near the cut. Sample small images locally,
 // so there is no face recognition, persistent template or third-party upload.
 function edges(i){
   const c=document.createElement('canvas');c.width=72;c.height=128;
   const g=c.getContext('2d',{willReadFrequently:true}),v=clips[i];
   const scale=Math.max(72/v.videoWidth,128/v.videoHeight)*val('zoom'+i)/100*1.045;
   const w=v.videoWidth*scale,h=v.videoHeight*scale;
   g.drawImage(v,(72-w)*val('x'+i)/100,(128-h)*val('y'+i)/100,w,h);
   const pixels=g.getImageData(0,0,72,128).data;
   const luma=new Float32Array(72*128),edge=new Float32Array(72*128);
   for(let j=0;j<luma.length;j++)luma[j]=.3*pixels[4*j]+.6*pixels[4*j+1]+.1*pixels[4*j+2];
   for(let j=73;j<luma.length-73;j++)edge[j]=Math.min(90,Math.abs(luma[j+1]-luma[j-1])+Math.abs(luma[j+72]-luma[j-72]));
   return {edge,w,h};
 }
 function matchFraming(){
   const before=edges(0).edge, after=edges(1);
   let best=null, original=0;
   // Search within real image bounds. Penalize aggressive crops and large shifts.
   for(const zoom of [1,1.04,1.08,1.12,1.16,1.20]){
     if(zoom*val('zoom1')>220)continue;
     for(let dx=-6;dx<=6;dx++)for(let dy=-10;dy<=10;dy++){
       const x=(zoom*((after.w-72)*val('x1')/100+36)-36-dx)/(zoom*after.w-72);
       const y=(zoom*((after.h-128)*val('y1')/100+64)-64-dy)/(zoom*after.h-128);
       if(x<-.001||x>1.001||y<-.001||y>1.001)continue;
       let ab=0,aa=0,bb=0;
       for(let row=20;row<102;row+=2)for(let col=9;col<63;col+=2){
         const a=before[row*72+col];
         const b=after.edge[Math.round((row-64-dy)/zoom+64)*72+Math.round((col-36-dx)/zoom+36)];
         ab+=a*b;aa+=a*a;bb+=b*b;
       }
       const score=ab/Math.max(1,Math.sqrt(aa*bb))-.16*(zoom-1)-.002*(Math.abs(dx)+Math.abs(dy));
       if(!dx&&!dy&&zoom===1)original=score;
       if(!best||score>best.score)best={score,x,y,zoom};
     }
   }
   if(!best||best.score<.43||best.score<original+.045)return false;
   const fields=['zoom1','x1','y1'],previous=fields.map(val);
   [best.zoom*previous[0],100*best.x,100*best.y].forEach((n,i)=>$('#'+fields[i]).value=Math.round(n));
   $('#undoAlign').hidden=false;
   $('#undoAlign').onclick=()=>{
     fields.forEach((key,i)=>$('#'+key).value=previous[i]);
     $('#undoAlign').hidden=true;invalidate();update();hint();$('#preview').click();
   };
   return true;
 }
 $('#align').onclick=async()=>{
   if(!ready())return;
   stop();pending=true;controls();status('Comparing frames…');
   let matched=false;
   try{
     await Promise.all([seek(0,cut()),seek(1,cut())]);
     if(disposed)return;
     matched=matchFraming();
     if(matched){invalidate();$('#undoCut').hidden=true}
     status(matched?'After clip reframed. Check the reveal or undo the match.':'No clear improvement found. Framing left unchanged.');
   }catch(e){status(e.message)}
   finally{pending=false;update()}
   if(matched)$('#preview').click();else scrub(cursor);
 };
 // Compare small samples from each clip instead of uploading customer video.
 // Keep the duration and the beat fixed; move only the selected source windows.
 const cutFields=['in0','in1','zoom1','x1','y1','start'];
 function restoreCut(previous){
   cutFields.forEach((key,i)=>$('#'+key).value=previous[i]);
   $('#undoCut').hidden=true;$('#undoAlign').hidden=true;
   invalidate();
 }
 async function candidates(i){
   const max=Number($('#in'+i).max);
   const starts=new Set([val('in'+i)]);
   for(let n=0;n<7;n++)starts.add(Math.floor(max*100*n/6)/100);
   const out=[],anchor=motion(i,cut()).position;
   for(const start of starts){
     if(disposed)throw Error('Editor closed.');
     await seekAt(clips[i],clamp(start+anchor,0,clips[i].duration-.002));
     const edge=edges(i).edge, vector=[];
     let energy=0;
     for(let y=20;y<102;y+=2)for(let x=10;x<62;x+=2){
       const j=y*72+x;
       const v=(edge[j]+edge[j+1]+edge[j+72]+edge[j+73])*.25;
       vector.push(v);energy+=v*v;
     }
     out.push({start,vector,norm:Math.sqrt(energy)});
   }
   return out;
 }
 function similarity(a,b){
   if(Math.min(a.norm,b.norm)<100)return 0;
   let dot=0;
   for(let j=0;j<a.vector.length;j++)dot+=a.vector[j]*b.vector[j];
   return dot/(a.norm*b.norm);
 }
 $('#director').onclick=async()=>{
   if(!ready()||exporting)return;
   stop();pending=true;controls();
   const previous=cutFields.map(val);
   $('#undoAlign').hidden=true;
   status('Looking for matching angles…');
   let changed=false;
   try{
     const [left,right]=await Promise.all([candidates(0),candidates(1)]);
     if(disposed)return;
     let score=Math.max(.48,similarity(left[0],right[0])+.045);
     let pair=null;
     for(const a of left)for(const b of right){
       const value=similarity(a,b);
       if(value>score){score=value;pair=[a.start,b.start]}
     }
     if(pair)pair.forEach((value,i)=>$('#in'+i).value=value);
     await Promise.all([seek(0,cut()),seek(1,cut())]);
     if(disposed)return;
     const aligned=matchFraming();
     $('#undoAlign').hidden=true;
     const synced=audio&&sync();
     changed=cutFields.some((key,i)=>val(key)!==previous[i]);
     if(changed){
       invalidate();
       $('#undoCut').hidden=false;
       $('#undoCut').onclick=()=>{
         stop();restoreCut(previous);update();hint();$('#preview').click();
       };
     }
     const changes=[pair&&'Matched angles',aligned&&'Adjusted framing',synced&&'Beat matched'].filter(Boolean);
     status(changes.join(' · ')||'No stronger match found. Kept your current edit.');
   }catch(err){
     restoreCut(previous);status(err.message);
   }finally{pending=false;update()}
   if(!disposed)$('#preview').click();
 };
 // Normalized portrait coordinates shared by preview and full resolution render.
 const W=1080,H=1920;
 function frame(i,t,zoom=1,dx=0,alpha=1,angle=0,target=ctx,c=shotAt(i,t)){
   const v=c?.v;if(!v||v.readyState<2)return;
   const u=black()?1:clamp((t-c.start)/c.len);
   const scale=Math.max(W/v.videoWidth,H/v.videoHeight)*read(c,'zoom')/100*(1+.045*(i?1-u:u));
   const w=v.videoWidth*scale,h=v.videoHeight*scale;
   target.save();target.globalAlpha=alpha;
   target.translate(W/2+dx,H/2);target.rotate(angle);target.scale(zoom,zoom);
   target.drawImage(v,-W/2-(w-W)*read(c,'x')/100,-H/2-(h-H)*read(c,'y')/100,w,h);
   target.restore();
 }
 // Freeze one frame on either side of the beat. Run the model only when
 // the chosen source frames change, never on every render or seek.
 let spin=null;
 function spinHalf(){return Math.min(val('pace')/2,main(0).len*.88,main(1).len*.88)}
 function spinKey(){
   if(look!==8||!clips[0]||!clips[1])return '';
   return JSON.stringify([val('pace'),...[0,1].map(i=>[clips[i].src,...fields.map(f=>val(f+i))])]);
 }
 function selectLook(n){
   look=n;describe();invalidate();
   root.classList.toggle('blackMode',black());
   root.classList.toggle('flipMode',flip());
   uploadLabels();
   $('#blackInfo').hidden=!black();
   $('#preview').textContent=preset()?'Preview full reel':'Preview transition';
   update();hint();
   all('[data-look]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.look===n)));
 }
 function makeSpinLayer(source,shape){
  // Use the same compositing path even when the model is unavailable.
  // Patch a copy so dragging a guide never erases the original keyframe.
  const W=180,H=320;
  function surface(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
  const photo=surface(source.width,source.height);
  photo.getContext('2d').drawImage(source,0,0);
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

 function ovalShape({x,y,r}){
   const ry=r*1.23,alpha=new Uint8Array(180*320);
   for(let row=0;row<320;row++){
     const dy=(row+.5-y)/ry;
     if(Math.abs(dy)>=1)continue;
     const half=r*Math.sqrt(1-dy*dy);
     const start=clamp(Math.round(x-half),0,180),stop=clamp(Math.round(x+half),0,180);
     alpha.fill(1,row*180+start,row*180+stop);
   }
   return {alpha,x,y,width:2*r,height:2*ry};
 }
 function defaultGuide(shape){
   return shape?{x:shape.x,y:shape.y,r:clamp(Math.round(Math.max(shape.width/2,shape.height/2.46)),10,90)}:
     {x:90,y:128,r:51};
 }
 function showGuide(i){
   const {x,y,r}=spin.guides[i], pane=$('#guide'+i),g=pane.getContext('2d');
   g.drawImage(spin.photos[i],0,0,360,640);
   g.beginPath();g.ellipse(2*x,2*y,2*r,2.46*r,0,0,2*Math.PI);
   g.lineWidth=7;g.strokeStyle='#1119';g.stroke();
   g.lineWidth=3;g.strokeStyle='#aff8d5';g.stroke();
   $('#radius'+i).value=r;
   $('#reset'+i).textContent=spin.detected[i]?'Use auto':'Reset';
 }
 function changeGuide(i,reset=false){
   if(!spin||pending||exporting)return;
   stop();invalidate();
   const detected=spin.detected[i];
   if(reset)spin.guides[i]=defaultGuide(detected);
   const shape=reset&&detected?detected:ovalShape(spin.guides[i]);
   spin.layers[i]=makeSpinLayer(spin.photos[i],shape);
   showGuide(i);paint(cursor);
   status('Position updated. Preview the spin before saving.');
 }
 for(let i=0;i<2;i++){
   const pane=$('#guide'+i);
   function point(e){
     const rect=pane.getBoundingClientRect();
     const p=spin.guides[i];
     p.x=clamp(180*(e.clientX-rect.left)/rect.width,0,180);
     p.y=clamp(320*(e.clientY-rect.top)/rect.height,0,320);
     showGuide(i);
   }
   pane.onpointerdown=e=>{
     if(!spin||pending||exporting||!e.isPrimary)return;
     stop();pane.setPointerCapture(e.pointerId);point(e);
   };
   pane.onpointermove=e=>{
     if(spin&&pane.hasPointerCapture(e.pointerId))point(e);
   };
   pane.onlostpointercapture=()=>changeGuide(i);
   pane.onkeydown=e=>{
     if(!spin||pending||exporting||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
     e.preventDefault();
     const p=spin.guides[i];
     p.x=clamp(p.x+(e.key==='ArrowRight'?2:e.key==='ArrowLeft'?-2:0),0,180);
     p.y=clamp(p.y+(e.key==='ArrowDown'?2:e.key==='ArrowUp'?-2:0),0,320);
     changeGuide(i);
   };
   $('#radius'+i).oninput=e=>{
     if(!spin||pending||exporting)return;
     spin.guides[i].r=Number(e.target.value);showGuide(i);
   };
   $('#radius'+i).onchange=()=>changeGuide(i);
   $('#reset'+i).onclick=()=>changeGuide(i,true);
 }
 let importAttempt=0;
 async function loadSpinDetector(){
   const url=new URL('/ffl-vision/v1/head_spin.mjs?mode=detect3',location.origin);
   if(importAttempt)url.searchParams.set('retry',importAttempt);
   try{return await import(url.href)}
   catch(error){importAttempt++;throw error}
 }
 $('#retryDetector').onclick=()=>{
   if(!ready()||exporting||look!==8)return;
   stop();spin=null;invalidate();$('#preview').click();
 };
 async function spinPhoto(i,factor){
   const c=main(i);
   const t=clamp(cut()+(i?1:-1)*spinHalf()*factor,c.start+.01,c.stop-.01);
   await seek(i,t);
   const photo=document.createElement('canvas');photo.width=W;photo.height=H;
   frame(i,t,1,0,1,0,photo.getContext('2d',{alpha:false}));
   return photo;
 }
 async function prepareSpin(){
   if(look!==8||spin?.key===spinKey())return;
   const key=spinKey(), hint=$('#styleHint'),skip=$('#skipModel');
   pending=true;controls();
   hint.textContent='Loading the head detector on this device…';
   status('Loading Head Spin…');
   let timeout,skipped=false,nearby=false,reason='';
   const stopped=()=>disposed||(exporting&&canceled);
   try{
     const photos=await Promise.all([0,1].map(i=>spinPhoto(i,.87)));
     if(stopped())return;
     const detected=[null,null];
     try{
       const manual=new Promise(resolve=>{
         skip.hidden=false;
         skip.onclick=()=>{skipped=true;reason='Manual positioning selected.';resolve(null)};
         timeout=setTimeout(()=>{skipped=true;reason='Detector loading timed out.';resolve(null)},40000);
       });
       const work=loadSpinDetector().then(async detector=>{
         if(skipped||stopped())return null;
         return {detector,shapes:await detector.detectHeads(photos)};
       });
       const first=await Promise.race([work,manual]);
       clearTimeout(timeout);
       if(first&&!skipped&&!stopped()){
         [detected[0],detected[1]]=first.shapes;
         // Search only the missing side within its selected clip. Keep the
         // first good frame and mask together without shifting the beat.
         for(const factor of [.38,1.4,2.1,2.9]){
           const missing=[0,1].filter(i=>!detected[i]);
           if(!missing.length||skipped||stopped())break;
           status('Checking nearby frames…');
           hint.textContent='Looking for a clearer angle near the cut…';
           const alternatives=await Promise.all(missing.map(i=>spinPhoto(i,factor)));
           if(skipped||stopped())break;
           const shapes=await first.detector.detectHeads(alternatives,false);
           missing.forEach((i,j)=>{
             if(shapes[j]){
               photos[i].width=0;
               photos[i]=alternatives[j];detected[i]=shapes[j];nearby=true;
             }else alternatives[j].width=0;
           });
         }
       }
     }catch(err){
       reason=/webgl|gl context/i.test(err.message)?
         'Auto detection is unavailable. Check browser graphics support.':
         'The head detector is unavailable. Try loading it again.';
       console.warn('Using manual Head Spin:',err.message);
     }
     if(stopped())return;
     $('#retryDetector').hidden=!reason;
     if(!reason&&detected.includes(null))reason='Couldn’t isolate '+(!detected[0]&&!detected[1]?'either head':!detected[0]?'the Before head':'the After head')+' across nearby frames.';
     const guides=detected.map(defaultGuide);
     if(!detected[0]&&detected[1])guides[0]={...guides[1]};
     if(!detected[1]&&detected[0])guides[1]={...guides[0]};
     const layers=photos.map((photo,i)=>makeSpinLayer(photo,detected[i]||ovalShape(guides[i])));
     spin={key,photos,detected,guides,layers};
     const manual=detected.includes(null);
     const editor=$('#spinEditor');
     editor.hidden=false;editor.open=manual;
     showGuide(0);showGuide(1);
     hint.textContent=manual?reason+' Head Spin is using an oval cutout. Adjust it below if needed.':
       (nearby?'Both heads detected using nearby frames.':'Both heads detected.')+' You can fine-tune either cutout below.';
     status(manual?'Head Spin ready with manual positioning.':'Head Spin ready.');
   }finally{
     clearTimeout(timeout);skip.hidden=true;skip.onclick=null;pending=false;controls();
   }
 }
 function headSpin(t,k){
   const side=Number(k>=0);
   frame(side,t);
   if(!spin)return;
   const [a,b]=spin.layers;
   const amount=smooth((1-Math.abs(k))/.22);
   const phase=smooth((k+.84)/1.68),blend=smooth((phase-.40)/.20);
   // The plate never rotates. Ease into the second background only at landing.
   ctx.save();
   ctx.globalAlpha=amount;ctx.drawImage(a.photo,0,0,W,H);
   ctx.globalAlpha=amount*smooth((k-.45)/.33);ctx.drawImage(b.photo,0,0,W,H);
   const lift=Math.sin(Math.PI*phase);
   ctx.translate(a.x+(b.x-a.x)*phase,a.y+(b.y-a.y)*phase-70*lift);
   ctx.rotate(phase*2*Math.PI);
   ctx.scale(1+.12*lift,1+.12*lift);
   function draw(part,opacity){
     if(opacity<=0)return;
     ctx.globalAlpha=amount*opacity;
     ctx.drawImage(part.head,-part.w/2,-part.h/2,part.w,part.h);
   }
   draw(a,1-smooth((blend-.5)*2));draw(b,smooth(blend*2));
   ctx.restore();
 }
 function mark(u){
   if(!logoOK)return;
   const p=smooth(u/.48);
   ctx.save();ctx.globalAlpha=p;
   ctx.translate(540,890);const size=1030*(1+.28*(1-p)-.035*smooth(u));
   ctx.scale(size/1280,size/1280);
   ctx.drawImage(logo,-640,-640,1280,1280);
   // Gleam follows the four-point star on the actual FFL artwork.
   const gleam=Math.sin(Math.PI*clamp((u-.38)/.76));
   ctx.save();ctx.translate(256,-225);ctx.rotate(.14*(1-gleam));
   ctx.globalAlpha=gleam*p;
   const gl=ctx.createRadialGradient(0,0,0,0,0,180);
   gl.addColorStop(0,'#fff');gl.addColorStop(.28,'#b3ffde88');gl.addColorStop(1,'#aeffdb00');
   ctx.fillStyle=gl;ctx.fillRect(-180,-180,360,360);
   ctx.fillStyle='#fff';ctx.fillRect(-172*gleam,-2,344*gleam,4);ctx.fillRect(-2,-168*gleam,4,336*gleam);
   ctx.restore();ctx.restore();
   ctx.save();ctx.globalAlpha=smooth((u-.22)/.4);ctx.fillStyle='#fff';ctx.textAlign='center';
   ctx.font='bold 50px Arial, sans-serif';ctx.fillText('FADEDFORLESS',540,1260+35*(1-p));ctx.restore();
 }
 // Both videos run across the join. Integrate an eased rate curve so speed
 // changes never move the beat, shorten the timeline or leave a frozen edge.
 function overlap(){
   if(look>=4&&look!==8)return 0;
   return Math.min(val('pace')*(look===3||look===8 ? .09 : .19),main(0).len*.16,main(1).len*.16);
 }
 function motion(i,t){
   const c=shotAt(i,t),len=c.len;
   if(c!==main(i))return {position:clamp(t-c.start,0,len),rate:1,active:t>=c.start&&t<c.stop};
   const pad=clips[0]&&clips[1]?overlap():0, start=c.start-(i?pad:0);
   const u=clamp((t-start)/(len+pad)), x=i?1-u:u;
   const amount=[.46,.30,.38,.10][look]||0;
   const pos=x-amount*x*(1-x*x);
   return {position:len*(i?1-pos:pos),rate:(1-amount+3*amount*x*x)*len/(len+pad),
           active:t>=start&&t<start+len+pad};
 }
 function reveal(t,k){
   const dt=t-cut(), side=Number(dt>=0), amount=1-smooth(Math.abs(k));
   const mix=smooth(.5+.5*dt/overlap());
   // Draw only the full-opacity source outside the short overlap.
   function blend(zoom,dx=0,angle=0){
     if(mix<1)frame(0,t,zoom,dx,1,angle);
     if(mix>0)frame(1,t,zoom,dx,mix,angle);
   }
   if(look===0){
     const push=amount**2;
     blend(1+.31*push,-k*push*100,.028*push*k);
     // Trailing exposures converge at the center instead of a hard zoom jump.
     if(push>.02){
       trail.getContext('2d').drawImage(canvas,0,0,270,480);
       ctx.save();ctx.globalAlpha=.105*push;
       for(let j=1;j<=4;j++){
         const spread=.023*j*push;
         ctx.drawImage(trail,-spread*W,-spread*H,W*(1+2*spread),H*(1+2*spread));
       }
       ctx.restore();
     }
   }else if(look===1){
     // Hold short groups of frames while the underlying source keeps running.
     const key=String(Math.floor(dt*12));
     if(Math.abs(k)<.83){
       if(key!==heldKey||held.width!==canvas.width){
         if(held.width!==canvas.width){held.width=canvas.width;held.height=canvas.height}
         frame(side,t,1+.11*amount);
         held.getContext('2d').drawImage(canvas,0,0);
         heldKey=key;
       }
       ctx.drawImage(held,0,0,W,H);
       const n=Math.floor(dt*24);
       for(let j=0;j<9;j++){
         const y=((j*251+n*149+H*10)%H),h=18+(j*37)%122;
         const dx=Math.sin(n*21+j*73)*amount*106;
         ctx.save();ctx.beginPath();ctx.rect(0,y,W,h);ctx.clip();
         ctx.drawImage(held,dx,y*.01-10,W,H+20);
         ctx.globalCompositeOperation='screen';ctx.globalAlpha=.22*amount;
         ctx.fillStyle=j%2?'#00e9fa':'#ff0068';ctx.fillRect(0,y,W,h);
         ctx.restore();
       }
     }else{heldKey='';frame(side,t,1+.11*amount)}
   }else if(look===2){
     blend(1+.16*amount,Math.sin(Math.PI*k)*amount*62,.035*amount*k);
     ctx.save();ctx.globalCompositeOperation='screen';
     for(const dir of [-1,1]){
       const x=W*(.5+dir*.84*k),y=H*(.5+dir*.23);
       const g=ctx.createRadialGradient(x,y,0,x,y,1050);
       g.addColorStop(0,dir<0?'#9062ff':'#00e3ed');
       g.addColorStop(1,dir<0?'#fe267a00':'#0043ff00');
       ctx.globalAlpha=.56*amount;ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
     }
     ctx.restore();
   }else blend(1+.025*amount);
 }
 function drawable(v){
   return !!v&&!v.seeking&&v.readyState>=2&&v.videoWidth>0&&v.videoHeight>0;
 }
 function paint(t){
   // A seek can drop readyState immediately. Keep the last complete
   // frame on screen until the active shot has a drawable image.
   if(flip()){
     const {i,rotate,reflect}=flipShot(t);
     const v=clips[i]||clips[1-i];
     if(v&&!drawable(v))return false;
     ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
     if(!v){ctx.fillStyle='black';ctx.fillRect(0,0,W,H);mark(1.3);return}
     const scale=Math.max(W/v.videoWidth,H/v.videoHeight);
     const w=v.videoWidth*scale,h=v.videoHeight*scale;
     ctx.save();
     ctx.translate(W/2,H/2);
     ctx.scale(rotate?-1:1,rotate||reflect?-1:1);
     ctx.drawImage(v,-w/2,-h/2,w,h);
     ctx.restore();return;
   }
   const shot=black()?blackShot(t):null;
   if(shot&&!shot.gap&&!drawable(shot.c.v))return false;
   if(!black()&&t<end()&&clips[0]&&clips[1]&&!drawable(shotAt(Number(t>=cut()),t).v))return false;
   ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
   ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
   ctx.fillStyle='black';ctx.fillRect(0,0,W,H);
   if(black()){
     if(!shot)mark(1.3);
     else if(!shot.gap)frame(1,t,1,0,1,0,ctx,shot.c);
     return;
   }
   if(!clips[0]&&!clips[1]){mark(1.3);return}
   if(!clips[0]||!clips[1]){frame(clips[0]?0:1,t);return}
   if(t>=end()){mark(t-end());return}
   const i=Number(t>=cut()), half=Math.min(val('pace')/2,main(0).len*.88,main(1).len*.88);
   const k=(t-cut())/half, power=(1-clamp(Math.abs(k)))**2;
   if(!power)frame(i,t);
   else if(look===8)headSpin(t,k);
   else if(look<4)reveal(t,k);
   else if(look===4){
     frame(i,t,1+.58*power,0,1,(i?-1:1)*.055*power);
     for(let j=1;j<=6;j++)frame(i,t,1+power*(.58+j*.038),0,.11*power,(i?-1:1)*.055*power);
   }else if(look===5){
     const x=W*smooth(.5+.5*k);
     for(let j=0;j<7;j++){
       const offset=clamp(x-j*14*power,0,W);
       const alpha=j===0?1:.16*power;
       ctx.save();ctx.beginPath();ctx.rect(0,0,W-offset,H);ctx.clip();
       frame(0,t,1+.12*power,-offset,alpha);ctx.restore();
       ctx.save();ctx.beginPath();ctx.rect(W-offset,0,offset,H);ctx.clip();
       frame(1,t,1+.12*power,W-offset,alpha);ctx.restore();
     }
   }else if(look===6){
     frame(1,t,1+.09*power);
     for(let j=0;j<5;j++){
       const x=(j%2?1:-1)*W*smooth((k+1-Math.abs(j-2)*.14)/1.72);
       ctx.save();ctx.beginPath();ctx.rect(0,j*H/5,W,H/5+1);ctx.clip();
       frame(0,t,1,x);ctx.restore();
     }
   }else{
     frame(i,t,1+power*.08);
     const x=W*(.5+k), burn=ctx.createRadialGradient(x,810,0,x,810,1540);
     burn.addColorStop(0,'#fffce9');burn.addColorStop(.33,'#ffae51');burn.addColorStop(.72,'#ff501466');burn.addColorStop(1,'#fd350000');
     ctx.save();ctx.globalCompositeOperation='screen';ctx.globalAlpha=Math.sqrt(power);
     ctx.fillStyle=burn;ctx.fillRect(0,0,W,H);ctx.restore();
   }
   if(t>end()-.24){ctx.fillStyle='rgba(0,0,0,'+smooth((t-end()+.24)/.24)+')';ctx.fillRect(0,0,W,H)}
 }
 function clipTime(i,t){
   const c=shotAt(i,t);
   return clamp(read(c,'in')+Math.min(motion(i,t).position,c.len-.001),0,c.v.duration-.002);
 }
 async function seek(i,t){
   if(flip()){
     const v=clips[i];
     if(v)return seekAt(v,flipClock(v,t).pos);
     return;
   }
   if(black()){
     const shot=blackShot(t);
     if(i===1&&shot&&!shot.gap)return seekAt(shot.c.v,shot.pos);
     return;
   }
   const v=shotAt(i,t)?.v;if(!v)return;
   return seekAt(v,clipTime(i,t));
 }
 async function seekAt(v,pos){
   if(Math.abs(v.currentTime-pos)<.0001&&!v.seeking&&v.readyState>=2)return;
   const wait=once(v,'seeked');v.currentTime=pos;await wait;
   // loadeddata only fires on the first frame of the resource.
   if(v.readyState<2)await once(v,'canplay');
 }
 async function scrub(t){
   stop();const id=generation;
   t=clamp(t,0,length());tick(t);
   try{
     await Promise.all([seek(0,t),seek(1,t)]);
     if(id===generation)paint(t);
   }catch(e){if(id===generation)status(e.message)}
 }
 // Only process the selected excerpt of the owner's track. Bake effects once
 // for identical audio on scrubbed previews, offline export and live capture.
 let mixCache=null;
 function effect(){
   const mode=$('#fx').value;
   return mode==='auto'?(['tape','rise','room','clean'][look]||'clean'):mode;
 }
 function editAudio(){
   if(preset())return activeAudio();
   const rate=audio.sampleRate, offset=Math.round(val('start')*rate), mode=effect();
   const count=Math.min(audio.length-offset,Math.round(length()*rate));
   const beat=Math.round(cut()*rate);
   const key=[offset,count,beat,mode].join('/');
   if(mixCache?.audio===audio&&mixCache.key===key)return mixCache.buf;
   const buf=context().createBuffer(Math.min(2,audio.numberOfChannels),count,rate);
   const span=Math.min(beat,Math.round(rate*.78));
   for(let c=0;c<buf.numberOfChannels;c++){
     const input=audio.getChannelData(c).subarray(offset,offset+count);
     const out=buf.getChannelData(c);out.set(input);
     if(mode==='tape'&&span>0){
       // Briefly accelerate and then drag into the hit. The endpoints and
       // their slopes stay fixed, so the following beat is still in sync.
       for(let j=beat-span;j<Math.min(beat,count);j++){
         const u=(j-beat+span)/span;
         const pos=j+.195*span*Math.sin(Math.PI*u)**2;
         const n=Math.floor(pos);
         if(n+1<count)out[j]=input[n]+(input[n+1]-input[n])*(pos-n);
       }
     }
     if(mode==='rise'&&beat<=count){
       // Fade in a reversed copy of the lead-in; keep the drop forward.
       for(let j=0;j<span;j++){
         const f=beat-span+j, mix=.88*smooth(j/(span*.46))*smooth((span-j)/(rate*.055));
         out[f]=input[f]*(1-mix)+input[beat-1-j]*mix;
       }
     }
     if(mode==='room'){
       // Diffuse, short stereo room tail with a filtered feedback network.
       const begin=Math.max(0,beat-Math.round(.38*rate));
       const finish=Math.min(count,beat+Math.round(1.5*rate));
       const tail=new Float32Array(Math.max(0,finish-begin));
       for(const ms of [29,37,43,53,61,71]){
         const delay=Math.round((ms+c*2.7)*rate/1000);
         const line=new Float32Array(delay);
         let damp=0;
         for(let j=begin;j<finish;j++){
           const k=(j-begin)%delay;
           damp=.32*damp+.68*line[k];
           line[k]=input[j]+damp*.61;
           tail[j-begin]+=damp/6;
         }
       }
       for(let j=begin;j<finish;j++){
         const wet=smooth((j-begin)/(.28*rate))*smooth((finish-j)/rate);
         out[j]=clamp(input[j]*(1-.16*wet)+tail[j-begin]*.52*wet,-1,1);
       }
     }
   }
   mixCache={audio,key,buf};return buf;
 }
 $('#fx').onchange=()=>{
   stop();invalidate();update();
   if(ready())$('#preview').click();
 };
 // Identical gain envelope for preview, recorded fallback and offline output.
 function soundtrack(context,destination,from,at){
   const src=context.createBufferSource(), gain=context.createGain();
   const buf=editAudio(), offset=from, span=Math.min(length()-from,buf.duration-offset);
   if(span<=0)return null;
   src.buffer=buf;src.connect(gain);gain.connect(destination);
   const level=flip()?1:black() ? .85:val('volume')/100;
   if(preset()){
     gain.gain.setValueAtTime(level,at);
     src.start(at,offset,span);return src;
   }
   gain.gain.setValueAtTime(0,at);
   gain.gain.linearRampToValueAtTime(level,at+Math.min(.04,span*.2));
   gain.gain.setValueAtTime(level,at+Math.max(span*.5,span-.48));
   gain.gain.linearRampToValueAtTime(0,at+span);
   src.start(at,offset,span);return src;
 }
 async function live(from,to,record=null){
   stop();playing=true;const id=generation;
   $('#play').textContent='Pause';
   try{
     if(activeAudio())await context().resume();
     await prepareSpin();
     if(id!==generation)return;
     // Prime subsequent shots at their trim points before starting the clock.
     if(flip()){
       await Promise.all([seek(0,from),seek(1,from)]);
     }else if(black()){
       const first=blackShot(from);
       await Promise.all(groups[1].map(c=>seekAt(c.v,c===first.c?first.pos:0)));
     }else await Promise.all(groups.flatMap((group,i)=>group.map(c=>
       c===shotAt(i,from)?seek(i,from):c.start>from&&c.start<to?seekAt(c.v,read(c,'in')):null)));
     if(id!==generation)return;
     if(activeAudio())editAudio();
     paint(from);
     record?.rec.start();
     const start=performance.now();
     const audioStart=activeAudio()?ac.currentTime:0;
     if(activeAudio())sound=soundtrack(ac,record?.dest||ac.destination,from,audioStart);
     const running=[null,null], changed=[-1,-1];
     await new Promise((resolve,reject)=>{
       finishLive=resolve;
       function step(){
         if(id!==generation)return resolve();
         try{
           const t=from+(flip()?ac.currentTime-audioStart:(performance.now()-start)/1000);
           if(t>=to){paint(to);tick(to);return resolve()}
           if(flip()){
             for(const [i,v] of clips.entries()){
               const {pos,rate}=flipClock(v,t),drift=pos-v.currentTime;
               if(!v.seeking&&Math.abs(drift)>.14)v.currentTime=pos;
               v.playbackRate=clamp(rate+clamp(drift*3,-.12,.12),.25,2.25);
               if(!running[i]||v.ended){
                 running[i]=v;v.play().catch(e=>{if(e.name!=='AbortError')reject(e)});
               }
             }
           }else if(black()){
             const {c,gap,pos,rate}=blackShot(t),v=c.v;
             if(running[1]&&(running[1]!==v||gap)){
               running[1].pause();running[1]=null;
             }
             // Pre-position during each intentional blackout. Use the same
             // source clock for preview, live capture and offline frames.
             const drift=pos-v.currentTime;
             if(!v.seeking&&Math.abs(drift)>(gap ? .015:.12))v.currentTime=pos;
             if(!gap){
               v.playbackRate=clamp(rate+clamp(drift*3,-.12,.12),.25,16);
               if(!running[1]||v.ended){running[1]=v;v.play().catch(e=>{if(e.name!=='AbortError')reject(e)})}
             }
           }else for(let i=0;i<2;i++){
             const v=shotAt(i,t).v,m=motion(i,t);
             if(running[i]&&(!m.active||running[i]!==v)){
               running[i].pause();running[i]=null;
             }
             if(!m.active)continue;
             if(!running[i]||t-changed[i]>=.055){
               const drift=clipTime(i,t)-v.currentTime;
               v.playbackRate=clamp(m.rate+clamp(drift*3,-.22,.22),.3,2.4);
               changed[i]=t;
             }
             if(!running[i]){running[i]=v;v.play().catch(reject)}
           }
           paint(t);tick(t);
           if(record)$('#progress').value=t/to;
           raf=requestAnimationFrame(step);
         }catch(err){reject(err)}
       }
       step();
     });
   }finally{if(id===generation)stop()}
 }
 function preview(start,finish){
   if(matchMedia('(max-width:700px)').matches)$('.monitor').scrollIntoView({block:'center'});
   live(start,finish).catch(()=>{stop();status('Playback failed. Try a browser-compatible MP4.')})}
 $('#play').onclick=()=>playing?stop():preview(cursor>=length()-.05?0:cursor,length());
 $('#preview').onclick=()=>preset()?preview(0,length()):preview(Math.max(0,cut()-1.25),Math.min(end(),cut()+1.45));
 $('#position').oninput=e=>scrub(+e.target.value);
 async function chooseStyle(n){
   stop();selectLook(n);
   if((flip()&&!flipAudio)||(black()&&$('#blackSound').checked&&!blackAudio)){
     pending=true;controls();status('Loading synced soundtrack…');
     try{await loadPresetTrack()}catch{/* hint offers a retry */}
     if(disposed)return;
     pending=false;update();hint();
   }
   if(ready())$('#preview').click();
   else scrub(0);
 }
 for(const btn of all('[data-look]'))btn.onclick=()=>chooseStyle(+btn.dataset.look);
 $('#blackSound').onchange=()=>chooseStyle(9);
 $('#sync').onclick=()=>{
   stop();invalidate();$('#undoCut').hidden=true;const found=sync();update();
   status(found?'Reveal aligned to a nearby audio hit. Preview to fine-tune.':'No clear hit nearby. Adjust the track start.');
   if(ready())$('#preview').click();
 };
 $('#remove').onclick=()=>{stop();invalidate();resetSong();update();hint()};
 $('#settings').addEventListener('input',e=>{
   const el=e.target;
   if(el.closest('#spinEditor')||!el.matches('input[type=range], #quality'))return;
   if(el.id!=='quality'&&el.id!=='volume')$('#undoCut').hidden=true;
   invalidate();const m=el.id.match(/^(in|len|zoom|x|y)(\d+)$/);
   const c=m&&shots().find(item=>item.key===+m[2]);
   if(c){trim(c);$('#undoAlign').hidden=true}
   update();hint();
   let t=cursor;
   if(m){
     const base=c.start, len=c.len;
     t=black()?blackTime(c):base+(m[1]==='len'?Math.max(0,len-.05):m[1]==='in'?0:len/2);
   }
   scrub(t);
 },true);

 // ISO BMFF: one contiguous chunk per track. Only no-reordering AVC and
 // AAC-LC or Opus are accepted here. Unsupported encoders use the recorder path.
 function mp4(video,song,frames){
   const byte=(...v)=>Uint8Array.of(...v);
   const u16=n=>byte(n>>>8,n);
   const u32=n=>byte(n>>>24,n>>>16,n>>>8,n);
   const zeros=n=>new Uint8Array(n);
   const str=s=>new TextEncoder().encode(s);
   const join=(...parts)=>{
     const out=zeros(parts.reduce((n,p)=>n+p.length,0));
     let at=0;for(const p of parts){out.set(p,at);at+=p.length}return out;
   };
   const box=(name,...parts)=>{
     const b=join(...parts);return join(u32(b.length+8),str(name),b);
   };
   const full=(name,flags,...parts)=>box(name,u32(flags),...parts);
   const matrix=join(u32(65536),zeros(12),u32(65536),zeros(12),u32(1073741824));
   const desc=(tag,...parts)=>{
     const payload=join(...parts);if(payload.length>=128)throw Error('Unexpected audio configuration.');
     return join(byte(tag,payload.length),payload);
   };
   const ftyp=box('ftyp',str('isom'),u32(512),str('isomiso2avc1mp41'));
   const duration=frames*1600;
   const movieHeader=full('mvhd',0,zeros(8),u32(48000),u32(duration),u32(65536),u16(256),zeros(10),matrix,zeros(24),u32(3));
   const bytes=track=>track.samples.reduce((n,s)=>n+s.length,0);
   function track(info,isAudio,offset){
     const width=isAudio?0:canvas.width,height=isAudio?0:canvas.height;
     const id=isAudio?2:1, count=info.samples.length, step=isAudio?info.step:1600;
     const base=join(zeros(6),u16(1));
     const entry=info.opus?
       box('Opus',base,zeros(8),u16(2),u16(16),zeros(4),u32(48000*65536),
         box('dOps',byte(0,2),u16(info.preSkip),u32(48000),u16(0),byte(0))):
       isAudio?
       box('mp4a',base,zeros(8),u16(2),u16(16),zeros(4),u32(48000*65536),
        full('esds',0,desc(3,u16(id),byte(0),
          desc(4,byte(64,21),byte(0,24,0),u32(256000),u32(192000),desc(5,info.config)),desc(6,byte(2))))):
       box('avc1',base,zeros(16),u16(width),u16(height),u32(72*65536),u32(72*65536),zeros(4),u16(1),zeros(32),u16(24),u16(65535),box('avcC',info.config));
     const table=box('stbl',full('stsd',0,u32(1),entry),
       full('stts',0,u32(1),u32(count),u32(step)),
       full('stsc',0,u32(1),u32(1),u32(count),u32(1)),
       full('stsz',0,u32(0),u32(count),...info.samples.map(s=>u32(s.length))),
       full('stco',0,u32(1),u32(offset)),
       isAudio?zeros(0):full('stss',0,u32(info.keys.length),...info.keys.map(u32)));
     const media=box('mdia',full('mdhd',0,zeros(8),u32(48000),u32(count*step),u16(21956),u16(0)),
       full('hdlr',0,zeros(4),str(isAudio?'soun':'vide'),zeros(12),str(isAudio?'Sound':'Video'),byte(0)),
       box('minf',isAudio?full('smhd',0,zeros(4)):full('vmhd',1,zeros(8)),
         box('dinf',full('dref',0,u32(1),full('url ',1))),table));
     return box('trak',full('tkhd',7,zeros(8),u32(id),zeros(4),u32(duration),zeros(12),u16(isAudio?256:0),zeros(2),matrix,u32(width*65536),u32(height*65536)),media);
   }
   function moov(offset){
     return box('moov',movieHeader,track(video,false,offset),song?track(song,true,offset+bytes(video)):zeros(0));
   }
   const header=moov(ftyp.length+moov(0).length+8);
   return new Blob([ftyp,header,u32(8+bytes(video)+(song?bytes(song):0)),str('mdat'),...video.samples,...(song?.samples||[])],{type:'video/mp4'});
 }
 function check(){
   if(disposed||canceled)throw Error('Export cancelled.');
   if(document.hidden)throw Error('Keep this tab visible during export. Please try again.');
 }
 async function encode(){
   heldKey='';
   const videoConfig={codec:'avc1.420028',width:canvas.width,height:canvas.height,
     bitrate:canvas.width===1080?16000000:9000000,framerate:fps,latencyMode:'realtime',avc:{format:'avc'}};
   const audioConfig={codec:'mp4a.40.2',sampleRate:48000,numberOfChannels:2,bitrate:192000};
   if(!window.VideoEncoder||!(await VideoEncoder.isConfigSupported(videoConfig)).supported)return null;
   if(activeAudio()){
     if(!window.AudioEncoder)return null;
     if(!(await AudioEncoder.isConfigSupported(audioConfig)).supported){
       // On platforms without AAC, avoid real-time frame drops on the reveal.
       audioConfig.codec='opus';
       audioConfig.opus={format:'opus',frameDuration:20000};
       if(!(await AudioEncoder.isConfigSupported(audioConfig)).supported)return null;
     }
   }
   let fault;
   function stream(){
     const data={samples:[],keys:[],config:null,ts:-Infinity};
     data.callbacks={
       error:e=>{fault=e},
       output(chunk,meta){
         if(chunk.timestamp<=data.ts)fault=Error('Unsupported frame order.');
         data.ts=chunk.timestamp;
         const bytes=new Uint8Array(chunk.byteLength);chunk.copyTo(bytes);
         data.samples.push(bytes);if(chunk.type==='key')data.keys.push(data.samples.length);
         if(meta?.decoderConfig?.description)data.config=new Uint8Array(meta.decoderConfig.description);
       }
     };
     return data;
   }
   const video=stream(), track=activeAudio()?stream():null;
   const ve=new VideoEncoder(video.callbacks), ae=track?new AudioEncoder(track.callbacks):null;
   const frames=Math.round(length()*fps);
   try{
     if(ae){
       track.opus=audioConfig.codec==='opus';
       const step=track.step=track.opus?960:1024;
       ae.configure(audioConfig);
       const offline=new OfflineAudioContext(2,frames*1600,48000);
       soundtrack(offline,offline.destination,0,0);
       const mix=await offline.startRendering();
       for(let j=0;j<mix.length;j+=step){
         check();
         const data=new Float32Array(step*2);
         for(let c=0;c<2;c++)data.set(mix.getChannelData(c).subarray(j,j+step),step*c);
         const sample=new AudioData({format:'f32-planar',numberOfChannels:2,numberOfFrames:step,sampleRate:48000,timestamp:Math.round(j*1e6/48000),data});
         try{ae.encode(sample)}finally{sample.close()}
         if(ae.encodeQueueSize>20)await sleep(4);
       }
       await ae.flush();
       if(track.opus){
         // OpusHead stores the lookahead in little endian, dOps in big endian.
         track.preSkip=track.config?.length>=12 ? track.config[10]+256*track.config[11] : 312;
       }
       if((!track.opus&&!track.config)||track.samples.length*step<mix.length-step)return null;
     }
     ve.configure(videoConfig);
     // Hard cuts must not inherit a prediction from the preceding shot.
     // Reuse an opaque black surface for every gap, independent of video seeks.
     const boundaries=new Set(flip()?flipCuts:black()?gaps.flat():[Math.round(cut()*fps)]);
     const blank=document.createElement('canvas');
     if(black()){
       blank.width=canvas.width;blank.height=canvas.height;
       blank.getContext('2d',{alpha:false}).fillRect(0,0,blank.width,blank.height);
     }
     for(let f=0;f<frames;f++){
       check();if(fault)throw fault;
       const t=f/fps;
       const side=flip()?flipShot(t).i:Number(black()||t>=cut());
       if(t<end()){
         if((look<4||look===5||look===6)&&Math.abs(t-cut())<=Math.min(val('pace')/2,main(0).len*.88,main(1).len*.88))await Promise.all([seek(0,t),seek(1,t)]);
         else await seek(side,t);
       }
       if(paint(t)===false){
         // Offline renders need the requested shot, never a stale frame.
         await seek(side,t);check();
         if(paint(t)===false)throw Error('Clip frame unavailable.');
       }
       tick(t);
       const source=black()&&blackShot(t).gap?blank:canvas;
       const img=new VideoFrame(source,{timestamp:Math.round(f*1e6/fps),duration:Math.round(1e6/fps)});
       try{ve.encode(img,{keyFrame:f%60===0||boundaries.has(f)})}finally{img.close()}
       while(ve.encodeQueueSize>6){check();if(fault)throw fault;await sleep(5)}
       $('#progress').value=(f+1)/frames;
       if(f%10===0)await sleep(0);
     }
     await ve.flush();check();
     if(fault||video.samples.length!==frames||!video.config||video.keys[0]!==1)return null;
     return mp4(video,track,frames);
   }finally{
     for(const encoder of [ve,ae])if(encoder&&encoder.state!=='closed')encoder.close();
   }
 }
 async function recordLive(){
   if(!window.MediaRecorder||!canvas.captureStream)throw Error('Try exporting from a current desktop browser.');
   const mime=['video/mp4;codecs=avc1.420028'+(activeAudio()?',mp4a.40.2':''),'video/mp4','video/webm;codecs=vp9'+(activeAudio()?',opus':''),'video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
   if(!mime)throw Error('No compatible video encoder. Try desktop Chrome or Edge.');
   const stream=canvas.captureStream(fps), dest=activeAudio()?context().createMediaStreamDestination():null;
   if(dest)stream.addTrack(dest.stream.getAudioTracks()[0]);
   const parts=[];
   try{
     const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:canvas.width===1080?16000000:9000000,audioBitsPerSecond:192000});
     const done=new Promise(resolve=>{
       rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
       rec.onstop=()=>resolve(true);rec.onerror=()=>resolve(false);
     });
     status('Recording '+(mime.includes('mp4')?'MP4':'WebM')+' in real time. Keep this tab open.');
     try{await live(0,length(),{rec,dest})}finally{if(rec.state!=='inactive')rec.stop()}
     check();
     if(!await done||!parts.length)throw Error('Recording failed. Try 720p.');
     return new Blob(parts,{type:mime.split(';')[0]});
   }finally{stream.getTracks().forEach(t=>t.stop())}
 }
 $('#cancel').onclick=()=>{canceled=true;$('#skipModel').onclick?.();stop()};
 function visibility(){if(exporting&&document.hidden)$('#cancel').click();else if(document.hidden&&playing)stop()}
 document.addEventListener('visibilitychange',visibility);
 $('#export').onclick=async()=>{
   if(!ready()||exporting)return;
   stop();invalidate();exporting=true;canceled=false;controls();$('#progress').value=0;
   canvas.width=val('quality');canvas.height=canvas.width*16/9;
   try{
     if(activeAudio())await context().resume();
     await prepareSpin();check();
     status('Rendering frames… Keep this tab open.');
     let blob;
     try{blob=await encode()}catch(e){check();if(e.message.includes('decode this clip'))throw e;console.warn('Switching to live capture:',e.name)}
     check();const recorded=!blob;if(recorded)blob=await recordLive();check();
     const ext=blob.type.includes('mp4')?'mp4':'webm';
     result=URL.createObjectURL(blob);
     const link=$('#download');link.href=result;link.download='FadedForLess-'+Date.now()+'.'+ext;
     link.textContent='Save '+ext.toUpperCase()+' · '+(blob.size/1e6).toFixed(1)+' MB';link.hidden=false;
     status('Reel ready · '+canvas.width+' × '+canvas.height+' · '+(recorded?'Real-time capture':'Frame-by-frame render'));
   }catch(e){status(canceled?'Export cancelled.':e.message||'Export failed. Try 720p.')}
   finally{
     exporting=false;canvas.width=540;canvas.height=960;controls();
     if(!disposed)await scrub(0);
   }
 };
 logo.onload=()=>{logoOK=true;controls();paint(cursor);if(preset()||clips[0]&&clips[1])hint()};
 logo.onerror=()=>status('Could not load the FFL mark. Reload before exporting.');
 logo.src=data.logo;
 update();paint(0);
 return disposeEdit;
}
