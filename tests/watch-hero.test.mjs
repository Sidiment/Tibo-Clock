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
 '\nreturn {teaWatchSignal,teaWatchWindows,teaWatchForecast,teaWatchTimePoll}')()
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
 const times=engine.teaWatchTimePoll({signal,windows,now})
 const timePoll=times&&{...times,counts:{noon:0,four:0},total:0}
 return {ok:true,now,signal,windows,forecast,counts,total,history:[],timePoll}
}
const copy=v=>[v.label,v.note].join(' ')

test('The Dec 31 bare time gets an estimate label, with no previous poll after expiry',()=>{
 const t=Date.parse('2026-12-31T23:08:00Z')
 const posts=[{id:'2138759663550452084',text:'5pm PST',at:'2026-12-31T22:10:14.680Z'},
   {id:'2138509638547222619',text:'Tomorrow = Reset',at:'2026-12-31T05:36:44.074Z'}]
 const signal=engine.teaWatchSignal({posts},t)
 const forecast=engine.teaWatchForecast(signal,{tomorrow:100},[],t)
 const v=top({signal,forecast},t)
 assert.equal(v.digits,'01:52:00')
 assert.match(v.label,/estimate/i)
 assert.match(v.note,/Dec 31, 5:00 PM PT/)
 assert.equal(top({signal,forecast},Date.parse('2027-01-01T01:00Z')),null)
})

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
test('Dec 30 Tomorrow? keeps the original vote and counts to noon, then 4 PM Pacific',()=>{
 const noon=Date.parse('2026-12-31T20:00Z'),four=Date.parse('2027-01-01T00:00Z')
 for(const data of [watch(denial),watch(denial,{tomorrow:9,later:3,unsure:3})]){
  assert.equal(data.signal.notBefore,midnight)
  const v=top(data,now)
  assert.equal(v.digits,'19:49:00')
  assert.match(v.label,/Tomorrow.*12 PM PT/i)
  assert.match(v.note,/unconfirmed/i)
  assert.equal(top(data,midnight).digits,'12:00:00')
  assert.match(top(data,midnight).label,/Today/)
  assert.equal(top(data,noon-1).digits,'00:00:01')
  assert.equal(top(data,noon).digits,'04:00:00')
  assert.match(top(data,noon).label,/4 PM PT/i)
  assert.equal(top(data,four).digits,'ANYTIME')
  assert.equal(top(data,midnight+86400000),null)
 }
 const later=watch(denial,{tomorrow:2,later:3})
 assert.match(top(later,now).label,/Later/)
 assert.equal(top(later,now).digits,'31:49:00')
 const other=watch({...denial,id:'123456'})
 assert.equal(top(other,now).digits,'07:49:00')
 assert.equal(top(other,midnight).digits,'ANYTIME')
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
test('Time vote overrides a vague date guess, never a confirmed time, and ties do not claim a leader',()=>{
 const d=watch(denial,{tomorrow:7,later:2})
 const choose=(noon,four)=>Object.assign(d.timePoll,{counts:{noon,four},total:noon+four})
 choose(1,3)
 assert.equal(top(d,now).digits,'23:49:00')
 assert.match(top(d,now).note,/75% picked 4 PM PT.*Unconfirmed/)
 assert.equal(top(d,d.timePoll.noonAt).digits,'04:00:00')
 choose(2,2)
 assert.equal(top(d,now).digits,'19:49:00')
 assert.match(top(d,now).note,/Tie/)
 choose(3,1)
 assert.match(top(d,now).note,/75% picked 12 PM PT/)
 assert.equal(top(d,d.timePoll.noonAt).digits,'04:00:00')
 assert.doesNotMatch(top(d,d.timePoll.noonAt).note,/picked/)
 assert.equal(top(d,d.timePoll.fourAt).digits,'ANYTIME')
 d.signal.confirmedAt=six
 d.forecast.label='Tibo’s announced time'
 assert.equal(top(d,now).digits,'01:49:00')
 assert.equal(d.counts.tomorrow,7)
})

test('Only a unique, future evening hour leads the Dec 31 clock and confirmed news supersedes it',()=>{
 const update={id:'2138509638547222619',at:'2026-12-31T05:36:44.074Z',text:'Tomorrow = Reset'}
 const signal=engine.teaWatchSignal({posts:[update]},midnight)
 const windows=engine.teaWatchWindows(signal,midnight)
 const times=engine.teaWatchTimePoll({signal,windows,now:midnight})
 const data={signal,windows,forecast:{basis:'votes',estimateAt:midnight+86400000,label:'Later?'}}
 const choose=(six,seven,other)=>{
  data.timePoll={...times,counts:{six,seven,other},total:six+seven+other}
  return top(data,midnight)
 }
 for(const tally of [[0,0,0],[1,1,0],[0,1,1],[2,2,2],[1,1,3]]){
  const model=choose(...tally)
  assert.equal(model.sixtySeven,true)
  assert.equal(model.digits,'ANYTIME')
  assert.match(model.note,/Unconfirmed/)
 }
 assert.match(choose(1,1,3).note,/Other time/)
 assert.match(choose(1,1,0).note,/tied/)
 assert.equal(choose(2,1,0).digits,'18:00:00')
 assert.equal(top(data,times.sixAt-1).digits,'00:00:01')
 assert.equal(top(data,times.sixAt).digits,'ANYTIME')
 assert.doesNotMatch(top(data,times.sixAt).label,/7 PM/)
 assert.equal(choose(1,3,1).digits,'19:00:00')
 assert.match(top(data,times.sixAt).note,/60% picked 7 PM PT · Unconfirmed/)
 assert.equal(top(data,times.sevenAt).digits,'ANYTIME')
 assert.equal(top(data,signal.closesAt),null)
 data.timePoll.total=6
 assert.equal(top(data,midnight).sixtySeven,false)
 choose(1,3,1)
 data.signal={...signal,round:'event-different'}
 assert.equal(top(data,midnight).sixtySeven,false)
 data.signal={...signal,approximateAt:midnight+3600000}
 assert.equal(top(data,midnight).digits,'01:00:00')
 assert.equal(top(data,midnight).sixtySeven,false)
 data.signal={...signal,confirmedAt:midnight+7200000}
 assert.equal(top(data,midnight).digits,'02:00:00')
 assert.equal(top(data,midnight).sixtySeven,false)
})
