import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import worker from '../worker.mjs'

const stamp=Date.parse('2026-12-31T04:13:28.992Z')
const cutoff=Date.parse('2027-01-01T08:00Z')
const earlier={id:'2138427656140116438',at:'2026-12-31T00:10:57.945Z',text:'Not today, not today',
 parent:{text:'Will we get a Codex reset soon?'}}
const update={id:'2138488687654748540',at:new Date(stamp).toISOString(),
 text:'I had already scheduled another one. See you tomorrow.'}
const latest={id:'2138490146693820855',at:'2026-12-31T04:19:16.000Z',text:'@LDT0545 it’s okay tobi'}
const origin='https://sidiment.github.io'
function get(DB,body){
 return worker.fetch(new Request('https://example.test/watch',{method:body?'POST':'GET',
  headers:{Origin:origin,'Content-Type':'application/json'},body:body&&JSON.stringify(body)}),{DB})
}
async function read(DB,body){
 const r=await get(DB,body)
 assert.equal(r.status,200)
 return r.json()
}
function database(t){
 const store=new DatabaseSync(':memory:')
 t.after(()=>store.close())
 store.exec('CREATE TABLE tibo_time(k TEXT PRIMARY KEY,v TEXT NOT NULL)')
 const DB={
  prepare(sql){
   let args=[]
   const run=()=>({results:store.prepare(sql).all(...args)})
   return {bind(...v){args=v;return this},run,all:run,first(){return run().results[0]}}
  },
  batch(q){
   store.exec('BEGIN')
   try{const result=q.map(s=>s.run());store.exec('COMMIT');return result}
   catch(e){store.exec('ROLLBACK');throw e}
  }
 }
 const feed=(posts,observations=[])=>store.prepare("INSERT OR REPLACE INTO tibo_time VALUES('feed',?)")
  .run(JSON.stringify({checkedAt:new Date(Date.now()).toISOString(),posts,observations}))
 return {DB,feed}
}
test('Dec 31 follow-up updates evidence without resetting date, time or weekly ballots',async t=>{
 t.mock.timers.enable({apis:['Date'],now:stamp-1000})
 t.mock.method(globalThis,'fetch',()=>assert.fail('Unexpected network request'))
 const {DB,feed}=database(t)
 feed([earlier])
 const first=await read(DB)
 assert.equal(first.signal.source.id,earlier.id)
 const id=crypto.randomUUID()
 const vote=(round,choice)=>read(DB,{id,round,choice})
 await vote(first.signal.round,'tomorrow')
 await vote(first.timePoll.round,'four')
 const prior=await vote(first.weekly.signal.round,'later')
 t.mock.timers.tick(600000)
 assert.equal((await read(DB)).signal.source.id,update.id)
 feed([earlier,{...update,text:'An update about the last reset. '+update.text},latest])
 const snapshot=await read(DB)
 assert.equal(snapshot.signal.round,first.signal.round)
 assert.equal(snapshot.signal.source.id,update.id)
 assert.equal(snapshot.signal.source.at,update.at)
 assert.equal(snapshot.signal.source.text,update.text)
 assert.equal(snapshot.signal.confirmedAt,null)
 assert.equal(snapshot.signal.approximateAt,null)
 assert.equal(snapshot.signal.notBefore,Date.parse('2026-12-31T08:00Z'))
 assert.equal(snapshot.signal.closesAt,cutoff)
 assert.deepEqual(snapshot.counts,prior.counts)
 assert.deepEqual(snapshot.timePoll,prior.timePoll)
 assert.deepEqual(snapshot.weekly.counts,prior.weekly.counts)
 assert.deepEqual((await vote(snapshot.timePoll.round,'noon')).timePoll.counts,{noon:1,four:0})
 feed([update,{...latest,text:'Codex reset by 10pm PST today'}])
 assert.equal((await read(DB)).signal.confirmedAt,Date.parse('2026-12-31T06:00Z'))
 feed([update,{...latest,text:'Reset cancelled'}])
 assert.equal((await read(DB)).signal,null)
 feed([update],[{at:latest.at}])
 assert.equal((await read(DB)).signal,null)
 t.mock.timers.tick(cutoff-Date.now())
 feed([earlier,update])
 assert.equal((await read(DB)).signal,null)
})

const outage=()=>({prepare(){throw Error('D1 unavailable')}})
test('Outage fallback contains only verified evidence, no totals or voting, never runs outside the event',async t=>{
 t.mock.timers.enable({apis:['Date'],now:stamp-1})
 const network=t.mock.method(globalThis,'fetch',async()=>{throw Error('offline')})
 const DB=outage()
 assert.equal((await get(DB)).status,503)
 assert.equal(network.mock.callCount(),0)
 t.mock.timers.tick(1)
 const data=await read(DB)
 assert.equal(data.readOnly,true)
 assert.equal(data.signal.source.id,update.id)
 assert.equal(data.total.toLocaleString(),'—')
 assert.deepEqual(data.allowed,[])
 assert.deepEqual(data.counts,{})
 assert.equal(data.timePoll,undefined)
 assert.equal(data.weekly,undefined)
 assert.equal(data.forecast.estimateAt,null)
 const resp=await get(DB,{id:crypto.randomUUID(),round:data.signal.round,choice:'tomorrow'})
 assert.equal(resp.status,503)
 assert.equal((await resp.json()).ok,false)
 t.mock.timers.tick(12000)
 assert.equal((await read(DB)).now,Date.now())
 assert.equal(network.mock.callCount(),1)
 t.mock.timers.tick(cutoff-Date.now())
 assert.equal((await get(DB)).status,503)
 assert.equal(network.mock.callCount(),1)
})
test('Public updates during outage respect newer announcements and observed resets',async t=>{
 t.mock.timers.enable({apis:['Date'],now:stamp+600000})
 const DB=outage()
 const post={id:latest.id,url:'https://x.com/thsottiaux/status/'+latest.id,text:'Codex reset by 10pm PST today'}
 const data={profile:{handle:'thsottiaux'},tweets:[post],events:[],fetched_at:new Date(Date.now()).toISOString()}
 t.mock.method(globalThis,'fetch',async()=>Response.json(data))
 const confirmed=await read(DB)
 assert.equal(confirmed.signal.source.id,latest.id)
 assert.equal(confirmed.signal.confirmedAt,Date.parse('2026-12-31T06:00Z'))
 assert.equal(confirmed.readOnly,true)
 data.events.push({...post,type:'reset',scope:'global',observation_result:'reset_observed',observed_at:new Date(Date.now()).toISOString()})
 t.mock.timers.tick(30001)
 assert.equal((await read(DB)).signal,null)
 data.stale=true
 data.events=[]
 data.tweets=[]
 t.mock.timers.tick(30001)
 assert.equal((await read(DB)).signal,null)
})
