import {createRequire} from 'node:module'
import {spawn} from 'node:child_process'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {Replica} from '../../src/game/wire.ts'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core')
const dir=await mkdtemp(path.join(tmpdir(),'broarena-game-'))
const db=path.join(dir,'qa.sqlite')
const addr='127.0.0.1:43187',url='http://'+addr
const start=()=>spawn(path.resolve(process.platform==='win32'?'broarena.exe':'broarena'),['-addr',addr,'-origin',url,'-db',db,'-root','../dist'],{windowsHide:true,stdio:'inherit'})
let child=start()
async function relocate(sql,query){
 // The previous zone keeps its actual players after a disconnect. Change
 // fixtures only while the isolated server is stopped.
 const stopped=new Promise(resolve=>child.once('exit',resolve))
 child.kill()
 await stopped
 sql.exec(query+';UPDATE characters SET sleep_until=0')
 child=start()
 for(let i=0;i<100;i++){
   if(await fetch(url+'/health').then(r=>r.ok).catch(()=>false))return
   await new Promise(resolve=>setTimeout(resolve,50))
 }
 throw Error('server did not restart')
}
let browser
const errors=[]
try{
 browser=await chromium.launch({channel:'chrome'})
 async function create(name){
 const page=await browser.newPage({viewport:{width:1344,height:900}})
 page.setDefaultTimeout(14000)
 page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
 page.on('response',r=>{if(r.status()>=400){console.log('HTTP',r.status(),r.url());errors.push(r.status())}})
 let f
 page.on('framenavigated',frame=>{if(frame===page.mainFrame())f=undefined})
 page.on('websocket',s=>{
 const replica=new Replica()
 s.on('framereceived',e=>{if(e.payload.length!==5)f=replica.read(e.payload)})
 })
 const post=async (path,data)=>{const resp=await page.request.post(url+'/api/'+path,{data});assert.ok(resp.ok(),String(resp.status()))}
 await post('auth/register',{login:name+'1',password:'test-example'})
 await post('auth/nick',{nick:name})
 const wait=async fn=>{
 const end=Date.now()+12000
 while(Date.now()<end){if(f&&fn(f))return f;await page.waitForTimeout(40)}
 throw Error('Timed out '+String(fn)+' last '+JSON.stringify(f)?.slice(0,420))
 }
 return {page,wait}
 }
 const a=await create('Alpha'),b=await create('Bravo')
 // Expose the local Phaser instance in the test response only.
 await a.page.route('**/assets/main-*.js',async route=>{
   const res=await route.fetch()
   const body=(await res.text()).replace(/window\.addEventListener\(.beforeunload.,\(\)=>(\w+)\.destroy/,'window.qaGame=$1,$&')
   await route.fulfill({response:res,body})
 })
 await a.page.addInitScript(()=>{
   const Native=window.WebSocket
   window.WebSocket=class extends Native{
     constructor(...args){super(...args);window.qaSocket=this}
     send(data){
       if(!window.outLag||typeof data==='string')return super.send(data)
       const now=performance.now()
       this.due=Math.max((this.due||0)+1,now+window.outLag)
       setTimeout(()=>{if(this.readyState===1)super.send(data)},this.due-now)
     }
     set onmessage(fn){
       let next=0,n=0
       super.onmessage=e=>{
         const now=performance.now()
         next=Math.max(next+1,now+(window.qaLag??[70,125,80,145,95][n++%5]))
         setTimeout(()=>fn(e),next-now)
       }
     }
   }
 })
 await a.page.goto(url)
 await a.wait(f=>f.mode==='solo'&&f.objects.some(o=>o.kind==='goblin'))
 await a.page.keyboard.down('d')
 await a.wait(f=>f.players[0].x>140)
 await a.page.keyboard.up('d')
 console.log('OK Phaser first hall movement')
 await a.page.goto('about:blank')
 await a.page.waitForTimeout(2500)
 const sql=new DatabaseSync(db)
 await relocate(sql,"UPDATE characters SET zone='training-arena',x=296,y=296,level=3,skill_points=1,skills='[\"core\",\"up1\"]';UPDATE items SET weapon='bow'")
 await a.page.goto(url)
 await a.wait(f=>f.players[0].map==='training-arena')
 await a.page.waitForTimeout(450)
 let upgrades=0
 a.page.on('request',r=>{if(r.url().endsWith('/progression/learn'))upgrades++})
 await a.page.keyboard.press('p')
 assert.equal(await a.page.locator('[data-skill]').count(),25)
 const strike=a.page.locator('[data-skill="up2"]')
 await strike.dblclick()
 await a.page.waitForSelector('[data-skill="up2"].unlocked')
 await strike.click()
 await a.page.locator('[data-skill="up3"]').click()
 assert.equal(await a.page.locator('#skill-status').textContent(),'Нужно очко навыка.')
 assert.equal(upgrades,1)
 assert.equal(sql.prepare('SELECT skill_points FROM characters WHERE skills LIKE ?').get('%up2%').skill_points,0)
 await a.page.keyboard.press('p')
 console.log('OK double click, one skill point spent')
 await a.page.evaluate(()=>{
   const scene=window.qaGame.scene.getScenes(true)[0]
   window.positions=[]
   scene.events.on('postupdate',()=>window.positions.push(scene.player.sprite.x))
 })
 await a.page.keyboard.down('a')
 await a.page.waitForTimeout(1000)
 await a.page.keyboard.up('a')
 const xs=await a.page.evaluate(()=>window.positions)
 const back=xs.slice(1).filter((v,i)=>v>xs[i]+.05).length
 console.log('training movement',xs.length,'samples, reverse frames',back,'distance',xs[0]-xs.at(-1))
 assert.ok(xs[0]-xs.at(-1)>45&&back===0)
 await a.page.mouse.click(1080,400)
 await a.page.waitForFunction(()=>[...window.qaGame.scene.getScenes(true)[0].visuals.values()].some(v=>v.texture?.key==='weapon_arrow'),null,{timeout:3000})
 console.log('OK bow texture')
 await a.page.keyboard.press('F3')
 await a.page.waitForFunction(()=>/Пинг \d+ мс/.test(document.querySelector('#network-stats')?.textContent??''))
 console.log(await a.page.locator('#network-stats').innerText())
 await a.page.keyboard.press('F3')
 assert.ok(!await a.page.locator('#network-stats').isVisible())
 await a.page.evaluate(()=>{
   window.qaLag=220;window.outLag=90
   const scene=window.qaGame.scene.getScenes(true)[0]
   window.trace=[]
   scene.events.on('postupdate',()=>{
     const {sprite,weaponSprite}=scene.player,camera=scene.cameras.main
     window.trace.push([sprite.x,sprite.y,camera.scrollX,camera.scrollY,weaponSprite.x,weaponSprite.y,sprite.body.velocity.x,sprite.body.velocity.y,sprite.anims.currentAnim.key])
   })
 })
 for(const keys of [['d'],['a','w'],['d','s']]){
   for(const key of keys)await a.page.keyboard.down(key)
   await a.page.waitForTimeout(410)
   // Simulate a late stop packet following an otherwise regular stream.
   await a.page.evaluate(()=>{window.outLag=215})
   for(const key of keys)await a.page.keyboard.up(key)
   await a.page.evaluate(()=>{window.trace=[]})
   await a.page.waitForTimeout(1650)
   const samples=await a.page.evaluate(()=>{window.outLag=90;return window.trace})
   const range=(values)=>Math.max(...values)-Math.min(...values)
   const late=samples.slice(Math.floor(samples.length*.7))
   const spans=Array.from({length:8},(_,i)=>range(late.map(r=>r[i])))
   const settled=samples.slice(Math.floor(samples.length*.45))
   for(const axis of [0,1,2,3,4,5,6,7])assert.ok(range(settled.map(r=>r[axis]))<.05)
   assert.ok(settled.every(r=>r[6]===0&&r[7]===0))
   for(const axis of [0,1]){
     const path=samples.slice(1).reduce((sum,row,i)=>sum+Math.abs(row[axis]-samples[i][axis]),0)
     assert.ok(path-Math.abs(samples.at(-1)[axis]-samples[0][axis])<2,'repeated correction after release')
   }
   console.log('release',keys,'total travel',range(samples.map(r=>r[0])),range(samples.map(r=>r[1])),'late drift',spans)
   assert.ok(late.length>10&&late.every(r=>r[8]==='knight-idle')&&spans.every(n=>n<.05))
 }
 await a.page.evaluate(()=>{window.outLag=0})
 // Model a client that stopped ten units past the server. No keys are held.
 await a.page.evaluate(()=>{window.qaLag=220})
 await a.page.waitForTimeout(500)
 await a.page.keyboard.down('d')
 await a.page.waitForTimeout(100)
 await a.page.keyboard.up('d')
 await a.page.evaluate(()=>{
   const scene=window.qaGame.scene.getScenes(true)[0]
   const sprite=scene.player.sprite
   // Introduce the mismatch just before the next stop acknowledgement.
   window.restX=sprite.x
   sprite.body.reset(sprite.x+10,sprite.y)
 })
 await a.page.waitForTimeout(1800)
 await a.page.evaluate(()=>{window.positions=[]})
 await a.page.waitForTimeout(3000)
 const idle=await a.page.evaluate(()=>window.positions)
 const span=Math.max(...idle)-Math.min(...idle)
 console.log('idle',idle.length,'samples, horizontal drift',span)
 assert.ok(idle.length>30&&span<.1)
 assert.ok(Math.abs(idle.at(-1)-(await a.wait(f=>f.players.length===1)).players[0].x)<=3.1)
 await a.page.evaluate(()=>{window.qaLag=0})
 await a.page.evaluate(()=>{window.first=window.qaSocket;window.first.close()})
 await a.page.waitForFunction(()=>window.first!==window.qaSocket&&window.qaSocket.readyState===1&&!window.qaGame.scene.getScenes(true)[0].go.unsynced)
 console.log('OK binary reconnect')
 await a.page.goto('about:blank')
 await a.page.waitForTimeout(2500)
 await relocate(sql,"UPDATE characters SET zone='dense-forest',x=776,y=3208,tutorial_done=1;UPDATE items SET weapon='firestaff'")
 await a.page.goto(url)
 await b.page.goto(url)
 await a.wait(f=>f.players.length===2)
 await b.page.goto('about:blank')
 const sleeping=f=>f.players.length===2&&f.players.some(p=>p.nick==='Bravo'&&p.sleeping)
 await a.wait(sleeping)
 const zzz=()=>window.qaGame?.scene.getScenes(true)[0]?.children.list.some(o=>o.text==='ZZZ')
 await a.page.waitForFunction(zzz)
 const deadline=()=>sql.prepare("SELECT sleep_until FROM characters JOIN accounts USING(id) WHERE nick='Bravo'").get().sleep_until
 const until=deadline()
 assert.ok(until>Date.now()+20000&&until<=Date.now()+30000)
 await b.page.goto(url)
 await a.wait(f=>f.players.length===2&&f.players.every(p=>!p.sleeping))
 await a.page.waitForFunction(()=>!window.qaGame.scene.getScenes(true)[0].children.list.some(o=>o.text==='ZZZ'))
 await b.page.goto('about:blank')
 await a.wait(sleeping)
 assert.equal(deadline(),until)
 await a.page.waitForTimeout(Math.max(0,until-Date.now()-1000))
 await a.wait(f=>f.players.length===1)
 assert.ok(Date.now()>=until&&Date.now()<until+3000)
 console.log('OK binary sleep, Phaser ZZZ, reconnect, unchanged deadline and 30s expiry')
 await a.page.goto('about:blank')
 sql.close()
 for(const {page,wait} of [a,b]){
 await page.goto(url)
 await wait(f=>f.players[0].map==='dense-forest')
 await page.waitForTimeout(350)
 console.log('portal position',(await wait(f=>f.players.some(p=>p.id===f.self))).players.map(p=>[p.nick,p.x,p.y]))
 await page.mouse.click(672,354)
 if(page===a.page){
   await page.evaluate(()=>{
     window.qaLag=220
     window.arrival=[]
     window.qaGame.events.on('poststep',()=>{
       const scene=window.qaGame.scene.getScenes(true)[0]
       if(scene?.mapId==='thunderfang'&&scene.player)window.arrival.push([scene.player.sprite.x,scene.go?.ready])
     })
   })
   await page.keyboard.down('d')
 }
 await page.locator('#portal-raid').click()
 await wait(f=>f.raid?.boss.hp===500)
 await page.waitForSelector('#raid-hp')
 if(page===a.page){
   await page.waitForFunction(()=>window.arrival.some(([x,ready])=>ready&&x>window.arrival[0][0]+8))
   await page.keyboard.up('d')
   const rows=await page.evaluate(()=>{window.qaLag=0;return window.arrival})
   const pending=rows.filter(r=>!r[1]).map(r=>r[0])
   console.log('zone handoff, waiting frames',pending.length,'drift',Math.max(...pending)-Math.min(...pending))
   assert.ok(pending.length>1&&Math.max(...pending)-Math.min(...pending)<.01)
   assert.ok(rows.every(([x],i)=>!i||x>=rows[i-1][0]-.05))
 }
 }
 await a.wait(f=>f.raid&&f.players.length===2)
 await a.page.mouse.click(672,290)
 await b.wait(f=>f.raid?.boss.hp<500)
 console.log('OK two Chrome players, forest portal, server projectile and burn')
 await a.wait(f=>f.raid?.mobs.length>=8)
 await b.wait(f=>f.raid?.mobs.length>=8)
 console.log('OK swarm')
 assert.deepEqual(errors,[])
}finally{await browser?.close();child.kill()}
