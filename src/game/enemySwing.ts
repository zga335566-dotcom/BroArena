import type Phaser from 'phaser';

interface Swing { swing?:number; angle?:number; reach?:number }

// A completed swing survives skipped snapshots. Play it once per visible actor.
export function enemySwing(sprite:Phaser.GameObjects.Sprite,hit:Swing,stamp:number){
  if(!hit.swing || stamp-hit.swing>300 || sprite.getData('lastSwing')===hit.swing)return;
  sprite.setData('lastSwing',hit.swing);
  const scene=sprite.scene,angle=hit.angle??0,r=hit.reach??16;
  const arc=scene.add.graphics().setName('enemy-swing').setDepth(sprite.y+4);
  const start=angle-.85,end=angle+.85;
  arc.fillStyle(0xff743c,.24).slice(0,0,r,start,end,false).fillPath();
  arc.lineStyle(3,0xff884c,.95).beginPath().arc(0,0,r,start,end,false).strokePath();
  arc.lineStyle(1.5,0xffedbe,1).beginPath().arc(0,0,r-3,start+.12,end-.12,false).strokePath();
  arc.setPosition(sprite.x,sprite.y);
  scene.tweens.add({targets:arc,alpha:0,duration:190,onComplete:()=>arc.destroy()});
}
