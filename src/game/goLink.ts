import {authHeaders} from './tabSession';
import {stats} from './diagnostics';
import {Replica,inputPacket,type InputCommand} from './wire';
import type {WorldSnapshot, WorldPlayerState} from './world';
import type {RaidState} from './raid';

export const goServer = document.querySelector('meta[name="broarena-protocol"]')?.getAttribute('content')==='2';
export interface Entity {
  swing?:number;reach?:number;
  returned?:number;
  id:string;trophy?:string; category?:string; kind:string; x:number;y:number;hp?:number;gen?:number;
  vx?:number;vy?:number;angle?:number;count?:number;windup?:number;
}
export interface Actor extends WorldPlayerState {rewards?:number;id:number;map:string}
export interface Frame {
  mode:string;moveSeq:number;age:number;stepUS?:number;
  self:number;t:number;tick:number;players:Actor[];objects:Entity[];wave?:number;nextWave?:number;cleared:boolean;chest:boolean;armor:boolean;
  raid?:RaidState & {boss:RaidState;impact:number};
}
export async function command<T>(path:string, data:unknown):Promise<T>{
  const response=await fetch('/api/'+path,{method:'POST',headers:authHeaders({'Content-Type':'application/json'}),body:JSON.stringify(data),signal:AbortSignal.timeout(6000)});
  if(!response.ok)throw Error('Действие не выполнено. Проверьте расстояние и состояние персонажа.');
  return response.json();
}

export class GoLink {
  private socket?:WebSocket;
  private closed=false;
  private retry=300;
  private seq=0;
  private lastTick=-1;
  private next=0;
  private lastDX=0;
  private lastDY=0;
  private positions=new Map<number,Actor>();
  private unsynced=true;
  get ready(){return !this.closed&&!this.unsynced&&this.socket?.readyState===WebSocket.OPEN}
  private map:string;
  private receive:(s:WorldSnapshot,f:Frame)=>void;
  constructor(map:string,receive:(s:WorldSnapshot,f:Frame)=>void){
    this.map=map;this.receive=receive;
    void this.connect();
  }
  private reconnect(){
    if(this.closed)return;
    setTimeout(()=>void this.connect(),this.retry+Math.random()*150);
    this.retry=Math.min(5000,this.retry*2);
  }
  private async connect(){
    if(this.closed)return;
    try{
      const {ticket}=await command<{ticket:string}>('world/ticket',{});
      if(this.closed)return;
      const url=new URL('/api/world/ws',location.href);
      url.protocol=location.protocol==='https:'?'wss:':'ws:';
      const ws=this.socket=new WebSocket(url,'broarena.v3');
      ws.binaryType='arraybuffer';
      const replica=new Replica();
      stats.reset(this.map);
      let telemetry=false;
      const probe=setInterval(()=>{
        if(!telemetry||!this.ready||ws!==this.socket||ws.bufferedAmount>8192)return;
        const bytes=new Uint8Array(5);
        new DataView(bytes.buffer).setUint32(1,performance.now(),true);
        ws.send(bytes);stats.sentBytes(5);
      },1000);
      this.next=0;
      this.unsynced=true;
      this.lastTick=-1;
      this.positions.clear();
      let last=performance.now();
      const watchdog=setInterval(()=>{if(performance.now()-last>7000)ws.close()},1500);
      ws.onopen=()=>{ws.send(ticket);stats.sentBytes(ticket.length)};
      ws.onclose=()=>{
        clearInterval(watchdog);
        clearInterval(probe);
        if(ws!==this.socket)return;
        this.socket=undefined;
        if(!this.closed)stats.disconnected();
        this.unsynced=true;
        this.reconnect();
      };
      ws.onmessage=e=>{
        if(this.closed||ws!==this.socket||ws.readyState!==WebSocket.OPEN)return;
        stats.incoming(e.data.byteLength);
        if(e.data.byteLength===5&&new Uint8Array(e.data)[0]===0){
          stats.response((Math.floor(performance.now())-new DataView(e.data).getUint32(1,true))>>>0);
          return;
        }
        let f:Frame;
        try{f=replica.read(new Uint8Array(e.data))}catch{ws.close(4001,'resync');return}
        last=performance.now();
        const self=f.players.find(p=>p.id===f.self);
        if(!self||self.map!==this.map||f.tick<=this.lastTick)return;
        this.lastTick=f.tick;
        telemetry=f.stepUS!==undefined;
        stats.snapshot(f.tick,f.stepUS);
        this.retry=300;
        const players:WorldPlayerState[]=[];
        const prior=this.positions;
        this.positions=new Map();
        for(const p of f.players){
          if(p===self)continue;
          this.positions.set(p.id,{...p,sampleTime:f.t});
          const prev=prior.get(p.id);
          const dt=prev?.sampleTime?Math.max(.016,(f.t-prev.sampleTime)/1000):1;
          const vx=prev?(p.x-prev.x)/dt:0,vy=prev?(p.y-prev.y)/dt:0;
          players.push({...p,sampleTime:f.t,vx,vy,moving:Math.hypot(vx,vy)>1,login:String(p.id),sleeping:!!p.sleeping,alive:p.hp>0});
        }
        let raid:RaidState|undefined;
        const r=f.raid;
        if(r){
          const effects:Record<string,number>={};
          for(const [k,n] of Object.entries(r.boss.effects??{})){
            if(['burn','poison','bleed','shock'].includes(k)&&n>0)effects[k]=n;
            if(['Mark','Broken','Fear','Root','Slow'].includes(k)&&n>f.t)effects[k.toLowerCase()]=1;
          }
          raid={...r,...r.boss,effects,remaining:Math.max(0,(r.impact-f.t)/1000),impacts:r.impacts??[],
            mobs:r.mobs.map(m=>({...m,windup:m.windup?Math.max(0,(m.windup-f.t)/1000):undefined})),
            pools:r.pools.map(p=>({...p,active:(p as typeof p & {Start:number}).Start<=f.t,own:(p as typeof p & {owner:number}).owner===self.id}))};
        }
        this.receive({t:f.t,x:self.x,y:self.y,hp:self.hp,facing:self.facing,wake:this.unsynced,players,shots:[],swings:[],raid},f);
        this.unsynced=false;
      };
    }catch{this.reconnect()}
  }
  private send(data:InputCommand){
    if(this.unsynced||this.closed||this.socket?.readyState!==WebSocket.OPEN||this.socket.bufferedAmount>8192)return false;
    this.socket.send(inputPacket(++this.seq,data));
    stats.sentBytes(13);
    return true;
  }
  move(now:number,dx:number,dy:number){
    if(now<this.next&&this.lastDX===dx&&this.lastDY===dy)return;
    if(this.send({type:'move',dx,dy})){
      this.lastDX=dx;this.lastDY=dy;this.next=now+50;
      return this.seq;
    }
  }
  haste(){return this.send({type:'haste'})}
  attack(aimX:number,aimY:number,pierce=false){
    return this.send({type:pierce?'pierce':'attack',aimX,aimY});
  }
  close(){this.closed=true;this.socket?.close()}
}
