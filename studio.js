export default function({parentElement, data:d, setTriggerValue}) {
 const root=parentElement.querySelector('#ffl');
 const $=q=>root.querySelector(q);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const icons={
   arrow:'M4 12h16m-7-7 7 7-7 7', up:'M5 19 19 5M6 5h13v13',
   prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',menu:'M3 8h18M3 16h18',
   close:'M5 5l14 14M19 5 5 19',user:'M4 21a8 8 0 0 1 16 0M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
   calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18',
   check:'M4 12l5 5L20 6',reload:'M20 9a8 8 0 1 0 0 6M20 3v6h-6',
   insta:'M8 3h8q5 0 5 5v8q0 5-5 5H8q-5 0-5-5V8q0-5 5-5M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 7h.2'
 };
 const icon=n=>`<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[n]}"/></svg>`;
 const shine='<svg class="shine" aria-hidden="true" viewBox="0 0 60 64"><path fill="currentColor" d="M30 0C28 25 25 30 0 32C25 34 28 39 30 64C32 39 35 34 60 32C35 30 32 25 30 0"/></svg>';
 const logo=`<span class="mark"><img alt="FFL" src="${esc(d.logo)}"></span>`;
 const names=['Fade or Trim','Full Haircut'], desc=['Blended fade or a trim','Fade, trim & cleanup'], costs=[1000,1500], duration=['30 min','60 min'];
 const money=c=>'$'+(c/100).toFixed(c%100?2:0);
 const dt=iso=>new Date(iso+'T12:00:00');
 const fmt=(day,options={weekday:'short',month:'short',day:'numeric'})=>dt(day).toLocaleDateString('en-US',options);
 const guest=!(d.customer||d.admin);
 const bookPage=d.admin?'Your Appointments':'Book Now';
 const bookLabel=d.admin?'Schedule':'Book now';
 const page=d.page;
 const insta=`<a href="${esc(d.instagram)}" target="_blank" rel="noopener">${icon('insta')} Instagram ${icon('up')}</a>`;
 const labels={'Pricing':'Pricing','Your Appointments':'Your appointments','Customer Punches':'Customer punches','Customers':'Customers','Log In':'Sign in','Style':'Style advisor','Book Now':'Book now'};
 const link=p=>`<button data-page="${p}" ${p===page?'aria-current="page"':''}>${labels[p]||p}</button>`;
 const nav=d.pages.filter(p=>p!=='Book Now' && p!=='Log In' && p!==bookPage);
 const book=`<button class="pill" data-page="${bookPage}">${bookLabel} ${icon('up')}</button>`;
 const brand=`<button data-page="Home" aria-label="FadedForLess home">${logo}</button>`;
 const profile=guest?'':`<button class="who" data-page="Settings">${icon('user')} Hi, ${esc(d.firstName||'there')}</button>`;
 const shortcuts=guest?'':`<div class="wrap shortcuts" aria-label="Account">${profile}${d.pages.filter(p=>!['Home','Pricing','Book Now'].includes(p)).map(link).join('')}${d.customer?link('Book Now'):''}<button data-do="logout">Sign out</button></div>`;
 const head=`<header><div class="wrap bar">${brand}
   <nav>${nav.map(link).join('')}${guest?'<button data-jump="work">Gallery</button><button data-jump="about">About</button>':''}</nav>
   <div class="end">${guest?`<button class="signin" aria-label="Sign in" data-page="Log In">${icon('user')} Sign in</button>`:'<button class="signout" data-do="logout">Sign out</button>'}
   ${page!==bookPage?book:`<button class="outline" data-page="Home">${icon('prev')} Home</button>`}
   <button class="burger" aria-expanded="false" aria-label="Menu" data-do="menu">${icon('menu')}</button></div></div>
   <div class="drawer wrap" hidden>${profile}${nav.map(link).join('')}${link(bookPage)}<button data-jump="work">Gallery</button><button data-jump="about">About</button>${guest?link('Log In'):'<button data-do="logout">Sign out</button>'}${insta}</div></header>${shortcuts}${page!==bookPage?`<button class="floating pill" hidden data-page="${bookPage}">${icon("calendar")} ${d.admin?"Schedule":"Book a cut"}</button>`:""}`;
 const footer=`<footer class="wrap">${brand}<span>FadedForLess</span>${insta}</footer>`;
 const cuts=()=>names.map((name,i)=>`<button class="cut" data-cut="${i}">
 <img src="${esc(d.styles[i?5:1].img)}" alt=""><span class="copy"><strong>${name}</strong><small>${duration[i]} · ${desc[i]}</small>${i?'<small class="popular">Most popular</small>':''}</span>
 <b>${money(costs[i])}</b><span class="round">${icon('up')}</span></button>`).join('');
 const services=`<section class="wrap services"><div class="title"><h2>Services</h2><span>Pay at your appointment</span></div><div class="cuts">${d.styles?cuts():''}</div></section>`;
 const home=()=>`<section class="hero"><img class="hero-photo" fetchpriority="high" src="${esc(d.photo)}" alt="A close-up of a clipper blending a fade">
 <div class="wrap front"><div class="eyebrow">${shine} Barbering by Freddie</div>
 <h1>FADED<br>FOR LESS</h1>
 <p>Clean fades. Sharp trims. Cuts from $10.</p>
 <div class="actions"><button class="pill" data-page="${bookPage}">${d.admin?'View schedule':'Book a cut'} ${icon('arrow')}</button><button class="outline" data-page="Pricing">View pricing</button></div></div></section>
 ${services}
 <section class="wrap work"><div class="title"><h2>Cut gallery</h2><div class="controls"><button class="round" data-scroll="-1" aria-label="Previous cuts">${icon('prev')}</button><button class="round" data-scroll="1" aria-label="More cuts">${icon('next')}</button></div></div>
 <div class="strip">${d.styles.map((s,i)=>`<button data-photo="${i}"><img src="${esc(s.img)}" loading="lazy" alt="${esc(s.name)}"><small class="gallery-tag">${esc(s.tag)}</small><span>${esc(s.name)} ${icon('up')}</span></button>`).join('')}</div></section>
 <section class="wrap about"><img alt="Freddie" loading="lazy" src="${esc(d.owner)}"><div><div class="eyebrow">${shine} Behind the chair</div>
 <h2>Meet Freddie</h2><p>I’m 17 and I’ve spent four years behind the chair. I believe a clean haircut should be affordable. Bring a photo or tell me what you’d like to change and we’ll figure out the details together.</p><div class="qualities"><span>Four years of experience</span><span>Fair prices</span><span>Sharp lines</span><span>Unhurried appointments</span></div><a href="${esc(d.instagram)}" target="_blank" rel="noopener">${icon('insta')} Follow @fadedforless ${icon('up')}</a></div></section>
 <dialog aria-label="Haircut preview"><button class="round" data-do="close" aria-label="Close photo">${icon('close')}</button><img alt=""><h3></h3></dialog>`;
 const pricing=()=>`<main class="wrap pricing"><div class="eyebrow">${shine} Services & pricing</div><h2>Choose your cut</h2><p>Pick a service to see open times. Pay when you come in.</p><div class="cuts">${cuts()}</div>
 <section><h3>What’s included?</h3><div class="seg">${['Fade','Trim','Full haircut'].map((s,i)=>`<button data-compare="${i}">${s}</button>`).join('')}</div><div id="compare"></div></section></main>`;
 const calendarLink=(v,cls='')=>v.calendar?`<a class="${cls}" download="fadedforless-${esc(v.date)}-${v.id}.ics" href="data:text/calendar;base64,${esc(v.calendar)}">${icon('calendar')} Add to calendar</a>`:'';
 const visitDate=v=>fmt(v.date,{month:'short',day:'numeric',year:'numeric'})+' · '+esc(v.time)+' ET';
 const charge=v=>v.reward?'Free haircut':money(v.total);
 const visitRow=(v,manage=false)=>`<article><div class="split"><strong>${esc(v.name||names[v.service])}</strong><b>${charge(v)}</b></div>
    <small>${visitDate(v)} · ${esc(v.status)}</small>
    ${v.notes?`<p>${esc(v.notes)}</p>`:''}
    <div class="split">${calendarLink(v)}${manage||v.status==='Confirmed'?`<button class="outline" data-manage="${v.id}">Manage</button>`:''}</div></article>`;
 const history=()=>`<section class="history">
    ${d.other?.length?`<h3>Other appointments</h3>${d.other.map(v=>visitRow(v,true)).join('')}`:''}
    ${d.history?.length?`<details><summary>Past &amp; cancelled (${d.history.length})</summary>${d.history.map(v=>visitRow(v)).join('')}</details>`:d.customer&&!d.pending?'<p>No visits yet. Your appointments will appear here.</p>':''}
    </section>`;
 const a=d.pending;
 const justBooked=d.message==='Appointment booked.';
 const pending=()=>`<main class="wrap narrow">
 ${justBooked?`<div class="celebrate" role="status"><span class="seal" aria-hidden="true"><svg viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="40" cy="40" r="33" pathLength="100" stroke-width="3" transform="rotate(-90 40 40)"/><path d="M24 41l11 11 22-25" pathLength="100" stroke-width="6"/></svg>${shine}${shine}</span><div><strong>Appointment booked!</strong><small>${names[a.service]} · ${visitDate(a)}</small></div></div>`:''}
 ${justBooked?'':`<div class="eyebrow">${shine} ${a.checked?'Appointment history':a.date<d.today?'Awaiting check-off':'Upcoming'} · Confirmed</div><h2>${a.checked?'Visit details':'You’re booked'}</h2>`}
 <section class="ticket"><h3>${fmt(a.date,{weekday:'long',month:'short',day:'numeric'})}</h3><p>${esc(a.time)} ET · ${duration[a.service]}</p><div class="split"><strong>${esc(a.name||names[a.service])}</strong><b>${charge(a)}</b></div>
 ${a.credit?`<p>${money(a.credit)} referral credit applied</p>`:''}
 ${a.notes?`<p class="visit-note">${esc(a.notes)}</p>`:''}
 ${calendarLink(a,'pill')}
 <div class="split"><button data-do="move">Change time</button><button data-do="ask">Cancel appointment</button></div>
 <div id="ask" hidden><p>Cancel this appointment and release your time?</p><div class="split"><button class="outline" data-do="keep">Keep it</button><button class="pill" data-do="cancel">Yes, cancel</button></div></div></section>
 ${a.checked?'<button class="outline" data-do="visits">Back to appointments</button>':'<p>You can book again once Freddie checks off your visit.</p>'}${history()}</main>`;
 const store=(key,value)=>{try{if(value===undefined)return JSON.parse(sessionStorage.getItem('ffl:'+key));if(value===null)sessionStorage.removeItem('ffl:'+key);else sessionStorage.setItem('ffl:'+key,JSON.stringify(value))}catch{}};
 let choice=store('choice')||{};
 if(Date.now()-choice.saved>1800000 || d.admin || a && !d.moving){store('choice',null); choice={}}
 let service=d.moving?a.service:choice.service===1?1:0;
 let day=choice.date, slot=choice.slot, offset=0, apply=choice.apply!==false, busy=false;
 if(d.moving && choice.id!==a.id){day=a.date;slot=null}
 const openings=()=>Object.keys(d.slots[service]).sort();
 const times=()=>d.slots[service][day]||[];
 function selectDay(next){
    const keys=openings();
    day=keys.includes(next)?next:keys[0];
    if(day!==next || !times().includes(slot))slot=null;
    offset=Math.max(0,Math.floor(keys.indexOf(day)/5)*5);
 }
 const total=()=>d.moving?a.total:d.free?0:Math.max(0,costs[service]-(apply?d.credit:0));
 const save=()=>store('choice',{service,date:day,slot,apply,saved:Date.now(),id:a?.id});
 function picker(){
    selectDay(day);
    return `<main class="wrap booking"><div class="title"><h2>${d.moving?'Change time':'Book a cut'}</h2><button data-do="refresh" aria-label="Refresh availability">${icon('reload')} Refresh</button></div>
    <div class="layout"><div>
    ${d.moving?`<p>${names[service]} · Currently ${fmt(a.date)}, ${esc(a.time)} ET</p><button class="outline" data-do="back">Keep current time</button>`:`<div class="services-pick">${names.map((s,i)=>`<button data-service="${i}"><strong>${s}</strong><small>${duration[i]} · ${d.free?'Free':money(costs[i])}</small>${icon('check')}</button>`).join('')}</div>`}
    <div id="quick"></div>
    <div class="title dates-title"><h3>Available days</h3><label>${icon('calendar')} Calendar<input type="date" aria-label="Jump to date" min="${d.today}"></label></div>
    <div id="dates"></div><div id="times"></div>
    </div><aside><h3>${d.moving?'New time':'Your cut'}</h3><div id="summary" aria-live="polite"></div>
    ${d.free?'<p>Your free haircut is applied.</p>':d.credit?`<label class="credit"><input type="checkbox" ${apply?'checked':''}> Use referral credit (${money(d.credit)} available)</label>`:''}
    ${d.customer&&!d.moving?'<details><summary>Add a note</summary><textarea placeholder="What should Freddie know?" aria-label="Appointment note" maxlength="1000"></textarea></details>':''}
    <div id="submit"></div>
    ${guest?'<p>Sign in or create an account to confirm. Your selection carries over.</p>':'<p>All times Eastern · Pay in person</p>'}
    </aside></div>${history()}</main>`
 }

 function summary(){
    const ready=times().includes(slot);
    $('#summary').innerHTML=`<div class="split"><strong>${names[service]}</strong><span>${duration[service]}</span></div>
      <p>${day?fmt(day):'No openings'}${ready?' · '+d.times[slot]+' ET':''}</p>
      ${!d.moving&&apply&&d.credit&&!d.free?`<div class="split"><span>Credit applied</span><span>−${money(Math.min(d.credit,costs[service]))}</span></div>`:''}
      <div class="split total"><strong>Total</strong><b>${money(total())}</b></div>`;
    $('#submit').innerHTML=`<button class="pill" data-do="submit" ${ready?'':'disabled'}>${!ready?'Select a time':guest?'Sign in to book':d.moving?'Save new time':'Confirm appointment'} ${icon('arrow')}</button>`;
 }
 function quickPicks(keys){
    const picks=[];
    const last=d.customer&&!d.moving&&d.history?.find(v=>v.checked&&v.status==='Confirmed'&&v.date<=d.today);
    const usual=last?d.times.indexOf(last.time):-1;
    const weekday=last?dt(last.date).getDay():-1;
    function find(label,match){
      for(const date of keys){
        const dow=dt(date).getDay();
        const index=d.slots[service][date].find(i=>
          !(d.moving&&date===a.date&&d.times[i]===a.time)&&
          !picks.some(p=>p.date===date&&p.index===i)&&match(dow,i));
        if(index!==undefined){picks.push({label,date,index});return}
      }
    }
    find('Soonest',()=>true);
    if(usual>=0)find('Like last time',(dow,i)=>dow===weekday&&i===usual);
    find('After school',(dow,i)=>dow>0&&dow<6&&i>=30&&i<36);
    find('Weekend',dow=>dow===6||dow===0);
    if(picks.length<3)find('Evening',(_,i)=>i>=36);
    if(!picks.length)return '';
    return `<div class="quick-label">${shine} Quick picks <span>Eastern time</span></div>
      <div class="quick-grid">${picks.map(p=>`<button data-pick="${p.date}" data-index="${p.index}" aria-pressed="${p.date===day&&p.index===slot}">
        <span>${p.label}</span><strong>${esc(d.times[p.index])}</strong><small>${fmt(p.date)}</small></button>`).join('')}</div>`;
 }
 function syncPicks(){
    root.querySelectorAll('[data-pick]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.pick===day&&+b.dataset.index===slot));
 }
 function draw(){
    const keys=openings();
    root.querySelectorAll('[data-service]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.service===service));
    $('#quick').innerHTML=quickPicks(keys);
    const batch=keys.slice(offset,offset+5);
    $('#dates').innerHTML=keys.length?`<div class="days"><button aria-label="Earlier days" data-days="-5" ${!offset?'disabled':''}>${icon('prev')}</button>${batch.map(k=>`<button aria-pressed="${day===k}" data-date="${k}" aria-label="${fmt(k)}"><small>${fmt(k,{weekday:'short'})}</small><b>${dt(k).getDate()}</b><small>${fmt(k,{month:'short'})}</small></button>`).join('')}<button data-days="5" aria-label="Later days" ${keys.length<=offset+5?'disabled':''}>${icon('next')}</button></div>`:'<p>No openings for this cut in the next 60 days. Check back later.</p>';
    $('#times').innerHTML=day?`<div class="title"><h3>${fmt(day)}</h3><span>Eastern time</span></div><div class="slots">${times().map(t=>`<button data-slot="${t}" aria-pressed="${slot===t}">${d.times[t]}</button>`).join('')}</div>`:'';
    summary()
 }
 function compare(i){
    root.querySelectorAll('[data-compare]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.compare===i));
    $('#compare').innerHTML=`<p>${duration[i===2?1:0]+' · '+['A clean, blended fade on the back and sides. Trim sold separately.','A tidy trim to keep your length and shape. Fade sold separately.','A fade, trim, cleanup and finished styling.'][i]}</p><button class="pill" data-cut="${i===2?1:0}">${bookLabel} · ${money(costs[i===2?1:0])} ${icon('arrow')}</button>`
 }
 const notice=msg=>{const el=$('.notice');el.textContent=msg||'';el.hidden=!msg};
 const scrollTop=()=>{const main=document.querySelector('[data-testid="stMain"]');if(main)main.scrollTop=0;window.scrollTo(0,0)};
 const send=o=>{
    if(busy)return;
    busy=true;root.setAttribute('aria-busy','true');
    $('.progress').hidden=false;
    if(o.type==='logout')store('choice',null);
    if(o.type==='book' || o.type==='save')$('#submit button').textContent='Saving…';
    setTriggerValue('action',o);
 };
 const go=p=>send({type:'navigate',page:p});
 const menu=open=>{$('.drawer').hidden=!open;$('.burger').setAttribute('aria-expanded',open);$('.burger').innerHTML=icon(open?'close':'menu')};
 const jump=key=>{menu(false);if(page!=='Home'){store('jump',key);go('Home')}else $('.'+key)?.scrollIntoView({block:'start'})};
 const isPicking=page==='Book Now'&&(!a||d.moving);
 const note=isPicking&&d.customer&&!d.moving?$('textarea')?.value:'';
 const content=page==='Home'?home():page==='Pricing'?pricing():page==='Book Now'?(isPicking?picker():pending()):'';
 const first=!store('opened');
 store('opened',true);
 root.removeAttribute('aria-busy');
 root.innerHTML=`<div class="progress" hidden></div>${first&&!justBooked?`<div class="splash">${logo}</div>`:''}${head}<div class="notice wrap" role="status" hidden></div>${content}${content?footer:''}`;
 root._bookingPin?.disconnect();
 if(page!==bookPage && typeof IntersectionObserver!=='undefined'){
    const pin=$('.floating');
    root._bookingPin=new IntersectionObserver(([entry])=>{pin.hidden=entry.isIntersecting});
    root._bookingPin.observe($('header'));
 }
 notice(justBooked&&a?null:d.message);
 if(isPicking){
    if(note&&$('textarea')){$('textarea').value=note;$('textarea').closest('details').open=true}
    draw();
    if(choice.date&&choice.slot!=null&&slot==null&&!d.message&&!d.moving)notice('That time is no longer available. Choose another opening.');
    const input=$('input[type=date]');
    const max=dt(d.today); max.setDate(max.getDate()+60);
    input.max=[max.getFullYear(),String(max.getMonth()+1).padStart(2,'0'),String(max.getDate()).padStart(2,'0')].join('-');
    input.onchange=()=>{
      if(!input.value)return;
      const next=openings().find(k=>k>=input.value);
      if(!next){notice('No open days from this date. Try an earlier one.');return}
      slot=null;selectDay(next);save();draw();
      notice(input.value===next?'':'No openings that day. Showing the next available date.');
    };
    input.onclick=()=>{try{input.showPicker()}catch{}};
    if($('.credit input'))$('.credit input').onchange=e=>{apply=e.target.checked;save();summary()};
 }
 if(page==='Pricing')compare(0);
 if(root.dataset.page!==page || d.message || d.moving || a)scrollTop();
 root.dataset.page=page;
 const dest=store('jump');
 if(page==='Home'&&['work','about','services'].includes(dest)){store('jump',null);requestAnimationFrame(()=>jump(dest))}
 root.onkeydown=e=>{if(e.key==='Escape')menu(false)};
 root.onclick=e=>{
    const b=e.target.closest('button');
    if(!b||b.disabled||busy)return;
    const t=b.dataset;
    if(t.page)return go(t.page);
    if(t.manage)return send({type:'manage',id:Number(t.manage)});
    if(t.jump)return jump(t.jump);
    if(t.cut!==undefined){store('choice',{service:+t.cut,saved:Date.now()});return go(bookPage)}
    if(t.compare!==undefined)return compare(+t.compare);
    if(t.photo!==undefined){const style=d.styles[+t.photo];$('dialog img').src=style.img;$('dialog img').alt=style.name;$('dialog h3').textContent=style.name;return $('dialog').showModal()}
    if(t.scroll)return $('.strip').scrollBy({left:+t.scroll*($('.strip button').clientWidth+16),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    if(t.service!==undefined||t.date||t.days){
      if(t.days){slot=null;selectDay(openings()[offset+Number(t.days)])}
      else{if(t.service!==undefined)service=+t.service;slot=null;selectDay(t.date||day)}
      notice('');save();draw();
      if(t.date||t.days)$(t.date?'[data-date][aria-pressed=true]':'[data-days="'+t.days+'"]:not(:disabled)')?.focus({preventScroll:true});
      return
    }
    if(t.pick){
      const index=Number(t.index);
      if(!d.slots[service][t.pick]?.includes(index))return;
      slot=index;selectDay(t.pick);save();notice('');draw();
      $('#submit button').focus({preventScroll:true});
      $('aside').scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      return
    }
    if(t.slot!==undefined){

      slot=+t.slot;save();syncPicks();
      root.querySelectorAll('[data-slot]').forEach(el=>el.setAttribute('aria-pressed',el===b));
      summary();
      if(matchMedia('(max-width:760px)').matches)$('aside').scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      return
    }
    switch(t.do){
      case 'menu':return menu($('.drawer').hidden);
      case 'close':return $('dialog').close();
      case 'ask':$('#ask').hidden=false;return $('[data-do=keep]').focus();
      case 'keep':$('#ask').hidden=true;return $('[data-do=ask]').focus();
      case 'submit':
        if(!times().includes(slot))return;
        save();
        if(guest)return go('Log In');
        return send({type:d.moving?'save':'book',id:a?.id??null,date:day,slot,service,credit:apply,total:total(),notes:$('textarea')?.value||''});
      case 'cancel':case 'move':case 'back':case 'visits':case 'logout':case 'refresh':
        return send({type:t.do,id:a?.id??null});
    }
 };
}
