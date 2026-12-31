import assert from 'node:assert/strict'
import test from 'node:test'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
const pacificDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'})
const fullWorker=readFileSync(new URL('../worker.mjs',import.meta.url),'utf8')
const source=fullWorker.slice(fullWorker.indexOf('// Tibo Time study ledger.'),fullWorker.indexOf('// Optional identity.'))
const {ttScores,ttExpireScores}=new Function('pacificDate',source+'\nreturn {ttScores,ttExpireScores}')(pacificDate)
const base=Date.parse('2026-12-30T12:00:00.000Z')
const tab=crypto.randomUUID(),work=crypto.randomUUID()
const E=(event='tick',left=0,id='',key=tab)=>({op:'beat',event,work:id,tab:key,left})
const start=(left=60000,id=work,key=tab)=>E('start',left,id,key)
const end=(id=work,key=tab)=>E('finish',0,id,key)
const profile={op:'profile'},edit=(name='Test_Account',listed=true)=>({op:'edit',name,listed})
const board=(period='today')=>({op:'board',period})
function setup(t){
 const db=new DatabaseSync(':memory:')
 db.exec('PRAGMA foreign_keys=ON')
 t.after(()=>db.close())
 let throwAt=-1
 const DB={
  prepare(q){
   let args=[]
   return {
    bind(...values){args=values;return this},first(){return db.prepare(q).get(...args)},
    all(){return {results:db.prepare(q).all(...args).map(r=>({...r}))}},
    run(){return {meta:db.prepare(q).run(...args)}},
    query(){return db.prepare(q).columns().length?this.all():this.run()}
   }
  },
  async batch(parts){
   db.exec('BEGIN')
   try{
    const results=parts.map((stmt,i)=>{
     if(i===throwAt)throw Error('forced failure')
     return stmt.query()
    })
    db.exec('COMMIT')
    return results
   }catch(e){db.exec('ROLLBACK');throw e}
  }
 }
 const as=(uid,guest=true)=>(args=profile,offset=0)=>ttScores(DB,uid,guest,args,base+offset)
 return {db,DB,as,test:as('tester'),user:as('verified',false),fail:n=>throwAt=n}
}
test('claim, edit and check require account permission',async t=>{
 const {test:g,user:u}=setup(t)
 const a=await g({...profile,name:'matchafox_2026'})
 assert.equal(a.name,'matchafox_2026')
 assert(a.listed&&a.guest)
 assert.equal((await g(edit())).status,403)
 assert.equal((await g({op:'claim',from:'verified'})).status,403)
 assert.equal((await g({op:'check',name:'Apple'})).status,403)
 assert.equal((await g({op:'edit',listed:false})).listed,false)
 assert.equal((await g()).name,a.name)
 assert.equal((await u()).listed,false)
 for(const bad of ['xy','😃Cat','bob<script>',42,'x'.repeat(21),'a  bc','a\nb']){
  assert.equal((await u(edit(bad))).status,400)
 }
 assert.equal((await u(edit('mAtChAfOx_2026'))).error,'taken')
})
test('case-insensitive aliases are atomic and remain reserved',async t=>{
 const {user:a,as}=setup(t),b=as('other',false)
 await Promise.all([a(),b()])
 const results=await Promise.all([a(edit('abc')),b(edit('ABC'))])
 const [winner,loser]=results[0].ok?[a,b]:[b,a]
 assert.equal(results.filter(r=>r.ok).length,1)
 assert.equal(results.find(r=>!r.ok).error,'taken')
 assert.equal((await loser({op:'check',name:'abc'})).available,false)
 assert.equal((await winner({op:'check',name:'abc'})).available,true)
 await winner(edit('abc_new'))
 assert.equal((await loser(edit('AbC'))).error,'taken')
 assert.equal((await loser({op:'check',name:'abc'})).available,false)
 assert.ok((await winner(edit('abc'))).ok)
})
test('no client totals, bounded timers, explicit pause then idle, stale and repeated beats',async t=>{
 const {test:g}=setup(t)
 for(const bad of [start(-1),start(10800001),start(60000,'abc'),E('unexpected'),E('tick',0,'','__proto__'),E('start',60000),{op:'write',ms:86400000}]){
  assert.equal((await g(bad)).status,400)
 }
 await g({...start(),ms:99000,total:86400000})
 await g(start(),10000)
 await g(E('pause',0,work),20000)
 await g(E('pause',0,work),20000)
 await g(start(),19000)
 await g(E(),50000)
 await g(E('leave'),70000)
 await g(E(),120000)
 assert.deepEqual((await g(profile,120000)).total,{ms:20000,spent:70000,sessions:0})
 const id=crypto.randomUUID()
 await g(start(40000,id),120000)
 await g(end(id),161000)
 await g(end(id),161000)
 const a=await g(profile,161000)
 assert.deepEqual(a.total,{ms:60000,spent:111000,sessions:1})
 assert.equal(a.rank,1)
 assert.equal(a.streak,1)
})
test('deadline cannot be stretched, late tick stops at zero, long disconnection pays nothing',async t=>{
 const {test:g}=setup(t)
 await g(start())
 await g(E('tick',100000,work),30000)
 await g(E('tick',100000,work),75000)
 await g(end(),76000)
 assert.deepEqual((await g(profile,76000)).total,{ms:60000,spent:76000,sessions:1})
 await g(start(900000,crypto.randomUUID()),80000)
 await g(E(),440000)
 assert.deepEqual((await g(profile,440000)).total,{ms:60000,spent:80000,sessions:1})
})
test('parallel requests and devices cannot stack minutes or sessions',async t=>{
 const {user:u}=setup(t)
 const key=crypto.randomUUID(),id=crypto.randomUUID()
 await u(start(60000))
 await u(start(60000,id,key),20000)
 await Promise.all([u(end(),60000),u(E('tick',20000,id,key),60000)])
 await Promise.all([u(end(id,key),80000),u(end(id,key),80000)])
 assert.deepEqual((await u(profile,81000)).total,{ms:80000,spent:80000,sessions:1})
})
test('splits focus and presence at PT midnight including PST/PDT boundaries, exactly one session',async t=>{
 const {as}=setup(t)
 for(const date of ['2026-03-08T08:00:00Z','2026-03-09T07:00:00Z','2026-11-01T07:00:00Z','2026-11-02T08:00:00Z','2027-01-01T08:00:00Z']){
  const midnight=Date.parse(date)-base,u=as(date,false)
  await u(start(120000),midnight-60000)
  await u(E('tick',60000,work),midnight)
  await u(end(),midnight+60000)
  const r=await u(profile,midnight+61000)
  assert.deepEqual(r.days,[{date:pacificDate.format(base+midnight-1),ms:60000,spent:60000,sessions:0},{date:pacificDate.format(base+midnight),ms:60000,spent:60000,sessions:1}])
  assert.equal(r.streak,2)
  assert.deepEqual(r.total,{ms:120000,spent:120000,sessions:1})
 }
})
test('session ending at midnight belongs to previous day; yesterday on demand before and after rollover',async t=>{
 const {test:g}=setup(t),mid=Date.parse('2026-12-31T08:00:00Z')-base
 await g(start(),mid-60000)
 await g(end(),mid)
 assert.equal((await g(profile,mid)).days[0].sessions,1)
 assert.equal((await g(profile,mid)).rank,null)
 assert.equal((await g(profile,mid)).yesterdayRank,1)
 assert.equal((await g(board('yesterday'),mid)).me.ms,60000)
 assert.deepEqual((await g(board(),mid)).me,{name:'tibo001',ms:0,rank:null})
})
test('ranking only exposes name, ms, rank; private accounts hidden, weekly+all exclude guests',async t=>{
 const {test:g,user:u,as}=setup(t),u2=as('other',false),u3=as('private',false)
 await u(edit('Blue'))
 await u2(edit('Green'))
 for(const [member,duration] of [[g,90000],[u,70000],[u2,70000],[u3,80000]]){
  await member(start(duration));await member(end(),duration)
 }
 for(const per of ['today','week','all']){
  const b=await u(board(per),100000)
  for(const row of b.rows)assert.deepEqual(Object.keys(row).sort(),['ms','name','rank'])
  assert.deepEqual(b.rows.map(r=>r.rank),per==='today'?[1,2,2]:[1,1])
  assert.equal(b.me.rank,per==='today'?2:1)
 }
 assert.equal((await u(profile,100000)).overall,1)
 assert.equal((await u(profile,100000)).rank,2)
 assert.equal((await u3(profile,100000)).overall,null)
 assert.equal((await g(board('all'),100000)).me,null)
 await g({op:'edit',listed:false},100001)
 assert.deepEqual((await u(board(),110000)).rows.map(r=>r.name),['Blue','Green'])
})
test('weekly rolls over Monday PT and lifetime persists even without a beat today',async t=>{
 const {user:u}=setup(t),mid=Date.parse('2027-01-04T08:00:00Z')-base
 await u(edit('Leader'))
 await u(start(),mid-180000);await u(end(),mid-120000)
 assert.equal((await u(board('week'),mid-5)).me.ms,60000)
 assert.equal((await u(board('week'),mid+5)).me,null)
 assert.equal((await u(board('all'),mid+5)).me.ms,60000)
 assert.equal((await u(board('yesterday'),mid+5)).me.ms,60000)
 assert.equal((await u(profile,mid+5)).yesterdayRank,1)
})
test('guest claim is atomic, deduplicates overlap and deletes previous guest position',async t=>{
 const {user:u,test:g,as,fail}=setup(t),mid=Date.parse('2026-12-31T08:00:00Z')-base
 await g(start());await g(end(),60000);await g(start(),mid+1000);await g(end(),mid+61000)
 await u(edit('Test_Name'));await u(start(80000));await u(end(),80000)
 const claim={op:'claim',from:'tester'}
 fail(1)
 await assert.rejects(()=>u(claim,mid+62000),/forced failure/)
 fail(-1)
 assert.equal((await g(profile,mid+62000)).total.ms,120000)
 assert.equal((await u(profile,mid+62000)).total.ms,80000)
 const r=await u(claim,mid+62000)
 assert.equal(r.claimed,true)
 assert.deepEqual(r.total,{ms:140000,spent:140000,sessions:2})
 assert.equal(r.days.length,2)
 assert.equal((await u(claim,mid+63000)).total.ms,140000)
 assert.equal((await u(board('yesterday'),mid+63000)).rows.length,1)
 assert.equal((await u(board('today'),mid+63000)).rows.length,1)
 assert.equal((await as('unrelated',false)({op:'claim',from:'verified'},mid+64000)).total.ms,0)
})
test('missing, previously moved and non-guest sources never authorize clearing the local guest journal',async t=>{
 const {user:u,test:g,as}=setup(t)
 const claim={op:'claim',from:'tester'}
 const missing=await u(claim)
 assert.equal(missing.ok,true)
 assert.equal(missing.claimed,false)
 await g({...start(),keep:true});await g(end(),60000)
 const moved=await u(claim,61000)
 assert.equal(moved.claimed,true)
 assert.equal(moved.total.ms,60000)
 const retry=await u(claim,62000)
 assert.equal(retry.claimed,false)
 assert.deepEqual(retry.total,moved.total)
 const other=as('other',false)
 const nonGuest=await other({op:'claim',from:'verified'},63000)
 assert.equal(nonGuest.claimed,false)
 assert.equal(nonGuest.total.ms,0)
 assert.deepEqual((await u(profile,64000)).total,moved.total)
})
test('when two sign-ins race for one guest, only the committed move is acknowledged',async t=>{
 const {test:g,user:u,as}=setup(t),other=as('other',false)
 await g({...start(),keep:true});await g(end(),60000)
 await Promise.all([u(),other()])
 const claim={op:'claim',from:'tester'}
 const replies=await Promise.all([u(claim,61000),other(claim,61000)])
 assert(replies.every(r=>r.ok))
 assert.equal(replies.filter(r=>r.claimed).length,1)
 for(const r of replies)assert.equal(r.total.ms,r.claimed?60000:0)
})
test('guest cleanup keeps seven PT dates and never removes durable accounts',async t=>{
 const {DB,db,test:g,user:u}=setup(t)
 await g(start());await g(end(),60000)
 await u(start());await u(end(),60000)
 await ttExpireScores(DB,base+6*86400000)
 assert.equal(db.prepare('select count(*) as n from tt_member').get().n,2)
 await ttExpireScores(DB,base+7*86400000)
 assert.equal(db.prepare('select count(*) as n from tt_member').get().n,1)
 assert.equal((await u(profile,200*86400000)).total.ms,60000)
})
test('visitor below board cutoff gets own rank separately without identity leakage',async t=>{
 const {as}=setup(t)
 for(let i=0;i<55;i++){
  const person=as('person'+i)
  await person(start(60000+i*1000))
  await person(end(),60000+i*1000)
 }
 const self=as('person0')
 const view=await self(board(),120000)
 assert.equal(view.rows.length,50)
 assert.equal(view.me.rank,55)
 assert.deepEqual(Object.keys(view.me).sort(),['ms','name','rank'])
 assert.equal((await self(profile,120000)).rank,55)
})
test('annual account history keeps totals and streak beyond the heatmap window',async t=>{
 const {user:u}=setup(t)
 for(let i=0;i<100;i++){
  const t=i*86400000
  await u(start(),t);await u(end(),t+60000)
 }
 const p=await u(profile,99*86400000+60000)
 assert.equal(p.total.sessions,100)
 assert.equal(p.total.ms,6000000)
 assert.equal(p.days.length,91)
 assert.equal(p.streak,100)
})
test('activity in two tabs leaving separately keeps the surviving lease',async t=>{
 const {test:g}=setup(t)
 const b=crypto.randomUUID()
 await g(start(120000))
 await g(E('tick',0,'',b),30000)
 await g(E('leave',0,'',b),31000)
 await g(E('tick',60000,work),60000)
 await g(end(),120000)
 assert.deepEqual((await g(profile,120000)).total,{ms:120000,spent:120000,sessions:1})
})
test('read-only board requests create no tracking profiles',async t=>{
 const {db,test:g,user:u}=setup(t)
 for(const per of ['week','yesterday','today','all'])assert.deepEqual(await g(board(per)),{ok:true,rows:[],me:null,total:0,nextOffset:null})
 assert.equal(db.prepare("SELECT count(*) as n FROM sqlite_master WHERE name='tt_member'").get().n,0)
 await u(edit('Member_123'))
 await g(board('today'))
 assert.equal(db.prepare('SELECT count(*) as n FROM tt_member').get().n,1)
})
test('signed and guest beats return ranks on transitions and every five minutes only',async t=>{
 const {as}=setup(t)
 for(const guest of [true,false]){
  const uid=(guest?'g':'u')+'1'.repeat(64)
  const person=as(uid,guest)
  if(!guest)await person(edit('Clockmaker'))
  await person(start(360000))
  for(let i=1;i<=5;i++){
   const r=await person(E('tick',360000-i*60000,work),i*60000)
   assert.equal('rank' in r,i===1||i===5)
  }
  assert.equal((await person(end(),360000)).rank,1)
 }
})
test('week combines archived and current daily focus on a member after PT rollover',async t=>{
 const {user:u}=setup(t)
 await u(edit('WeekUser'))
 await u(start());await u(end(),60000)
 await u(start(),86400000);await u(end(),86460000)
 assert.equal((await u(board('week'),86460000)).me.ms,120000)
 assert.equal((await u(board('yesterday'),86460000)).me.ms,60000)
 assert.equal((await u(board('today'),86460000)).me.ms,60000)
})

const joined={op:'profile',keep:true}
const day=86400000
const annual=year=>({op:'year',year})
const champs=(opts={})=>({...board('champions'),...opts})
test('numbered profiles are unique server assignments, immutable guests, and reserved for automatic aliases',async t=>{
 const {db,test:g,user:u,as}=setup(t)
 const first=await g({...joined,name:'tibo300'})
 assert.equal(first.name,'tibo001')
 const repeat=await Promise.all([g({...joined,name:'tibo002'}),g(joined)])
 assert(repeat.every(p=>p.name===first.name))
 const serials=await Promise.all(Array.from({length:12},(_,i)=>as('visitor'+i)(joined)))
 assert.equal(new Set(serials.map(p=>p.name)).size,12)
 assert(serials.every(p=>p.name!==first.name&&/^tibo\d{3,}$/.test(p.name)))
 assert.equal((await g(edit('Custom'))).status,403)
 const account=await u()
 assert.match(account.name,/^tibo\d{3,}$/)
 assert.equal((await u(edit(account.name))).listed,true)
 for(const n of ['tibo001','TIBO777','tIbo111110','tibo0']){
  assert.equal((await u(edit(n))).error,'taken')
  assert.equal((await u({op:'check',name:n})).available,false)
 }
 assert.equal((await u(edit('Tibo_Desk'))).name,'Tibo_Desk')
 db.exec('UPDATE tt_serial SET n=999')
 assert.equal((await as('late')(joined)).name,'tibo1000')
})
test('live-schema migration preserves private status and expires pre-upgrade days without losing verified time',async t=>{
 const {db,test:g,DB}=setup(t)
 await g({...profile,name:'quietcat_1234'})
 await g({op:'edit',listed:false})
 await g(start());await g(end(),60000)
 await g(start(),day);await g(end(),day+60000)
 db.exec('DROP TABLE tt_serial; DROP TABLE tt_expiring; DROP INDEX tt_member_public; DROP INDEX tt_member_temporary')
 const p=await g(joined,day+61000)
 assert.match(p.name,/^tibo\d{3,}$/)
 assert.equal(p.listed,false)
 assert.equal(p.days.length,2)
 assert.deepEqual(p.total,{ms:60000,spent:60000,sessions:1})
 assert.equal((await g(joined,day+62000)).total.ms,60000)
 assert.equal((await g(board('all'),day+63000)).me,null)
 await g({op:'edit',listed:true},day+64000)
 assert.equal((await g(board('all'),day+65000)).me.ms,60000)
 await ttExpireScores(DB,base+7*day)
 assert.deepEqual((await g(annual(2026),7*day)).days.map(d=>d.date),['2026-12-31'])
 assert.equal((await g(board('all'),7*day)).me.ms,60000)
 assert.equal((await g(profile,7*day)).total.sessions,1)
})
test('migration during a running timer preserves the midnight split and counts the new date only',async t=>{
 const {DB,test:g}=setup(t)
 const mid=Date.parse('2026-12-31T08:00Z')-base
 await g({...start(120000),name:'tinyfox_1011'},mid-60000)
 const upgraded=await g({...E('tick',60000,work),keep:true},mid+30000)
 await g(end(),mid+60000)
 const p=await g(profile,mid+60000)
 assert.equal(p.name,upgraded.name)
 assert.deepEqual(p.days.map(d=>d.ms),[60000,60000])
 assert.equal(p.total.ms,60000)
 assert.equal(p.total.sessions,1)
 await ttExpireScores(DB,base+8*day)
 assert.deepEqual((await g(annual(2026),8*day)).days.map(d=>d.date),['2026-12-31'])
})
test('past daily winners are public in PT order, ties deterministic and the opt-out removes both current and archived scores',async t=>{
 const {user:u,test:g,as,db}=setup(t)
 const reader=as('reader'),secret=as('hidden',false)
 assert.deepEqual(await reader(champs()),{ok:true,rows:[],me:null,nextBefore:null})
 await g(joined);await u(edit('Amy'))
 for(let i=0;i<4;i++){
  for(const [person,duration] of [[g,60000],[u,50000+i*5000],[secret,120000]]){
   await person(start(duration),i*day)
   await person(end(),i*day+duration)
  }
 }
 const old=await reader(champs(),3*day+120000)
 assert.deepEqual(old.rows,[
  {date:'2027-01-01',name:'Amy',ms:60000,rank:1},
  {date:'2026-12-31',name:'tibo001',ms:60000,rank:1},
  {date:'2026-12-30',name:'tibo001',ms:60000,rank:1}
 ])
 const when=4*day
 const page=await reader(champs({limit:2}),when)
 assert.deepEqual(page.rows,[{date:'2027-01-02',name:'Amy',ms:65000,rank:1},old.rows[0]])
 assert.equal(page.nextBefore,'2027-01-01')
 const next=await reader(champs({limit:2,before:page.nextBefore}),when)
 assert.deepEqual(next.rows,old.rows.slice(1))
 assert.equal(next.nextBefore,null)
 assert.equal((await reader(champs({limit:1,before:'2099-01-01'}),when)).rows[0].date,'2027-01-02')
 assert.equal((await g(board('all'),when)).me.rank,1)
 assert.equal((await g(profile,when)).overall,1)
 assert.equal((await u(profile,when)).overall,2)
 await g({op:'edit',listed:false},when)
 for(const period of ['champions','all','yesterday','week']){
  const {rows}=await reader(board(period),when)
  assert.ok(rows.length&&rows.every(row=>row.name==='Amy'))
 }
 assert.equal((await g(profile,when)).overall,null)
 assert.equal(db.prepare("SELECT COUNT(*) n FROM tt_member WHERE uid='reader'").get().n,0)
})
test('private annual summaries include the hot date and archived days, isolated by subject and PT year',async t=>{
 const {user:u,test:g,as,db}=setup(t)
 const mid=Date.parse('2027-01-01T08:00Z')-base
 await g({...start(120000),keep:true},mid-60000)
 await g(end(),mid+60000)
 await u(E(),mid+61000)
 await u(E('leave'),mid+90000)
 assert.deepEqual(await g(annual(2026),mid+90000),{ok:true,year:2026,days:[
   {date:'2026-12-31',ms:60000,spent:60000,sessions:0}]})
 assert.deepEqual((await g(annual(2027),mid+90000)).days,[
   {date:'2027-01-01',ms:60000,spent:60000,sessions:1}])
 assert.deepEqual((await u(annual(2027),mid+90000)).days,[
   {date:'2027-01-01',ms:0,spent:29000,sessions:0}])
 assert.deepEqual((await as('nobody')(annual(2027),mid+90000)).days,[])
 assert.equal(db.prepare("SELECT COUNT(*) n FROM tt_member").get().n,2)
 for(const year of [2028,'2026',1.1,null,-2026])assert.equal((await g(annual(year),mid)).status,400)
 for(const opts of [{limit:0},{limit:51},{limit:'2'},{before:'2026-02-30'},{before:null},{before:'today'}]){
  assert.equal((await g(champs(opts),mid)).status,400)
 }
})
test('durable guest years and all-time survive inactivity and transfer in one verified claim without overlapping dates',async t=>{
 const {test:g,user:u,DB,as}=setup(t)
 await g(joined)
 await u(edit('Member'))
 for(let i=0;i<105;i++){
  await g(start(),i*day);await g(end(),i*day+60000)
  if(i%10===0){await u(start(90000),i*day);await u(end(),i*day+90000)}
 }
 const when=200*day
 await ttExpireScores(DB,base+when)
 assert.equal((await g(annual(2027),when)).days.length,103)
 assert.equal((await g(board('all'),when)).me.ms,105*60000)
 assert.equal((await g(profile,when)).total.sessions,105)
 const r=await u({op:'claim',from:'tester'},when)
 assert.deepEqual(r.total,{ms:105*60000+11*30000,spent:105*60000+11*30000,sessions:105})
 assert.equal((await u(annual(2027),when)).days.length,103)
 assert.equal((await g(annual(2027),when)).days.length,0)
 assert.deepEqual((await as('viewer')(board('all'),when)).rows,[{rank:1,name:'Member',ms:r.total.ms}])
 assert.equal((await as('viewer')(champs(),when)).rows.length,30)
})
test('today defaults to all listed visitors, excludes empty identities, and ranks only focus',async t=>{
 const {as,user:u,test:g}=setup(t),observer=as('viewer')
 await u(edit('Boba'));await g(joined)
 await as('skip')(E('leave'))
 await as('checkOnly',false)({op:'check',name:'Username'})
 await as('blank')(profile)
 await as('hidden',false)(E())
 const read=()=>observer({op:'board'},90000)
 assert.deepEqual(await read(),{ok:true,rows:[],me:null,total:0,nextOffset:null})
 const first=await g(E())
 const self={name:first.name,rank:null,ms:0}
 assert.deepEqual(await g({op:'board'}),{ok:true,rows:[self],me:self,total:1,nextOffset:null})
 await as('another',false)(edit('amber'))
 await as('another',false)(E())
 await u(E())
 await u(E('leave'),5000)
 const a=as('positive'),b=as('positive2')
 const aStart=await a(start()),bStart=await b(start())
 await a(end(),60000);await b(end(),60000)
 assert.deepEqual((await read()).rows,[
  {name:aStart.name,rank:1,ms:60000},{name:bStart.name,rank:1,ms:60000},
  {name:'amber',rank:null,ms:0},{name:'Boba',rank:null,ms:0},self
 ])
 assert.equal((await read()).total,5)
 assert.deepEqual((await g(board(),90000)).me,self)
 assert.equal((await g(board('all'),90000)).me,null)
 assert.equal((await g(board('week'),90000)).me,null)
 await g({op:'edit',listed:false},92000)
 assert.equal((await read()).total,4)
 assert.equal((await g(board(),93000)).me,null)
 await u(edit('Boba',false),94000)
 assert.equal((await read()).total,3)
 assert.equal((await observer(champs(),day)).rows.length,1)
})
test('zero-time visits roll over once and are not daily winners or positive lifetime scores',async t=>{
 const {as,test:g,user:u,db}=setup(t),viewer=as('viewer')
 await g({...E(),keep:true});await g(E('leave'))
 const once=await g(board())
 assert.equal(once.me.ms,0);assert.equal(once.me.rank,null)
 await u(edit('Visitor'));await u(E());await u(E('leave'),2000)
 const prior=await viewer(board('yesterday'),day)
 assert.equal(prior.total,2)
 assert.deepEqual(prior.rows.map(row=>row.rank),[null,null])
 assert.deepEqual((await viewer(board(),day)).rows,[])
 await g(E(),day);await u(E(),day)
 assert.deepEqual((await viewer(board('yesterday'),day)),prior)
 assert.equal((await viewer(board(),day)).total,2)
 assert.equal((await viewer(board('all'),day)).total,0)
 assert.equal((await viewer(board('week'),day)).total,0)
 assert.deepEqual((await viewer(champs(),day)).rows,[])
 assert.deepEqual((await g(annual(2026),day)).days,[])
 await u({op:'claim',from:'tester'},day)
 assert.equal((await viewer(board('yesterday'),day)).total,1)
 assert.equal((await viewer(board(),day)).total,1)
 assert.equal(db.prepare("SELECT COUNT(*) n FROM tt_member WHERE uid='viewer'").get().n,0)
})
test('roster paging includes the viewer separately, deterministic zero ties and a stable total beyond the last page',async t=>{
 const {as}=setup(t)
 for(let i=0;i<105;i++){
  const visitor=as('visitor'+i)
  if(i%2===0){
   await visitor({...start(),keep:true})
   await visitor(end(),60000)
  }else await visitor({...E(),keep:true})
 }
 const viewer=as('visitor103')
 const page=(offset,period='today',at=60000)=>viewer({...board(period),offset},at)
 const p0=await page(0),p1=await page(p0.nextOffset),p2=await page(p1.nextOffset)
 assert.deepEqual([p0.total,p1.total,p2.total],[105,105,105])
 assert.deepEqual([p0.nextOffset,p1.nextOffset,p2.nextOffset],[50,100,null])
 assert.deepEqual([p0.rows.length,p1.rows.length,p2.rows.length],[50,50,5])
 const all=[...p0.rows,...p1.rows,...p2.rows]
 assert.equal(new Set(all.map(row=>row.name)).size,105)
 assert(all.slice(0,53).every(r=>r.rank===1))
 assert(all.slice(53).every(r=>r.rank===null))
 assert.deepEqual(p0.me,{name:'tibo104',ms:0,rank:null})
 assert.deepEqual(p2.me,p0.me)
 assert.deepEqual(all.at(-1),p0.me)
 assert.deepEqual(await page(106),{ok:true,rows:[],me:p0.me,total:105,nextOffset:null})
 assert.deepEqual(await page(50,'yesterday',day),p1)
 const lifetime=await page(50,'all')
 assert.equal(lifetime.total,53);assert.equal(lifetime.rows.length,3)
 assert.equal(lifetime.nextOffset,null);assert.equal(lifetime.me,null)
 for(const offset of [null,true,'0',[],{},-1,2.2,1e30,NaN,Infinity,2147483648]){
  assert.equal((await page(offset)).status,400)
 }
 assert.equal((await viewer({op:'board',period:null})).status,400)
})
test('existing leases without a visit marker keep their place on a rolling deploy',async t=>{
 const {test:g,db}=setup(t)
 const a=await g(E())
 db.prepare("UPDATE tt_member SET live=json_remove(live,'$.visited') WHERE uid=?").run('tester')
 assert.deepEqual((await g(board())).me,{name:a.name,ms:0,rank:null})
 await g(E('leave'),5000)
 db.prepare("UPDATE tt_member SET live='{}' WHERE uid=?").run('tester')
 assert.deepEqual((await g(board())).me,{name:a.name,ms:0,rank:null})
})
