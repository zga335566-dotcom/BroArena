import {strict as assert} from 'node:assert'
import {Reconciler} from '../../src/game/reconcile.ts'
import {Replica,inputPacket} from '../../src/game/wire.ts'
import {encode} from 'cborg'

for(const wall of [Infinity,4.5]){
 const r=new Reconciler()
 r.sample(0,1,{x:1,y:0},78)
 r.sample(100,2,{x:0,y:1},78)
 r.sample(200,3,{x:-1,y:0},78)
 r.sample(300,0,{x:-1,y:0},78)
 r.observe({x:1.3,y:0},1,1,false,{x:wall===Infinity?0:-3.9,y:7.8},x=>x<=wall)
 assert.equal(r.replayed,2)
 assert.equal(r.correction,0)
}

const packet=inputPacket(123,{type:'move',dx:-.75,dy:.5})
assert.equal(packet.length,13)
assert.equal(new DataView(packet.buffer).getFloat32(5,true),-.75)
const replica=new Replica()
function frame(base,tick,objects,gone){
 return replica.read(encode([base,tick,1,1,'open',1,1,0,0,0,base<0?[[1,0,0,1,'alpha','bow','dense-forest',100,0]]:null,null,objects,gone,null]))
}
let old=frame(-1,2,[{id:'s',x:1,y:1,kind:'bow'}],null)
const delta=frame(2,6,[['s',4,1,222,0]],null)
assert.equal(delta.objects[0].kind,'bow')
assert.equal(delta.objects[0].x,4)
assert.equal(old.objects[0].x,1)
assert.equal(frame(6,7,null,['s']).objects.length,0)
assert.throws(()=>frame(6,8,null,null))
assert.equal(frame(-1,9,null,null).players.length,1)
for(const hz of [60,90,120,144]){
 const r=new Reconciler(),dt=1000/hz
 const p={x:0,y:0}
 const updates=[]
 let next=0,seq=0
 for(let i=0;i<3*hz;i++){
   const t=i*dt
   let sent=0
   if(t>=next){
     sent=++seq
     next=t+50
     updates.push({when:t+80+(seq%4)*18,x:78*(t+16.6667)/1000,seq})
   }
   r.sample(t,sent,{x:1,y:0},78)
   while(updates[0]?.when<=t){
     const u=updates.shift()
     assert.equal(r.observe({x:u.x,y:0},u.seq,1,false,p),false)
   }
   const step=(78+r.velocity(dt).x)*dt/1000
   assert.ok(step>0)
   p.x+=step
 }
 assert.ok(Math.abs(p.x-234)<1)
 assert.ok(r.observe({x:1200,y:0},seq,1,false,p))
}
for(const hz of [30,60,90,120,144])for(const lag of [0,80,180,220,350,600]){
 const r=new Reconciler(),dt=1000/hz,p={x:10,y:-7},server={x:0,y:0}
 r.sample(-80,1,{x:1,y:0},78)
 r.observe({x:7,y:1},1,1,false,p)
 let next=0,seq=1
 const queue=[]
 for(let i=0;i<6*hz;i++){
   const t=i*dt
   let sent=0
   if(t>=next){sent=++seq;next=t+50;queue.push({seq,when:t+lag})}
   r.sample(t,sent,{x:0,y:0},78)
   if(i===0)r.observe({x:40,y:1},1,1,false,p)
   while(queue[0]?.when<=t)r.observe(server,queue.shift().seq,1,false,p)
   assert.deepEqual(r.velocity(dt),{x:0,y:0})
   const target=r.settle(dt)
   if(t<lag||t>lag+150)assert.equal(target,undefined)
   const before=Math.hypot(p.x,p.y)
   if(target)Object.assign(p,target)
   assert.ok(p.x>=0&&p.y<=0&&Math.hypot(p.x,p.y)<=before)
 }
 assert.ok(Math.hypot(p.x,p.y)<.15)
 r.sample(6010,++seq,{x:1,y:0},78)
 r.observe({x:10,y:20},seq-1,2,false,p)
 assert.deepEqual(r.velocity(dt),{x:0,y:0})
}
for(const lag of [100,180,220,350,600]){
 const r=new Reconciler(),p={x:0,y:8},q=[],ys=[]
 let seq=0
 for(let i=0;i<960;i++){
   const t=i*1000/120
   r.sample(t,i%6?0:++seq,{x:1,y:0},78)
   if(i%6===0)q.push({seq,t:t+lag,x:78*(t+1000/60)/1000})
   while(q[0]?.t<=t){
     const a=q.shift()
     r.observe({x:a.x,y:0},a.seq,1,false,p)
   }
   const v=r.velocity(1000/120)
   p.x+=(78+v.x)/120;p.y+=v.y/120
   if(i>=480)ys.push(p.y)
 }
 const span=Math.max(...ys)-Math.min(...ys)
 console.log('straight line, delay',lag,'ms, lateral span',span)
 assert.ok(span<.05&&Math.abs(p.y)<1.7)
}
console.log('OK delta, movement, stop and restart at 30–144 Hz, delays up to 600 ms')
