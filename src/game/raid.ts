import Phaser from 'phaser';
import { enemySwing } from './enemySwing';
import { projectileVisual, type WeaponId } from './weapons';

const labels = {burn:'Горение', poison:'Яд', bleed:'Кровотечение', shock:'Шок', mark:'Метка', slow:'Замедление', root:'Корни', fear:'Страх', broken:'Защита −3'};
type Effects = Partial<Record<keyof typeof labels, number>>;

export const RAID = 'thunderfang';
export interface RaidState {
  x: number; y: number; hp: number; phase: number;
  attack: string; remaining: number;
  zones: {x:number; y:number; r:number; inner:number}[];
  effects: Effects;
  impacts: {id:number; count:number; x:number; y:number; fire:boolean}[];
  shots: {id:number; x:number; y:number; weapon:WeaponId; angle:number}[];
  pools: {x:number; y:number; mud:boolean; active:boolean; own:boolean}[];
  mobs: {id:number; x:number; y:number; hp:number; effects:Effects; windup?:number;swing?:number;angle?:number}[];
}

export class RaidView {
  private boss: Phaser.GameObjects.Sprite;
  private marks: Phaser.GameObjects.Graphics;
  private bars: Phaser.GameObjects.Graphics;
  private samples: {state:RaidState; t:number}[]=[];
  private drawn?: RaidState;
  private hudKey='';
  private mobs = new Map<number, Phaser.GameObjects.Sprite>();
  private shots = new Map<number, Phaser.GameObjects.Image>();
  private seen = new Set<string>();
  private bar = document.createElement('div');
  private lastHp = 500;
  private phase = 1;
  private scene: Phaser.Scene;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const floor = scene.add.graphics().setDepth(1);
    floor.fillStyle(0x260e20,.35).fillRect(16,16,416,288);
    for(const r of [76,80,116]) floor.lineStyle(1,0xcf914d,.4).strokeCircle(224,144,r);
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8;
      floor.fillStyle(0xffc265,.65).fillCircle(224+78*Math.cos(a),144+78*Math.sin(a),2);
    }
    floor.fillStyle(0x100817,.65).fillEllipse(224,166,68,15);
    this.marks = scene.add.graphics().setDepth(6);
    this.bars = scene.add.graphics().setDepth(500);
    this.boss = scene.add.sprite(224,138,'thunderfang_1_0').setDepth(17).setScale(1.25);
    for(const phase of [1,2]){
      const key='king-'+phase;
      if(!scene.anims.exists(key)) scene.anims.create({key,frames:[0,1].map(i=>({key:'thunderfang_'+phase+'_'+i})),frameRate:phase+1,repeat:-1});
    }
    this.bar.id='raid-hp';
    this.bar.textContent='Вход в логово…';
    document.body.append(this.bar);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>this.bar.remove());
  }

  update(state: RaidState, t:number) {
    this.samples.push({state,t});
    if(this.samples.length>24)this.samples.shift();
    // Display warnings immediately so the interpolation buffer costs no dodge time.
    this.drawFloor(state);
  }

  render(at:number) {
    while(this.samples.length>1 && this.samples[1].t<=at)this.samples.shift();
    const current=this.samples[0];
    if(!current)return;
    const {state,t}=current;
    const next=this.samples[1];
    if(this.drawn!==state){
      this.drawn=state;
      this.draw(state);
    }
    const blend=next?Math.max(0,Math.min(1,(at-t)/Math.max(1,next.t-t))):0;
    for(const s of state.shots ?? []){
      const sprite=this.shots.get(s.id);
      const end=next?.state.shots?.find(n=>n.id===s.id) ?? next?.state.impacts?.filter(i=>i.id===s.id).pop();
      if(sprite && end)sprite.setPosition(s.x+(end.x-s.x)*blend,s.y+(end.y-s.y)*blend);
    }
    this.bars.clear();
    for(const m of state.mobs){
      const sprite=this.mobs.get(m.id);
      if(!sprite)continue;
      const end=next?.state.mobs.find(n=>n.id===m.id) ?? m;
      const x=m.x+(end.x-m.x)*blend, y=m.y+(end.y-m.y)*blend;
      sprite.setPosition(x,y);
      enemySwing(sprite,m,t);
      this.bars.fillStyle(0x301223).fillRect(x-6,y-13,12,2);
      this.bars.fillStyle(0xb9d863).fillRect(x-6,y-13,1.2*m.hp,2);
      if(m.windup!==undefined){
        const left=Math.max(0,m.windup-Math.max(0,at-t)/1000);
        this.bars.lineStyle(1.5,0x529aff,.95).beginPath();
        this.bars.arc(x,y-20,4,-Math.PI/2,Math.PI*2*(1-left/.4)-Math.PI/2);
        this.bars.strokePath();
      }
    }
  }

  private drawFloor(state:RaidState){
    const {phase,hp,attack,zones}=state;
    const key=JSON.stringify([phase,hp,attack,state.effects,state.pools,zones,state.remaining<.4]);
    if(this.hudKey===key)return;
    this.hudKey=key;
    this.marks.clear();
    for(const z of zones){
      const alpha=state.remaining<.4?.64:.32;
      if(z.inner) this.marks.lineStyle(z.r-z.inner,0xff3212,alpha).strokeCircle(z.x,z.y,(z.r+z.inner)/2);
      else this.marks.fillStyle(0xff3212,alpha).fillCircle(z.x,z.y,z.r);
      this.marks.lineStyle(1,0xffbc60,.92).strokeCircle(z.x,z.y,z.r);
      if(z.inner) this.marks.strokeCircle(z.x,z.y,z.inner);
    }
    for(const pool of state.pools ?? []){
      const color=pool.mud?0x946745:pool.active?0x3fbf4a:0xff3b3b;
      this.marks.fillStyle(color,.4).fillCircle(pool.x,pool.y,20);
      this.marks.lineStyle(1,color,.95).strokeCircle(pool.x,pool.y,20);
    }
    const max=phase===1?500:700;
    this.bar.style.setProperty('--life', (100*hp/max)+'%');
    this.bar.textContent=hp ? 'Громоклык  ·  '+(phase===1?'I':'II')+'  ·  '+hp+' / '+max+(attack?'   ◆   '+attack:'') : 'Громоклык повержен! Вернитесь через портал';
    if(hp && state.effects && Object.keys(state.effects).length){
      const row = document.createElement('small');
      row.style.display='block';
      row.textContent=Object.entries(state.effects).map(([key,value])=>labels[key as keyof Effects]+(['burn','poison','bleed','shock'].includes(key)?' '+value:'')).join('  ·  ');
      this.bar.append(row);
    }
  }

  private draw(state:RaidState){
    const {phase,hp,mobs}=state;
    if(phase!==this.phase || (hp===0 && this.lastHp>0)){
      this.scene.cameras.main.flash(280,240,105,33);
      this.scene.cameras.main.shake(300,.006);
    }
    if(hp<this.lastHp) {
      this.boss.setTint(0xffb387);
      this.scene.time.delayedCall(90,()=>this.boss.clearTint());
    }
    this.phase=phase;
    this.lastHp=hp;
    this.boss.setVisible(hp>0).play('king-'+phase,true);
    const flying = state.shots ?? [];
    const seen = new Set<string>();
    for(const hit of state.impacts ?? []){
      const key = hit.id+'-'+hit.count;
      seen.add(key);
      if(this.seen.has(key)) continue;
      const spark=this.scene.add.circle(hit.x,hit.y,3,hit.fire?0xff721a:0xffdf90,.95).setDepth(1001);
      spark.setStrokeStyle(1,0xffedab);
      this.scene.tweens.add({targets:spark,scale:hit.fire?4:2,alpha:0,duration:200,onComplete:()=>spark.destroy()});
    }
    this.seen=seen;
    for(const [id,sprite] of this.shots) if(!flying.some(s=>s.id===id)){
      sprite.destroy();
      this.shots.delete(id);
    }
    for(const s of flying){
      let sprite = this.shots.get(s.id);
      if(!sprite){
        const {texture,scale,rotation}=projectileVisual(s.weapon,s.angle);
        sprite=this.scene.add.image(s.x,s.y,texture).setDepth(1000);
        sprite.setScale(scale).setRotation(rotation);
        this.shots.set(s.id,sprite);
      }
    }
    for(const [id,sprite] of this.mobs) if(!mobs.some(m=>m.id===id)){
      sprite.destroy();
      this.mobs.delete(id);
    }
    for(const m of mobs){
      let sprite=this.mobs.get(m.id);
      if(!sprite){
        sprite=this.scene.add.sprite(m.x,m.y,'goblin_run_anim_f0').setDepth(18).play('goblin-run');
        this.mobs.set(m.id,sprite);
      }
      if(Math.abs(m.x-sprite.x)>.01)sprite.setFlipX(m.x<sprite.x);
      const fx=m.effects;
      if(fx?.burn) sprite.setTint(0xff8748);
      else if(fx?.poison) sprite.setTint(0x99ff48);
      else if(fx?.root || fx?.slow) sprite.setTint(0x73dbff);
      else if(fx?.shock) sprite.setTint(0xcba0ff);
      else if(fx?.bleed) sprite.setTint(0xff6666);
      else sprite.clearTint();
    }
  }
}

