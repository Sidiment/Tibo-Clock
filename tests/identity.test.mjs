import {webcrypto} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
const worker=readFileSync(new URL('../worker.mjs',import.meta.url),'utf8')
const source=worker.slice(worker.indexOf('// Tibo Time study ledger.')).replace(/const ttAudience='[^']*'/,"const ttAudience='test-app'")
const make=Function('crypto','fetch','host','feedbackIsJSON','pacificDate',source+'\nreturn ttAuth')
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
const host='https://sidiment.github.io',mock=make(webcrypto,async url=>{assert.equal(url,'https://www.googleapis.com/oauth2/v3/certs');return Response.json({keys:[publicKey]})},host,req=>req.headers.get('content-type')==='application/json',new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'}))
const guest='Guest '+'a'.repeat(64),other='Guest '+'b'.repeat(64)
async function call(data,auth=guest,origin=host){
 const r=await mock.api(new Request('https://tibo-time.example/study',{method:'POST',headers:{origin,'content-type':'application/json',authorization:auth},body:JSON.stringify(data)}),d1)
 const reply=await r.json()
 return Object.assign(reply,{status:r.status})
}
const encode=val=>Buffer.from(JSON.stringify(val)).toString('base64url')
async function sign(nonce,extra={}){
 const now=Math.floor(Date.now()/1000)
 const payload=encode({alg:'RS256',kid:'abc'})+'.'+encode({aud:'test-app',iss:'https://accounts.google.com',sub:'test-person-123',nonce,iat:now,exp:now+3600,...extra})
 return payload+'.'+Buffer.from(await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,Buffer.from(payload))).toString('base64url')
}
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
