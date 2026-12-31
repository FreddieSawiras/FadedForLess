// Owner-only local editor. All media stays in the browser.
export default function mount({parentElement, data}) {
 const root=parentElement.querySelector('#reel');
 if(root.dispose) return root.dispose;
 // Keep a stable cleanup handle for the host across successive projects.
 const temporary=new Map();
 let cleanup;
 function restart(){
   cleanup?.();
   cleanup=edit(root,data,temporary,restart);
 }
 restart();
 root.dispose=()=>{
   if(!cleanup)return;
   cleanup();cleanup=null;temporary.clear();delete root.dispose;
 };
 return root.dispose;
}

function edit(root,data,temporary,restart){
 const $=s=>root.querySelector(s);
 const all=s=>Array.from(root.querySelectorAll(s));
 const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
 const smooth=x=>clamp(x)**2*(3-2*clamp(x));
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const fps=30, outro=1.6;
 const range=(name,label,min,max,value,step=.01)=>`<label class="control">${label}<output id="${name}Val"></output>
   <input type="range" id="${name}" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
 // Timings are measured in frames on the four 30 fps source edits.
 const presets=[
   {id:'chop',name:'Big Chop',detail:'Tilt & snap · 19.3s',pace:.4,ramp:.14,frames:579,reveal:325,
    bytes:3712859,file:/^I really love these big chops/i,
    titles:[{text:'“Give Me 10\nYears Back”',x:.69,y:.24,size:104,width:.48,until:177}]},
   {id:'cinema',name:'Comeback',detail:'Two-part reveal · 12.3s',pace:.3,ramp:0,frames:370,reveal:231,
    bytes:1876140,file:/^He hadn.t been in a chair/i,
    titles:[{text:'You’re not ugly',x:.5,y:.228,size:106,width:.84,until:217},
            {text:'You just have\nThe wrong barber',x:.5,y:.155,size:65,width:.8}]},
   {id:'match',name:'Power of a Haircut',detail:'Match cut · 10.9s',pace:.3,ramp:0,frames:326,reveal:130,
    bytes:1200961,file:/^Power of a haircut/i,
    titles:[{text:'Power of a haircut✅',x:.5,y:.18,size:58,width:.88}]},
   {id:'burst',name:'Brazilian Burst',detail:'Detail cuts · 14.6s',pace:.3,ramp:0,frames:439,reveal:216,
    bytes:1933138,file:/^Brazilian burstfade/i,
    titles:[{text:'The Brazilian burst 🇧🇷 >>>',x:.55,y:.34,size:48,width:.63,until:49}]}
 ];
 const preset=()=>presets[look-9];
 const styles=['Velocity','Signal loss','Night drive','Match cut','Snap zoom','Whip pan','Split slide','Film burn','Head Spin'];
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
    <div id="sequence" hidden></div>
    <div class="recipes">
     <h3>One-tap reels</h3>
     <div class="looks">${presets.map((p,j)=>`<button data-look="${j+9}" class="recipe" aria-pressed="false" disabled>
       <b><i>0${j+1}</i> ${p.name}</b><span>${p.detail}</span><small id="track${j}">Use current audio</small>
     </button>`).join('')}</div>
     <label class="upload"><b>Import the four sounds</b>
       <span id="batchNote" role="status">Select the four original MP4s once, in any order</span>
       <input id="referenceBatch" type="file" multiple accept="video/mp4,.mp4">
     </label>
     <div id="referenceBox" hidden>
       <details id="captions"><summary>Edit captions</summary>
         <p>Clear the text to hide a caption.</p>
         <div id="captionFields"></div>
       </details>
       <p id="refNote" role="status"></p>
       <details id="refSetup"><summary>Preset sound</summary>
         <p>Choose a reference MP4 or song you have permission to use. Only its audio and reveal time are saved in this browser. Any speech in the track stays in the mix.</p>
         <label class="upload"><b id="saveLabel">Save sound for this preset</b><span>Video or audio · up to 60 MB</span>
          <input id="reference" type="file" accept="video/*,audio/*"></label>
         <button id="forgetSound" hidden>Delete saved sound</button>
       </details>
     </div>
    </div>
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
    <div class="looks">${styleButtons(0,4)}${styleButtons(8,9)}</div>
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
    <p>Use clips you have permission to share and music you have rights to use. Files stay on this device. Leaving clears the edit. Saved preset sounds remain here until deleted or browser data is cleared.</p>
    <button id="export" disabled>Export reel</button>
   </fieldset>
   <button id="cancel" hidden>Cancel export</button>
   <progress id="progress" max="1" value="0" hidden></progress>
   <div id="status" role="status">Add at least one Before and one After clip. Original camera sound is muted.</div>
   <a id="download" hidden>Save reel</a>
   <details id="newEdit" hidden>
     <summary>Reset for next video</summary>
     <p id="resetHint">Finish downloading first. Reset clears this edit and its preview. Your downloaded videos and saved preset sounds stay.</p>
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
 const span=c=>c.target??c.len;
 const cut=()=>groups[0].reduce((total,c)=>total+span(c),0);
 const end=()=>groups[1].reduce((total,c)=>total+span(c),cut());
 const length=()=>end()+outro;
 const main=i=>i?groups[1][0]:groups[0].at(-1);
 function layout(){
   let at=0;
   for(const c of shots()){
     c.start=at;at+=span(c);c.stop=at;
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
 function listClips(){
   spin=null;$('#spinEditor').hidden=true;describe();
   layout();
   const list=$('#sequence'), editors=$('#editClips');
   list.replaceChildren();editors.replaceChildren();list.hidden=!shots().length;
   $('#undoAlign').hidden=$('#undoCut').hidden=true;
   let extra=2;
   groups.forEach((group,i)=>{
     clips[i]=main(i)?.v||null;
     const count=group.length;
     $('#'+(i?'after':'before')+'Name').textContent=count?count+' clip'+(count>1?'s':'')+' · Add more':'Add videos';
     group.forEach((c,j)=>{
       const id=c.key=c===main(i)?i:extra++;
       const title=labels[i]+' '+(j+1);
       const row=document.createElement('div');row.className='shot';
       row.innerHTML=`<button class="jump" data-jump="${id}"><b>${title}</b><span></span></button>
         <button data-move="-1" aria-label="Move ${title} earlier" ${j?'':'disabled'}>↑</button>
         <button data-move="1" aria-label="Move ${title} later" ${j<count-1?'':'disabled'}>↓</button>
         <button data-remove="${id}" aria-label="Remove ${title}">×</button>`;
       row.querySelector('span').textContent=c.name;
       row.onclick=e=>{
         const btn=e.target.closest('button');
         if(!btn||pending||exporting||btn.disabled)return;
         if(btn.dataset.jump!=null){showClip(c);return}
         stop();if(custom){revertPreset();selectLook(0)}invalidate();remember();
         group.splice(j,1);
         if(btn.dataset.move)group.splice(j+Number(btn.dataset.move),0,c);
         else release(c.v);
         listClips();update();scrub(0);hint();
       };
       list.append(row);
       const section=document.createElement('section');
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
   scrub(c.start+span(c)/2);
   if(matchMedia('(max-width:700px)').matches)$('.monitor').scrollIntoView({block:'center'});
 }
 let look=0, audio=null, ac=null, sound=null, result=null, pending=false, disposed=false;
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
   $('#styleHint').textContent=preset()?.detail||(look===8?'Keep the entire head in view. The first preview loads a model on this device.':descriptions[look]||styles[look]+' · Original timing');
 }
 describe();
 let playing=false, exporting=false, canceled=false, generation=0, cursor=0, raf=0, logoOK=false;
 const status=t=>$('#status').textContent=t;
 const ready=()=>!!(clips[0]&&clips[1]&&logoOK&&!pending);
 function controls(){
   for(const b of all('.recipe'))b.disabled=!ready()||exporting;
   $('#settings').disabled=pending||exporting;
   for(const id of ['play','preview','export','position','align','director'])$('#'+id).disabled=!ready()||exporting;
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
   if(audio)wave();
   badges();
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
 // Keep only decoded audio plus the detected cue, never the reference video.
 // IndexedDB is local to this browser. Load PCM only for the chosen preset.
 const saved=new Set();
 async function library(action,key,value){
   const db=await new Promise((resolve,reject)=>{
     const req=indexedDB.open('ffl-reel-sounds',1);
     req.onupgradeneeded=()=>req.result.createObjectStore('sounds');
     req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result);
   });
   try{
     return await new Promise((resolve,reject)=>{
       const tx=db.transaction('sounds',action==='get'||action==='getAllKeys'?'readonly':'readwrite');
       const table=tx.objectStore('sounds');
       const req=action==='put'?table.put(value,key):action==='getAllKeys'?table.getAllKeys():table[action](key);
       tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error);
     });
   }finally{db.close()}
 }
 function badges(){
   presets.forEach((p,j)=>{
     const badge=$('#track'+j);
     badge.textContent=temporary.has(p.id)?'Session audio':saved.has(p.id)?'Saved sound':(custom?.audio||(!custom&&audio))?'Use current audio':'Add sound once';
     badge.parentElement.classList.toggle('saved',saved.has(p.id)||temporary.has(p.id));
   });
 }
 let custom=null, cue=null;
 const loadedSounds=library('getAllKeys').then(keys=>keys.forEach(k=>saved.add(k))).catch(()=>{});
 loadedSounds.then(()=>{if(!disposed)badges()});

 // Locate a sustained scene change. Small samples and a bounded second pass
 // avoid decoding the whole movie frame by frame. Ignore the end card.
 async function sceneChange(v){
   const c=document.createElement('canvas');c.width=24;c.height=36;
   const g=c.getContext('2d',{willReadFrequently:true});
   async function sample(t){
     if(disposed)throw Error('Editor closed');
     await seekAt(v,t);
     g.drawImage(v,0,0,24,36);
     return g.getImageData(3,4,18,26).data;
   }
   function delta(a,b){
     let d=0;
     for(let j=0;j<a.length;j+=4)d+=Math.abs(a[j]-b[j])+Math.abs(a[j+1]-b[j+1])+Math.abs(a[j+2]-b[j+2]);
     return 4*d/(3*a.length);
   }
   const last=Math.min(v.duration*.84,12),step=last/32;
   if(last<.65)return null;
   let a=await sample(0),b=await sample(step),best=12,at=null;
   for(let j=2;j<=33;j++){
     const next=await sample(Math.min(j*step,v.duration-.03));
     const score=Math.min(delta(a,b),delta(a,next));
     if((j-1)*step>=.5&&score>best){best=score;at=(j-1)*step}
     a=b;b=next;
   }
   if(at===null)return null;
   let lo=at-step,hi=at;
   const left=await sample(lo), right=await sample(hi);
   while(hi-lo>1/fps){
     const mid=(hi+lo)/2,m=await sample(mid);
     if(delta(left,m)<delta(right,m))lo=mid;else hi=mid;
   }
   return Math.max(.5,(lo+hi)/2);
 }
 function identify(file){
   if(!/\.mp4$/i.test(file.name))return;
   return presets.find(p=>p.bytes===file.size)||presets.find(p=>p.file.test(file.name));
 }
 async function readReference(file,profile){
   if(file.size>60000000)throw Error('Choose a file under 60 MB.');
   const video=file.type.startsWith('video/')||/\.(mov|mp4|webm|m4v)$/i.test(file.name);
   let at=profile?profile.reveal/fps:null;
   if(video&&!profile){
     const ref=await loadClip(file,0);
     if(!ref)return;
     try{
       if(ref.v.duration>180)throw Error('Trim the reference to three minutes or less.');
       status('Finding the reveal…');
       at=await sceneChange(ref.v);
     }finally{release(ref.v)}
   }
   if(disposed)return;
   status('Reading the soundtrack…');
   const buf=await context().decodeAudioData(await file.arrayBuffer());
   if(buf.duration<.55)throw Error('This soundtrack is too short.');
   if(profile&&Math.abs(buf.duration-profile.frames/fps)>.35)throw Error('Check the original MP4 length.');
   const count=Math.min(buf.length,Math.round((profile?profile.frames/fps:30)*buf.sampleRate));
   const channels=Array.from({length:Math.min(2,buf.numberOfChannels)},(_,i)=>buf.getChannelData(i).slice(0,count));
   return {channels,rate:buf.sampleRate,original:!!profile,at:at&&at<buf.duration-.25?at:null};
 }
 function installTrack(buf,name,start=0){
   mixCache=null;audio=buf;
   $('#mix').hidden=!buf;$('#songName').textContent=name;
   $('#start').max=buf?Math.max(0,buf.duration-.1):1;
   $('#start').value=start;
 }
 function fitCue(){
   if(cue!==null&&audio)$('#start').value=Math.max(0,cue-cut());
 }
 function revertPreset(){
   if(!custom)return;
   installTrack(custom.audio,custom.name,custom.start);
   $('#fx').value=custom.fx;$('#pace').value=custom.pace;
   for(const [c,values] of custom.clips){
     if(!shots().includes(c))continue;
     delete c.target;
     $('#len'+c.key).value=values.len;trim(c);
     for(const f of ['in','x','y','zoom'])$('#'+f+c.key).value=values[f];
   }
   custom=null;cue=null;$('#referenceBox').hidden=true;
   $('#undoAlign').hidden=$('#undoCut').hidden=true;
 }
 // Give every angle a visible slot. For crowded montages, select
 // short excerpts instead of racing through several seconds per shot.
 function fitMontage(group,desired){
   const total=group.reduce((sum,c)=>sum+c.len,0);
   const minimum=Math.min(.45,desired/group.length);
   const remaining=Math.max(0,desired-minimum*group.length);
   let shortened=false;
   for(const c of group){
     const source=c.len;
     c.target=minimum+remaining*source/total;
     if(source>1.5*c.target){
       const offset=read(c,'in');
       $('#len'+c.key).value=Math.max(.5,1.5*c.target);
       trim(c);shortened ||= c.len<source;
       // Respect explicit start points. Otherwise center the excerpt.
       if(!offset)$('#in'+c.key).value=(source-c.len)/2;
     }
   }
   return shortened;
 }
 function applyRecipe(index,record){
   revertPreset();
   remember();
   custom={audio,name:$('#songName').textContent,start:val('start'),fx:$('#fx').value,pace:val('pace'),
     clips:shots().map(c=>[c,Object.fromEntries(fields.map(f=>[f,c[f]]))])};
   selectLook(index);
   const p=preset();
   $('#referenceBox').hidden=false;
   $('#saveLabel').textContent='Save sound for '+p.name;
   $('#forgetSound').hidden=!record;
   $('#refSetup').open=!record&&!audio;
   $('#undoAlign').hidden=$('#undoCut').hidden=true;
   $('#pace').value=p.pace;
   $('#fx').value='clean';
   captionControls(p);
   cue=record?.at??null;
   if(record){
     const {channels,rate}=record;
     const buf=context().createBuffer(channels.length,channels[0].length,rate);
     channels.forEach((ch,i)=>buf.copyToChannel(ch,i));
     installTrack(buf,p.name+' · preset sound');
   }
   // Reverting the preset restores all original trim points.
   let shortened=false;
   for(const i of [0,1]){
     const fixed=cue===null||record?.original;
     const desired=fixed?(i?p.frames-p.reveal:p.reveal)/fps:(i?audio.duration-cue-outro:cue);
     const group=groups[i];
     if(group.length===1){
       const clip=main(i),room=clip.v.duration-read(clip,'in');
       $('#len'+i).value=clamp(desired,.5,Math.min(12,room));
       trim(clip);
       if(fixed)clip.target=desired;
     }else if(fixed)shortened=fitMontage(group,desired)||shortened;
   }
   layout();
   if(cue!==null)fitCue();else if(audio)sync();
   $('#refNote').textContent=record?
     (temporary.has(p.id)?'Session only. Browser storage unavailable. ':'Saved on this device. ')+
     (cue===null?'Using beat sync.':((record.original?'Reveal at ':'Estimated reveal at ')+cue.toFixed(2)+'s.'))+
     (cue!==null&&cut()>cue+.03?' Shorten Before for a closer match.':''):
     audio?'Playing with your current track.':'Silent preview. Add a reference below to keep its sound for future edits.';
   if(shortened)$('#refNote').textContent+=' Shortened long shots to fit. Adjust Start in Trim & frame.';
   badges();update();
 }
 async function chooseRecipe(index,action='get',file){
   if(!ready()||exporting)return;
   stop();pending=true;controls();
   const id=presets[index-9].id;
   try{
     // Resume inside the tap for mobile autoplay rules.
     await context().resume();
     await loadedSounds;
     let record=temporary.get(id);
     if(action==='put'){
       const profile=identify(file);
       if(profile&&profile.id!==id){status('Choose '+profile.name+' to save this sound.');return}
       record=await readReference(file,profile);
       if(!record||disposed)return;
       await saveRecord(id,record);
     }else if(action==='delete'){
       if(saved.has(id))await library('delete',id);
       saved.delete(id);temporary.delete(id);record=null;
     }else if(!record&&saved.has(id))record=await library('get',id);
     if(disposed)return;
     applyRecipe(index,record);
     if(preset().id==='match'){
       status('Matching the two angles…');
       await Promise.all([seek(0,cut()),seek(1,cut())]);
       if(!disposed)matchFraming();
     }
   }catch(e){
     status(action==='put'?'Could not read that sound. Try an MP4 with AAC audio, MP3 or WAV.':e.message);
     return;
   }finally{pending=false;controls()}
   if(disposed)return;
   hint();preview(0,length());
 }
 async function saveRecord(id,record){
   try{await library('put',id,record);saved.add(id);temporary.delete(id)}
   catch{temporary.set(id,record)}
 }
 $('#referenceBatch').onchange=async e=>{
   const files=Array.from(e.target.files);
   e.target.value='';
   if(!files.length||pending||exporting)return;
   stop();pending=true;controls();
   const note=$('#batchNote'),done=new Set();
   try{
     await context().resume();
     await loadedSounds;
     for(const file of files){
       const p=identify(file);
       if(!p||done.has(p.id))continue;
       note.textContent='Importing '+p.name+'…';
       try{
         const record=await readReference(file,p);
         if(disposed)return;
         await saveRecord(p.id,record);
         done.add(p.id);badges();
       }catch{/* Continue with the other references. */}
     }
     const skipped=files.length-done.size;
     note.textContent=done.size+' imported'+(temporary.size?' · Session audio lasts until you leave.':' on this device.')+
       (skipped?' '+skipped+' skipped. Select original MP4s or add sound inside a preset.':'');
   }catch{note.textContent='Audio unavailable. Try again.'}
   finally{pending=false;controls()}
   if(disposed)return;
   if(done.has(preset()?.id))await chooseRecipe(look);
   else hint();
 };
 $('#reference').onchange=e=>{
   const file=e.target.files[0];e.target.value='';
   if(file&&preset())chooseRecipe(look,'put',file);
 };
 $('#forgetSound').onclick=()=>chooseRecipe(look,'delete');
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
         if(custom){revertPreset();selectLook(0);remember()}
         groups[i].push(...added);listClips();
         if(audio&&i===0)sync();
       }else{
         status('Reading audio…');await loadSong(files[0]);
         if(disposed)return;
         if(custom){
           cue=null;custom.audio=audio;custom.start=val('start');custom.name=files[0].name;
           $('#refNote').textContent='Using your track for this edit. Tap the preset again to restore its sound.';
         }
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
   if(!ready())return status('Add at least one clip to both Before and After.');
   const warnings=[];
   if(audio&&audio.duration-val('start')+.05<(preset()?end():length()))warnings.push('Audio ends early. Choose an earlier start or a longer track.');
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
     const synced=audio&&(cue===null?sync():(fitCue(),true));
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
 function frame(i,t,zoom=1,dx=0,alpha=1,angle=0,target=ctx){
   const c=shotAt(i,t),v=c?.v;if(!v||v.readyState<2)return;
   const u=clamp((t-c.start)/span(c));
   const scale=Math.max(W/v.videoWidth,H/v.videoHeight)*read(c,'zoom')/100*(preset()?1:1+.045*(i?1-u:u));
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
   const c=shotAt(i,t),len=span(c),speed=c.len/len;
   if(c!==main(i))return {position:clamp(t-c.start,0,len)*speed,rate:speed,active:t>=c.start&&t<c.stop};
   const pad=clips[0]&&clips[1]?overlap():0, start=c.start-(i?pad:0);
   const u=clamp((t-start)/(len+pad)), x=i?1-u:u;
   const amount=preset()?.ramp||[.46,.30,.38,.10][look]||0;
   const pos=x-amount*x*(1-x*x);
   return {position:c.len*(i?1-pos:pos),rate:(1-amount+3*amount*x*x)*c.len/(len+pad),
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
 function captionControls(p){
   const fields=$('#captionFields');
   fields.replaceChildren();
   p.titles.forEach((title,j)=>{
     const label=document.createElement('label'),input=document.createElement('textarea');
     label.textContent=j?'After':p.id==='match'?'Whole reel':'Before';
     input.rows=2;input.maxLength=90;input.value=title.text;
     input.oninput=()=>{
       title.text=input.value;
       invalidate();scrub(j?cut()+.2:0);
     };
     label.append(input);fields.append(label);
   });
 }
 // Draw the flag as a vector so Windows exports do not show "BR".
 function brazil(x,y,w){
   ctx.save();ctx.translate(x,y);ctx.scale(w,w);
   ctx.fillStyle='#009c3b';ctx.fillRect(-.5,-.35,1,.7);
   ctx.fillStyle='#ffdf00';ctx.beginPath();ctx.moveTo(-.42,0);
   ctx.lineTo(0,-.29);ctx.lineTo(.42,0);ctx.lineTo(0,.29);ctx.fill();
   ctx.fillStyle='#002776';ctx.beginPath();ctx.arc(0,0,.18,0,Math.PI*2);ctx.fill();
   ctx.clip();ctx.strokeStyle='white';ctx.lineWidth=.03;
   ctx.beginPath();ctx.moveTo(-.2,-.065);ctx.quadraticCurveTo(0,-.1,.2,.095);ctx.stroke();
   ctx.restore();
 }
 function drawCaption(i,t){
   const p=preset(),a=p.titles[i]||p.titles[0];
   if(!a.text.trim()||(a.until&&t>=cut()*a.until/p.reveal))return;
   const lines=a.text.trim().split(/\r?\n/);
   const light=p.id==='burst',size=Math.min(a.size,.28*H/lines.length);
   ctx.save();ctx.translate(W*a.x,H*a.y);
   ctx.font=(light?'500 ':'900 ')+size+'px '+(p.id==='chop'?'Impact, "Arial Narrow", ':'')+'Arial, sans-serif';
   ctx.textBaseline='middle';ctx.lineJoin='round';
   ctx.strokeStyle='rgba(0,0,0,.94)';ctx.lineWidth=size*.17;
   ctx.fillStyle='#fff';ctx.shadowColor='#0009';ctx.shadowBlur=light?5:3;
   const rows=lines.map(line=>line.split(/(🇧🇷|✅)/u).map(text=>({
     text,w:text==='🇧🇷'||text==='✅'?size:ctx.measureText(text).width
   })));
   const widths=rows.map(row=>row.reduce((sum,part)=>sum+part.w,0));
   ctx.scale(Math.min(1,W*a.width/Math.max(1,...widths)),1);
   rows.forEach((row,j)=>{
     const y=(j-(rows.length-1)/2)*size*1.22;
     let x=-widths[j]/2;
     for(const {text,w} of row){
       if(text==='🇧🇷')brazil(x+w/2,y,w);
       else if(text==='✅'){
         ctx.save();ctx.fillStyle='#19b929';ctx.fillRect(x,y-w/2,w,w);
         ctx.strokeStyle='white';ctx.lineWidth=.12*w;ctx.beginPath();
         ctx.moveTo(x+.16*w,y);ctx.lineTo(x+.42*w,y+.25*w);ctx.lineTo(x+.86*w,y-.31*w);
         ctx.stroke();ctx.restore();
       }else{
         if(!light)ctx.strokeText(text,x,y);
         ctx.fillText(text,x,y);
       }
       x+=w;
     }
   });
   ctx.restore();
 }
 // All four edits cut directly to the new shot. Emulate the camera
 // movement around each cut without sampling imagery from a reference.
 function recipeFrame(i,t,k){
   const p=preset(),u=t/cut();
   if(p.id==='chop'){
     const blur=(1-clamp(Math.abs(k)))**2,sign=i?-1:1;
     const tight=!i&&u>=177/325;
     const zoom=1+(tight?.13:0)+.25*blur;
     frame(i,t,zoom,0,1,sign*.065*blur);
     for(let j=1;j<=6&&blur>.005;j++){
       frame(i,t,zoom+j*.026*blur,0,.15,sign*blur*(.065+.008*j));
     }
   }else if(p.id==='burst'&&!i){
     // Jump between detail crops, then open up to the complete fade.
     const n=u<49/216?0:u<161/216?1:2;
     frame(i,t,[1,1.105,1.17][n],[0,-26,32][n]);
   }else if(p.id==='cinema'&&i){
     frame(i,t,1+.03*(1-smooth((t-cut())/.6)));
     ctx.save();ctx.fillStyle='rgba(0,0,0,'+(.43*(1-smooth((t-cut())/.55)))+')';
     ctx.fillRect(0,0,W,H);ctx.restore();
   }else frame(i,t);
   drawCaption(i,t);
 }
 function drawable(v){
   return !!v&&!v.seeking&&v.readyState>=2&&v.videoWidth>0&&v.videoHeight>0;
 }
 function paint(t){
   // A seek can drop readyState immediately. Keep the last complete
   // frame on screen until the active shot has a drawable image.
   if(t<end()&&clips[0]&&clips[1]&&!drawable(shotAt(Number(t>=cut()),t).v))return false;
   ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
   ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
   ctx.fillStyle='black';ctx.fillRect(0,0,W,H);
   if(!clips[0]&&!clips[1]){mark(1.3);return}
   if(!clips[0]||!clips[1]){frame(clips[0]?0:1,t);return}
   if(t>=end()){mark(t-end());return}
   const i=Number(t>=cut()), half=Math.min(val('pace')/2,main(0).len*.88,main(1).len*.88);
   const k=(t-cut())/half, power=(1-clamp(Math.abs(k)))**2;
   if(preset())recipeFrame(i,t,k);
   else if(!power)frame(i,t);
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
   const level=val('volume')/100;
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
     if(audio)await context().resume();
     await prepareSpin();
     if(id!==generation)return;
     // Prime one upcoming preset shot at a time to avoid competing
     // seeks across all the mobile video decoders.
     const queue=preset()?shots().filter(c=>c.stop>from&&c.start<to):null;
     let next=1,primed;
     function primeNext(t){
       while(next<queue.length&&queue[next].start<=t)next++;
       const c=queue[next];
       if(!c||c===primed)return;
       primed=c;
       const pos=read(c,'in');
       if(Math.abs(c.v.currentTime-pos)>.0001||!drawable(c.v))c.v.currentTime=pos;
     }
     if(queue){
       if(from<end())await seek(Number(from>=cut()),from);
       if(id!==generation)return;
       primeNext(from);
     }else{
       await Promise.all(groups.flatMap((group,i)=>group.map(c=>
         c===shotAt(i,from)?seek(i,from):c.start>from&&c.start<to?seekAt(c.v,read(c,'in')):null)));
     }
     if(id!==generation)return;
     if(audio)editAudio();
     paint(from);
     record?.rec.start();
     const start=performance.now();
     if(audio)sound=soundtrack(ac,record?.dest||ac.destination,from,ac.currentTime);
     const running=[null,null], changed=[-1,-1];
     await new Promise((resolve,reject)=>{
       finishLive=resolve;
       function step(){
         if(id!==generation)return resolve();
         try{
           const t=from+(performance.now()-start)/1000;
           if(t>=to){paint(to);tick(to);return resolve()}
           if(queue)primeNext(t);
           let stepVideo,stepTime;
           for(let i=0;i<2;i++){
             const v=shotAt(i,t).v,m=motion(i,t);
             if(running[i]&&(!m.active||running[i]!==v)){
               running[i].pause();running[i]=null;
             }
             if(!m.active)continue;
             // Seek extremely slow or fast retimes instead of playing
             // beyond the source when the browser clamps playbackRate.
             if(shotAt(i,t).target&&(m.rate<.3||m.rate>2.4)){
               if(running[i]){v.pause();running[i]=null}
               const pos=clipTime(i,t);
               if(drawable(v)&&Math.abs(v.currentTime-pos)>.016){stepVideo=v;stepTime=pos}
               continue;
             }
             if(!running[i]||t-changed[i]>=.055){
               const drift=clipTime(i,t)-v.currentTime;
               v.playbackRate=clamp(m.rate+clamp(drift*3,-.22,.22),.3,2.4);
               changed[i]=t;
             }
             if(!running[i]){
               running[i]=v;
               v.play().catch(err=>{
                 if(id===generation&&running[i]===v)reject(err);
               });
             }
           }
           // Draw the decoded frame before starting the next manual seek.
           paint(t);tick(t);
           if(stepVideo)stepVideo.currentTime=stepTime;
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
 $('#preview').onclick=()=>preview(Math.max(0,cut()-1.25),Math.min(end(),cut()+1.45));
 $('#position').oninput=e=>scrub(+e.target.value);
 for(const btn of all('[data-look]'))btn.onclick=()=>{
   const next=+btn.dataset.look;
   if(next>=9)return chooseRecipe(next);
   stop();revertPreset();selectLook(next);update();hint();
   if(ready())$('#preview').click();
 };
 $('#sync').onclick=()=>{
   stop();invalidate();$('#undoCut').hidden=true;const found=sync();update();
   status(found?'Reveal aligned to a nearby audio hit. Preview to fine-tune.':'No clear hit nearby. Adjust the track start.');
   if(ready())$('#preview').click();
 };
 $('#remove').onclick=()=>{
   stop();invalidate();resetSong();
   if(custom){
     cue=null;custom.audio=null;custom.name='Choose audio';custom.start=0;
     $('#refNote').textContent='Muted for this edit. Saved sounds can be deleted under Preset sound.';
   }
   update();hint();
 };
 $('#settings').addEventListener('input',e=>{
   const el=e.target;
   if(el.closest('#spinEditor')||!el.matches('input[type=range], #quality'))return;
   if(el.id!=='quality'&&el.id!=='volume')$('#undoCut').hidden=true;
   invalidate();const m=el.id.match(/^(in|len|zoom|x|y)(\d+)$/);
   const c=m&&shots().find(item=>item.key===+m[2]);
   if(c){if(m[1]==='len')delete c.target;trim(c);if(m[1]==='len')fitCue();$('#undoAlign').hidden=true}
   update();hint();
   let t=cursor;
   if(m){
     const base=c.start, len=span(c);
     t=base+(m[1]==='len'?Math.max(0,len-.05):m[1]==='in'?0:len/2);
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
   if(audio){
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
   const video=stream(), track=audio?stream():null;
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
     for(let f=0;f<frames;f++){
       check();if(fault)throw fault;
       const t=f/fps;
       if(t<end()){
         if((look<4||look===5||look===6)&&Math.abs(t-cut())<=Math.min(val('pace')/2,main(0).len*.88,main(1).len*.88))await Promise.all([seek(0,t),seek(1,t)]);
         else await seek(t<cut()?0:1,t);
       }
       if(paint(t)===false){
         // Offline renders need the requested shot, never a stale frame.
         await seek(Number(t>=cut()),t);check();
         if(paint(t)===false)throw Error('Clip frame unavailable.');
       }
       tick(t);
       const img=new VideoFrame(canvas,{timestamp:Math.round(f*1e6/fps),duration:Math.round(1e6/fps)});
       try{ve.encode(img,{keyFrame:f%60===0||f===Math.round(cut()*fps)})}finally{img.close()}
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
   const mime=['video/mp4;codecs=avc1.420028'+(audio?',mp4a.40.2':''),'video/mp4','video/webm;codecs=vp9'+(audio?',opus':''),'video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
   if(!mime)throw Error('No compatible video encoder. Try desktop Chrome or Edge.');
   const stream=canvas.captureStream(fps), dest=audio?context().createMediaStreamDestination():null;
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
     if(audio)await context().resume();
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
 logo.onload=()=>{logoOK=true;controls();paint(cursor);if(clips[0]&&clips[1])hint()};
 logo.onerror=()=>status('Could not load the FFL mark. Reload before exporting.');
 logo.src=data.logo;
 update();paint(0);
 return disposeEdit;
}
