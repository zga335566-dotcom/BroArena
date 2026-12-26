// Local monotonic timestamps. Store only sent inputs, never predicted positions.
type Point={x:number;y:number};
type Move={seq:number;time:number;vx:number;vy:number};
export class Reconciler {
 private history:Move[]=[];
 private now=0;
 private x=0;
 private y=0;
 replayed=0;
 correction=0;
 private moving=false;
 private firstSeq=0;
 private restingAt?:Point;
 private settleFrom?:Point;
 private elapsed=0;
 sample(time:number,seq:number,move:Point,speed:number){
   this.now=time;
   const moving=!!(move.x||move.y);
   // A delayed movement acknowledgement must not restart a stopped player.
   if(this.moving!==moving){
     this.moving=moving;
     this.firstSeq=0;
     this.restingAt=undefined;
     this.settleFrom=undefined;
     this.x=this.y=0;
     
     this.history=[];
   }
   if(!this.firstSeq&&seq)this.firstSeq=seq;
   if(!moving)return;
   if(seq)this.history.push({seq,time,vx:move.x*speed,vy:move.y*speed});
   while(this.history.length>1&&this.history[0].time<time-2000)this.history.shift();
 }
 observe(p:Point,seq:number,steps:number,wake:boolean,current:Point,walk:(x:number,y:number)=>boolean=()=>true,jitter=0){
   this.replayed=this.correction=0;
   const h=this.history;
   if(!wake&&seq&&this.firstSeq&&seq<this.firstSeq)return false;
   if(wake||Math.hypot(p.x-current.x,p.y-current.y)>96){
     
     this.settleFrom=undefined;
     this.history=[];this.x=this.y=0;this.firstSeq=0;this.restingAt=undefined;return true;
   }
   if(!this.firstSeq||seq<this.firstSeq)return false;
   if(!this.moving){
     // Once stop is acknowledged the authoritative point is an absolute
     // destination. Old local positions include corrections already applied.
     if(this.restingAt?.x===p.x&&this.restingAt.y===p.y)return false;
     this.restingAt={x:p.x,y:p.y};
     this.elapsed=0;
     // Ignore one simulation step of quantization when coming to rest.
     const distance=Math.hypot(p.x-current.x,p.y-current.y);
     if(distance>3)this.correction=distance;
     this.settleFrom=distance>3
       ? {x:current.x,y:current.y}:undefined;
     return false;
   }
   const index=h.findIndex(m=>m.seq===seq);
   if(index<0)return false;
   h.splice(0,index);
   // The acknowledged direction has already run for 'steps' physics ticks.
   // Replay its remaining duration, then each newer direction in send order.
   const start=h[0];
   let cursor=Math.min(this.now,h[1]?.time??Infinity,start.time+Math.max(0,steps-.5)*1000/30);
   let x=p.x,y=p.y;
   for(let i=0;i<h.length;i++){
     const m=h[i],end=Math.min(h[i+1]?.time??this.now,m.time+300);
     if(i>0)this.replayed++;
     cursor=Math.max(cursor,m.time);
     while(end-cursor>.0001){
       const ms=Math.min(1000/30,end-cursor);
       const nx=x+m.vx*ms/1000,ny=y+m.vy*ms/1000;
       if(walk(nx,y))x=nx;
       if(walk(x,ny))y=ny;
       cursor+=ms;
     }
   }
   const dx=x-current.x,dy=y-current.y;
   const gap=Math.hypot(dx,dy);
   // A half-tick of uncertainty is normal. Widen the tolerance only slightly
   // when snapshot arrival times fluctuate; never increase simulation speed.
   const tolerance=1.6+Math.min(1.4,jitter*.025);
   this.correction=Math.max(0,gap-tolerance);
   const weight=this.correction/Math.max(.001,gap);
   this.x=dx*weight;this.y=dy*weight;
   return false;
 }
 // One bounded adjustment per confirmed stop. Never feed it back into velocity.
 settle(delta:number):Point|undefined {
   const a=this.settleFrom,b=this.restingAt;
   if(!a||!b||this.moving)return;
   this.elapsed+=Math.max(0,delta);
   const t=Math.min(1,this.elapsed/125);
   if(t===1){this.settleFrom=undefined;return b}
   const k=t*t*(3-2*t);
   return {x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k};
 }
 velocity(delta:number){
   const dt=Math.min(100,Math.max(1,delta))/1000;
   if(!this.moving)return {x:0,y:0};
   const rate=Math.min((1-Math.exp(-dt*10))/dt,26/Math.max(.001,Math.hypot(this.x,this.y)));
   const x=this.x*rate,y=this.y*rate;
   this.x-=x*dt;this.y-=y*dt;

   return {x,y};
 }
}
