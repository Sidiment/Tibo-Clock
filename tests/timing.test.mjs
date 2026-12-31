import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import {webcrypto as crypto} from 'node:crypto'
process.env.TZ='Asia/Tokyo'
const app=readFileSync(new URL('../app.mjs',import.meta.url),'utf8')
const script=app.slice(app.indexOf('// Tea Time • Pacific study days'),app.indexOf('// Card links use a fragment'))
const M=60000,H=60*M,D=24*H, noon=Date.parse('2026-12-30T12:00:00-08:00')
function memory(){
 const data=new Map()
 return {data,key:i=>[...data.keys()][i],get length(){return data.size},
    getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}
}
function client(options={}){
 const state={time:noon,signed:false,local:false,db:memory(),changes:0,calls:[],hooks:{},...options}
 const root={crypto,Event,Date:class extends Date{ static now(){return state.time} },
  navigator:{onLine:true},localStorage:state.db,
  document:{hidden:false,addEventListener:(type,cb)=>{state.hooks[type]=cb}},
  ttSigned:()=>state.signed,ttLocalOnly:()=>state.local,
  ttRequest:async(body,keep)=>{state.calls.push({...body,keep});return state.handler?.(body)??{ok:true}},
  addEventListener:(event,cb)=>{state.hooks[event]=cb},
  dispatchEvent:e=>{if(e.type==='ttchange')state.changes++},
  setInterval:(f,n)=>{assert.equal(n,60000);state.pulse=f}
 }
 state.hide=hidden=>{root.document.hidden=hidden;state.fire('visibilitychange')}
 state.fire=(event,e={})=>{
  if(event==='offline')root.navigator.onLine=false
  if(event==='online')root.navigator.onLine=true
  state.hooks[event](e)
 }
 vm.runInNewContext(script,root)
 state.year=root.ttLocalYear
 state.log=root.TiboLog
 state.run=(n=25*M)=>state.log.step('work',state.time+n)
 state.stop=()=>state.log.step('work',null)
 state.next=(n=M)=>{state.time+=n}
 state.read=()=>state.log.read()
 state.tick=()=>{state.next();state.pulse()}
 return state
}
const settle=()=>new Promise(r=>setImmediate(r))
test('pseudonym, beat + profile immediately, stable independent alias and old label fields',async()=>{
 const a=client()
 const r=a.read()
 assert.equal(r.guest,true);assert.equal(r.days.length,91);assert.equal(r.todayMs,0)
 assert.equal(r.days.at(-1).date,'2026-12-30')
 assert.match(r.name,/^tibo\d{3}$/)
 assert.equal(r.name,client({db:a.db}).read().name)
 await settle()
 assert.deepEqual(a.calls.map(c=>c.op),['beat','profile'])
 assert.equal(a.calls[0].work,'')
 assert.equal(a.calls[0].left,0)
 assert.match(a.calls[0].tab,/^[a-f0-9-]{36}$/)
 a.tick()
 assert.equal(a.read().total.spent,M)
 assert.equal(a.read().total.ms,0)
 assert.equal(a.read().streak,0)
 await settle()
 assert.equal(a.calls.length,3)
 assert.ok(a.changes>0)
})
test('timing follows work only, ending a second leg at zero earns one session',async()=>{
 const a=client()
 a.run(5*M);a.next(2*M);a.stop()
 a.next(2*M);a.run(3*M);a.next(3*M);a.stop()
 a.log.step('break',a.time+5*M)
 a.next(M);a.log.step('break',null)
 const s=a.read()
 assert.equal(s.todayMs,5*M);assert.equal(s.total.spent,8*M)
 assert.equal(s.sessions,1);assert.equal(s.streak,1)
 await settle()
 const beats=a.calls.filter(x=>x.op==='beat')
 assert.deepEqual(beats.map(x=>x.event),['tick','start','pause','start','finish'])
 assert.equal(beats[1].work,beats[2].work)
 assert.notEqual(beats[1].work,beats[3].work)
 assert.equal(beats[4].work,beats[3].work);assert.equal(beats[4].left,0)
 assert.ok(a.calls.every(x=>!('spent' in x||'ms' in x||'days' in x||'total' in x)))
})
test('midnight in Los Angeles, independently of viewer time zone',()=>{
 const a=client({time:Date.parse('2026-12-31T23:50:00-08:00')})
 a.run(25*M);a.next(25*M);a.stop()
 const r=a.read()
 assert.equal(r.days.at(-2).date,'2026-12-31')
 assert.equal(r.days.at(-2).ms,10*M);assert.equal(r.days.at(-2).sessions,0)
 assert.equal(r.days.at(-1).date,'2027-01-01')
 assert.equal(r.todayMs,15*M);assert.equal(r.sessions,1)
 assert.equal(r.streak,2);assert.equal(r.yesterdayStreak,1)
 const b=client({time:Date.parse('2026-12-31T23:50:00-08:00')})
 b.run(10*M);b.next(10*M);b.stop()
 assert.equal(b.read().days.at(-2).sessions,1);assert.equal(b.read().todayMs,0)
})
test('spring and autumn DST time is elapsed rather than wall-clock hours',()=>{
 for(const iso of ['2026-03-08T01:30:00-08:00','2026-11-01T01:30:00-07:00']){
  const a=client({time:Date.parse(iso)})
  a.run(H);a.next(H);a.stop()
  assert.equal(a.read().todayMs,H);assert.equal(a.read().sessions,1)
 }
})
test('independent tabs use the union for room and timer, not sum',()=>{
 const db=memory(), a=client({db}), b=client({db,time:noon+M})
 a.run(2*M);b.run(2*M);a.next(2*M);a.stop();b.next(2*M);b.stop()
 const r=client({db,time:noon+3*M}).read()
 assert.equal(r.total.spent,3*M);assert.equal(r.todayMs,3*M);assert.equal(r.sessions,1)
})
test('blocked storage and offline timers still support private sharing',async()=>{
 const a=client({db:{get length(){throw Error()}},local:true})
 a.run(M);a.tick();a.stop();a.fire('offline');a.tick()
 assert.equal(a.read().todayMs,M);assert.equal(a.read().total.spent,M)
 assert.equal(a.read().saved,false);assert.equal(a.read().listed,false)
 a.fire('online');a.tick();await a.log.refresh()
 assert.equal(a.read().total.spent,M*2);assert.equal(a.calls.length,0)
})
test('hidden page closes with keepalive and recovery does not add intervening hours',async()=>{
 const a=client();await settle()
 a.run(25*M);a.next(M);a.fire('pagehide');await settle()
 assert.ok(a.calls.find(b=>b.event==='leave'&&b.keep))
 a.next(H);a.fire('pageshow')
 assert.equal(a.read().todayMs,M);assert.equal(a.read().total.spent,M)
})
test('network failure recovers on heartbeat, respecting local-only opt-out',async()=>{
 const a=client({handler:()=>{throw Error('offline')}})
 await settle()
 assert.equal(a.read().online,false)
 a.handler=()=>({ok:true,name:'sleepyowl_0008',rank:2,yesterdayRank:6,listed:true})
 a.tick();await settle()
 assert.equal(a.read().online,true);assert.equal(a.read().name,'sleepyowl_0008')
 assert.equal(a.read().rank,2);assert.equal(a.read().yesterdayRank,6)
 a.local=true;a.tick();await settle()
 assert.equal(a.calls.length,4);assert.equal(a.read().listed,false);assert.equal(a.read().rank,null)
})
test('sign-in does not leak guest times, change mid-leg begins a fresh leg, sign-out removes account',async()=>{
 const a=client();a.run(3*M);a.next(M);await settle()
 const oldName=a.read().name
 a.signed=true
 a.handler=({op})=>op==='profile'?{ok:true,name:'River',guest:false,listed:true,overall:7,rank:3,
   days:[{date:'2026-12-30',ms:M*10,spent:M*15,sessions:1}],total:{ms:M*10,spent:M*15,sessions:1},streak:120}:{ok:true}
 await a.log.reset()
 assert.equal(a.calls.at(-2).event,'start')
 assert.equal(a.calls.at(-2).left,2*M)
 const t=a.read()
 assert.equal(t.name,'River');assert.equal(t.todayMs,10*M)
 assert.equal(t.streak,120);assert.equal(t.yesterdayStreak,119)
 assert.equal(t.overall,7);assert.equal(t.rank,3)
 a.next(M);assert.equal(a.read().todayMs,M*11)
 a.signed=false;a.handler=null;await a.log.reset()
 assert.equal(a.read().name,oldName);assert.equal(a.read().todayMs,M)
 assert.equal(a.read().overall,null)
 assert.ok(!JSON.stringify([...a.db.data]).includes('River'))
})
test('legacy guest time stays private on this browser, including after a claim',async()=>{
 const db=memory()
 const start=noon-M
 db.setItem('tibo-time.focus.v1.2026-12-31.foo',JSON.stringify([start,noon,start]))
 db.setItem('unrelated','keep')
 const a=client({db})
 assert.equal(a.read().todayMs,M)
 a.signed=true;await a.log.reset(true)
 a.signed=false;await a.log.reset()
 assert.equal(a.read().todayMs,M)
 assert.equal(db.getItem('unrelated'),'keep')
})
test('previous account responses never cross the sign-out boundary',async()=>{
 let finish
 const a=client({signed:true,handler:()=>new Promise(r=>finish=r)})
 await settle();a.signed=false;a.handler=null
 await a.log.reset();finish({ok:true,name:'Previous',rank:2});await settle()
 assert.notEqual(a.read().name,'Previous');assert.equal(a.read().rank,null)
})
test('91-day private chart, daily streak survives retention',()=>{
 const a=client({local:true})
 for(let d=0;d<105;d++){
  a.run(M);a.next(M);a.stop()
  assert.equal(a.read().streak,d+1)
  a.next(D-M)
 }
 assert.equal(a.read().days.length,91)
 assert.equal(a.read().streak,105)
 a.next(D);assert.equal(a.read().streak,0)
})
import {DatabaseSync} from 'node:sqlite'
const fullWorker=readFileSync(new URL('../worker.mjs',import.meta.url),'utf8')
const scoreJS=fullWorker.slice(fullWorker.indexOf('// Tibo Time study ledger.'),fullWorker.indexOf('// Optional identity.'))
const scores=new Function('pacificDate',scoreJS+'\nreturn ttScores')(new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}))
function database(t){
 const db=new DatabaseSync(':memory:')
 db.exec('PRAGMA foreign_keys=ON')
 t.after(()=>db.close())
 return {
  prepare(q){
   const stmt=()=>db.prepare(q)
   let args=[]
   return {bind(...v){args=v;return this},first(){return stmt().get(...args)},all(){return {results:stmt().all(...args)}},run(){return stmt().run(...args)},exec(){return stmt().columns().length?this.all():this.run()}}
  },async batch(stmts){
   db.exec('BEGIN')
   try{const result=stmts.map(s=>s.exec());db.exec('COMMIT');return result}
   catch(e){db.exec('ROLLBACK');throw e}
  }
 }
}
test('guest → secure D1 score → midnight → claim → resumed account timer',async t=>{
 const db=database(t)
 const a=client({time:Date.parse('2026-12-30T23:59:00-08:00'),handler:data=>scores(db,a.signed?'member':'g',!a.signed,data,a.time)})
 await settle();a.run(3*M);await settle()
 a.tick();await settle()
 assert.equal(a.read().yesterdayRank,1)
 assert.equal(a.read().days.at(-2).ms,M)
 assert.equal(a.read().todayMs,0)
 a.next(15000);await a.log.leave()
 a.signed=true
 const outcome=await scores(db,'member',false,{op:'claim',from:'g'},a.time)
 assert.equal(outcome.ok,true)
 await a.log.reset(true)
 assert.equal(a.read().todayMs,15000)
 assert.equal(a.read().guest,false)
 a.tick();await settle()
 a.next(45000);a.stop();await settle()
 const day=a.read()
 assert.equal(day.sessions,1);assert.equal(day.todayMs,2*M)
 assert.equal(day.total.ms,3*M);assert.equal(day.total.spent,3*M)
 assert.equal(day.streak,2)
 assert.equal(day.rank,null)
 await scores(db,'member',false,{op:'edit',listed:true,name:'MyName'},a.time)
 await a.log.refresh()
 assert.equal(a.read().name,'MyName')
 assert.equal(a.read().rank,1);assert.equal(a.read().overall,1)
})
test('D1 profile and shared tab with overlapping timers',async t=>{
 const db=database(t),store=memory()
 const a=client({db:store,handler:data=>scores(db,'g',true,data,a.time)})
 await settle()
 const b=client({db:store,handler:data=>scores(db,'g',true,data,b.time)})
 await settle();a.run(2*M);await settle()
 a.tick();b.tick();await settle()
 b.run(2*M);await settle()
 a.tick();b.tick();await settle()
 b.tick();await settle()
 const record=await a.log.refresh()
 assert.equal(record.days[0].ms,3*M)
 assert.equal(record.days[0].sessions,1)
 assert.equal(a.read().name,b.read().name)
})
test('claim removes exactly the recent seven Pacific dates, including split legs',async()=>{
 const db=memory(), cutoff=Date.parse('2026-12-24T00:00:00-08:00')
 db.setItem('tibo-time.study.v2.before',JSON.stringify([cutoff-2*M,cutoff-M,cutoff-2*M]))
 db.setItem('tibo-time.study.v2.wrap',JSON.stringify([cutoff-M,cutoff+M,cutoff-M]))
 db.setItem('tibo-time.study.v2.after',JSON.stringify([cutoff+M,cutoff+2*M,cutoff+M]))
 const a=client({db})
 assert.equal(a.read().total.ms,4*M)
 await a.log.leave()
 a.signed=true;await a.log.reset(true)
 assert.equal(a.read().total.ms,0)
 a.signed=false;await a.log.reset()
 assert.equal(a.read().total.ms,2*M)
 assert.equal(a.read().total.sessions,1)
 assert.equal(a.read().days.at(-8).ms,2*M)
 assert.equal(a.read().days.at(-7).ms,0)
})
test('account packets omit guest name; fallback after expiry does not publish',async()=>{
 const a=client({signed:true})
 await settle()
 a.run();await settle()
 assert.ok(a.calls.length>=3);assert.ok(a.calls.every(x=>!('name' in x)))
 const n=a.calls.length
 a.signed=false;a.local=true;await a.log.reset()
 a.tick();await settle()
 assert.equal(a.calls.length,n)
 assert.equal(a.read().guest,true)
 assert.equal(a.read().listed,false)
 assert.equal(a.read().localOnly,true)
})
test('a pending profile request does not block closing the lease for sign-in',async()=>{
 let resolve
 const a=client({handler:data=>data.op==='profile'?new Promise(r=>resolve=r):{ok:true}})
 await settle()
 a.run()
 const response=await a.log.leave()
 assert.equal(response.ok,true)
 assert.equal(a.calls.at(-1).event,'leave')
 assert.equal(a.calls.at(-1).keep,true)
 resolve({ok:true,name:'Outdated',rank:1});await settle()
 assert.equal(a.read().rank,null)
})
test('starting and stopping a timer never wait for a slow profile, stale rank ignored',async()=>{
 let resolve
 const a=client({handler:data=>data.op==='profile'?new Promise(r=>resolve=r):{ok:true,name:'Foxy_1234',rank:7}})
 await settle()
 const old=resolve
 a.run();await settle()
 assert.equal(a.calls.at(-1).event,'start')
 old({ok:true,name:'Old',rank:1});await settle()
 assert.equal(a.read().rank,7);assert.equal(a.read().name,'Foxy_1234')
 a.next(1000);a.stop();await settle()
 assert.equal(a.calls.at(-2).event,'pause')
 resolve({ok:true,name:'Foxy_1234',rank:4})
 await settle();assert.equal(a.read().rank,4)
})
test('account profile reads use a five-minute cadence, dialog can request a fresh snapshot',async t=>{
 const db=database(t)
 const a=client({signed:true,handler:data=>scores(db,'member',false,data,a.time)})
 await settle()
 for(let i=0;i<5;i++){a.tick();await settle()}
 assert.equal(a.calls.filter(x=>x.op==='beat').length,6)
 assert.equal(a.calls.filter(x=>x.op==='profile').length,2)
 assert.equal(a.read().total.spent,5*M)
 await a.log.refresh()
 assert.equal(a.calls.filter(x=>x.op==='profile').length,3)
})
const studyKey='tibo-time.study.v2.'
const put=(db,key,data)=>db.setItem(studyKey+key,JSON.stringify(data))
const plain=rows=>JSON.parse(JSON.stringify(rows))
test('numbered guest names survive refresh, migrate old aliases and accept a server-assigned name and overall rank',async()=>{
 const db=memory()
 db.setItem(studyKey+'guest','sleepyowl_0008')
 const a=client({db,handler:()=>({ok:true,name:'tibo1009',rank:2,overall:14,listed:true})})
 assert.match(a.read().name,/^tibo\d{3}$/)
 await settle()
 assert.equal(a.read().name,'tibo1009')
 assert.equal(a.read().overall,14)
 assert.equal(client({db,local:true}).read().name,'tibo1009')
 a.local=true
 assert.equal(a.read().overall,null)
})
test('yearly rollups preserve multiple years, leap day and overlap without sending totals',async()=>{
 const db=memory()
 for(let i=0;i<1096;i++){
  const at=Date.parse('2024-01-01T12:00:00-08:00')+D*i
  put(db,'room'+i,[at,at+5*M,false])
  put(db,'one'+i,[at,at+2*M,at])
  put(db,'two'+i,[at+M,at+3*M,at+M])
 }
 const time=Date.parse('2027-01-01T00:00:00-08:00'),a=client({db,time})
 const report=a.read()
 assert.equal(report.days.length,91)
 assert.equal(report.streak,1096)
 assert.equal(report.yesterdayStreak,1096)
 assert.equal(report.total.ms,1096*3*M);assert.equal(report.total.spent,1096*5*M)
 assert.equal(report.total.sessions,1096)
 assert.equal(a.year(2024).length,366)
 assert.deepEqual(plain(a.year('2024')[59]),{date:'2024-02-29',ms:3*M,spent:5*M,sessions:1})
 assert.equal(a.year(2025).length,365);assert.equal(a.year(2026).length,365)
 assert.equal(a.year(2027).length,0)
 assert.equal(a.year('2026-11').length,0)
 assert.ok(db.length<60)
 assert.ok(!db.getItem(studyKey+'year.2024').includes('1704139200000'))
 const b=client({db,time})
 assert.deepEqual(plain(b.read().total),plain(report.total))
 assert.deepEqual(plain(b.year(2024)),plain(a.year(2024)))
 await settle()
 assert.ok(a.calls.every(x=>!('days' in x||'total' in x||'spent' in x||'year' in x)))
})
test('year boundary counts a PT split, correct midnight finish, pending timer and avoids double-counting after compaction',()=>{
 const time=Date.parse('2026-12-31T23:59:00-08:00')
 const a=client({time,local:true})
 a.run(3*M);a.tick();a.tick()
 assert.deepEqual(plain(a.year(2026)),[{date:'2026-12-31',ms:M,spent:M,sessions:0}])
 assert.deepEqual(plain(a.year(2027)),[{date:'2027-01-01',ms:M,spent:M,sessions:0}])
 a.tick();a.stop();a.next(180*D)
 assert.deepEqual(plain(a.year(2027)),[{date:'2027-01-01',ms:2*M,spent:2*M,sessions:1}])
 assert.deepEqual(plain(a.year(2026)),[{date:'2026-12-31',ms:M,spent:M,sessions:0}])
 const b=client({db:a.db,time:a.time,local:true})
 assert.equal(b.read().total.ms,3*M);assert.equal(b.read().total.spent,3*M)
 assert.equal(b.year(2027)[0].sessions,1)
 const c=client({time,local:true})
 c.run(M);c.tick();c.next(180*D)
 assert.equal(c.year(2026)[0].sessions,1)
 assert.equal(c.year(2027).length,0)
})
test('compaction after an interrupted write is idempotent, occupied volumes cannot corrupt the recap',()=>{
 const db=memory(), start=Date.parse('2025-12-31T12:00:00-08:00')
 put(db,'legacy',[start,start+M,start])
 put(db,'year.2025',{'2025-12-31':[M,M,1],'2025-02-30':[M,M,1],'2024-06-15':[M,M,1],'2025-10-02':[1,-1,2]})
 put(db,'year.2024','bad')
 const a=client({db,local:true})
 assert.equal(a.read().total.ms,M)
 assert.deepEqual(plain(a.year(2025)),[{date:'2025-12-31',ms:M,spent:M,sessions:1}])
 assert.equal(a.year(2024).length,0)
 assert.equal(db.getItem(studyKey+'legacy'),null)
 assert.equal(client({db,local:true}).read().total.ms,M)
})
test('write failure never retires source legs, blocked storage still keeps private yearly time in the tab',()=>{
 const db=memory(), start=noon-150*D
 put(db,'one',[start,start+M,start])
 const set=db.setItem
 db.setItem=(key,value)=>{if(key.startsWith(studyKey+'year.'))throw Error('full');return set(key,value)}
 const a=client({db,local:true})
 assert.equal(a.read().total.ms,M)
 assert.equal(a.read().saved,false)
 assert.ok(db.getItem(studyKey+'one'))
 a.run(M);a.tick();a.stop();a.next(120*D)
 assert.equal(a.read().total.ms,2*M)
 assert.equal(a.year(2026).length,2)
 assert.equal(a.year(2027).length,0)
 db.setItem=set
 assert.equal(client({db,local:true}).read().total.ms,M)
})
test('annual journals isolate signed-in data and clear transferred guest time without erasing older private rows',async()=>{
 const db=memory(), start=Date.parse('2026-01-01T12:00:00-08:00')
 put(db,'old',[start-D,start-D+M,start-D])
 db.setItem('tibo-time.focus.v1.legacy',JSON.stringify([start,start+M,start]))
 put(db,'mixed',[start+M,start+3*M,start+M])
 put(db,'new',[start+2*D,start+2*D+M,start+2*D])
 db.setItem(studyKey+'enrolled','2026-01-01')
 const a=client({db})
 assert.equal(a.year(2026).length,2)
 assert.equal(a.read().total.ms,5*M)
 a.signed=true
 a.handler=({op})=>op==='profile'?{ok:true,name:'Private',guest:false,listed:true,
   days:[{date:'2026-12-30',ms:12*M,spent:22*M,sessions:4}],total:{ms:12*M,spent:22*M,sessions:4}}:{ok:true}
 await a.log.reset(true)
 assert.deepEqual(plain(a.year(2026)),[{date:'2026-12-30',ms:12*M,spent:22*M,sessions:4}])
 assert.equal(a.year(2025).length,0)
 a.run(2*M);a.next(M)
 assert.equal(a.year(2026)[0].ms,13*M)
 a.signed=false;a.handler=null;await a.log.reset()
 assert.deepEqual(plain(a.year(2026)),[{date:'2026-01-01',ms:M,spent:M,sessions:1}])
 assert.equal(a.year(2025)[0].ms,M)
 assert.equal(a.read().total.ms,2*M)
 assert.ok(!JSON.stringify([...db.data]).includes('Private'))
})
test('a returning guest can see their verified all-time place after daily reset and across a year boundary',async t=>{
 const db=database(t),store=memory()
 const data=(data,time)=>scores(db,'g',true,{...data,keep:true},time)
 const a=client({time:Date.parse('2026-12-31T23:59:00-08:00'),db:store,handler:d=>data(d,a.time)})
 await settle()
 a.run(M);await settle();a.tick();await settle()
 assert.equal(a.read().rank,null)
 assert.equal(a.read().overall,1)
 const b=client({time:a.time+100*D,db:store,handler:d=>data(d,b.time)})
 await settle()
 assert.equal(b.read().name,a.read().name)
 assert.match(b.read().name,/^tibo\d{3,}$/)
 assert.equal(b.read().rank,null)
 assert.equal(b.read().overall,1)
 const server=await data({op:'year',year:2026},b.time)
 assert.deepEqual(plain(b.year(2026)),plain(server.days))
 assert.equal(b.year(2027).length,0)
})
test('a second tab reloads yearly volumes after compaction and forgets them after browser history is cleared',()=>{
 const db=memory(),a=client({local:true,db}),b=client({local:true,db})
 a.run(M);a.tick();a.stop();a.next(45*D);b.next(45*D)
 assert.equal(a.read().total.ms,M)
 b.fire('storage',{key:studyKey+'year.2026'})
 assert.equal(b.year(2026)[0].ms,M)
 db.data.clear()
 b.fire('storage',{key:null})
 assert.equal(b.year(2026).length,0)
 assert.equal(b.read().total.ms,0)
})
test('New guests wait for the verified number, returning guests and private journals show a stable name immediately',async()=>{
 const db=memory(),a=client({db,handler:()=>({ok:true,name:'tibo517',guest:true})})
 assert.equal(a.read().pendingName,true)
 await settle()
 assert.equal(a.read().pendingName,false);assert.equal(a.read().name,'tibo517')
 const b=client({db})
 assert.equal(b.read().pendingName,false);assert.equal(b.read().name,'tibo517')
 const c=client({local:true})
 assert.equal(c.read().pendingName,false)
})
test('A visible timer syncs seconds after start, then twice per minute with no per-second writes',async t=>{
 const db=database(t),a=client({handler:data=>scores(db,'g',true,data,a.time)})
 const mine=async()=>(await scores(db,'g',true,{op:'board',period:'today'},a.time)).me
 await settle()
 const deadline=a.time+2*M
 a.run(2*M)
 await settle()
 const initial=a.read().timerUpdate
 assert.ok(initial>0,'the acknowledged start lets the board tick immediately')
 assert.ok(a.calls.filter(r=>r.op==='beat'||r.op==='profile').every(r=>r.metric==='room'))
 for(let s=1;s<=65;s++){
  a.next(1000);a.log.step('work',deadline)
  await settle()
  if(s===4)assert.equal((await mine()).ms,0)
  if(s===5){
   const me=await mine()
   assert.equal(me.ms,5000)
   assert.equal(me.rank,1)
   assert.equal(a.read().timerUpdate,initial,'an ordinary renewal does not trigger a second board read')
  }
 }
 assert.deepEqual(a.calls.filter(r=>r.event==='tick').map(r=>r.left),[0,115000,85000,55000])
 assert.equal((await mine()).ms,65000)
 const latest=a.read().timerUpdate
 assert.equal(latest,initial)
 a.next(1000);a.stop();await settle()
 assert.equal((await mine()).ms,66000)
 assert.ok(a.read().timerUpdate>latest)
 const count=a.calls.length
 for(let i=0;i<20;i++){a.next(1000);a.log.step('work',null)}
 await settle()
 assert.equal(a.calls.length,count)
})
test('A missed timer start and an expired lease each refresh rankings on the next verified pulse',async()=>{
 const a=client({handler:d=>({ok:d.event!=='start'})})
 await settle()
 a.run(5*M);await settle()
 assert.equal(a.read().timerUpdate,0)
 a.next(5000);a.log.step('work',noon+5*M);await settle()
 const update=a.read().timerUpdate
 assert.ok(update>0)
 a.hide(true);a.next(140000);a.hide(false);await settle()
 assert.ok(a.read().timerUpdate>update)
})
test('Switching tabs catches up a running or just-finished session without requiring reload',async t=>{
 const db=database(t),a=client({handler:data=>scores(db,'g',true,data,a.time)})
 await settle();a.run(2*M);await settle()
 a.hide(true);a.next(32000);a.hide(false);await settle()
 assert.equal(a.read().todayMs,32000)
 const first=a.read().timerUpdate
 assert.ok(first>0)
 const n=a.calls.length
 for(let i=0;i<4;i++){a.hide(true);a.next(1000);a.hide(false)}
 await settle();assert.equal(a.calls.length,n)
 a.hide(true);a.next(87000);a.hide(false);await settle()
 assert.equal(a.calls.filter(r=>r.event==='finish').length,1)
 assert.ok(a.read().timerUpdate>first)
 assert.equal(a.read().sessions,1)
 assert.equal(a.read().todayMs,2*M)
 assert.equal((await scores(db,'g',true,{op:'board',period:'today'},a.time)).me.ms,2*M)
})
