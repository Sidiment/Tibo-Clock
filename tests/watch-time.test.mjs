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
 return {call,seed,db,DB,now}
}

const round='time-2138427656140116438-2026-12-30'
const noonAt=Date.parse('2026-12-31T20:00Z'),fourAt=Date.parse('2027-01-01T00:00Z')
const vote=(choice,id=crypto.randomUUID())=>({round,choice,id})

test('Only the Dec 30 denial opens the secondary 12 PM vs 4 PM Pacific vote',async t=>{
 const {seed,call,now}=setup(t)
 seed()
 const first=await call()
 assert.deepEqual(first.timePoll,{round,noonAt,fourAt,closesAt:noonAt,counts:{noon:0,four:0},total:0})
 assert.equal(first.windows.tomorrow[0],noonAt-12*3600000)
 assert.ok(!first.weekly.timePoll)
 for(const p of [{...post,id:'2138427656140116439'},hint(),{...post,text:'Codex reset around 6pm PST today'},{...post,text:'Codex reset by 6pm PST today'}]){
  seed([p],now+1)
  const next=await call()
  assert.ok(next.signal)
  assert.equal(next.timePoll,undefined)
  assert.equal((await call(vote('four'),409)).error,'round-changed')
 }
 seed([],now+2)
 assert.equal((await call()).timePoll,undefined)
 await call(vote('noon'),409)
})
test('Time vote is independent, idempotent, replaceable and uses separate voter IDs',async t=>{
 const {seed,call,db}=setup(t)
 seed()
 const id=crypto.randomUUID()
 const first=await call()
 const main={id,round:first.signal.round,choice:'tomorrow'},week={id,round:first.weekly.signal.round,choice:'later'}
 await call(main)
 const prior=await call(week)
 for(let n=0;n<2;n++)assert.deepEqual((await call(vote('noon',id))).timePoll.counts,{noon:1,four:0})
 await call(vote('four',id.toUpperCase()))
 const changed=await call(vote('noon'))
 assert.equal(changed.timePoll.total,2)
 assert.deepEqual(changed.timePoll.counts,{noon:1,four:1})
 assert.deepEqual(changed.forecast,prior.forecast)
 assert.deepEqual(changed.counts,prior.counts)
 assert.deepEqual(changed.weekly,prior.weekly)
 assert.deepEqual(changed.history,[])
 const records=db.prepare('SELECT round,voter FROM tt_watch_vote').all()
 assert.equal(new Set(records.map(x=>x.voter)).size,4)
 assert.ok(!JSON.stringify([records,changed]).includes(id))
 const after=await call({...main,choice:'later'})
 assert.deepEqual(after.timePoll,changed.timePoll)
 assert.equal(after.total,1)
})
test('Cross-round choices and unsupported payloads never touch the counters',async t=>{
 const {seed,call,db}=setup(t)
 seed()
 const first=await call()
 for(const choice of ['today','tomorrow','later','unsure'])await call(vote(choice),409)
 for(const choice of ['noon','four'])for(const target of [first.signal.round,first.weekly.signal.round,'time-other']){
  await call({...vote(choice),round:target},409)
 }
 for(const invalid of [vote('later?'),vote('noon;'),vote('4pm'),vote('noon','fake'),{...vote('four'),total:5}])await call(invalid,400)
 for(const table of ['tt_watch_vote','tt_watch_round'])assert.equal(db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n,0)
})
test('A stale Dec 31 feed cannot reopen the original ballot after the evening replacement',async t=>{
 const {seed,call,db,now}=setup(t)
 seed()
 const first=await call(),id=crypto.randomUUID()
 await call({id,round:first.signal.round,choice:'tomorrow'})
 const early=await call(vote('noon',id))
 t.mock.timers.tick(Date.parse('2026-12-31T05:36:44.074Z')-now-1)
 assert.deepEqual((await call()).timePoll,early.timePoll)
 const last=await call(vote('four',id))
 assert.deepEqual(last.timePoll.counts,{noon:0,four:1})
 t.mock.timers.tick(1)
 await call(vote('noon',id),409)
 await call(vote('four'),409)
 const replacement=(await call()).timePoll
 assert.notEqual(replacement.round,last.timePoll.round)
 assert.deepEqual(replacement.counts,{six:0,seven:0,other:0})
 t.mock.timers.tick(noonAt-Date.now())
 assert.equal(db.prepare('DELETE FROM tt_watch_vote WHERE expires<=?').run(Date.now()).changes,1)
 assert.equal(db.prepare('SELECT tomorrow FROM tt_watch_round WHERE round=?').get(round).tomorrow,1)
 assert.deepEqual((await call()).timePoll,replacement)
 t.mock.timers.tick(fourAt-noonAt+1)
 await call({id,round:first.signal.round,choice:'later'},409)
 const following=await call()
 assert.deepEqual(following.timePoll,replacement)
 assert.equal(following.counts.tomorrow,1)
 assert.deepEqual(following.history,[])
 t.mock.timers.tick(first.signal.closesAt-Date.now())
 assert.equal((await call()).timePoll,undefined)
 await call(vote('four'),409)
 seed([hint()],Date.now())
 const next=await call()
 assert.deepEqual(next.history.map(h=>h.round),[first.signal.round])
 assert.equal(next.timePoll,undefined)
 assert.deepEqual(next.weekly.history,next.history)
})
test('Replacing the feed during a time vote rejects it atomically',async t=>{
 const {seed,call,DB,db,now}=setup(t)
 seed()
 await call()
 const batch=DB.batch
 DB.batch=stmts=>{seed([hint()],now+1);return batch(stmts)}
 await call(vote('noon'),409)
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tt_watch_vote').get().n,0)
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tt_watch_round').get().n,0)
})
