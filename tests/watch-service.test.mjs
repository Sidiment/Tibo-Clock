import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import worker from '../worker.mjs'
const url='https://tibo-time.example/watch',origin='https://sidiment.github.io'
const post={id:'2138427656140116438',at:'2026-12-31T00:10:57.945Z',text:'Not today, not today',isReply:true,
 parent:{id:'2138402112426164726',author:'TimJayas',text:'burn all your Codex usage, i have a feeling we may be getting another Tibo reset anytime now'}}
const hint=(id='2138427656140116439')=>({id,text:'Codex reset soon?',at:new Date().toISOString()})
function setup(t){
 const now=Date.parse(post.at)+60_000
 t.mock.timers.enable({apis:['Date'],now})
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const DB={
  prepare(q){
   let args=[]
   const run=()=>({results:db.prepare(q).all(...args)})
   return {bind(...v){args=v;return this},all:run,run,first(){return run().results[0]||null}}
  },
  batch(stmts){
   db.exec('BEGIN')
   try{const rows=stmts.map(s=>s.run());db.exec('COMMIT');return rows}
   catch(e){db.exec('ROLLBACK');throw e}
  }
 }
 function seed(posts=[post],time=now){
  db.exec('CREATE TABLE IF NOT EXISTS tibo_time (k TEXT PRIMARY KEY, v TEXT NOT NULL)')
  db.prepare("INSERT OR REPLACE INTO tibo_time VALUES ('feed',?)").run(JSON.stringify({checkedAt:new Date(time).toISOString(),posts}))
 }
 const req=(body,headers={},method=body?'POST':'GET')=>worker.fetch(new Request(url,{method,body:body&&JSON.stringify(body),headers:{origin,'Content-Type':'application/json',...headers}}),{DB})
 const call=async(body,status=200)=>{
  const res=await req(body)
  const reply=await res.json()
  assert.equal(res.status,status,JSON.stringify(reply))
  return reply
 }
 return {req,call,seed,db,DB,now}
}
test('Without a relevant Tibo post neither an event nor a weekly ballot is active',async t=>{
 const {call,seed,now,db}=setup(t)
 const idle={ok:true,now,signal:null}
 assert.deepEqual(await call(),idle)
 seed([])
 assert.deepEqual(await call(),idle)
 db.exec('CREATE TABLE tibo_chat(id INTEGER PRIMARY KEY,actor TEXT,text TEXT,at INTEGER)')
 const write=db.prepare('INSERT INTO tibo_chat(actor,text,at) VALUES (?,?,?)')
 for(const actor of ['a','b','c'])write.run(actor,'reset tomorrow',now-1)
 seed([{...hint(),text:'I reset my password today.'}])
 assert.deepEqual(await call(),idle)
 const ballot={id:crypto.randomUUID(),round:'weekly-2026-12-28',choice:'later'}
 assert.equal((await call(ballot,409)).error,'round-changed')
 seed()
 const opened=await call()
 assert.equal(opened.weekly.signal.round,ballot.round)
 assert.equal(opened.weekly.total,0)
 assert.equal(opened.total,0)
})
test('Prediction poll checks origin and rejects malformed ballots',async t=>{
 const {req,call,seed}=setup(t)
 seed()
 const p=await call()
 assert.equal((await req(null,{},'OPTIONS')).status,204)
 assert.equal((await req(null,{origin:'https://other.test'})).status,403)
 assert.equal((await req({}, {'Content-Type':'text/plain'})).status,415)
 assert.equal((await req(null,{},'DELETE')).status,405)
 const vote={id:crypto.randomUUID(),round:p.signal.round,choice:'unsure'}
 for(const payload of [{...vote,id:'guest'}, {...vote,choice:'now'}, {...vote,note:'x'}, {...vote,id:'A'.repeat(513)}])await call(payload,400)
 assert.equal((await call(vote)).total,1)
})
test('Prediction choices are idempotent, replaceable and isolated by event',async t=>{
 const {call,db,seed}=setup(t)
 seed()
 const p=await call()
 assert.equal(p.signal.kind,'event')
 assert(!p.allowed.includes('today'))
 const vote={id:crypto.randomUUID(),round:p.signal.round,choice:'tomorrow'}
 await call({...vote,choice:'today'},409)
 await call({...vote,round:'stale'},409)
 assert.equal((await call(vote)).counts.tomorrow,1)
 assert.equal((await call(vote)).total,1)
 const swapped=await call({...vote,choice:'later'})
 assert.deepEqual(swapped.counts,{today:0,tomorrow:0,later:1,unsure:0})
 await Promise.all([call({...vote,id:crypto.randomUUID()}),call({...vote,choice:'unsure'})])
 const final=await call()
 assert.equal(final.total,2)
 assert.equal(final.counts.unsure,1)
 assert.equal(final.counts.tomorrow,1)
 assert(!JSON.stringify(db.prepare('SELECT * FROM tt_watch_vote').all()).includes(vote.id))
 assert(!JSON.stringify(final).includes(vote.id))
 t.mock.timers.tick(8*86400000)
 assert.deepEqual(await call(),{ok:true,now:Date.now(),signal:null})
 seed([hint()],Date.now())
 const next=await call()
 assert.equal(next.total,0)
 assert.equal(next.history[0].round,p.signal.round)
 assert.equal(next.history[0].total,2)
 assert.deepEqual(next.history[0].counts,final.counts)
 await call(vote,409)
})
test('Prediction history never includes raw chat data, expired messages or private notes',async t=>{
 const {call,db,seed,now}=setup(t)
 seed()
 db.exec('CREATE TABLE tibo_chat(id INTEGER PRIMARY KEY,actor TEXT,text TEXT,at INTEGER); CREATE TABLE tibo_feedback(text TEXT);')
 db.prepare('INSERT INTO tibo_feedback VALUES (?)').run('Tibo reset tomorrow privateNote')
 const write=db.prepare('INSERT INTO tibo_chat(actor,text,at) VALUES (?,?,?)')
 write.run('expired-id','reset tomorrow expiredMessage',now-1800001)
 const before=await call()
 assert.equal(before.forecast.chatCounts.tomorrow,0)
 write.run('speaker-id','I think they will reset tomorrow',now-1)
 const after=await call()
 assert.equal(after.total,0)
 assert.equal(after.forecast.chatCounts.tomorrow,1)
 assert.doesNotMatch(JSON.stringify(after),/speaker-id|expired-id|expiredMessage|privateNote|I think they/)
})
test('Prediction votes cannot slip into a replaced feed during a submission',async t=>{
 const {DB,db,call,seed,now}=setup(t)
 seed()
 const p=await call()
 const batch=DB.batch
 DB.batch=stmts=>{seed([],now+1000);return batch(stmts)}
 await call({id:crypto.randomUUID(),round:p.signal.round,choice:'tomorrow'},409)
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tt_watch_vote').get().n,0)
})
test('One browser can vote and switch independently in overlapping weekly and event polls',async t=>{
 const {call,seed,now}=setup(t)
 const id=crypto.randomUUID()
 seed()
 const initial=(await call()).weekly
 assert.equal(initial.signal.kind,'weekly')
 assert.equal(initial.weekly,undefined)
 const week={id,round:initial.signal.round,choice:'later'}
 const first=(await call(week)).weekly
 const opened=await call()
 assert.equal(opened.signal.kind,'event')
 assert.deepEqual(opened.weekly,first)
 assert.equal(opened.total,0)
 assert.deepEqual(opened.history,[])
 const event={id,round:opened.signal.round,choice:'tomorrow'}
 const voted=await call(event)
 assert.equal(voted.total,1)
 assert.equal(voted.counts.tomorrow,1)
 assert.deepEqual(voted.weekly,first)
 const changed=await call({...week,choice:'unsure'})
 assert.equal(changed.weekly.total,1)
 assert.equal(changed.weekly.counts.unsure,1)
 assert.equal(changed.weekly.counts.later,0)
 assert.equal(changed.weekly.forecast.label,'Not this week')
 assert.deepEqual(changed.forecast,voted.forecast)
 assert.deepEqual(changed.counts,voted.counts)
 assert.equal(changed.weekly.weekly,undefined)
 await call({...week,choice:'today'},409) // Mon–Tue has already elapsed.
 seed([],now+2)
 assert.deepEqual(await call(),{ok:true,now,signal:null})
 for(const stale of [event,week])assert.equal((await call(stale,409)).error,'round-changed')
 seed([hint()],now+3)
 const resumed=await call()
 assert.equal(resumed.weekly.signal.round,week.round)
 assert.deepEqual(resumed.weekly.counts,changed.weekly.counts)
 assert.deepEqual(resumed.history.map(r=>r.round),[event.round])
 await call(event,409)
 t.mock.timers.tick(initial.signal.closesAt-now)
 seed([hint('2138427656140116440')],Date.now())
 await call(week,409)
 const fresh=await call()
 assert.equal(fresh.total,0)
 assert.equal(fresh.weekly.total,0)
 assert.notEqual(fresh.weekly.signal.round,week.round)
 assert.equal(fresh.history.find(row=>row.round===week.round).total,1)
})
test('At Pacific midnight votes stay with their original calendar date and a distinct post opens a new poll',async t=>{
 const {seed,call,now}=setup(t)
 // Use a normal event: the special Dec 31 event retires its day ballot.
 const ordinary={...post,id:'2138427656140116437'}
 seed([ordinary])
 const start=await call()
 const vote={id:crypto.randomUUID(),round:start.signal.round,choice:'tomorrow'}
 const result=await call(vote)
 const midnight=Date.parse('2026-12-31T08:00Z')
 t.mock.timers.tick(midnight-now)
 const next=await call()
 assert.equal(next.total,1)
 assert.equal(next.forecast.estimateAt,result.forecast.estimateAt)
 assert.equal(next.forecast.label,'Today?')
 assert.equal((await call({...vote,choice:'later'})).total,1)
 seed([{...ordinary,id:'2138427656140116439',text:'Codex reset soon?',at:new Date(midnight).toISOString()},ordinary],midnight)
 const updated=await call()
 assert.notEqual(updated.signal.round,vote.round)
 assert.equal(updated.total,0)
 assert.equal(updated.history[0].total,1)
 await call(vote,409)
})
test('A timed poll accepts all choices until the deadline without moving the clock or mixing ballots',async t=>{
 const {call,seed,db,now}=setup(t)
 const id=crypto.randomUUID()
 seed()
 const open=await call()
 const guess={id,round:open.signal.round,choice:'tomorrow'}
 await call(guess)
 seed([{...post,text:'Codex reset by 6pm PST today'}],now+1)
 db.exec('CREATE TABLE tibo_chat(id INTEGER PRIMARY KEY,actor TEXT,text TEXT,at INTEGER)')
 db.prepare('INSERT INTO tibo_chat(actor,text,at) VALUES (?,?,?)').run('speaker-id','reset tomorrow',now-1)
 const timed=await call()
 const deadline=Date.parse('2026-12-31T02:00Z')
 assert.equal(timed.signal.questionKind,'announced')
 assert.match(timed.signal.round,/^timed-/)
 assert.equal(timed.signal.confirmedAt,deadline)
 assert.equal(timed.total,0)
 assert.deepEqual(timed.allowed,['today','tomorrow','later','unsure'])
 assert.equal(timed.history[0].round,guess.round)
 assert.equal(timed.history[0].total,1)
 assert.deepEqual(timed.forecast.chatCounts,{today:0,tomorrow:0,later:0,unsure:0})
 assert.equal(timed.forecast.basis,'confirmed')
 assert.equal(timed.forecast.estimateAt,deadline)
 await call(guess,409)
 const vote={id,round:timed.signal.round,choice:'unsure'}
 for(const choice of timed.allowed){
  const current=await call({...vote,choice})
  assert.equal(current.total,1)
  assert.equal(current.counts[choice],1)
  assert.deepEqual(current.forecast,timed.forecast)
  assert.equal(current.weekly.total,0)
 }
 t.mock.timers.tick(deadline-now-1)
 const last=await call({...vote,choice:'today'})
 assert.equal(last.forecast.estimateAt,deadline)
 assert.equal(last.forecast.basis,'confirmed')
 t.mock.timers.tick(1)
 await call(vote,409)
 assert.deepEqual(await call(),{ok:true,now:deadline,signal:null})
 seed([hint()],deadline)
 const closed=await call()
 assert.equal(closed.signal.kind,'event')
 assert.equal(closed.total,0)
 const archived=closed.history.find(row=>row.round===vote.round)
 assert.equal(archived.total,1)
 assert.equal(archived.counts.today,1)
})
