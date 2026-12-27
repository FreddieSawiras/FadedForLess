import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const code = readFileSync(new URL("../owner_panel.js", import.meta.url), "utf8");
const {default: panel} = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
const sent=[];
const root={innerHTML:"",setAttribute(){},removeAttribute(){},querySelectorAll(){return[]},
  querySelector(sel){if(sel===".heading")return{insertAdjacentHTML(){}};return null;}};
const mount=data=>panel({parentElement:{querySelector(){return root}},data,setTriggerValue(k,event){sent.push(event);}});
const click=dataset=>root.onclick({target:{closest(){return{dataset,disabled:false};}}});
const select=(field,value)=>root.onchange({target:{dataset:{field},value}});
const d={mode:"calendar",today:"2026-12-27",selected:"2026-12-27",revision:0,
  appointments:[{id:1,date:"2026-12-28",time:"9:00 AM",slot:18,length:2,name:"Test <Customer>",service:"Full Haircut",price:"$15",notes:"test"},
    {id:2,date:"2026-12-29",time:"10:00 AM",slot:20,length:1,name:"Second",service:"Fade",price:"$10"}],
  days:["2026-12-27","2026-12-28","2026-12-29"],
  available:{"2":{"2026-12-28":[18,19,20],"2026-12-29":[18,19,20,21]},"1":{}},
  times:Array.from({length:48},(_,i)=>"Slot "+i)};
mount(d);
click({month:"1"});
click({month:"-1"});
click({day:"2026-12-28"});
assert.match(root.innerHTML,/Test &lt;Customer&gt;/);
click({open:"1"});
click({do:"edit"});
assert.match(root.innerHTML,/Save New Time/);
select("date","2026-12-29");
assert.match(root.innerHTML,/value="18"/);
assert.doesNotMatch(root.innerHTML,/value="19"|value="20"/);
select("time","21");
assert.equal(sent.length,0,"date navigation and editing must not ping the server");
click({do:"save"});
assert.equal(sent.length,1);
assert.equal(sent[0].slot,21);
assert.equal(sent[0].date,"2026-12-29");
assert.equal(sent[0].old_date,"2026-12-28");
mount({...d,revision:1});
click({day:"2026-12-29"});
click({open:"2"});
click({do:"cancel"});
click({do:"keep"});
assert.equal(sent.length,1,"cancel confirmation and keeping the visit are local");
click({do:"cancel"});
click({do:"confirm"});
assert.equal(sent.length,2);
assert.equal(sent[1].type,"cancel");
mount({mode:"hours",options:["9:00 AM","10:00 AM","5:00 PM"],
  hours:[{key:"mon",label:"Monday",start:"9:00 AM",end:"5:00 PM",closed:false}]});
assert.match(root.innerHTML,/<select/);
assert.doesNotMatch(root.innerHTML,/<input[^>]*type="text"/);
root.onchange({target:{dataset:{idx:"0",field:"start"},value:"10:00 AM"}});
assert.equal(sent.length,2,"changing availability fields must not rerun the app");
click({do:"save-hours"});
assert.equal(sent.length,3);
assert.equal(sent[2].hours[0].start,"10:00 AM");
console.log("Owner calendar and availability interaction checks passed.");
