const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8')
const repo=read('../app.mjs')
const format=repo.slice(repo.indexOf('function teaShortTime(ms)'),repo.indexOf('function teaInvitation('))
const code=repo.slice(repo.indexOf('// Personal yearbook.'))
const env={}
vm.runInNewContext(code,env)
const recap=env.ttYearSummary
const day=(date,ms=60000,spent=2*ms,sessions=1)=>({date,ms,spent,sessions})
test('Pacific year boundaries, future records and invalid dates',()=>{
 const data=recap(2026,[day('2025-12-31'),day('2026-01-01'),day('2026-12-31'),day('2026-02-29'),day('2026-13-01'),day('2026-12-15',4200000),null,{}],'2026-12-30')
 assert.equal(data.ms,4260000);assert.equal(data.active,2)
 assert.equal(data.best.date,'2026-12-15');assert.equal(data.months[11],4200000)
 assert.equal(data.months[0],60000);assert.equal(data.months.reduce((a,b)=>a+b),data.ms)
})
test('de-duplicate snapshots and calculate each metric without summing shared time twice',()=>{
 const data=recap(2026,[day('2026-05-21',60000,180000,3),day('2026-05-21',90000,120000,1),day('2026-04-21',0,50000,0)],'2026-06-30')
 assert.equal(data.active,1);assert.equal(data.spent,230000);assert.equal(data.ms,90000);assert.equal(data.sessions,3)
})
test('best day ties use earliest date, streak uses one minute minimum and whole calendar days',()=>{
 const data=recap(2028,[day('2028-03-03'),day('2028-03-02',59999),day('2028-03-01'),day('2028-02-28'),day('2028-02-29')],'2028-04-01')
 assert.equal(data.active,5);assert.equal(data.longest,3);assert.equal(data.best.date,'2028-02-28')
})
test('year-end decoration applies only to the year just closing or closed',()=>{
 for(const date of ['2026-12-25','2026-12-31','2027-01-01','2027-01-07'])assert.equal(recap(2026,[],date).festive,true)
 for(const date of ['2026-01-07','2026-12-24','2027-01-08'])assert.equal(recap(2026,[],date).festive,false)
})
function render({today='2026-12-30',year=2026,days=[],canvas=true,cat=true}={}){
 const choices=[],draws=[],downloads=[]
 const ctx={fillRect(...nums){assert.ok(nums.every(Number.isFinite))},fillText(s){draws.push(s)},createRadialGradient(){return {addColorStop(){}}},drawImage(){draws.push('cat')}}
 const el=tag=>({tag,children:[],append(...args){this.children.push(...args)},replaceChildren(...args){this.children=args},
  setAttribute(k,v){this[k]=v},getContext:()=>canvas?ctx:null,toDataURL:()=>'data:image/png;base64,AAAA',click(){if(this.download)downloads.push([this.download,this.href]);else this.onclick?.()},remove(){}})
 const root=el('section')
 const scope={document:{body:el('body'),createElement:el,getElementById:()=>cat?{querySelector(){return {width:24,height:18}}}:null}}
 vm.runInNewContext(format+code,scope)
 scope.ttRenderYear(root,{year,today,days,name:'tibo108',onChange:y=>choices.push(y)})
 const [row,card,caption]=root.children
 return {choices,draws,downloads,card,caption,row,...{selector:row.children[0],save:row.children[1]}}
}
test('current year, empty day and private PNG download',()=>{
 const {draws,downloads,card,selector,save,caption}=render()
 assert.equal(card.width,1080);assert.equal(card.height,810);assert.equal(selector.tag,'strong')
 assert.match(caption.textContent,/Start a work timer/)
 assert.ok(draws.includes('0m'));assert.ok(draws.includes('cat'))
 assert.equal(downloads.length,0);save.click()
 assert.deepEqual(downloads,[['Tibo-Time-2026.png','data:image/png;base64,AAAA']])
})
test('switch to historical years and skip unavailable dates',()=>{
 const {selector,choices,card,draws,caption}=render({today:'2029-01-04',year:2028,days:[day('2028-12-31',1500000)],cat:false})
 assert.deepEqual(selector.children.map(b=>b.textContent),['2029','2028','2027','2026'])
 selector.children[1].click()
 assert.deepEqual(choices,[])
 selector.children[3].click()
 assert.deepEqual(choices,[2026])
 assert.match(card['aria-label'],/Dec 31/);assert.match(caption.textContent,/1 day/)
 assert.ok(draws.includes('25m'));assert.ok(!draws.includes('cat'))
})
test('text fallback when canvas unavailable',()=>{
 const {save,card}=render({canvas:false,days:[day('2026-12-12')]})
 assert.equal(save.hidden,true);assert.match(card.textContent,/1m focused/);assert.match(card.textContent,/Dec 12/)
})
