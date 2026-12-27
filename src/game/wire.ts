import {decode} from 'cborg';
import type {Actor,Entity,Frame} from './goLink';

export type InputCommand={type:'move'|'attack'|'pierce'|'haste';dx?:number;dy?:number;aimX?:number;aimY?:number};
export function inputPacket(seq:number,data:InputCommand){
 const bytes=new Uint8Array(13),v=new DataView(bytes.buffer);
 bytes[0]={move:1,attack:2,pierce:3,haste:4}[data.type];
 v.setUint32(1,seq,true);
 v.setFloat32(5,data.dx??data.aimX??0,true);
 v.setFloat32(9,data.dy??data.aimY??0,true);
 return bytes;
}

type Row=[number,number,number,number,string?,Actor['weapon']?,string?,number?,number?,boolean?];
type Update=Entity|[string,number,number,number,number];
type Packet=[number,number,number,number,string,number,number,number,number,number,Row[]|null,number[]|null,Update[]|null,string[]|null,Frame['raid']|null,number?];

// A new decoder belongs to one ordered WebSocket. Never carry a baseline across joins.
export class Replica {
 private tick=-1;
 private actors=new Map<number,Actor>();
 private objects=new Map<string,Entity>();
 private raid?:Frame['raid'];
 read(bytes:Uint8Array):Frame{
   const [base,tick,t,self,mode,moveSeq,age,flags,wave,nextWave,players,removed,updates,gone,raid,stepUS]=decode(bytes) as Packet;
   if(base===-1){
     this.actors.clear();this.objects.clear();this.raid=undefined;
   }else if(base!==this.tick||tick<=base)throw Error('Invalid delta baseline');
   for(const id of removed??[])this.actors.delete(id);
   for(const row of players??[]){
     const [id,x,y,facing,nick,weapon,map,hp,rewards,sleeping=false]=row;
     if(row.length===4){
       const prev=this.actors.get(id);
       if(!prev)throw Error('Missing player');
       this.actors.set(id,{...prev,x,y,facing});
     }else this.actors.set(id,{id,x,y,facing,nick,weapon,map,hp,rewards,sleeping} as Actor);
   }
   for(const id of gone??[])this.objects.delete(id);
   for(const o of updates??[]){
     if(Array.isArray(o)){
       const [id,x,y,vx,vy]=o,prev=this.objects.get(id);
       if(!prev)throw Error('Missing object');
       this.objects.set(id,{...prev,x,y,vx,vy});
     }else this.objects.set(o.id,o);
   }
   this.raid=raid?{...this.raid,...raid}:undefined;
   this.tick=tick;
   return {self,tick,t,mode,moveSeq,age,stepUS,cleared:!!(flags&1),chest:!!(flags&2),armor:!!(flags&4),wave,nextWave,
     players:Array.from(this.actors.values()),objects:Array.from(this.objects.values()),raid:this.raid};
 }
}
