export default function ownerPanel({parentElement,data:d,setTriggerValue}) {
  const root=parentElement.querySelector("#owner-panel");
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const act=e=>setTriggerValue("action",e);
  const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||"");
  const dt=iso=>new Date(iso+"T12:00:00Z");
  const iso=date=>date.toISOString().slice(0,10);
  const format=(day,options)=>dt(day).toLocaleDateString("en-US",{timeZone:"UTC",...options});
  const msg=()=>d.message?`<div role="status" class="message${d.ok===false?" error":""}">${esc(d.message)}</div>`:"";
  const opt=(value,label,selected)=>`<option value="${esc(value)}"${value===selected?" selected":""}>${esc(label)}</option>`;
  root.onclick=null;root.onchange=null;
  if(d.mode==="hours"){
    const options=d.options||[];
    const hours=d.hours.map(day=>({...day}));
    let busy=false;
    function drawHours(){
      root.innerHTML=msg()+hours.map((day,i)=>`<div class="hours-row">
        <label>${esc(day.label)} opens<select data-idx="${i}" data-field="start"${day.closed?" disabled":""}>${options.map(t=>opt(t,t,day.start)).join("")}</select></label>
        <label>${esc(day.label)} closes<select data-idx="${i}" data-field="end"${day.closed?" disabled":""}>${options.map(t=>opt(t,t,day.end)).join("")}</select></label>
        <label class="closed"><input type="checkbox" data-idx="${i}" data-field="closed"${day.closed?" checked":""}>Closed</label>
      </div>`).join("")+`<button type="button" class="primary hours-save" data-do="save-hours"${busy?" disabled":""}>${busy?"Saving…":"Save Availability"}</button>`;
    }
    drawHours();
    root.onchange=e=>{
      const el=e.target, idx=Number(el.dataset.idx),field=el.dataset.field;
      if(busy||!hours[idx])return;
      if(field==="closed"){hours[idx].closed=el.checked;drawHours();return;}
      if(["start","end"].includes(field)&&options.includes(el.value))hours[idx][field]=el.value;
    };
    root.onclick=e=>{
      const b=e.target.closest("button");
      if(!b||b.dataset.do!=="save-hours"||busy)return;
      busy=true;b.disabled=true;b.textContent="Saving…";
      act({type:"save",hours:hours.map(h=>({key:h.key,start:h.start,end:h.end,closed:h.closed}))});
    };
    return;
  }
  if(d.mode!=="calendar")return;
  const appointments=Array.isArray(d.appointments)?d.appointments:[];
  const byDate=new Map();
  for(const a of appointments){
    if(!byDate.has(a.date))byDate.set(a.date,[]);
    byDate.get(a.date).push(a);
  }
  const s=root._calendarState||{day:validDate(d.selected)?d.selected:d.today,open:null,editing:false,confirm:false,revision:-1};
  root._calendarState=s;
  if(s.revision!==d.revision){
    if(validDate(d.selected))s.day=d.selected;
    if(d.ok!==false){s.open=null;s.editing=false;s.confirm=false;}
    s.revision=d.revision;
  }
  let busy=false;
  const visible=()=>byDate.get(s.day)||[];
  const selected=()=>visible().find(a=>a.id===s.open);
  const timeSlots=a=>(d.available[String(a.length)]?.[s.newDate]||[]).filter(t=>
    !(byDate.get(s.newDate)||[]).some(other=>other.id!==a.id&&t<other.slot+other.length&&other.slot<t+a.length));
  function ensureSlot(a){
    const slots=timeSlots(a);
    if(!slots.includes(s.slot))s.slot=slots.includes(a.slot)?a.slot:slots[0]??null;
    return slots;
  }
  function editor(a){
    const times=ensureSlot(a);
    return `<div class="editor"><div class="form-grid">
      <label>New date<select data-field="date">${d.days.map(day=>opt(day,format(day,{weekday:"short",month:"short",day:"numeric"}),s.newDate)).join("")}</select></label>
      <label>New time<select data-field="time"${times.length?"":" disabled"}>${times.length?times.map(t=>opt(String(t),d.times[t],String(s.slot))).join(""):'<option>No openings</option>'}</select></label></div>
      ${times.length?"":'<p class="muted">This day is fully booked or closed. Choose another date.</p>'}
      <div class="actions"><button data-do="save" class="primary"${times.length?"":" disabled"}>Save New Time</button><button data-do="nevermind">Nevermind</button></div></div>`;
  }
  function card(a){
    const expanded=s.open===a.id;
    const editable=a.date>=d.today;
    return `<div class="appt"><button class="appt-label" data-open="${a.id}" aria-expanded="${expanded}">
      <span>${esc(a.time)} — ${esc(a.name)} (${esc(a.service)})</span><span class="chevron">${expanded?"−":"+"}</span></button>
      ${expanded?`<div class="details"><p>${esc(a.price)}${a.contact?" · "+esc(a.contact):""}</p>${a.notes?`<p>${esc(a.notes)}</p>`:""}
      ${editable?`<div class="actions"><button data-do="edit">Change Time</button><button class="danger" data-do="cancel">Cancel</button></div>
        ${s.confirm?`<div class="editor"><p>Cancel ${esc(a.name)}'s appointment?</p><div class="actions"><button class="danger" data-do="confirm">Confirm cancellation</button><button data-do="keep">Keep appointment</button></div></div>`:""}
        ${s.editing?editor(a):""}`:""}</div>`:""}</div>`;
  }
  function draw(){
    const month=s.day.slice(0,7), first=dt(month+"-01"), weeks=[];
    const y=first.getUTCFullYear(),m=first.getUTCMonth();
    const count=new Date(Date.UTC(y,m+1,0)).getUTCDate();
    for(let i=0;i<first.getUTCDay();i++)weeks.push("<span></span>");
    for(let day=1;day<=count;day++){
      const value=iso(new Date(Date.UTC(y,m,day,12)));
      const n=byDate.get(value)?.length||0;
      weeks.push(`<button class="day${value===d.today?" today":""}" data-day="${value}" aria-pressed="${value===s.day}" aria-label="${esc(format(value,{weekday:"long",month:"long",day:"numeric",year:"numeric"}))}, ${n} booked">${day}${n?`<small>${n} booked</small>`:""}</button>`);
    }
    root.innerHTML=`<div class="nav"><button data-month="-1" aria-label="Previous month">‹</button><span class="month-label">${esc(format(month+"-01",{month:"long",year:"numeric"}))}</span><button data-month="1" aria-label="Next month">›</button></div>
      <div class="calendar">${["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(v=>`<span class="dow">${v}</span>`).join("")}${weeks.join("")}</div>
      <div class="heading"><h3>Daily schedule · ${esc(format(s.day,{weekday:"short",month:"short",day:"numeric"}))}</h3><button class="refresh" data-do="refresh">Refresh</button></div>
      ${msg()}${visible().length?visible().map(card).join(""):'<p class="muted">No appointments booked for this day.</p>'}`;
    root.removeAttribute("aria-busy");
  }
  function chooseDay(day){s.day=day;s.open=null;s.editing=false;s.confirm=false;draw();}
  function send(action,label){
    if(busy)return;
    busy=true;
    root.setAttribute("aria-busy","true");
    root.querySelectorAll("button,select").forEach(el=>el.disabled=true);
    const status=root.querySelector(".message");
    if(status){status.textContent=label;status.classList.remove("error");}
    else root.querySelector(".heading").insertAdjacentHTML("afterend",`<div class="message" role="status">${esc(label)}</div>`);
    act({...action,selected:s.day});
  }
  draw();
  root.onchange=e=>{
    if(busy)return;
    const a=selected(),field=e.target.dataset.field;
    if(!a||!s.editing)return;
    if(field==="date"&&d.days.includes(e.target.value)){
      s.newDate=e.target.value;s.slot=null;draw();root.querySelector("select[data-field=date]")?.focus({preventScroll:true});
    }else if(field==="time"){const slot=Number(e.target.value);if(timeSlots(a).includes(slot))s.slot=slot;}
  };
  root.onclick=e=>{
    const b=e.target.closest("button");
    if(!b||b.disabled||busy)return;
    const a=selected(),t=b.dataset;
    if(t.day){chooseDay(t.day);root.querySelector(`[data-day="${t.day}"]`)?.focus({preventScroll:true});return;}
    if(t.month){
      const next=dt(s.day.slice(0,7)+"-01");next.setUTCMonth(next.getUTCMonth()+Number(t.month));
      if(next.getUTCFullYear()<1900||next.getUTCFullYear()>9999)return;
      const day=iso(next);
      chooseDay(day.slice(0,7)===d.today.slice(0,7)?d.today:day);
      root.querySelector(`[data-month="${t.month}"]`)?.focus({preventScroll:true});return;
    }
    if(t.open!==undefined){const id=Number(t.open);s.open=s.open===id?null:id;s.editing=false;s.confirm=false;draw();root.querySelector(`[data-open="${id}"]`)?.focus({preventScroll:true});return;}
    if(t.do==="refresh")return send({type:"refresh"},"Refreshing…");
    if(!a||a.date<d.today)return;
    switch(t.do){
      case "edit":
        s.editing=!s.editing;s.confirm=false;s.newDate=d.days.includes(a.date)?a.date:d.days[0];s.slot=a.slot;draw();return;
      case "cancel":s.confirm=true;s.editing=false;draw();return;
      case "keep":case "nevermind":s.confirm=false;s.editing=false;draw();return;
      case "confirm":if(s.confirm)return send({type:"cancel",id:a.id,old_date:a.date,old_time:a.time},"Cancelling…");return;
      case "save":
        if(s.editing&&timeSlots(a).includes(s.slot))return send({type:"move",id:a.id,old_date:a.date,old_time:a.time,date:s.newDate,slot:s.slot},"Saving new time…");return;
    }
  };
}
