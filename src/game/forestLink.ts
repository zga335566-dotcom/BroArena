import type Phaser from 'phaser';
import type {ForestEnemy} from './ForestEnemy';
import type {SavedForestMob} from './forestMobs';
import type {WorldPlayerState} from './world';
import {authHeaders,getTabSessionToken} from './tabSession';

type Mob = SavedForestMob & Parameters<ForestEnemy['receive']>[0] & {gen:number};
type Event = [number,string,number,string,number,number];
type Shot = [number,string,number,number,number,number,number,number];
interface Snapshot {
  type:'forest'; t:number; ack:number; mobs:Mob[]; kills:number[];
  players:(WorldPlayerState & {shots:Shot[]})[];
}

export class ForestLink {
  private client=crypto.randomUUID();
  private socket?:WebSocket;
  private retry=0;
  private busy=false;
  private closed=false;
  private next=0;
  private seq=0;
  private last=0;
  private events:Event[]=[];
  private claimed=new Set<number>();
  private actors=new Map<number,ForestEnemy>();
  private shotIds=new WeakMap<Phaser.Physics.Arcade.Image,number>();
  private visuals=new Map<string,Phaser.GameObjects.Image>();
  private shotId=0;
  private scene:Phaser.Scene;
  private add:(m:Mob)=>ForestEnemy | null;
  private remove:(e:ForestEnemy)=>void;
  private reward:(e:ForestEnemy)=>void;
  private players:(others:WorldPlayerState[],stamp:number)=>void;

  constructor(scene:Phaser.Scene,add:ForestLink['add'],remove:ForestLink['remove'],reward:ForestLink['reward'],players:ForestLink['players']){
    this.scene=scene;
    this.add=add;
    this.remove=remove;
    this.reward=reward;
    this.players=players;
  }

  private connect(){
    const url=new URL('/api/world/ws',location.href);
    url.protocol=location.protocol==='https:'?'wss:':'ws:';
    url.searchParams.set('arena','dense-forest');
    const token=getTabSessionToken();
    if(token)url.searchParams.set('session',token);
    const socket=this.socket=new WebSocket(url);
    socket.onmessage=e=>this.receive(JSON.parse(e.data));
    socket.onclose=()=>{
      if(this.socket===socket)this.socket=undefined;
      this.retry=performance.now()+2500;
    };
  }

  private receive(data:Snapshot){
    if(this.closed || data.type!=='forest' || data.t<this.last)return;
    this.last=data.t;
    this.players(data.players,data.t);
    this.events=this.events.filter(e=>e[0]>data.ack);
    const active=new Set<string>();
    for(const player of data.players){
      for(const [id,key,x,y,vx,vy,angle,scale] of player.shots??[]){
        const name=player.login+':'+id;
        if(!this.scene.textures.exists(key))continue;
        active.add(name);
        let shot=this.visuals.get(name);
        if(!shot){
          shot=this.scene.add.image(x,y,key).setDepth(999).setScale(scale).setRotation(angle);
          this.visuals.set(name,shot);
        }
        shot.setData('pose',{x,y,vx,vy,t:this.scene.time.now});
      }
    }
    for(const [id,image] of this.visuals)if(!active.has(id)){image.destroy();this.visuals.delete(id);}
    for(const gen of data.kills){
      const enemy=this.actors.get(gen);
      if(enemy && !this.claimed.has(gen))this.reward(enemy);
      this.claimed.add(gen);
    }
    const visible=new Set(data.mobs.map(m=>m.gen));
    for(const [gen,enemy] of this.actors)if(!visible.has(gen)){
      this.remove(enemy);
      this.actors.delete(gen);
    }
    for(const mob of data.mobs){
      let enemy=this.actors.get(mob.gen);
      if(!enemy){
        const fresh=this.add(mob);
        if(!fresh)continue;
        enemy=fresh;
        enemy.relay=(kind,value=0,extra=0)=>{
          this.events.push([++this.seq,mob.id,mob.gen,kind,value,extra]);
        };
        this.actors.set(mob.gen,enemy);
      }
      if(!this.events.some(e=>e[2]===mob.gen))enemy.receive(mob,this.scene.time.now);
    }
  }

  update(time:number,delta:number,state:Partial<WorldPlayerState>&{safe:boolean},images:Phaser.Physics.Arcade.Image[]){
    if(this.closed)return;
    for(const shot of this.visuals.values()){
      const {x,y,vx,vy,t}=shot.getData('pose');
      const advance=Math.min(.15,(time-t)/1000);
      const blend=1-Math.exp(-delta/60);
      shot.x+=(time-t<150?vx*delta/1000:0)+(x+vx*advance-shot.x)*blend;
      shot.y+=(time-t<150?vy*delta/1000:0)+(y+vy*advance-shot.y)*blend;
    }
    if(time<this.next || this.busy)return;
    if(!this.socket && performance.now()>=this.retry)this.connect();
    const online=this.socket?.readyState===WebSocket.OPEN;
    this.next=time+(online?50:100);
    const moves=[];
    for(const [gen,e] of this.actors){
      if(e.replica||!e.alive)continue;
      const {x,y,body}=e.sprite;
      moves.push([e.spawnId+':'+e.slot,gen,x,y,body?.velocity.x??0,body?.velocity.y??0]);
    }
    const shots:Shot[]=[];
    for(const image of images){
      if(!image.active || !image.body || shots.length>=32)continue;
      if(!this.shotIds.has(image))this.shotIds.set(image,++this.shotId);
      shots.push([this.shotIds.get(image)!,image.texture.key,image.x,image.y,image.body.velocity.x,image.body.velocity.y,image.rotation,image.scaleX]);
    }
    const body=JSON.stringify({...state,client:this.client,moves,shots,events:this.events.slice(0,96),claimed:[...this.claimed].slice(-64)});
    if(online && this.socket){
      if(this.socket.bufferedAmount<32000)this.socket.send(body);
      return;
    }
    this.busy=true;
    void fetch('/api/forest/sync',{method:'POST',headers:authHeaders({'Content-Type':'application/json'}),body,signal:AbortSignal.timeout(3000)})
      .then(async r=>{if(r.ok)this.receive(await r.json());})
      .catch(()=>{this.next=0;})
      .finally(()=>{this.busy=false;});
  }

  close(){
    if(this.closed)return;
    this.closed=true;
    if(this.socket?.readyState!==WebSocket.OPEN){
      void fetch('/api/forest/sync',{method:'POST',headers:authHeaders({'Content-Type':'application/json'}),
        body:JSON.stringify({leave:true,client:this.client}),keepalive:true}).catch(()=>{});
    }
    this.socket?.close();
    for(const image of this.visuals.values())image.destroy();
    this.visuals.clear();
  }
}
