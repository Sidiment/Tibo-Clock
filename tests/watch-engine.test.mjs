import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const worker=readFileSync(new URL('../worker.mjs',import.meta.url),'utf8')
const {teaWatchSignal:signal,teaWatchForecast:forecast,teaWatchWindows:windows}=
 Function(worker.replace('export default {','const handler={')+'\nreturn {teaWatchSignal,teaWatchForecast,teaWatchWindows}')()
const at='2026-12-31T00:10:57.945Z',now=Date.parse(at)+300000
const first={id:'2138427656140116438',at,text:'Not today, not today',isReply:true,
 parent:{text:'burn all your Codex usage, i have a feeling we may be getting another Tibo reset anytime now'}}
const cur=()=>signal({posts:[first]},now)
const laterPost=text=>({text,id:'1234',at:new Date(now-2000).toISOString()})
const chat=(actor,text,when=now)=>({actor,text,at:when})

test('A contextual denial bars today without manufacturing a reset time',()=>{
 const e=cur()
 assert.equal(e.kind,'event')
 assert.equal(e.questionKind,'tomorrow')
 assert.equal(e.source.at,at)
 assert.equal(e.source.url,'https://x.com/thsottiaux/status/'+first.id)
 assert.equal(e.notBefore,Date.parse('2026-12-31T08:00Z'))
 assert.equal(e.confirmedAt,null)
 const f=forecast(e,{today:77},[chat('x','reset today')],now)
 assert.equal(f.estimateAt,null)
 assert.equal(f.chatCounts.today,0)
 assert.equal(f.basis,'none')
 assert.equal(f.label,'Tomorrow?')
 const prediction=forecast(e,{tomorrow:1},[],now)
 assert.equal(prediction.estimateAt,e.notBefore)
 assert.equal(prediction.estimateEnd,Date.parse('2027-01-01T08:00Z'))
 assert.equal(prediction.basis,'votes')
 const next=signal({posts:[first]},e.notBefore)
 assert.equal(e.round,next.round)
 const rolled=forecast(next,{tomorrow:1},[],e.notBefore)
 assert.equal(rolled.label,'Today?')
 assert.equal(rolled.estimateAt,prediction.estimateAt)
 assert.equal(next.kind,'event')
 assert.equal(next.questionKind,'day')
 assert.equal(signal({posts:[first]},e.closesAt).kind,'weekly')
})

test('No stale, unrelated or superseded posts, calendar guesses or private reset claims',()=>{
 for(const p of [{...first,parent:{text:'Factory reset?'}},{...first,parent:null},{...first,author:'other'},
  {...first,at:new Date(now+100).toISOString()},laterPost('Reset your password tomorrow')]){
  assert.equal(signal({posts:[p]},now).kind,'weekly')
 }
 assert.equal(signal({posts:[first]},now+8*86400000).kind,'weekly')
 assert.equal(signal({posts:[first],observations:[{at:new Date(now).toISOString()}]},now).kind,'weekly')
 for(const p of [laterPost('The reset is rolling out now'),laterPost('Reset cancelled')]){
  assert.equal(signal({posts:[first,p]},now).kind,'weekly')
 }
})
test('Model-backed hints are not official. An explicit future deadline overrides vote totals',()=>{
 const p=laterPost('Big things coming for your Codex quota')
 assert.equal(signal({posts:[p]},now).kind,'weekly')
 p.scores={relevance:.97,announced:.84}
 assert.equal(signal({posts:[p]},now).kind,'weekly')
 p.text+=' soon'
 assert.equal(signal({posts:[p]},now).questionKind,'soon')
 assert.equal(signal({posts:[p]},now).kind,'event')
 assert.equal(signal({posts:[p]},now).confirmedAt,null)
 const reset=laterPost('Codex reset by 6pm PST today')
 const e=signal({posts:[first,reset]},now)
 assert.equal(e.questionKind,'announced')
 assert.equal(e.confirmedAt,Date.parse('2026-12-31T02:00Z'))
 const f=forecast(e,{tomorrow:234},[],now)
 assert.equal(f.basis,'confirmed')
 assert.equal(f.estimateAt,e.confirmedAt)
 assert.equal(signal({posts:[reset]},e.confirmedAt).kind,'weekly')
})
test('Local public chat uses only recent, distinct guesses, and cannot override the poll',()=>{
 const e=cur(),rows=[
  chat('reader-a','I think tomorrow'),chat('reader-a','reset later this week',now-1),
  chat('reader-b','maybe a reset tomorrow'),chat('reader-c','明天重置',now-1800001),
  chat('reader-d','no reset tomorrow'),chat('reader-e','homework tomorrow'),
  chat('reader-f','reset tonight or tomorrow?'),chat('reader-g','reset tomorrow',now+123)]
 const f=forecast(e,{},rows,now)
 assert.deepEqual(f.chatCounts,{today:0,tomorrow:2,later:0,unsure:0})
 assert.equal(f.basis,'chat')
 assert.doesNotMatch(JSON.stringify(f),/reader-|homework|I think/)
 assert.equal(forecast(e,{},rows.slice(0,2),now).basis,'none')
 assert.equal(forecast(e,{tomorrow:1,later:1},rows,now).basis,'chat')
 assert.equal(forecast(e,{tomorrow:1,later:2},rows,now).basis,'votes')
 assert.equal(forecast(e,{tomorrow:1,unsure:2},rows,now).estimateAt,null)
})
test('Weekly PT ballots hold through DST and expire Monday. Chat resolves days at send time',()=>{
 const monday=Date.parse('2027-03-08T08:00Z')
 const e=signal({},monday)
 assert.equal(e.round,'weekly-2027-03-08')
 assert.equal(e.closesAt,Date.parse('2027-03-15T07:00Z'))
 assert.equal(signal({},e.closesAt-1).round,e.round)
 assert.notEqual(signal({},e.closesAt).round,e.round)
 const when=Date.parse('2027-03-11T08:05Z')
 const f=forecast(e,{today:15,tomorrow:2},[chat('x','reset today',when-600000)],when)
 assert.equal(f.chatCounts.tomorrow,1)
 assert.equal(f.estimateAt,windows(e,when).tomorrow[0])
 assert.equal(f.estimateEnd,Date.parse('2027-03-12T08:00Z'))
 const fall=signal({},Date.parse('2026-11-01T04:00Z'))
 assert.equal(fall.closesAt,Date.parse('2026-11-02T08:00Z'))
})

test('Timing questions need reset context and cannot recycle a quoted post',()=>{
 const parent={text:'Is there another Codex reset?'}
 const scores={relevance:.99,announced:.99}
 for(const p of [
  {...laterPost('My meeting is tomorrow'),parent},
  {...laterPost('Pizza arrives soon!'),parent},
  laterPost('When is a good time?'),laterPost('Reset the timer tomorrow'),
  laterPost('Reset the browser tomorrow'),laterPost('We will reset'),laterPost('Codex is coming soon'),
  {...laterPost('@someone Reset tomorrow!'),parent:{text:'Reset tomorrow'}},
  laterPost('RT @someone Reset tomorrow'),laterPost('“Codex reset tomorrow”'),
  laterPost('Codex reset around 4pm PT yesterday')
 ]){
  assert.equal(signal({posts:[{...p,scores}]},now).questionKind,'weekly',p.text)
 }
 for(const [text,expected] of [['When is a good time?','anytime'],['Maybe soon','soon'],['Tomorrow?','tomorrow'],['Tonight?','day']]){
  const s=signal({posts:[{...laterPost(text),parent}]},now)
  assert.equal(s.questionKind,expected,text)
  assert.equal(s.confirmedAt,null)
 }
})
test('Approximate times remain guesses. A later vague post cannot overwrite a precise time',()=>{
 for(const text of ['Codex reset around 6pm PST today','Codex reset in about 2 hours','Codex reset at ~6pm PT tonight']){
  const e=signal({posts:[laterPost(text)]},now)
  assert.equal(e.kind,'event',text)
  assert.notEqual(e.questionKind,'announced')
  assert.equal(e.confirmedAt,null)
 }
 const reset={...laterPost('Codex reset at 6pm PST today'),id:'9876',at}
 const e=signal({posts:[reset,laterPost('Reset soon')]},now)
 assert.equal(e.source.id,reset.id)
 assert.equal(e.questionKind,'announced')
 assert.equal(signal({posts:[reset,laterPost('No reset today')]},now).questionKind,'tomorrow')
})
