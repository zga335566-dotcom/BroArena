import Phaser from 'phaser';
import { WEAPONS, type WeaponId } from './weapons';
import type { WorldPlayerState } from './world';

const OUTLINE = [
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: -1 },
  { x: 0, y: 1 },
];

export class RemotePlayer {
  readonly login: string;
  readonly sprite: Phaser.Physics.Arcade.Sprite;
  hp = 100;
  private readonly outlines: Phaser.GameObjects.Image[];
  private readonly weaponSprite: Phaser.GameObjects.Image;
  private readonly nickLabel: Phaser.GameObjects.Text;
  private facing = 1;
  private weapon: WeaponId | null = 'sword';
  private moving = false;
  private sleeping = false;
  private nextSleepZAt = 0;
  private readonly sleepZs: Phaser.GameObjects.Text[] = [];
  private readonly samples: { t: number; x: number; y: number; vx: number; vy: number }[] = [];
  private targetX: number;
  private targetY: number;
  private drawX: number;
  private drawY: number;

  constructor(scene: Phaser.Scene, state: WorldPlayerState, serverTime = Date.now(), ally = false) {
    this.login = state.login;
    this.targetX = state.x;
    this.targetY = state.y;
    this.drawX = state.x;
    this.drawY = state.y;
    this.sprite = scene.physics.add.sprite(state.x, state.y, 'knight_m_idle_anim_f0');
    this.sprite.setSize(10, 10);
    this.sprite.setOffset(3, 16);
    this.sprite.setImmovable(true);
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.moves = false;
    this.outlines = OUTLINE.map(() => {
      const image = scene.add.image(state.x, state.y, 'knight_m_idle_anim_f0');
      image.setTint(ally ? 0x60efcf : 0xff2a2a);
      image.setDepth(19);
      return image;
    });
    this.weaponSprite = scene.add.image(state.x, state.y, WEAPONS.sword.texture);
    this.nickLabel = scene.add.text(state.x, state.y - 18, state.nick, {
      fontFamily: 'Trebuchet MS, Segoe UI, sans-serif',
      fontSize: '11px',
      fontStyle: 'bold',
      color: ally ? '#afffe8' : '#ffd0d0',
      stroke: '#1a120c',
      strokeThickness: 3,
    }).setOrigin(0.5, 1);
    this.apply(state, scene, serverTime);
  }

  apply(state: WorldPlayerState, scene: Phaser.Scene, serverTime: number): void {
    // Repeated snapshots from a faster peer must not insert a fake stop.
    serverTime = state.sampleTime ?? serverTime;
    this.hp = state.hp;
    this.facing = state.facing < 0 ? -1 : 1;
    this.weapon = state.weapon;
    this.moving = state.moving;
    this.sleeping = Boolean(state.sleeping) && state.alive;
    this.targetX = state.x;
    this.targetY = state.y;
    const sample = {
      t: serverTime,
      x: state.x,
      y: state.y,
      vx: this.sleeping || !state.alive ? 0 : Number(state.vx) || 0,
      vy: this.sleeping || !state.alive ? 0 : Number(state.vy) || 0,
    };
    const last = this.samples[this.samples.length - 1];
    if (!last || serverTime > last.t) this.samples.push(sample);
    else if (serverTime === last.t) this.samples[this.samples.length - 1] = sample;
    if (this.samples.length > 24) this.samples.shift();
    this.nickLabel.setText(state.nick);
    if (!state.alive) {
      this.sprite.setTint(0x666666);
      this.sprite.anims.stop();
      this.weaponSprite.setVisible(false);
      this.clearSleepZs();
    } else {
      this.sprite.clearTint();
      this.sprite.play(this.moving && !this.sleeping ? 'knight-run' : 'knight-idle', true);
      this.weaponSprite.setVisible(Boolean(this.weapon));
      if (this.weapon) {
        const def = WEAPONS[this.weapon];
        this.weaponSprite.setTexture(def.texture);
        this.weaponSprite.setOrigin(def.originX, def.originY);
        this.weaponSprite.setScale(def.scale);
      }
      if (!this.sleeping) this.clearSleepZs();
    }
    this.sprite.setFlipX(this.facing < 0);
    this.syncParts(scene);
  }

  update(scene: Phaser.Scene, renderAt: number, delta: number): void {
    const pose = this.poseAt(renderAt);
    if (this.sleeping || this.hp <= 0) {
      this.drawX = pose.x;
      this.drawY = pose.y;
    } else {
      const dx = pose.x - this.drawX;
      const dy = pose.y - this.drawY;
      const dist = Math.hypot(dx, dy);
      if (dist > 14) {
        const alpha = 1 - Math.exp(-delta / 70);
        this.drawX += dx * alpha;
        this.drawY += dy * alpha;
      } else {
        this.drawX = pose.x;
        this.drawY = pose.y;
      }
    }
    this.sprite.x = this.drawX;
    this.sprite.y = this.drawY;
    this.sprite.body?.reset(this.sprite.x, this.sprite.y);
    this.syncParts(scene);
    if (this.sleeping) this.emitSleepZ(scene);
  }

  private poseAt(renderAt: number): { x: number; y: number } {
    if (this.samples.length === 0) return { x: this.targetX, y: this.targetY };
    if (this.sleeping || this.hp <= 0) {
      const last = this.samples[this.samples.length - 1];
      return { x: last.x, y: last.y };
    }
    if (renderAt <= this.samples[0].t) return { x: this.samples[0].x, y: this.samples[0].y };
    for (let i = 1; i < this.samples.length; i += 1) {
      const next = this.samples[i];
      const prev = this.samples[i - 1];
      if (renderAt > next.t) continue;
      const span = Math.max(1, next.t - prev.t);
      const alpha = (renderAt - prev.t) / span;
      return {
        x: Phaser.Math.Linear(prev.x, next.x, alpha),
        y: Phaser.Math.Linear(prev.y, next.y, alpha),
      };
    }
    const last = this.samples[this.samples.length - 1];
    const ahead = Math.min(220, Math.max(0, renderAt - last.t)) / 1000;
    return {
      x: last.x + last.vx * ahead,
      y: last.y + last.vy * ahead,
    };
  }

  swing(scene: Phaser.Scene): void {
    const style = this.weapon ? WEAPONS[this.weapon].style : undefined;
    if (!this.weapon || this.weapon === 'bow' || this.weapon === 'firestaff' || this.weapon === 'poisonstaff' || style === 'ranged' || style === 'cast' || style === 'puddle' || this.hp <= 0) return;
    const start = this.facing > 0 ? -50 : 50;
    const end = this.facing > 0 ? 70 : -70;
    this.weaponSprite.setAngle(start);
    scene.tweens.add({
      targets: this.weaponSprite,
      angle: end,
      duration: 140,
      yoyo: true,
    });
  }

  destroy(): void {
    this.sprite.destroy();
    for (const outline of this.outlines) outline.destroy();
    this.weaponSprite.destroy();
    this.nickLabel.destroy();
    this.clearSleepZs();
  }

  private emitSleepZ(scene: Phaser.Scene): void {
    if (scene.time.now < this.nextSleepZAt) return;
    this.nextSleepZAt = scene.time.now + 1400;
    const zoom = scene.cameras.main.zoom || 1;
    const letter = scene.add.text(this.sprite.x + 8, this.sprite.y - 20, 'ZZZ', {
      fontFamily: 'Trebuchet MS, Segoe UI, sans-serif',
      fontSize: '12px',
      fontStyle: 'bold',
      color: '#f3e6d0',
      stroke: '#1a120c',
      strokeThickness: 3,
    }).setOrigin(0.5, 1);
    letter.setScale(1 / zoom);
    letter.setDepth(this.sprite.y + 6);
    this.sleepZs.push(letter);
    scene.tweens.add({
      targets: letter,
      x: letter.x + 10,
      y: letter.y - 16,
      alpha: 0,
      duration: 1400,
      onComplete: () => {
        letter.destroy();
        const index = this.sleepZs.indexOf(letter);
        if (index >= 0) this.sleepZs.splice(index, 1);
      },
    });
  }

  private clearSleepZs(): void {
    for (const letter of this.sleepZs) letter.destroy();
    this.sleepZs.length = 0;
  }

  private syncParts(scene: Phaser.Scene): void {
    const zoom = scene.cameras.main.zoom || 1;
    this.sprite.setDepth(this.sprite.y);
    for (let i = 0; i < this.outlines.length; i += 1) {
      const outline = this.outlines[i];
      const offset = OUTLINE[i];
      outline.setTexture(this.sprite.texture.key, this.sprite.frame.name);
      outline.setPosition(this.sprite.x + offset.x, this.sprite.y + offset.y);
      outline.setFlipX(this.sprite.flipX);
      outline.setDepth(this.sprite.y - 1);
      outline.setVisible(this.hp > 0);
    }
    this.nickLabel.setPosition(this.sprite.x, this.sprite.y - 16);
    this.nickLabel.setScale(1 / zoom);
    this.nickLabel.setDepth(this.sprite.y + 4);
    if (!this.weapon || this.hp <= 0) {
      this.weaponSprite.setVisible(false);
      return;
    }
    const def = WEAPONS[this.weapon];
    this.weaponSprite.setVisible(true);
    this.weaponSprite.setPosition(
      this.sprite.x + def.holdX * this.facing,
      this.sprite.y + def.holdY,
    );
    this.weaponSprite.setFlipX(this.facing < 0);
    this.weaponSprite.setDepth(this.sprite.y + 1);
    if (this.weapon === 'bow' || Math.abs(this.weaponSprite.angle) < 1) {
      this.weaponSprite.setAngle(def.restAngle * this.facing);
    }
  }
}
