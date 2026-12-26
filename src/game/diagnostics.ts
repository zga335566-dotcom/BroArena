// F3 metrics count WebSocket payload bytes, excluding HTTP and TLS overhead.
export class Diagnostics {
 private panel?:HTMLElement;
 private since=0;
 private frames=0;
 private received=0;
 private sent=0;
 private snapshots=0;
 private ping=0;
 private jitter=0;
 private step=0;
 private ticks=0;
 private lastTick=0;
 private maxFrame=0;
 private corrections=0;
 private largest=0;
 private zone='';
 private replayed=0;
 private slowest=0;
 private wait=0;
 private status='Подключение';
 start(){
   const p=this.panel=document.createElement('pre');
   p.id='network-stats';p.hidden=true;
   p.style.cssText='position:fixed;top:58px;left:12px;z-index:10000;margin:0;padding:12px 16px;background:#0a111bed;color:#dbeaff;border:1px solid #52647b;border-radius:5px;font:13px/1.6 monospace;pointer-events:none';
   document.body.appendChild(p);
   window.addEventListener('keydown',event=>{
     if(event.code!=='F3')return;
     event.preventDefault();
     if(!event.repeat){p.hidden=!p.hidden;if(!p.textContent)p.textContent='Сбор статистики…'}
   },true);
 }
 reset(zone:string){
   this.wait=this.replayed=0;
   if(this.panel)this.panel.textContent='Сбор статистики…';
   this.zone=zone;this.ping=this.jitter=this.lastTick=this.step=0;
   this.status='Подключение';this.since=performance.now();this.clear()
 }
 disconnected(){this.status='Переподключение'}
 sentBytes(n:number){this.sent+=n}
 incoming(n:number){this.received+=n}
 response(ms:number){
   if(this.ping)this.jitter+=.25*(Math.abs(ms-this.ping)-this.jitter);
   this.ping=ms;
 }
 snapshot(tick:number,cost?:number){
   this.status='В игре';this.snapshots++;
   if(this.lastTick)this.ticks+=Math.max(0,tick-this.lastTick);
   this.lastTick=tick;this.step=(cost??0)/1000;this.slowest=Math.max(this.slowest,this.step)
 }
 correction(n:number,replayed:number){
   this.replayed=replayed;
   if(n>0){this.corrections++;this.largest=Math.max(this.largest,n)}
 }
 private clear(){
   this.frames=this.received=this.sent=this.snapshots=this.ticks=this.maxFrame=this.corrections=this.largest=this.slowest=0
 }
 frame(delay:number){
   const now=performance.now()
   if(this.wait)this.maxFrame=Math.max(this.maxFrame,now-this.wait);
   this.wait=now;this.frames++;
   const s=(now-this.since)/1000;
   if(s<1||!this.panel)return;
   const rate=(n:number)=>(n/s).toFixed(1)
   this.panel.textContent=[
    'F3   '+this.zone+'   ·   '+this.status,
    'FPS '+Math.round(this.frames/s)+'   кадр '+(1000*s/this.frames).toFixed(1)+' мс   пик '+this.maxFrame.toFixed(1)+' мс',
    'Пинг '+(this.ping?Math.round(this.ping):'…')+' мс   колебания '+this.jitter.toFixed(1)+' мс',
    'Снимки '+rate(this.snapshots)+' Гц   буфер '+Math.round(delay)+' мс',
    'Сервер '+rate(this.ticks)+' Гц   тик '+this.step.toFixed(2)+' мс   пик '+this.slowest.toFixed(2)+' мс',
    'Вход '+rate(this.received/1024)+'   выход '+rate(this.sent/1024)+' КиБ/с',
    'Поправки '+this.corrections+'   макс. '+this.largest.toFixed(2)+' px   повтор команд '+this.replayed
   ].join('\n');
   this.since=now;this.clear()
 }
}
export const stats=new Diagnostics()
