import Phaser from 'phaser';
import { applySuffix, bleedBonus, createStatusState, tickStatuses, type StatusState } from './statuses';
import type { WeaponSuffix } from './craft';
import { GOBLIN_MAX_HP, physicalDamage } from './weapons';

const WANDER_SPEED = 22;
const CHASE_SPEED = 36;
const CHASE_RANGE = 150;

export class Goblin {
  readonly sprite: Phaser.Physics.Arcade.Sprite;
  hp = GOBLIN_MAX_HP;
  readonly maxHp = GOBLIN_MAX_HP;
  defense = 0;
  defenseUntil = 0;
  readonly statuses: StatusState = createStatusState();
  private wanderTimer = 0;
  private wanderX = 0;
  private wanderY = 0;
  private readonly bar: Phaser.GameObjects.Graphics;
  private hurtUntil = 0;
  private readonly holdUntil: number;
  private castUntil = 0;
  private readonly castRing: Phaser.GameObjects.Graphics;
  private static readonly CAST_MS = 400;
  private slowUntil = 0;
  private slowFactor = 1;
  private rootedUntil = 0;
  private fearUntil = 0;
  markedUntil = 0;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.sprite = scene.physics.add.sprite(x, y, 'goblin_idle_anim_f0');
    this.sprite.setCollideWorldBounds(true);
    this.sprite.setSize(12, 10);
    this.sprite.setOffset(2, 5);
    this.sprite.setDepth(y);
    this.sprite.play('goblin-idle');
    this.bar = scene.add.graphics();
    this.castRing = scene.add.graphics();
    this.holdUntil = scene.time.now + 1800;
    this.pickWander();
    this.drawBar();
  }

  get alive(): boolean {
    return this.hp > 0;
  }

  update(player: Phaser.Physics.Arcade.Sprite, delta: number, now: number, playerAlive: boolean): void {
    if (!this.alive) {
      this.sprite.setVelocity(0, 0);
      this.bar.clear();
      this.castRing.clear();
      return;
    }

    const distance = Phaser.Math.Distance.Between(
      this.sprite.x,
      this.sprite.y,
      player.x,
      player.y,
    );

    let vx = 0;
    let vy = 0;

    if (now < this.holdUntil) {
      vx = 0;
      vy = 0;
    } else if (playerAlive && distance < CHASE_RANGE) {
      const angle = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, player.x, player.y);
      vx = Math.cos(angle) * CHASE_SPEED;
      vy = Math.sin(angle) * CHASE_SPEED;
    } else {
      this.wanderTimer -= delta;
      if (this.wanderTimer <= 0) this.pickWander();
      vx = this.wanderX;
      vy = this.wanderY;
    }

    if (now < this.fearUntil) {
      const away = Phaser.Math.Angle.Between(player.x, player.y, this.sprite.x, this.sprite.y);
      vx = Math.cos(away) * 42;
      vy = Math.sin(away) * 42;
    }
    if (now < this.rootedUntil) {
      vx = 0;
      vy = 0;
    } else if (now < this.slowUntil) {
      vx *= this.slowFactor;
      vy *= this.slowFactor;
    }
    this.sprite.setVelocity(vx, vy);
    if (vx !== 0) this.sprite.setFlipX(vx < 0);

    if (now < this.hurtUntil) {
      this.sprite.setTint(0xff6b6b);
    } else {
      this.sprite.clearTint();
    }

    if (Math.hypot(vx, vy) > 4) {
      this.sprite.play('goblin-run', true);
    } else {
      this.sprite.play('goblin-idle', true);
    }

    this.sprite.setDepth(this.sprite.y);
    this.drawBar();
    this.updateCast(player, now, playerAlive);
  }

  wantsHit(now: number): boolean {
    if (now < this.fearUntil || now < this.rootedUntil) return false;
    if (this.castUntil <= 0 || now < this.castUntil) return false;
    this.castUntil = 0;
    this.castRing.clear();
    return true;
  }

  private updateCast(player: Phaser.Physics.Arcade.Sprite, now: number, playerAlive: boolean): void {
    this.castRing.clear();
    if (!playerAlive) {
      this.castUntil = 0;
      return;
    }
    const touching = Phaser.Math.Distance.Between(this.sprite.x, this.sprite.y, player.x, player.y) <= 16;
    if (!touching) {
      this.castUntil = 0;
      return;
    }
    if (this.castUntil <= 0) this.castUntil = now + Goblin.CAST_MS;
    if (now >= this.castUntil) return;
    const remaining = (this.castUntil - now) / Goblin.CAST_MS;
    const start = -Math.PI / 2;
    const end = start + Math.PI * 2 * remaining;
    this.castRing.setDepth(this.sprite.y + 3);
    this.castRing.lineStyle(1.5, 0x3d8bff, 0.95);
    this.castRing.beginPath();
    this.castRing.arc(this.sprite.x, this.sprite.y - 20, 4, start, end, false);
    this.castRing.strokePath();
  }

  currentDefense(now: number): number {
    return now < this.defenseUntil ? this.defense : 0;
  }

  applyPierceBreak(now: number): void {
    this.defense = -3;
    this.defenseUntil = now + 13000;
  }

  takeDamage(amount: number, now: number, ignoreDefense = 0): void {
    if (!this.alive) return;
    const defense = Math.max(-8, this.currentDefense(now) - ignoreDefense);
    this.hp = Math.max(0, this.hp - physicalDamage(amount + bleedBonus(this.statuses), defense));
    this.hurtUntil = now + 160;
    if (this.hp <= 0) this.die();
  }

  applySlow(now: number, factor: number, durationMs: number): void {
    if (!this.alive) return;
    this.slowUntil = Math.max(this.slowUntil, now + durationMs);
    this.slowFactor = factor;
  }

  applyRoot(now: number, durationMs: number): void {
    if (!this.alive) return;
    this.rootedUntil = Math.max(this.rootedUntil, now + durationMs);
    this.sprite.setVelocity(0, 0);
  }

  interrupt(): void {
    this.castUntil = 0;
    this.castRing.clear();
  }

  mark(now: number, durationMs = 4000): void {
    this.markedUntil = Math.max(this.markedUntil, now + durationMs);
  }

  consumeMark(now: number): boolean {
    if (now >= this.markedUntil) return false;
    this.markedUntil = 0;
    return true;
  }

  fear(now: number, durationMs = 1000): void {
    if (!this.alive) return;
    this.fearUntil = Math.max(this.fearUntil, now + durationMs);
    this.interrupt();
  }

  applySuffix(suffix: WeaponSuffix, value: number, now: number): void {
    if (!this.alive) return;
    applySuffix(this.statuses, suffix, value, now);
  }

  tickDots(now: number): boolean {
    if (!this.alive) return false;
    const bleed = bleedBonus(this.statuses);
    const damage = tickStatuses(this.statuses, now);
    if (damage <= 0) return false;
    this.hp = Math.max(0, this.hp - (damage + bleed));
    this.hurtUntil = now + 160;
    if (this.hp <= 0) this.die();
    return true;
  }

  private die(): void {
    this.sprite.setVelocity(0, 0);
    this.sprite.disableBody(true, true);
    this.bar.clear();
    this.castRing.clear();
  }

  private drawBar(): void {
    const width = 16;
    const ratio = this.hp / this.maxHp;
    this.bar.clear();
    this.bar.setDepth(this.sprite.y + 2);
    this.bar.fillStyle(0x1a120e, 0.9);
    this.bar.fillRect(this.sprite.x - width / 2, this.sprite.y - 16, width, 3);
    this.bar.fillStyle(0xc45b45, 1);
    this.bar.fillRect(this.sprite.x - width / 2, this.sprite.y - 16, width * ratio, 3);
  }

  private pickWander(): void {
    const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
    const moving = Phaser.Math.FloatBetween(0, 1) > 0.35;
    this.wanderX = moving ? Math.cos(angle) * WANDER_SPEED : 0;
    this.wanderY = moving ? Math.sin(angle) * WANDER_SPEED : 0;
    this.wanderTimer = Phaser.Math.Between(700, 1600);
  }
}
