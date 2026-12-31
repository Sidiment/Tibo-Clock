import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {setImmediate as settle} from 'node:timers/promises'
import worker from '../worker.mjs'

const start=Date.parse('2026-12-31T01:59:57Z')
function fixture(t){
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec('CREATE TABLE tibo_time(k TEXT PRIMARY KEY,v TEXT NOT NULL); CREATE TABLE tibo_presence(id TEXT PRIMARY KEY,seen INTEGER NOT NULL)')
 const log=[]
 let fail=false
 const DB={
  prepare(sql){
   let args=[]
   function run(){
    log.push(sql)
    const cmd=db.prepare(sql)
    return cmd.columns().length?{results:cmd.all(...args)}:{meta:cmd.run(...args)}
   }
   return {bind(...v){args=v;return this},run,all:run,first(){return run().results[0]}}
  },
  async batch(stmts){
   if(fail){fail=false;throw Error('temporary outage')}
   db.exec('BEGIN')
   try{const result=stmts.map(s=>s.run());db.exec('COMMIT');return result}
   catch(e){db.exec('ROLLBACK');throw e}
  }
 }
 function request(path,body,accept='application/json'){
  return worker.fetch(new Request('https://example.test/'+path,{
   method:body?'POST':'GET',headers:{Origin:'https://sidiment.github.io','Content-Type':'application/json',Accept:accept},
   body:body&&JSON.stringify(body)
  }),{DB})
 }
 async function json(path,body){
  const r=await request(path,body)
  assert.equal(r.status,200)
  return r.json()
 }
 function feed(text){
  const post={id:'2138427656140116438',text,at:new Date(start-60000).toISOString()}
  db.prepare("INSERT OR REPLACE INTO tibo_time VALUES('feed',?)").run(JSON.stringify({posts:[post],checkedAt:post.at}))
 }
 return {db,request,json,feed,calls:re=>log.filter(s=>re.test(s)).length,failNext:()=>{fail=true}}
}

test('Concurrent poll reads share aggregate tables, never a ballot, server time or expired signal',async t=>{
 t.mock.timers.enable({apis:['Date'],now:start})
 const a=fixture(t),b=fixture(t)
 for(const x of [a,b])x.feed('Codex reset by 6pm PST today')
 const read=()=>a.json('watch')
 const first=await read()
 const id=crypto.randomUUID(),round=first.signal.round
 assert.equal(first.signal.confirmedAt,start+3000)
 await a.json('watch',{id,round,choice:'today'})
 const scans=()=>a.calls(/SELECT \* FROM tt_watch_round WHERE round IN/)
 const n=scans()
 const batch=await Promise.all(Array.from({length:8},read))
 assert.equal(scans()-n,1)
 for(const snap of batch){
  assert.equal(snap.counts.today,1)
  assert(!JSON.stringify(snap).includes(id))
 }
 assert.equal((await b.json('watch')).total,0)
 t.mock.timers.tick(1000)
 assert.equal((await read()).now,Date.now())
 assert.equal(scans()-n,1)
 await a.json('watch',{id,round,choice:'later'})
 assert.deepEqual((await read()).counts,{today:0,tomorrow:0,later:1,unsure:0})
 t.mock.timers.tick(2000)
 assert.equal((await read()).signal,null)
 assert.equal((await a.request('watch',{id,round,choice:'tomorrow'})).status,409)
})

test('Room reads respect exact seat expiry, entries, exits, binding isolation and retries',async t=>{
 t.mock.timers.enable({apis:['Date'],now:start})
 const a=fixture(t),b=fixture(t)
 const id=crypto.randomUUID(),read=()=>a.json('presence')
 const scans=()=>a.calls(/MIN\(seen\)/)
 assert.equal((await read()).online,0)
 await a.json('presence',{id,voice:true})
 const all=await Promise.all(Array.from({length:6},read))
 assert.equal(scans(),2)
 for(const frame of all){
  assert.equal(frame.online,1)
  assert.deepEqual(Object.keys(frame).sort(),['online','readers','windowSeconds'])
 }
 assert.equal((await b.json('presence')).online,0)
 t.mock.timers.tick(59999)
 assert.equal((await read()).online,1)
 t.mock.timers.tick(1)
 assert.equal((await read()).online,0)
 await a.json('presence',{id})
 assert.equal((await read()).online,1)
 assert.equal((await a.request('presence',{id,leave:true})).status,204)
 a.failNext()
 assert.equal((await a.request('presence')).status,503)
 assert.equal((await read()).online,0)
})

test('Concurrent streams share only a count sample, keeping speech ownership private',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:start})
 const a=fixture(t)
 const alice=crypto.randomUUID(),bob=crypto.randomUUID()
 const connect=async(id,voice)=>(await a.request('presence',{id,voice},'application/x-ndjson')).body.getReader()
 const frame=async reader=>JSON.parse(new TextDecoder().decode((await reader.read()).value))
 const readers=[await connect(alice,true),await connect(bob,true),await connect(crypto.randomUUID(),false)]
 await Promise.all(readers.map(frame))
 await a.json('chat',{seat:alice,token:crypto.randomUUID(),text:'Hello'})
 t.mock.timers.tick(10000)
 await settle()
 const [own,peer,silent]=await Promise.all(readers.map(frame))
 assert.equal(a.calls(/SELECT 'room:count'/),1)
 assert.equal(own.speech[0].mine,true)
 assert.equal(peer.speech[0].mine,false)
 assert.equal(own.online,3)
 assert.equal(peer.online,3)
 assert.deepEqual(silent,{online:3,readers:own.readers,windowSeconds:60})
 assert(!('sampleAt' in own))
 await Promise.all(readers.map(r=>r.cancel()))
})
