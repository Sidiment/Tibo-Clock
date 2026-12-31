import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import worker from '../worker.mjs'

const source=readFileSync(new URL('../worker.mjs',import.meta.url),'utf8')
const {ttScores}=Function(source.replace('export default {','const handler={')+'\nreturn {ttScores}')()
const when=Date.parse('2026-12-30T17:00:00Z')
const tab=crypto.randomUUID(),work=crypto.randomUUID()
const tick=(event='tick',left=0,key=tab)=>({op:'beat',event,tab:key,work:left?work:'',left})
const board=(period='today',offset=0)=>({op:'board',period,offset})
function setup(t,start=when){
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const DB={
  prepare(q){
   let args=[]
   const run=()=>({results:db.prepare(q).all(...args),success:true})
   return {bind(...values){args=values;return this},run,all:run,first:()=>run().results[0]||null}
  },
  batch(parts){
   db.exec('BEGIN')
   try{const result=parts.map(p=>p.run());db.exec('COMMIT');return result}
   catch(e){db.exec('ROLLBACK');throw e}
  }
 }
 const as=(uid,guest=true)=>(data,elapsed=0)=>ttScores(DB,uid,guest,{metric:'room',keep:true,...data},start+elapsed)
 return {db,DB,as,a:as('first'),b:as('second')}
}

test('Real study API accepts room metric, keeps the old board intact, and omits private state',async t=>{
 const {DB}=setup(t)
 const api=async data=>{
  const r=await worker.fetch(new Request('https://example.org/study',{method:'POST',headers:{
   authorization:'Guest '+'6'.repeat(64),origin:'https://sidiment.github.io','content-type':'application/json'
  },body:JSON.stringify({metric:'room',keep:true,...data})}),{DB})
  assert.equal(r.status,200)
  return r.json()
 }
 assert.equal((await api(board())).total,0)
 assert.ok((await api(tick('start',90000))).ok)
 const {rows,me,total}=await api(board())
 assert.equal(total,1)
 assert.deepEqual(rows[0],me)
 assert.deepEqual(Object.keys(me).sort(),['focusLeft','ms','name','rank','roomLeft','spent'])
 assert.ok(me.focusLeft>0&&me.focusLeft<=90000)
 assert.ok(me.roomLeft>0&&me.roomLeft<=130000)
 const old=await api({...board(),metric:undefined})
 assert.deepEqual(Object.keys(old.me).sort(),['ms','name','rank'])
})
test('Room rank, profile and all time include non-focusing members independently of focus',async t=>{
 const {a,b,db}=setup(t)
 const idle=await a(tick())
 const studious=await b(tick('start',30000),10000)
 assert.equal((await a(tick('leave'),60000)).rank,1)
 assert.equal((await b(tick('leave'),60000)).rank,2)
 for(const period of ['today','all','week']){
  const r=await b(board(period),62000)
  assert.deepEqual(r.rows,[
   {name:idle.name,ms:0,spent:60000,rank:1,roomLeft:0,focusLeft:0},
   {name:studious.name,ms:30000,spent:50000,rank:2,roomLeft:0,focusLeft:0}])
  assert.deepEqual(r.me,r.rows[1])
 }
 const p=await b({op:'profile'},65000)
 assert.equal(p.rank,2)
 assert.equal(p.overall,2)
 assert.equal((await b({op:'profile',metric:undefined},65000)).rank,1)
 assert.equal(db.prepare('SELECT SUM(hours_ms) AS n FROM tt_member').get().n,110000)
})
test('Live read projects ongoing time once, limits each timer, and does not write',async t=>{
 const {a,db}=setup(t),other=crypto.randomUUID()
 await a(tick('start',60000))
 await a(tick('tick',0,other),10000)
 const before=db.prepare('SELECT * FROM tt_member').get()
 const s=await a(board(),55000)
 assert.equal(s.me.spent,55000)
 assert.equal(s.me.ms,55000)
 assert.equal(s.me.roomLeft,85000)
 assert.equal(s.me.focusLeft,5000)
 const later=await a(board(),75000)
 assert.equal(later.me.ms,60000)
 assert.equal(later.me.spent,75000)
 assert.equal(later.me.focusLeft,0)
 assert.deepEqual(db.prepare('SELECT * FROM tt_member').get(),before)
 await a(tick('leave',0,other),80000)
 const final=await a(board(),82000)
 assert.equal(final.me.roomLeft,48000)
 await a(tick('leave'),90000)
 assert.equal((await a(board(),95000)).me.spent,90000)
})
test('Abandoned tabs fall back to saved time after a long gap, including on reconnect',async t=>{
 const {a}=setup(t)
 await a(tick('start',300000))
 await a(tick('tick',270000),30000)
 const shortly=await a(board(),159000)
 assert.equal(shortly.me.roomLeft,1000)
 assert.equal(shortly.me.focusLeft,1000)
 const stale=await a(board(),162000)
 assert.equal(stale.me.roomLeft,0)
 assert.equal(stale.me.focusLeft,0)
 assert.equal(stale.me.spent,30000)
 assert.equal(stale.me.ms,30000)
 await a(tick(),2000000)
 const next=await a(board(),2004000)
 assert.equal(next.me.spent,34000)
 assert.equal(next.me.ms,30000)
})
for(const midnight of ['2026-12-31T08:00:00Z','2026-06-25T07:00:00Z']){
 test('Pacific midnight splits parallel room and focus intervals at '+midnight,async t=>{
  const {a,b}=setup(t,Date.parse(midnight)-20000)
  const old=await a(tick())
  await b(tick('start',60000),5000)
  await a(tick(),10000)
  const previous=await a(board(),15000)
  assert.equal(previous.me.roomLeft,5000)
  assert.equal(previous.rows[1].focusLeft,5000)
  const today=await b(board(),25000)
  assert.equal(today.me.ms,5000)
  assert.equal(today.me.spent,5000)
  const yesterday=await b(board('yesterday'),25000)
  assert.equal(yesterday.me.ms,15000)
  assert.equal(yesterday.me.spent,15000)
  assert.equal(yesterday.me.focusLeft,0)
  assert.equal(yesterday.rows[0].roomLeft,0)
  await a(tick(),26000)
  await b(tick('tick',38000),27000)
  const p=await a({op:'profile'},30000)
  assert.equal(p.yesterdayRank,1)
  assert.equal(p.rank,1)
  assert.equal((await a(board('all'),30000)).me.spent,30000)
  assert.deepEqual((await b(board('yesterday'),30000)).rows,yesterday.rows)
  const winners=await a(board('champions'),30000)
  assert.equal(winners.rows.length,1)
  assert.equal(winners.rows[0].spent,20000)
  assert.equal(winners.rows[0].ms,0)
  assert.equal(winners.rows[0].name,old.name)
  assert.notEqual((await a({...board('champions'),metric:undefined},30000)).rows[0].name,old.name)
  await a({op:'edit',listed:false},31000)
  for(const each of ['today','yesterday','week','all','champions']){
   const view=await a(board(each),32000)
   assert.ok(!JSON.stringify(view).includes(old.name))
   assert.equal(view.me,null)
  }
 })
}
test('Rank ties, self row beyond pagination, lifetime from existing data and no ghost profile',async t=>{
 const {db,a,as}=setup(t)
 await a(tick())
 const insert=db.prepare(`INSERT INTO tt_member(uid,name,day,at,rev,listed,guest,spent,hours_ms,ms,lifetime)
  VALUES (?,?,?,?,?,1,2,?,?,?,?)`)
 for(let n=1;n<=52;n++)insert.run('x'+n,'sample'+n,'2026-12-30',when-200000,'r'+n,n*1000,n*10000,100,500)
 const first=await a(board(),1000)
 assert.equal(first.total,53)
 assert.equal(first.rows.length,50)
 assert.equal(first.nextOffset,50)
 assert.equal(first.me.rank,52)
 const last=await a(board('today',50),1000)
 assert.equal(last.nextOffset,null)
 assert.equal(last.rows.length,3)
 assert.equal(last.rows[2].rank,52)
 const all=await as('reader')(board('all'),1000)
 assert.equal(all.rows[0].spent,520000)
 assert.equal(all.me,null)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM tt_member').get().n,53)
})
