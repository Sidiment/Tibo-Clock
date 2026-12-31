import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const source=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8')
const html=source('index.html'),app=source('app.mjs')
const initial=html.match(/<script id="roomThemeInit">([\s\S]*?)<\/script>/)[1]
const setup=app.slice(app.indexOf('function teaNewFeature('),app.indexOf('function setupTeaLinks('))
const key='tibo-time.room-theme'
function page({system=false,saved,blocked=false}={}){
 const storage=new Map([[key,saved]]),listeners=[],attrs=new Map()
 const localStorage={
  getItem(k){if(blocked)throw Error('No storage');return storage.get(k)},
  setItem(k,v){if(blocked)throw Error('No storage');storage.set(k,v)}
 }
 const meta={content:'#fcfaf7'},root={dataset:{}}
 const document={documentElement:root,querySelector:s=>s==='meta[name="theme-color"]'?meta:null}
 const button={
  setAttribute:(k,v)=>attrs.set(k,v),
  toggleAttribute:(k,v)=>v?attrs.set(k,''):attrs.delete(k)
 }
 const media={matches:system,addEventListener:(type,fn)=>{media.change=fn}}
 const window={matchMedia:()=>media,addEventListener:(type,fn)=>{if(type==='storage')listeners.push(fn)}}
 const env={localStorage,window,document,$:id=>id==='roomTheme'?button:null}
 runInNewContext(initial,env)
 const before=root.dataset.theme
 runInNewContext(setup,env)
 assert.equal(root.dataset.theme,before)
 return {attrs,button,meta,storage,theme:()=>root.dataset.theme,
  os:dark=>{media.matches=dark;media.change()},
  remote:newValue=>listeners.forEach(fn=>fn({key,newValue}))}
}
test('Palette is applied before styles load and follows system changes by default',()=>{
 assert(html.indexOf(initial)<html.indexOf('rel="stylesheet"'))
 const p=page({system:true})
 assert.equal(p.theme(),'dark')
 assert.equal(p.attrs.get('aria-pressed'),'true')
 assert.equal(p.meta.content,'#12121b')
 p.os(false)
 assert.equal(p.theme(),'light')
 assert.equal(p.meta.content,'#fcfaf7')
 assert.equal(p.storage.get(key),undefined)
})
test('Explicit room choice survives system changes, syncs tabs and dismisses the dot',()=>{
 const p=page({saved:'light',system:true})
 assert.equal(p.theme(),'light')
 assert(p.attrs.has('data-new'))
 p.button.onclick()
 assert(!p.attrs.has('data-new'))
 assert.equal(p.button.title,'Switch to light mode')
 assert.equal(p.storage.get(key),'dark')
 p.os(false)
 assert.equal(p.theme(),'dark')
 p.remote('light')
 assert.equal(p.theme(),'light')
 p.remote(null)
 p.os(true)
 assert.equal(p.theme(),'dark')
})
test('Disabled storage still allows local toggling',()=>{
 const p=page({blocked:true})
 p.button.onclick()
 assert.equal(p.theme(),'dark')
 p.button.onclick()
 assert.equal(p.theme(),'light')
})
