import {webcrypto} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {test,mock,after} from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker.mjs'
const clientId='1234567890-integrationfixture.apps.googleusercontent.com'
const db=new DatabaseSync(':memory:')
const d1={
 prepare(q){
  let args=[]
  const run=()=>{const stmt=db.prepare(q);return {results:stmt.all(...args),success:true}}
  return {bind(...values){args=values;return this},run,first(){return run().results[0]||null},all:run}
 },
 batch(stmts){db.exec("BEGIN");try{const r=stmts.map(s=>s.run());db.exec("COMMIT");return r}catch(e){db.exec("ROLLBACK");throw e}}
}
const key=await webcrypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify'])
const publicKey=await webcrypto.subtle.exportKey('jwk',key.publicKey)
Object.assign(publicKey,{kid:'abc',use:'sig'})
const host='https://sidiment.github.io'
mock.method(globalThis,'fetch',async url=>{
 assert.equal(url,'https://www.googleapis.com/oauth2/v3/certs')
 return Response.json({keys:[publicKey]})
})
after(()=>{mock.restoreAll();db.close()})
const guest='Guest '+'a'.repeat(64),other='Guest '+'b'.repeat(64)
async function call(data,auth=guest,origin=host,client=clientId){
 const r=await worker.fetch(new Request('https://tibo-time.example/study',{method:'POST',headers:{origin,'content-type':'application/json',authorization:auth},body:JSON.stringify(data)}),{DB:d1,GOOGLE_CLIENT_ID:client})
 const reply=await r.json()
 return Object.assign(reply,{status:r.status})
}
const encode=val=>Buffer.from(JSON.stringify(val)).toString('base64url')
async function sign(nonce,extra={}){
 const now=Math.floor(Date.now()/1000)
 const payload=encode({alg:'RS256',kid:'abc'})+'.'+encode({aud:clientId,iss:'https://accounts.google.com',sub:'test-person-123',nonce,iat:now,exp:now+3600,...extra})
 return payload+'.'+Buffer.from(await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,Buffer.from(payload))).toString('base64url')
}
test('Worker handles preflight and only advertises its own configured Web client',async()=>{
 const preflight=await worker.fetch(new Request('https://tibo-time.example/study',{method:'OPTIONS',headers:{origin:host}}),{DB:d1})
 assert.equal(preflight.status,204)
 assert.equal(preflight.headers.get('access-control-allow-origin'),host)
 assert.match(preflight.headers.get('access-control-allow-headers'),/Authorization/i)
 for(const setting of [null,'','invalid','https://example.org','unrelated.apps.googleusercontent.com']){
  const disabled=await call({op:'challenge',clientId},guest,host,setting)
  assert.equal(disabled.error,'google-disabled')
  assert.equal(disabled.clientId,undefined)
  assert.equal(disabled.nonce,undefined)
 }
 assert.equal((await call({op:'profile'},guest,host,'')).guest,true)
 const result=await call({op:'challenge',clientId:'other'})
 assert.equal(result.clientId,clientId)
 const proof={op:'google',nonce:result.nonce,claim:false,credential:await sign(result.nonce),clientId}
 assert.equal((await call(proof,guest,host,'123-other.apps.googleusercontent.com')).status,401)
 assert.equal((await call(proof,guest,host,'')).ok,false)
})
test('unauthenticated and cross-origin requests fail closed',async()=>{
 assert.equal((await call({op:'profile'},guest,'https://other.test')).status,403)
 assert.equal((await call({op:'profile'},'')).status,401)
 assert.equal((await call({op:'profile'},'Bearer '+'c'.repeat(64))).status,401)
 assert.equal((await call({op:'claim',from:'other'})).status,400)
 assert.equal((await call({op:'profile',uid:'other'})).status,400)
 assert.equal((await call({op:'profile',name:'x'.repeat(10000)})).status,413)
})
test('audience, expiration, nonce, issuer and signature checks precede sign in',async()=>{
 const {nonce}=await call({op:'challenge'})
 assert.equal(nonce.length,64)
 const login=credential=>call({op:'google',nonce,claim:false,credential})
 for(const extra of [{aud:'other'},{exp:1},{iss:'https://other.test'},{azp:'other'},{nonce:'other'},{iat:20}]){
  assert.equal((await login(await sign(nonce,extra))).status,401)
 }
 assert.equal((await login('broken')).status,401)
 const token=await sign(nonce)
 assert.equal((await login(token.split('.').slice(0,2).join('.')+'.AAAA')).status,401)
 assert.equal((await call({op:'google',nonce,claim:false,credential:token},other)).status,401)
})
test('verified identity, one-time claim, non-public account, cross-device login and logout',async()=>{
 const initial=await call({op:'profile'})
 assert(initial.ok&&initial.guest)
 const {nonce}=await call({op:'challenge'})
 const login={op:'google',claim:true,credential:await sign(nonce),nonce}
 const result=await call(login)
 assert(result.ok&&result.claimed)
 const auth='Bearer '+result.session
 assert.equal((await call(login)).status,401)
 const member=await call({op:'profile'},auth)
 assert(member.ok&&!member.guest&&!member.listed)
 assert(!JSON.stringify(member).includes('test-person'))
 assert((await call({op:'edit',listed:true,name:'MatchaTest'},auth)).ok)
 const n=(await call({op:'challenge'},other)).nonce
 const device=await call({op:'google',claim:false,credential:await sign(n),nonce:n},other)
 const auth2='Bearer '+device.session
 assert.notEqual(auth,auth2)
 assert.equal((await call({op:'profile'},auth2)).name,'MatchaTest')
 assert((await call({op:'logout'},auth)).ok)
 assert.equal((await call({op:'profile'},auth)).status,401)
 assert.equal((await call({op:'profile'},auth2)).name,'MatchaTest')
})
test('Tibo key sign-in: private session, cross-device record, ownership, logout, and typo rejection',async()=>{
 const key=Buffer.from(webcrypto.getRandomValues(new Uint8Array(20))).toString('hex')
 const credentials={op:'tibo',action:'login',key,claim:false}
 assert.equal((await call(credentials,other)).status,401)
 assert.equal((await call({...credentials,action:'create',key:'bad'},other)).status,400)
 const login=await call({...credentials,action:'create'},other)
 assert(login.ok&&login.session&&!JSON.stringify(login).includes(key))
 const a='Bearer '+login.session
 const profile=await call({op:'profile'},a)
 assert(profile.ok&&!profile.guest&&!profile.listed)
 assert.match(profile.name,/^tibo\d{3,}$/)
 assert((await call({op:'edit',name:'StudyWriter',listed:false},a)).ok)
 const b='Bearer '+(await call(credentials)).session
 assert.notEqual(a,b)
 assert.equal((await call({op:'profile'},b)).name,'StudyWriter')
 const year=Number(new Date().toLocaleDateString('sv-SE',{timeZone:'America/Los_Angeles'}).slice(0,4))
 assert((await call({op:'year',year},b)).ok)
 assert.equal((await call({op:'year',year,uid:'other'},b)).status,400)
 assert.equal((await call({op:'tibo',action:'create',key,claim:true},a)).status,400)
 assert.equal((await call({op:'logout'},a)).status,200)
 assert.equal((await call({op:'profile'},a)).status,401)
 assert.equal((await call({op:'profile'},b)).name,'StudyWriter')
 assert(!JSON.stringify(db.prepare('SELECT * FROM tt_login').all()).includes(key))
})
test('First tick lists only a public nickname and zero time, with old-tab compatibility',async()=>{
 const visitor='Guest '+'7'.repeat(64)
 const first=await call({op:'beat',event:'tick',tab:webcrypto.randomUUID(),work:'',left:0},visitor)
 assert(first.ok&&first.listed)
 const today=await call({op:'board',offset:0},visitor)
 assert.deepEqual(today.me,{name:first.name,ms:0,rank:null})
 assert.equal(today.rows.filter(r=>r.name===first.name).length,1)
 const old=await call({op:'board',period:'today'},visitor)
 assert.equal(old.rows.find(r=>r.name===first.name).rank,'–')
 assert((await call({op:'edit',listed:false},visitor)).ok)
 const hidden=await call({op:'board',period:'today',offset:0},visitor)
 assert.equal(hidden.me,null)
 assert.equal(hidden.rows.some(r=>r.name===first.name),false)
})

// Link the actual browser auth module to the Worker. Only Google, the clock,
// browser storage / DOM and the D1 transport are simulated.
test('Guest focus survives login, reload, sign-out and a second device without exposing a Google profile',async t=>{
 const app=readFileSync(new URL('../app.mjs',import.meta.url),'utf8')
 const src=app.slice(app.indexOf('const {ttSigned,ttLocalOnly'),app.indexOf('// Tea Time • Pacific study days'))
 const now=Date.parse('2026-12-30T17:15:00Z')
 t.mock.timers.enable({apis:['Date'],now})
 function device(storage=new Map()){
  let init
  const dom={dailyDialog:{open:true},ttAccount:{hidden:false},ttGoogleSignIn:{hidden:false,replaceChildren(){}}}
  const scope={URL,AbortSignal,Event,crypto:webcrypto,location:new URL(host+'/Tibo-Clock/'),navigator:{},
   document:{getElementById:k=>dom[k]},setTimeout(){},clearTimeout(){},addEventListener(){},dispatchEvent(){},
   localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
   google:{accounts:{id:{initialize(o){init=o},renderButton(){}}}},
   cloudFeed:'https://tibo-time.example/feed.json',
   fetch(url,options){
    assert.equal(url.href,'https://tibo-time.example/study')
    assert.equal(options.credentials,'omit')
    return worker.fetch(new Request(url,{...options,headers:{...options.headers,origin:host}}),{DB:d1,GOOGLE_CLIENT_ID:clientId})
   }}
  scope.window=scope
  const auth=runInNewContext(src+'\n;({ttPrepareGoogle,ttLogin,ttRequest,ttSigned,ttLogout})',scope)
  return {...auth,async login(claim){
   let login
   await auth.ttPrepareGoogle(proof=>{login=auth.ttLogin(claim,proof)})
   assert.equal(init.client_id,clientId)
   assert.equal(init.ux_mode,'popup')
   init.callback({credential:await sign(init.nonce,{sub:'integration-person',email:'study@example.org',name:'Unlisted Google Name'})})
   await login
   assert.equal(auth.ttSigned(),true)
  }}
 }
 const storage=new Map(),first=device(storage)
 const beat={op:'beat',tab:webcrypto.randomUUID(),work:webcrypto.randomUUID()}
 assert((await first.ttRequest({...beat,event:'start',left:60000})).ok)
 t.mock.timers.tick(60000)
 assert((await first.ttRequest({...beat,event:'finish',left:0})).ok)
 assert.equal((await first.ttRequest({op:'profile'})).total.ms,60000)
 await first.login(true)
 const reload=device(storage)
 assert(reload.ttSigned())
 const profile=await reload.ttRequest({op:'profile'})
 assert(!profile.guest&&!profile.listed)
 assert.equal(profile.total.ms,60000)
 assert.equal(profile.total.sessions,1)
 assert.doesNotMatch(JSON.stringify([profile,...storage.values()]),/integration-person|study@example.org|Unlisted Google Name/)
 await reload.ttLogout()
 assert.equal((await reload.ttRequest({op:'profile'})).total.ms,0)
 const second=device()
 await second.login(false)
 const restored=await second.ttRequest({op:'profile'})
 assert.equal(restored.name,profile.name)
 assert.equal(restored.total.ms,60000)
 t.mock.timers.tick(31*86400000)
 assert.equal((await second.ttRequest({op:'profile'})).error,'session')
 assert(!second.ttSigned())
})
