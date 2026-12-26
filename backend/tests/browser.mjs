// Run from backend after go build -o broarena.exe ./cmd/broarena
import {createRequire} from 'node:module'
import {spawn} from 'node:child_process'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core')
const dir=await mkdtemp(path.join(tmpdir(),'broarena-go-'))
const addr='127.0.0.1:43186', url='http://'+addr
const child=spawn(path.resolve(process.platform==='win32'?'broarena.exe':'broarena'),['-addr',addr,'-origin',url,'-db',path.join(dir,'test.sqlite')],{windowsHide:true,stdio:'inherit'})
let browser
try{
 browser=await chromium.launch({channel:'chrome'})
 const ctx=await browser.newContext()
 const a=await ctx.newPage(),b=await ctx.newPage()
 const join=async(page,name)=>{
 await page.goto(url+'/health')
 return page.evaluate(async name=>{
 const call=async(path,data)=>{
 const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Broarena-Session':sessionStorage.getItem('tab')||''},body:JSON.stringify(data)})
 if(!r.ok)throw Error(path+' '+r.status)
 return r.json()
 }
 const user=await call('auth/register',{login:name+'123',password:'test-example'})
 sessionStorage.setItem('tab',user.token)
 await call('auth/nick',{nick:name})
 window.connect=async()=>{
 const {ticket}=await call('world/ticket',{})
 const ws=window.ws=new WebSocket('ws://'+location.host+'/api/world/ws','broarena.v2')
 window.frames=[]
 ws.onopen=()=>ws.send(ticket)
 ws.onmessage=e=>frames.push(JSON.parse(e.data))
 }
 await connect()
 },name)
 }
 await join(a,'Alpha');await join(b,'Bravo')
 await b.waitForFunction(()=>frames.length>=3)
 await a.evaluate(()=>ws.close())
 await a.evaluate(()=>connect())
 await a.waitForFunction(()=>frames.length>=3)
 await a.evaluate(()=>ws.send(JSON.stringify({type:'move',seq:1,dx:1,dy:0})))
 await a.waitForFunction(()=>frames.at(-1).players[0].x>125)
 for(const [page,name] of [[a,'Alpha'],[b,'Bravo']]){
 const frames=await page.evaluate(()=>window.frames)
 assert.ok(frames.every(f=>f.mode==='solo'&&f.players.length===1&&f.players[0].nick===name))
 if(page===b)assert.ok(frames.every(f=>f.players[0].x===120))
 }
 console.log('OK Chrome, two accounts sharing cookies, personal rooms, reconnect, movement')
}finally{await browser?.close();child.kill()}
