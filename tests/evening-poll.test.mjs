import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import worker from '../worker.mjs'
import {analyze} from '../engine.mjs'
import {forecast} from '../forecast.mjs'

const post={id:'2138509638547222619',at:'2026-12-31T05:36:44.074Z',text:'Tomorrow = Reset'}
const sixAt=Date.parse('2027-01-01T02:00:00Z'),sevenAt=Date.parse('2027-01-01T03:00:00Z')
const round='time67-2138509638547222619-2026-12-30'
const main='event-2138509638547222619-2026-12-30'
const prior='time-2138427656140116438-2026-12-30'
const vote=(choice,id=crypto.randomUUID(),target=round)=>({choice,id,round:target})
const hour={id:'2138759663550452084',at:'2026-12-31T22:10:14.680Z',text:'5pm PST',scores:{relevance:.00417,announced:.01782}}
const fiveAt=Date.parse('2027-01-01T01:00:00Z')

test('A standalone Pacific hour takes over from a matching reset day without repurposing votes',async t=>{
 const {read,db,feed}=setup(t)
 const original=await read(vote('six'))
 await read(vote('later',crypto.randomUUID(),original.weekly.signal.round))
 t.mock.timers.tick(Date.parse(hour.at)-Date.now()+1000)
 const posts=[post,{id:'2138708920264990785',at:'2026-12-31T18:48:36.538Z',text:'Great questions.'},hour]
 feed(posts)
 const next=await read()
 assert.equal(next.signal.source.id,hour.id)
 assert.equal(next.signal.priorId,post.id)
 assert.equal(next.signal.closesAt,fiveAt)
 assert.equal(next.forecast.basis,'context')
 assert.match(next.forecast.label,/estimate/i)
 assert.equal(next.forecast.estimateAt,fiveAt)
 assert.equal(next.timePoll,undefined)
 assert.equal(next.total,0)
 assert.equal(next.weekly.total,1)
 await read(vote('seven'),409)
 assert.equal(db.prepare('SELECT today FROM tt_watch_round WHERE round=?').get(round).today,1)
 const changed=await read(vote('tomorrow',crypto.randomUUID(),next.signal.round))
 assert.equal(changed.forecast.estimateAt,fiveAt)
 assert.equal(forecast({posts},Date.now()).target,fiveAt)
 t.mock.timers.tick(fiveAt-Date.now())
 assert.equal((await read()).signal,null)
})

test('Unrelated, stale, reply and cancelled schedules cannot lend context to a bare hour',()=>{
 const feed={posts:[post,hour]}
 for(const p of [{text:'5pm'},{text:'5pm PST?'},{text:'Demo at 5pm PST'},{text:'5pm PST https://example.org'},{text:'1pm PST'},{author:'someone'}, {isReply:true},{replyTo:'other'},{parentId:'9'},{at:'2027-01-01T17:00:00Z'}]){
  assert.equal(analyze({...hour,...p},feed).inferred,undefined,JSON.stringify(p))
 }
 for(const text of ['Reset canceled','No reset today','Reset called off','There won’t be another reset today','Codex reset by 6pm PST today','Codex usage limits have been reset.']){
  const other={id:'2138708920264990785',at:'2026-12-31T18:48:36.538Z',text}
  assert.equal(analyze(hour,{posts:[hour,post,other]}).inferred,undefined,text)
 }
 const stopped={id:'2138708920264990785',at:'2026-12-31T18:48:36.538Z',text:'Not today',parent:post}
 assert.equal(analyze(hour,{posts:[post,stopped,hour]}).inferred,undefined)
 assert.equal(analyze(hour,{posts:[hour]}).target,undefined)
 assert.equal(analyze(hour,{...feed,observations:[{at:'2026-12-31T20:00Z'}]}).inferred,undefined)
 const another={id:'2140000000000000000',at:'2027-06-03T20:00Z',text:'4:30 PM PT'}
 const anchor={id:'2139999999999999999',at:'2027-06-03T05:00Z',text:'Codex reset tomorrow!'}
 assert.equal(analyze(another,{posts:[another,anchor]}).target,'2027-06-03T23:30:00.000Z')
})

function setup(t){
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-31T18:15:00Z')})
 t.mock.method(globalThis,'fetch',()=>assert.fail('No external calls'))
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec('CREATE TABLE tibo_time(k TEXT PRIMARY KEY,v TEXT NOT NULL)')
 const DB={
  prepare(sql){
   let args=[]
   const run=()=>({results:db.prepare(sql).all(...args)})
   return {bind(...values){args=values;return this},all:run,run,first:()=>run().results[0]}
  },
  batch(statements){
   db.exec('BEGIN')
   try{const rows=statements.map(s=>s.run());db.exec('COMMIT');return rows}
   catch(e){db.exec('ROLLBACK');throw e}
  }
 }
 function feed(posts,observations=[]){
  db.prepare("INSERT OR REPLACE INTO tibo_time VALUES('feed',?)")
   .run(JSON.stringify({checkedAt:new Date().toISOString(),posts,observations}))
 }
 feed([post])
 async function read(item,status=200){
  const request=new Request('https://test.invalid/watch',{method:item?'POST':'GET',
   headers:{Origin:'https://sidiment.github.io','Content-Type':'application/json'},
   body:item&&JSON.stringify(item)})
  const response=await worker.fetch(request,{DB})
  assert.equal(response.status,status)
  return response.json()
 }
 return {db,feed,read}
}

test('Tomorrow = Reset opens a fresh PT time round without assigning any old date or time votes',async t=>{
 const {read,db}=setup(t)
 const first=await read()
 assert.equal(first.signal.round,main)
 assert.equal(first.signal.confirmedAt,null)
 assert.equal(first.signal.approximateAt,null)
 assert.deepEqual(first.timePoll,{round,sixAt,sevenAt,closesAt:sixAt,total:0,counts:{six:0,seven:0,other:0}})
 assert.equal(first.weekly.timePoll,undefined)
 const id=crypto.randomUUID(),week=first.weekly.signal.round
 db.prepare("INSERT INTO tt_watch_round VALUES(?,'time',0,0,16,7,0,0)").run(prior)
 db.prepare("INSERT INTO tt_watch_round VALUES(?,'event',?,?,35,52,6,7)").run(main,first.signal.closesAt,Date.now())
 assert.deepEqual(first.allowed,[])
 await read(vote('tomorrow',id,main),409)
 const before=await read(vote('later',id,week))
 assert.equal(before.total,100)
 assert.equal(before.weekly.total,1)
 assert.equal(before.timePoll.total,0)
 await read(vote('six',id))
 await read(vote('six',id.toUpperCase()))
 await read(vote('seven'))
 await read(vote('other'))
 const tied=await read()
 assert.equal(tied.timePoll.total,3)
 assert.deepEqual(tied.timePoll.counts,{six:1,seven:1,other:1})
 const changed=await read(vote('other',id))
 assert.equal(changed.timePoll.total,3)
 assert.deepEqual(changed.timePoll.counts,{six:0,seven:1,other:2})
 assert.deepEqual(changed.forecast,before.forecast)
 assert.deepEqual(changed.counts,before.counts)
 assert.deepEqual(changed.weekly,before.weekly)
 assert.deepEqual(changed.history,[])
 const old=db.prepare('SELECT today,tomorrow FROM tt_watch_round WHERE round=?').get(prior)
 assert.deepEqual([old.today,old.tomorrow],[16,7])
 for(const target of [prior,main,week])for(const choice of ['six','seven','other'])await read(vote(choice,id,target),409)
 for(const choice of ['today','later','noon','four'])await read(vote(choice,id),409)
 await read(vote('noon',id,prior),409)
 await read(vote('6pm',id),400)
 assert.deepEqual((await read()).timePoll,changed.timePoll)
})

test('The time round freezes at six PT and retains all three totals after key expiry',async t=>{
 const {read,db}=setup(t)
 t.mock.timers.tick(sixAt-Date.now()-1)
 const last=await read(vote('seven'))
 t.mock.timers.tick(1)
 for(const choice of ['six','seven','other'])await read(vote(choice),409)
 assert.equal(db.prepare('DELETE FROM tt_watch_vote WHERE expires<=?').run(Date.now()).changes,1)
 assert.deepEqual((await read()).timePoll,last.timePoll)
 t.mock.timers.tick(sevenAt-Date.now())
 const weekly=await read(vote('tomorrow',crypto.randomUUID(),last.weekly.signal.round))
 assert.deepEqual(weekly.timePoll,last.timePoll)
 t.mock.timers.tick(last.signal.closesAt-Date.now())
 assert.equal((await read()).timePoll,undefined)
 await read(vote('other'),409)
})

test('Newer timing announcements, completed resets, unrelated events and cancellations supersede the evening vote',async t=>{
 const {read,feed}=setup(t)
 const next={id:'2138700000000000000',at:new Date().toISOString()}
 for(const text of ['Codex reset at 5pm PST today','Codex reset around 8pm PST today','Reset cancelled','Reset soon']){
  feed([post,{...next,text}])
  const data=await read()
  assert.equal(data.timePoll,undefined,text)
  await read(vote('other'),409)
 }
 feed([post],[{at:next.at}])
 assert.equal((await read()).signal,null)
 await read(vote('six'),409)
})
