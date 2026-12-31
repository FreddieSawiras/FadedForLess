"""Offline integration tests of the generated customer app with disposable SQLite data."""
import ast,sys,sqlite3,os,types,json,symtable,builtins
from pathlib import Path
sys.path.insert(0,str(Path.cwd()))
import schedule as shop
from datetime import datetime,timedelta
class State(dict):
    __getattr__=dict.__getitem__
    __setattr__=dict.__setitem__
def cache(f=None,**opts):
    if f is None:return cache
    f.clear=lambda:None
    return f
db=sqlite3.connect(':memory:')
class Fake:
    def __call__(self,*a,**k):return self
    def __getattr__(self,n):return self
    def __enter__(self):return self
    def __exit__(self,*a):pass
    def __bool__(self):return False
    def __iter__(self):return iter(())
    def columns(self,spec,**k):return [Fake() for _ in range(spec if type(spec)==int else len(spec))]
    def tabs(self,x):return self.columns(x)
    def date_input(self,*x,**k):return k.get('value',shop.today())
    def selectbox(self,title,options,**k):return options[k.get('index',0)]
    def radio(self,title,options,**k):return options[0]
st=Fake()
st.components=Fake()
st.session_state=State(user=None)
st.cache_data=st.cache_resource=cache
st.query_params={}
st.secrets={}
sys.modules.update({'streamlit':st,'streamlit.components':st.components,'streamlit.components.v1':Fake(),'libsql':Fake(),'device_login':Fake(),'password_recovery':Fake(),'starlette.responses':Fake(),'starlette.routing':Fake()})
os.environ.update(BARBER_ADMIN_PASSWORD='test',RENDER_EXTERNAL_URL='https://example.invalid')
src=Path('customer_app.py').read_text(encoding='utf8')
scope=symtable.symtable(src,'app','exec')
def check(tbl):
    for item in tbl.get_symbols():
        if item.is_global() and item.is_referenced() and item.get_name() not in scope.get_identifiers() and not hasattr(builtins,item.get_name()) and item.get_name()!='__file__': raise AssertionError(item.get_name())
    for c in tbl.get_children():check(c)
check(scope)
ns={'__file__':str(Path('customer_app.py').resolve())}
exec(src,ns)
assert ns['screen']['page']=='Home'
ns['_get_conn']=lambda:db
ns['init_db']()
ns['get_conn']=lambda:db
events=[]
ns["send_email"]=lambda *a,**kw: events.append(a)
for i in (1,2):
    assert ns['create_user']('Client'+str(i),'test'+str(i)+'@example.org','1234567890','test12345')[0]
customer=ns['verify_login']('test1@example.org','test12345');customer['is_admin']=False
owner=dict(id=None,is_admin=True,name='Owner',email='test@example.org')
assert customer['id']==1
ns['current_page']='Book Now'
action=ns['handle_action']
today=shop.today()
date=(today+timedelta(days=1)).isoformat()
event=dict(type='book',date=date,slot=24,service=1,credit=True,total=1500)
assert action(event) is None and not ns['get_pending_appointment'](1)
st.session_state.user=customer;ns['IS_CUSTOMER']=True
assert not ns['booking_data']()['pending']
assert action({**event,'total':0}).startswith('Your rewards')
assert action(event)=='Appointment booked.'
p=ns['booking_data']()['pending']
assert p['time']=='12:00 PM' and p['total']==1500 and p['calendar']
data=shop.board(db)
assert all(t not in data['slots'][0][date] for t in (24,25))
assert all(t not in data['slots'][1][date] for t in (23,24,25))
assert 26 in data['slots'][0][date]
assert 41 not in data['slots'][1][date]
assert action({**event,'slot':28}).startswith('You already')
st.session_state.user={'id':2}
assert action({**event,'slot':25}).startswith('This time')
assert action(dict(type='cancel',id=p['id'])).startswith('This appointment')
st.session_state.user=customer
action(dict(type='move',id=p['id']))
assert ns['booking_data']()['moving']
assert action({**event,'type':'save','slot':27,'id':p['id']})=='Appointment updated.'
assert ns['booking_data']()['pending']['time']=='1:30 PM'
assert action(dict(type='cancel',id=p['id']))=='Appointment cancelled.'
assert not ns['booking_data']()['pending']
db.execute('update users set credit_cents=1000 where id=1')
assert action({**event,'total':500})=='Appointment booked.'
assert ns['booking_data']()['pending']['total']==500
db.execute('update users set loyalty_free_earned=1 where id=2')
st.session_state.user={'id':2}
assert action({**event,'slot':26,'total':0})=='Appointment booked.'
assert ns['booking_data']()['pending']['total']==0
assert not ns['admin_reschedule_appointment'](p['id'],today,'1:00 AM')[0]
ns['set_setting']('avail_'+shop.WEEK[(today+timedelta(days=1)).weekday()]+'_closed','1')
assert date not in shop.board(db)['slots'][0]
for month,expected in [('01','1700'),('07','1600')]:
    assert ('T'+expected+'00Z') in ns['build_ics_bytes']('Full','2027-'+month+'-03','12:00 PM','$15').decode()
print('Guest, account, schedule, conflicts, hours, pending, rewards, credit, change, cancellation, calendar passed')
# In-memory data, including real email formatting with an intercepted transport.
assert len(events)==14, [e[1] for e in events]
assert sum(e[1].startswith("New booking") for e in events)==3
assert sum(e[1].startswith("Appointment rescheduled - Client") for e in events)==1
assert sum(e[1].startswith("Appointment cancelled - Client") for e in events)==1
assert all("/ffl-assets/logo.png" in e[2] for e in events)
assert not ns["verify_login"]("test1@example.org","invalid")
assert not ns["create_user"]("Duplicate","TEST1@example.org","5550100","password")[0]
assert ns["update_profile"](1,"profile@example.invalid","5550199","data:image/png;base64,dGVzdA==")[0]
assert ns["verify_login"]("profile@example.invalid","test12345")["phone"]=="5550199"
assert not ns["update_profile"](1,"test2@example.org","5550199")[0]
assert ns["get_day_hours"](shop.WEEK[(today+timedelta(days=1)).weekday()])[2]
ns["set_setting"]("avail_"+shop.WEEK[(today+timedelta(days=1)).weekday()]+"_closed","0")
pending1=ns["get_pending_appointment"](1)[0]
pending2=ns["get_pending_appointment"](2)[0]
assert not ns["cancel_appointment"](pending1,2)
assert ns["admin_reschedule_appointment"](pending1,today+timedelta(days=1),"3:00 PM")[0]
assert not ns["admin_reschedule_appointment"](pending2,today+timedelta(days=1),"3:30 PM")[0]
assert ns["admin_cancel_appointment"](pending1)
assert not ns["admin_cancel_appointment"](pending1)
assert ns["get_credit_cents"](1)==1000
assert ns["cancel_appointment"](pending2,2)
assert ns["get_loyalty_state"](2)[1]==1
assert not ns["get_unchecked_appointments"]()
assert ns["create_user"]("Friend","friend@example.invalid","5550111","test12345",ns["get_referral_code"](1))[0]
assert ns["get_credit_cents"](3)==0
st.session_state.user={"id":3}
for i in range(3):
    assert action(dict(type="book",date=date,slot=20+i,service=0,total=1000,credit=False,notes="Skin fade"))=="Appointment booked."
    ident=ns["get_pending_appointment"](3)[0]
    assert ns["mark_loyalty_checked"](ident,1)==(False,False)
    assert ns["mark_loyalty_checked"](ident,3)==(i==2,i==0)
    assert ns["mark_loyalty_checked"](ident,3)==(False,False)
assert ns["get_credit_cents"](1)==2000 and ns["get_credit_cents"](3)==1000
assert ns["get_loyalty_state"](3)==(0,1)
assert action(dict(type="book",date=date,slot=30,service=1,total=0,credit=True))=="Appointment booked."
assert ns["get_credit_cents"](3)==1000 and ns["get_loyalty_state"](3)==(0,0)
free=ns["get_pending_appointment"](3)[0]
assert ns["booking_data"]()["pending"]["reward"]
assert ns["get_cut_revenue_stats"]()["all"]["revenue_cents"]==3000
ns["mark_loyalty_checked"](free,3)
assert ns["get_cut_revenue_stats"]()["all"]["free"]==1
assert ns["get_cut_revenue_stats"]()["all"]["revenue_cents"]==3000
assert len(ns["booking_data"]()["history"])==4
assert all(v["calendar"] for v in ns["booking_data"]()["history"])
assert action(dict(type="book",date=date,slot=32,service=0,total=1000))=="Appointment booked."
dismiss=ns["get_pending_appointment"](3)[0]
before=ns["get_loyalty_state"](3)
ns["dismiss_loyalty_appt"](dismiss)
assert ns["get_loyalty_state"](3)==before and ns["get_pending_appointment"](3) is None
assert not ns["get_unchecked_appointments"]()
print("Profile, owner changes, refund, one-time referral credits, loyalty, dismissal, revenue and notifications passed")
ns["save_style_note"](3,"Low taper")
assert ns["get_style_notes"](3)[0][0]=="Low taper"
payloads=[]
ns["_call_gemini"]=lambda contents: (True,payloads.append(contents) or "sample")
assert ns["analyze_style_photo"](b"photo")== (True,"sample")
assert ns["analyze_style_photos_owner"]([(b"photo","image/jpeg")]*3)==(True,"sample")
assert ns["style_chat_reply"]([dict(role="model",text="sample"),dict(role="user",text="Length?")])==(True,"sample")
assert len(payloads)==3 and len(payloads[1][0]["parts"])>=4
for delta in (60,45,30):
    db.execute("insert into appointments(user_id,service,price,appt_date,appt_time,status,created_at) values(1,'Trim','$10',?,'9:00 AM','Confirmed','test')",((today-timedelta(days=delta)).isoformat(),))
db.commit()
from ffl_performance import customer_snapshot
snap=customer_snapshot(db)
assert ns["get_customer_frequency"](1,snap)[0]==15
n=len(events)
ns["check_customer_frequencies"](snap)
ns["check_customer_frequencies"](snap)
assert len(events)==n+2
assert len(ns["booking_data"]()["history"])==5
aps=ns['get_all_appointments']()
cal=ns['build_ics_bytes_multi']([(a[1],a[3],a[4],a[2],'note',a[0]) for a in aps]).decode()
assert cal.count('BEGIN:VEVENT')==len(aps)
fp={str(a[0]):ns["_appt_export_fingerprint"](a) for a in aps}
ns["save_calendar_export_state"](fp)
assert ns["get_calendar_export_state"]()==fp
assert ns["_appt_export_fingerprint"]((*aps[0][:4],"5:00 PM",*aps[0][5:]))!=fp[str(aps[0][0])]
print("Style requests and notes, owner summaries, overdue alert deduplication, calendar export, change detection passed")
ns['check_customer_frequencies']=lambda *a:None
ns['check_turso_status']=lambda:(True,'ok')
for role,functions in [(None,['login']),(customer,['rewards','style','settings']),(owner,['my_schedule','admin_punches','customers','settings','style'])]:
    st.session_state=State(user=role)
    ns.update(IS_CUSTOMER=role==customer,IS_ADMIN=role==owner)
    for fn in functions:
        print('Screen:',fn)
        ns['render_'+fn]()
# Owner details use current account addresses, including later profile edits.
shown=[]
st.code=lambda value, **kwargs: shown.append(value)
for role in (None,customer):
    st.session_state=State(user=role)
    ns['render_customers']()
    assert not shown
st.session_state=State(user=owner)
ns['render_customers']()
assert shown==[row[0] for row in db.execute("SELECT email FROM users ORDER BY name COLLATE NOCASE ASC")]
db.execute("SAVEPOINT profile_edit")
db.execute("UPDATE users SET email='new+cut@example.org' WHERE id=1")
shown.clear()
ns['render_customers']()
assert 'new+cut@example.org' in shown and 'test1@example.org' not in shown
db.execute("ROLLBACK TO profile_edit")
db.execute("RELEASE profile_edit")
del st.code
print("Owner-only customer email and profile change checks passed.")
# All settings use one statement. Keep the guest/service calendars consistent.
hours={key:("10:00 AM","4:00 PM",False) for key in shop.WEEK}
hours[shop.WEEK[(today+timedelta(days=2)).weekday()]]=("9:00 AM","5:00 PM",True)
ns["save_weekly_hours"](hours)
board=shop.board(db)
assert (today+timedelta(days=2)).isoformat() not in board["slots"][0]
testday=(today+timedelta(days=3)).isoformat()
assert board["slots"][0][testday]==list(range(20,32))
assert board["slots"][1][testday]==list(range(20,31))
assert ns["amount_due"]("$15",False,1000)=="$5 due ($10 credit)"
assert ns["amount_due"]("$15",True,0)=="FREE!"
assert ns["amount_due"]("$10",False,0)=="$10"
import reminder_worker
outbox=[]
reminder_worker.send_email=lambda *a: outbox.append(a) or True
at=datetime.strptime(testday+" 10:00","%Y-%m-%d %H:%M")
for person,status,done in [(1,"Cancelled",0),(2,"Confirmed",1),(3,"Confirmed",0)]:
    db.execute("INSERT INTO appointments(user_id,service,price,appt_date,appt_time,status,loyalty_checked,created_at) VALUES(?,'Fade','$10',?,'11:00 AM',?,?,'test')",(person,testday,status,done))
db.commit()
assert reminder_worker.send_due(db,at-timedelta(minutes=6))==0
assert reminder_worker.send_due(db,at)==1
assert reminder_worker.send_due(db,at)==0
assert len(outbox)==1 and outbox[0][0]=="friend@example.invalid"
assert ns["admin_reschedule_appointment"](ns["get_pending_appointment"](3)[0],at.date(),"12:00 PM")[0]
assert reminder_worker.send_due(db,at+timedelta(hours=1))==1
print("Weekly hours, pricing, reminder window, exclusions, duplicate prevention and rescheduling passed")
