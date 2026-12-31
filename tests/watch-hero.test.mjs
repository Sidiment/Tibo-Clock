import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const app=readFileSync(new URL('../app.mjs',import.meta.url),'utf8')
const start=app.indexOf('function teaWatchTop(')
const end=Math.min(...['function teaWatchView(','// Hero end'].map(mark=>app.indexOf(mark,start)).filter(i=>i>start))
assert.ok(start>=0&&Number.isFinite(end),'Countdown helper should be independently callable')
const {teaWatchTop:top}=runInNewContext(app.slice(start,end)+'\n;({teaWatchTop})',{})
const worker=readFileSync(new URL('../worker.mjs',import.meta.url),'utf8')
const engine=Function(worker.replace('export default {','const handler={')+
 '\nreturn {teaWatchSignal,teaWatchWindows,teaWatchForecast}')()
const at='2026-12-31T00:10:57.945Z',now=Date.parse('2026-12-31T00:11:00Z')
const midnight=Date.parse('2026-12-31T08:00Z'),six=Date.parse('2026-12-31T02:00Z')
const denial={id:'2138427656140116438',at,text:'Not today, not today',isReply:true,
 parent:{text:'burn all your Codex usage, i have a feeling we may be getting another Tibo reset anytime now'}}
const post=text=>({id:'1234',at,text})
function watch(p,votes={},chat=[]){
 const signal=engine.teaWatchSignal({posts:p?[p]:[]},now)
 const windows=engine.teaWatchWindows(signal,now)
 const counts={today:0,tomorrow:0,later:0,unsure:0,...votes}
 const forecast=engine.teaWatchForecast(signal,counts,chat,now)
 const total=Object.values(counts).reduce((sum,n)=>sum+n,0)
 return {ok:true,now,signal,windows,forecast,counts,total,history:[]}
}
const copy=v=>[v.label,v.note].join(' ')

test('No hero countdown for an absent event, a weekly forecast or an expired signal',()=>{
 assert.equal(top(null,now),null)
 const weekly=watch(null,{later:20})
 assert.ok(weekly.forecast.estimateAt>now)
 assert.equal(top(weekly,now),null)
 const live=watch(denial)
 assert.equal(top(live,live.signal.closesAt),null)
})
test('A timed announcement follows the actual deadline, not the poll',()=>{
 const data=watch(post('Codex reset by 6pm PST today'),{tomorrow:70})
 assert.equal(data.signal.confirmedAt,six)
 assert.equal(top(data,now).digits,'01:49:00')
 assert.match(top(data,now).label,/deadline/i)
 assert.equal(top(data,six-1).digits,'00:00:01')
 assert.equal(top(data,six),null)
})
test('A time qualified by “around” is visibly an estimate',()=>{
 const data=watch(post('Codex reset around 6pm PST today'),{tomorrow:70})
 assert.equal(data.signal.approximateAt,six)
 assert.equal(data.signal.confirmedAt,null)
 const v=top(data,now)
 assert.equal(v.digits,'01:49:00')
 assert.match(copy(v),/around|approx|estimate|rough|about/i)
})
test('Not today counts to Pacific midnight as a boundary and becomes ANYTIME when it arrives',()=>{
 const data=watch(denial)
 assert.equal(data.signal.notBefore,midnight)
 assert.equal(data.forecast.estimateAt,null)
 const v=top(data,now)
 assert.equal(v.digits,'07:49:00')
 assert.match(v.label,/midnight PT/i)
 assert.match(v.note,/no reset time confirmed|unconfirmed/i)
 assert.equal(top(data,midnight).digits,'ANYTIME')
})
test('Only an actual poll or chat estimate supplies a time for a vague hint',()=>{
 const hint=post('Reset soon')
 assert.equal(top(watch(hint),now).digits,'ANYTIME')
 const votes=watch(hint,{tomorrow:3})
 const chat=watch(hint,{},['a','b'].map(actor=>({actor,text:'reset tomorrow',at:now})))
 assert.equal(votes.forecast.basis,'votes')
 assert.equal(chat.forecast.basis,'chat')
 for(const data of [votes,chat]){
  assert.equal(data.forecast.estimateAt,midnight)
  const v=top(data,now)
  assert.equal(v.digits,'07:49:00')
  assert.match(v.label,data===chat?/chat guess/i:/poll guess/i)
  assert.match(v.note,/window.*unconfirmed/i)
  assert.equal(top(data,midnight).digits,'ANYTIME')
 }
})
