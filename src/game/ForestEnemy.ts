import Phaser from 'phaser';
import { applySuffix, bleedBonus, createStatusState, tickStatuses, type StatusState } from './statuses';
import type { WeaponSuffix } from './craft';
import { holdsFront, isPackKind, isUndeadKind, packDef, type PackKind } from './enemyPack';
import { GOBLIN_MAX_HP, physicalDamage, WEAPONS } from './weapons';

export type ForestEnemyKind = 'slime' | 'goblin' | 'orc_warrior' | 'orc_shaman' | PackKind;

export interface MudPuddle {
  x: number;
  y: number;
  until: number;
  sprite: Phaser.GameObjects.Arc;
}

export interface EnemyPackWorld {
  playerLookX: number;
  playerLookY: number;
  playerSlowed: boolean;
  playerRooted: boolean;
  playerInMud: boolean;
  bones: Phaser.Physics.Arcade.Image[];
  spits: Phaser.Physics.Arcade.Image[];
}

export interface SlimeTrail {
  x: number;
  y: number;
  until: number;
  sprite: Phaser.GameObjects.Image;
}

const SLIME_HP = 10;
const WARRIOR_HP = 20;
const SHAMAN_HP = 12;
const TRAIL_LIFE_MS = 20000;
const FIREBALL_DAMAGE = 8;
const WARRIOR_CAST_MS = 450;
const SHAMAN_CAST_MS = 900;
const GOBLIN_CAST_MS = 400;
const GOBLIN_CHASE_SPEED = 36;
const CHASE_LIMIT_MS = 30000;
const CHASE_RANGE = 110;
const CHASE_HOLD_RANGE = 220;
const LEASH_TILES = 100;
const LEASH_MS = 100000;
const TILE = 16;

export class ForestEnemy {
  relay?: (kind:string,value?:number,extra?:number)=>void;
  replica = false;
  private lastInterrupt = 0;
  private targetPose?: {x:number;y:number;vx:number;vy:number;at:number};

  receive(m:{owned:boolean;x:number;y:number;hp:number;vx:number;vy:number;age:number;
    root?:number;slow?:number;factor?:number;fear?:number;broken?:number;mark?:number;interrupt?:number;bleed?:number},now:number):void {
    if(this.replica===m.owned){
      this.chaseStartedAt=0;
      this.clearCast();
      this.sprite.body?.reset(m.x,m.y);
    }
    this.replica=!m.owned;
    if(!this.alive)this.sprite.enableBody(true,m.x,m.y,true,true);
    if(m.hp<this.hp)this.hurtUntil=now+150;
    this.hp=m.hp;
    this.markedUntil=now+(m.mark??0);
    this.defenseUntil=now+(m.broken??0);
    this.defense=m.broken?-3:0;
    this.statuses.bleed=m.bleed??0;
    this.slowUntil=now+(m.slow??0);
    this.slowFactor=m.factor??1;
    this.fearUntil=now+(m.fear??0);
    this.rootedUntil=now+(m.root??0);
    if((m.interrupt??0)!==this.lastInterrupt){
      this.lastInterrupt=m.interrupt??0;
      this.clearCast();
    }
    this.targetPose={...m,at:now-m.age};
  }

  private lastReturn?:number;
  syncReturn(stamp:number,x:number,y:number):void {
    if(stamp && this.lastReturn!==undefined && stamp!==this.lastReturn){
      const scene=this.sprite.scene;
      this.playTeleport(scene,this.sprite.x,this.sprite.y);
      this.sprite.body?.reset(x,y);
      this.playTeleport(scene,x,y);
    }
    this.lastReturn=stamp;
  }

  predict(now:number,delta:number):void {
    const pose=this.targetPose;
    if(!pose || !this.alive)return;
    const ahead=Math.min(.14,Math.max(0,(now-pose.at)/1000));
    const x=pose.x+pose.vx*ahead, y=pose.y+pose.vy*ahead;
    const gap=Math.hypot(x-this.sprite.x,y-this.sprite.y);
    const blend=gap>65 ? 1 : 1-Math.exp(-delta/60);
    const dt=ahead<.14 ? delta/1000 : 0;
    const nx=this.sprite.x+pose.vx*dt, ny=this.sprite.y+pose.vy*dt;
    this.sprite.body?.reset(nx+(x-nx)*blend,ny+(y-ny)*blend);
    this.sprite.setVelocity(0,0);
    this.drawMotion(pose.vx,pose.vy,now);
  }
  readonly kind: ForestEnemyKind;
  readonly sprite: Phaser.Physics.Arcade.Sprite;
  readonly weaponSprite: Phaser.GameObjects.Image | null;
  hp: number;
  readonly maxHp: number;
  spawnId: string;
  readonly homeX: number;
  readonly homeY: number;
  slot: number;
  moved = true;
  private returning = false;
  private chaseStartedAt = 0;
  private chaseHoldRange = CHASE_HOLD_RANGE;
  private readonly bar: Phaser.GameObjects.Graphics;
  private hurtUntil = 0;
  private wanderTimer = 0;
  private wanderX = 0;
  private wanderY = 0;
  private orbitSign = 1;
  private steerSign = 1;
  private nextTrailAt = 0;
  private nextAttackAt = 0;
  private swinging = false;
  private castUntil = 0;
  private castMs = 0;
  private pendingShot: { x: number; y: number } | null = null;
  private readonly castRing: Phaser.GameObjects.Graphics;
  facing = 1;
  arena = false;
  defense = 0;
  defenseUntil = 0;
  readonly statuses: StatusState = createStatusState();
  private goblinHitAt = 0;
  rallyUntil = 0;
  private dashUntil = 0;
  private dashX = 0;
  private dashY = 0;
  private recoverUntil = 0;
  private jumpUntil = 0;
  private jumpX = 0;
  private jumpY = 0;
  private nextHowlAt = 0;
  private nextHealAt = 0;
  private howlAt = 0;
  private healTarget: ForestEnemy | null = null;
  private strikeDamage = 0;
  private strikeRange = 0;
  private strikeEffect: 'none' | 'mark' | 'stagger' | 'ice' | 'mud' | 'backstab' = 'none';
  private dashHit = false;
  private slowUntil = 0;
  private slowFactor = 1;
  private rootedUntil = 0;
  private fearUntil = 0;
  markedUntil = 0;
  readonly elite: boolean;

  constructor(scene: Phaser.Scene, kind: ForestEnemyKind, x: number, y: number, spawnId: string, homeX = x, homeY = y, slot = 0, elite = false) {
    this.kind = kind;
    this.spawnId = spawnId;
    this.homeX = homeX;
    this.homeY = homeY;
    this.slot = slot;
    const pack = packDef(kind);
    this.elite = Boolean(elite && pack);
    const hpMul = this.elite ? (kind === 'ogre' ? 5 : 2) : 1;
    this.maxHp = (pack ? pack.hp : kind === 'orc_warrior' ? WARRIOR_HP : kind === 'orc_shaman' ? SHAMAN_HP : kind === 'goblin' ? GOBLIN_MAX_HP : SLIME_HP) * hpMul;
    this.hp = this.maxHp;
    const texture = pack
      ? pack.texture
      : kind === 'slime'
        ? 'swampy_anim_f0'
        : kind === 'goblin'
          ? 'goblin_idle_anim_f0'
          : kind === 'orc_warrior'
            ? 'orc_warrior_idle_anim_f0'
            : 'orc_shaman_idle_anim_f0';
    this.sprite = scene.physics.add.sprite(x, y, texture);
    this.sprite.setCollideWorldBounds(true);
    if (pack) {
      this.sprite.setSize(pack.bodyW, pack.bodyH);
      this.sprite.setOffset(pack.offsetX, pack.offsetY);
      this.sprite.play(pack.idle);
      if (pack.staff) {
        this.weaponSprite = scene.add.image(x, y, 'weapon_staff');
        this.weaponSprite.setOrigin(0.5, 0.9);
        this.weaponSprite.setScale(0.85);
      } else {
        this.weaponSprite = null;
      }
    } else if (kind === 'slime' || kind === 'goblin') {
      this.sprite.setSize(12, 10);
      this.sprite.setOffset(2, 5);
      this.sprite.play(kind === 'slime' ? 'swampy-idle' : 'goblin-idle');
      this.weaponSprite = null;
    } else {
      this.sprite.setSize(12, 10);
      this.sprite.setOffset(2, 12);
      this.sprite.play(kind === 'orc_warrior' ? 'orc-warrior-idle' : 'orc-shaman-idle');
      this.weaponSprite = scene.add.image(x, y, kind === 'orc_warrior' ? 'weapon_orc_sword' : 'weapon_staff');
      this.weaponSprite.setOrigin(0.5, 0.9);
      this.weaponSprite.setScale(kind === 'orc_warrior' ? 0.7 : 0.85);
    }
    this.bar = scene.add.graphics();
    this.castRing = scene.add.graphics();
    this.orbitSign = Math.random() > 0.5 ? 1 : -1;
    this.pickWander();
    this.drawBar();
  }

  get alive(): boolean {
    return this.hp > 0;
  }

  get pacified(): boolean {
    return this.returning;
  }

  restore(x: number, y: number, hp: number): void {
    this.hp = Math.max(1, Math.min(this.maxHp, hp));
    this.sprite.setPosition(x, y);
    this.moved = false;
  }

  markSaved(): void {
    this.moved = false;
  }

  update(
    scene: Phaser.Scene,
    player: Phaser.Physics.Arcade.Sprite,
    delta: number,
    now: number,
    playerAlive: boolean,
    warriors: ForestEnemy[],
    trails: SlimeTrail[],
    fireballs: Phaser.Physics.Arcade.Image[],
    blocked?: (x: number, y: number) => boolean,
    others: ForestEnemy[] = [],
    safeStrip = false,
    playerSafe = false,
    packWorld?: EnemyPackWorld,
  ): void {
    if (!this.alive) {
      this.sprite.setVelocity(0, 0);
      this.bar.clear();
      this.castRing.clear();
      this.weaponSprite?.setVisible(false);
      return;
    }

    const beforeX = this.sprite.x;
    const beforeY = this.sprite.y;
    const distance = Phaser.Math.Distance.Between(this.sprite.x, this.sprite.y, player.x, player.y);
    const homeDistance = Phaser.Math.Distance.Between(this.sprite.x, this.sprite.y, this.homeX, this.homeY);
    const playerFromHome = Phaser.Math.Distance.Between(player.x, player.y, this.homeX, this.homeY);
    let vx = 0;
    let vy = 0;

    if (this.arena && playerAlive) this.beginChase(now, distance);
    else if (playerAlive && !playerSafe && distance < CHASE_RANGE) this.beginChase(now, distance);
    const chasing = this.arena
      ? playerAlive
      : playerAlive && !playerSafe && this.chaseStartedAt > 0 && distance < this.chaseHoldRange;
    if (!this.arena && (safeStrip || (playerSafe && this.chaseStartedAt > 0))) {
      if (homeDistance > 14) this.teleportHome(scene);
      else {
        if(this.hp<this.maxHp)this.relay?.('home');
        this.hp = this.maxHp;
        this.chaseStartedAt = 0;
        this.chaseHoldRange = CHASE_HOLD_RANGE;
        this.drawBar();
      }
      this.sprite.setVelocity(0, 0);
      return;
    }
    if (!this.arena && this.chaseStartedAt > 0 && (!chasing || now - this.chaseStartedAt >= CHASE_LIMIT_MS || (playerFromHome >= LEASH_TILES * TILE && now - this.chaseStartedAt >= LEASH_MS))) {
      this.teleportHome(scene);
      return;
    }

    if (!playerAlive || !chasing) {
      this.wanderTimer -= delta;
      if (this.wanderTimer <= 0) this.pickWander();
      vx = this.wanderX;
      vy = this.wanderY;
    } else if (this.kind === 'slime') {
      const moved = this.circlePlayer(player, distance);
      vx = moved.vx;
      vy = moved.vy;
      if (now >= this.nextTrailAt) {
        this.dropTrail(scene, now, trails);
        this.nextTrailAt = now + 280;
      }
    } else if (this.kind === 'orc_warrior') {
      const moved = this.warriorMove(player, distance, warriors);
      vx = moved.vx;
      vy = moved.vy;
      if (this.castUntil > 0 && now >= this.castUntil) {
        this.castUntil = 0;
        this.swingSword(scene);
        this.nextAttackAt = now + WEAPONS.sword.cooldownMs;
        this.sprite.setData('strikeAt', now + 80);
      } else if (this.castUntil <= 0 && distance < WEAPONS.sword.meleeRange + 4 && now >= this.nextAttackAt) {
        this.beginCast(now, WARRIOR_CAST_MS);
      }
    } else if (this.kind === 'goblin') {
      if (chasing) {
        const angle = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, player.x, player.y);
        vx = Math.cos(angle) * GOBLIN_CHASE_SPEED;
        vy = Math.sin(angle) * GOBLIN_CHASE_SPEED;
      }
      this.updateGoblinHit(player, now, playerAlive);
    } else if (isPackKind(this.kind)) {
      const moved = this.updatePack(scene, player, distance, now, others, packWorld);
      vx = moved.vx;
      vy = moved.vy;
    } else {
      const moved = this.shamanMove(player, distance);
      vx = moved.vx;
      vy = moved.vy;
      if (this.castUntil > 0 && now >= this.castUntil) {
        this.castUntil = 0;
        const aim = this.pendingShot ?? { x: player.x, y: player.y };
        this.pendingShot = null;
        fireballs.push(this.shootFireball(scene, aim.x, aim.y));
        this.nextAttackAt = now + 2100;
      } else if (this.castUntil <= 0 && distance > 78 && distance < this.chaseHoldRange && now >= this.nextAttackAt) {
        this.pendingShot = { x: player.x, y: player.y };
        this.beginCast(now, SHAMAN_CAST_MS);
      }
    }

    if (this.rallyUntil > now && chasing && this.dashUntil <= now && this.jumpUntil <= now) {
      const angle = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, player.x, player.y);
      vx = Math.cos(angle) * 92;
      vy = Math.sin(angle) * 92;
    }

    if (now < this.fearUntil) {
      const away = Phaser.Math.Angle.Between(player.x, player.y, this.sprite.x, this.sprite.y);
      vx = Math.cos(away) * 42;
      vy = Math.sin(away) * 42;
      this.chaseStartedAt = 0;
    }
    if (now < this.rootedUntil) {
      vx = 0;
      vy = 0;
    } else if (now < this.slowUntil) {
      vx *= this.slowFactor;
      vy *= this.slowFactor;
    }
    const steered = this.avoid(vx, vy, blocked, others);
    vx = steered.vx;
    vy = steered.vy;
    this.sprite.setVelocity(vx, vy);
    if (Math.hypot(vx, vy) > 2 || Math.hypot(this.sprite.x - beforeX, this.sprite.y - beforeY) > 0.4) this.moved = true;
    this.drawMotion(vx,vy,now);
  }

  private drawMotion(vx:number,vy:number,now:number):void {
    if (vx !== 0) {
      this.facing = vx < 0 ? -1 : 1;
      this.sprite.setFlipX(this.facing < 0);
    }

    if (now < this.hurtUntil) this.sprite.setTint(0xff6b6b);
    else this.sprite.clearTint();

    const moving = Math.hypot(vx, vy) > 4;
    const pack = packDef(this.kind);
    if (this.kind === 'slime') this.sprite.play('swampy-idle', true);
    else if (this.kind === 'goblin') this.sprite.play(moving ? 'goblin-run' : 'goblin-idle', true);
    else if (this.kind === 'orc_warrior') this.sprite.play(moving ? 'orc-warrior-run' : 'orc-warrior-idle', true);
    else if (this.kind === 'orc_shaman') this.sprite.play(moving ? 'orc-shaman-run' : 'orc-shaman-idle', true);
    else if (pack) this.sprite.play(moving ? pack.run : pack.idle, true);

    this.sprite.setDepth(this.sprite.y);
    this.syncWeapon();
    this.drawBar();
    this.drawCast(now);
  }

  takeDamage(amount: number, now: number, chaseDistance = CHASE_HOLD_RANGE, ignoreDefense = 0): void {
    if (!this.alive) return;
    this.moved = true;
    this.beginChase(now, chaseDistance);
    const defense = Math.max(-8, this.currentDefense(now) - ignoreDefense);
    this.hp = Math.max(0, this.hp - physicalDamage(amount + bleedBonus(this.statuses), defense));
    this.hurtUntil = now + 160;
    if (this.hp <= 0) this.die();
  }

  applySlow(now: number, factor: number, durationMs: number): void {
    if (!this.alive) return;
    if(now+durationMs>this.slowUntil+80 || factor<this.slowFactor)this.relay?.('slow',durationMs,factor);
    if (now >= this.slowUntil) this.slowFactor = factor;
    else this.slowFactor = Math.min(this.slowFactor, factor);
    this.slowUntil = Math.max(this.slowUntil, now + durationMs);
  }

  applyRoot(now: number, durationMs: number): void {
    if (!this.alive) return;
    this.relay?.('root',durationMs);
    this.rootedUntil = Math.max(this.rootedUntil, now + durationMs);
    this.sprite.setVelocity(0, 0);
  }

  interrupt(): void {
    this.relay?.('interrupt');
    this.clearCast();
  }

  private clearCast(): void {
    this.castUntil = 0;
    this.pendingShot = null;
    this.howlAt = 0;
    this.goblinHitAt = 0;
    this.sprite.setData('strikeAt', 0);
    this.castRing.clear();
  }

  mark(now: number, durationMs = 4000): void {
    this.relay?.('mark',durationMs);
    this.markedUntil = Math.max(this.markedUntil, now + durationMs);
  }

  consumeMark(now: number): boolean {
    if (now >= this.markedUntil) return false;
    this.markedUntil = 0;
    return true;
  }

  fear(now: number, durationMs = 1000): void {
    if (!this.alive) return;
    this.relay?.('fear',durationMs);
    this.fearUntil = Math.max(this.fearUntil, now + durationMs);
    this.chaseStartedAt = 0;
    this.interrupt();
  }

  applySuffix(suffix: WeaponSuffix, value: number, now: number): void {
    if (!this.alive) return;
    if(this.relay){this.relay(suffix,value);return;}
    applySuffix(this.statuses, suffix, value, now);
  }

  tickDots(now: number): boolean {
    if(this.relay)return false;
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
    this.weaponSprite?.setVisible(false);
    this.goblinHitAt = 0;
  }

  wantsStrike(now: number): boolean {
    if (!this.alive || now < this.fearUntil || now < this.rootedUntil) return false;
    const strikeAt = Number(this.sprite.getData('strikeAt') ?? 0);
    if (strikeAt <= 0 || now < strikeAt) return false;
    this.sprite.setData('strikeAt', 0);
    return true;
  }

  meleeHit(): { damage: number; range: number; effect: 'none' | 'mark' | 'stagger' | 'ice' | 'mud' | 'backstab' } {
    if (this.kind === 'orc_warrior') return { damage: WEAPONS.sword.damage, range: WEAPONS.sword.meleeRange, effect: 'none' };
    return { damage: this.strikeDamage, range: this.strikeRange || 22, effect: this.strikeEffect };
  }

  wantsHowl(now: number): boolean {
    if (!this.alive || now < this.fearUntil || now < this.rootedUntil || this.howlAt <= 0 || now < this.howlAt) return false;
    this.howlAt = 0;
    return true;
  }

  consumeHeal(): ForestEnemy | null {
    const target = this.healTarget;
    this.healTarget = null;
    return target;
  }

  heal(amount: number): void {
    if (!this.alive) return;
    this.relay?.('heal',amount);
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this.drawBar();
  }

  applyRally(until: number): void {
    if (!this.alive) return;
    this.rallyUntil = Math.max(this.rallyUntil, until);
  }

  currentDefense(now: number): number {
    return now < this.defenseUntil ? this.defense : 0;
  }

  applyPierceBreak(now: number): void {
    this.relay?.('broken',13000);
    this.defense = -3;
    this.defenseUntil = now + 13000;
  }

  wantsHit(now: number): boolean {
    if (!this.alive || now < this.fearUntil || now < this.rootedUntil || this.kind !== 'goblin' || this.goblinHitAt <= 0 || now < this.goblinHitAt) return false;
    this.goblinHitAt = 0;
    this.castRing.clear();
    return true;
  }

  destroy(): void {
    this.bar.destroy();
    this.castRing.destroy();
    this.weaponSprite?.destroy();
    this.sprite.destroy();
  }

  private teleportHome(scene: Phaser.Scene): void {
    this.playTeleport(scene, this.sprite.x, this.sprite.y);
    this.relay?.('home');
    this.hp = this.maxHp;
    const body = this.sprite.body as Phaser.Physics.Arcade.Body | null;
    if (body) body.reset(this.homeX, this.homeY);
    else this.sprite.setPosition(this.homeX, this.homeY);
    this.sprite.setVelocity(0, 0);
    this.chaseStartedAt = 0;
    this.chaseHoldRange = CHASE_HOLD_RANGE;
    this.returning = false;
    this.castUntil = 0;
    this.pendingShot = null;
    this.sprite.setData('strikeAt', 0);
    this.moved = true;
    this.playTeleport(scene, this.homeX, this.homeY);
    this.syncWeapon();
    this.drawBar();
  }

  private playTeleport(scene: Phaser.Scene, x: number, y: number): void {
    const ring = scene.add.circle(x, y, 6, 0x7ad7ff, 0.15).setStrokeStyle(2, 0xb9f3ff, 0.95).setDepth(y + 4);
    scene.tweens.add({
      targets: ring,
      scale: 3.2,
      alpha: 0,
      duration: 280,
      onComplete: () => ring.destroy(),
    });
  }

  private beginChase(now: number, distance: number): void {
    if (this.chaseStartedAt <= 0) this.chaseStartedAt = now;
    this.chaseHoldRange = Math.max(this.chaseHoldRange, CHASE_HOLD_RANGE, distance + 48);
  }

  private beginCast(now: number, duration: number): void {
    this.castMs = duration;
    this.castUntil = now + duration;
  }

  private updateGoblinHit(player: Phaser.Physics.Arcade.Sprite, now: number, playerAlive: boolean): void {
    this.castRing.clear();
    if (!playerAlive) {
      this.goblinHitAt = 0;
      return;
    }
    const touching = Phaser.Math.Distance.Between(this.sprite.x, this.sprite.y, player.x, player.y) <= 16;
    if (!touching) {
      this.goblinHitAt = 0;
      return;
    }
    if (this.goblinHitAt <= 0) this.goblinHitAt = now + GOBLIN_CAST_MS;
    if (now >= this.goblinHitAt) return;
    const remaining = (this.goblinHitAt - now) / GOBLIN_CAST_MS;
    const start = -Math.PI / 2;
    const end = start + Math.PI * 2 * remaining;
    this.castRing.setDepth(this.sprite.y + 3);
    this.castRing.lineStyle(1.5, 0x3d8bff, 0.95);
    this.castRing.beginPath();
    this.castRing.arc(this.sprite.x, this.sprite.y - 20, 4, start, end, false);
    this.castRing.strokePath();
  }

  private drawCast(now: number): void {
    this.castRing.clear();
    if (this.castUntil <= now || this.castMs <= 0) return;
    const remaining = (this.castUntil - now) / this.castMs;
    const start = -Math.PI / 2;
    const end = start + Math.PI * 2 * remaining;
    this.castRing.setDepth(this.sprite.y + 3);
    this.castRing.lineStyle(1.5, 0x3d8bff, 0.95);
    this.castRing.beginPath();
    this.castRing.arc(this.sprite.x, this.sprite.y - 22, 4, start, end, false);
    this.castRing.strokePath();
  }

  private circlePlayer(player: Phaser.Physics.Arcade.Sprite, distance: number): { vx: number; vy: number } {
    const angle = Phaser.Math.Angle.Between(player.x, player.y, this.sprite.x, this.sprite.y);
    const target = 46;
    const radial = distance > target + 6 ? -1 : distance < target - 6 ? 1 : 0;
    const tangent = angle + (Math.PI / 2) * this.orbitSign;
    const vx = Math.cos(angle) * radial * 28 + Math.cos(tangent) * 46;
    const vy = Math.sin(angle) * radial * 28 + Math.sin(tangent) * 46;
    return { vx, vy };
  }

  private warriorMove(
    player: Phaser.Physics.Arcade.Sprite,
    distance: number,
    warriors: ForestEnemy[],
  ): { vx: number; vy: number } {
    if (distance > this.chaseHoldRange) {
      this.wanderTimer -= 16;
      if (this.wanderTimer <= 0) this.pickWander();
      return { vx: this.wanderX, vy: this.wanderY };
    }
    const alive = warriors.filter((item) => item.alive && item.chaseStartedAt > 0);
    const index = Math.max(0, alive.indexOf(this));
    const slot = alive.length <= 1 ? 0 : (Math.PI * 2 * index) / alive.length;
    const tx = player.x + Math.cos(slot) * 22;
    const ty = player.y + Math.sin(slot) * 22;
    const angle = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, tx, ty);
    const speed = distance > 28 ? 68 : 22;
    return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
  }

  private shamanMove(player: Phaser.Physics.Arcade.Sprite, distance: number): { vx: number; vy: number } {
    if (distance < 78) {
      const angle = Phaser.Math.Angle.Between(player.x, player.y, this.sprite.x, this.sprite.y);
      return { vx: Math.cos(angle) * 58, vy: Math.sin(angle) * 58 };
    }
    if (distance > 100) {
      const angle = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, player.x, player.y);
      return { vx: Math.cos(angle) * 34, vy: Math.sin(angle) * 34 };
    }
    return { vx: 0, vy: 0 };
  }

  private dropTrail(scene: Phaser.Scene, now: number, trails: SlimeTrail[]): void {
    const sprite = scene.add.image(this.sprite.x, this.sprite.y + 4, 'slime_trail');
    sprite.setDepth(2);
    sprite.setScale(1.7);
    sprite.setAlpha(0.95);
    trails.push({ x: this.sprite.x, y: this.sprite.y, until: now + TRAIL_LIFE_MS, sprite });
  }

  private shootFireball(scene: Phaser.Scene, aimX: number, aimY: number): Phaser.Physics.Arcade.Image {
    const angle = Math.atan2(aimY - this.sprite.y, aimX - this.sprite.x);
    const ball = scene.physics.add.image(this.sprite.x + Math.cos(angle) * 12, this.sprite.y - 4 + Math.sin(angle) * 12, 'fireball');
    ball.setDepth(1000);
    const body = ball.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(Math.cos(angle) * 150, Math.sin(angle) * 150);
    ball.setData('damage', FIREBALL_DAMAGE);
    scene.time.delayedCall(1600, () => {
      if (ball.active) ball.destroy();
    });
    return ball;
  }

  private swingSword(scene: Phaser.Scene): void {
    if (!this.weaponSprite) return;
    this.swinging = true;
    const start = this.facing > 0 ? -50 : 50;
    const end = this.facing > 0 ? 70 : -70;
    this.weaponSprite.setAngle(start);
    scene.tweens.add({
      targets: this.weaponSprite,
      angle: end,
      duration: 140,
      yoyo: true,
      onComplete: () => {
        this.swinging = false;
        this.syncWeapon();
      },
    });
  }

  private syncWeapon(): void {
    if (!this.weaponSprite || this.swinging) return;
    this.weaponSprite.setVisible(this.alive);
    this.weaponSprite.setPosition(this.sprite.x + 10 * this.facing, this.sprite.y + 2);
    this.weaponSprite.setFlipX(this.facing < 0);
    this.weaponSprite.setAngle((this.kind === 'orc_warrior' ? 18 : 8) * this.facing);
    this.weaponSprite.setDepth(this.sprite.y + 1);
  }

  private drawBar(): void {
    const width = 16;
    const ratio = this.hp / this.maxHp;
    this.bar.clear();
    this.bar.setDepth(this.sprite.y + 2);
    this.bar.fillStyle(0x1a120e, 0.9);
    this.bar.fillRect(this.sprite.x - width / 2, this.sprite.y - 18, width, 3);
    const pack = packDef(this.kind);
    this.bar.fillStyle(pack ? pack.barColor : this.kind === 'slime' ? 0x7dce4a : this.kind === 'goblin' ? 0x7dba6a : 0xc45b45, 1);
    this.bar.fillRect(this.sprite.x - width / 2, this.sprite.y - 18, width * ratio, 3);
  }

  private avoid(vx: number, vy: number, blocked?: (x: number, y: number) => boolean, others: ForestEnemy[] = []): { vx: number; vy: number } {
    let nextX = vx;
    let nextY = vy;
    for (const other of others) {
      if (other === this || !other.alive) continue;
      const dx = this.sprite.x - other.sprite.x;
      const dy = this.sprite.y - other.sprite.y;
      const gap = Math.hypot(dx, dy);
      if (gap <= 0.1 || gap > 18) continue;
      nextX += (dx / gap) * 36;
      nextY += (dy / gap) * 36;
    }
    if (!blocked || (nextX === 0 && nextY === 0)) return { vx: nextX, vy: nextY };
    const body = this.sprite.body as Phaser.Physics.Arcade.Body | null;
    const originX = body ? body.center.x : this.sprite.x;
    const originY = body ? body.bottom - 1 : this.sprite.y;
    const speed = Math.hypot(nextX, nextY) || 1;
    const base = Math.atan2(nextY, nextX);
    const clear = (angle: number, distance: number): boolean => {
      for (let step = 1; step <= 4; step += 1) {
        const look = (distance * step) / 4;
        const x = originX + Math.cos(angle) * look;
        const y = originY + Math.sin(angle) * look;
        if (blocked(x, y) || blocked(x + 5, y) || blocked(x - 5, y) || blocked(x, y + 4) || blocked(x, y - 4)) return false;
      }
      return true;
    };
    const turns = [0, 0.4 * this.steerSign, -0.4 * this.steerSign, 0.85 * this.steerSign, -0.85 * this.steerSign, 1.3 * this.steerSign, -1.3 * this.steerSign, 1.8 * this.steerSign, -1.8 * this.steerSign, Math.PI];
    for (const turn of turns) {
      const angle = base + turn;
      if (!clear(angle, 30)) continue;
      if (Math.abs(turn) > 0.2) this.steerSign = turn < 0 ? -1 : 1;
      return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
    }
    const side = base + this.steerSign * (Math.PI / 2);
    if (clear(side, 22)) return { vx: Math.cos(side) * speed, vy: Math.sin(side) * speed };
    this.steerSign *= -1;
    const otherSide = base + this.steerSign * (Math.PI / 2);
    if (clear(otherSide, 22)) return { vx: Math.cos(otherSide) * speed, vy: Math.sin(otherSide) * speed };
    return { vx: 0, vy: 0 };
  }

  private updatePack(
    scene: Phaser.Scene,
    player: Phaser.Physics.Arcade.Sprite,
    distance: number,
    now: number,
    others: ForestEnemy[],
    world?: EnemyPackWorld,
  ): { vx: number; vy: number } {
    if (this.jumpUntil > now) return { vx: this.jumpX, vy: this.jumpY };
    if (this.dashUntil > now) {
      if (!this.dashHit && distance <= 18) {
        this.dashHit = true;
        this.armStrike(now, packDef(this.kind)?.damage ?? 8, 20, 'none');
      }
      return { vx: this.dashX, vy: this.dashY };
    }
    if (this.recoverUntil > now) return { vx: 0, vy: 0 };

    if (this.kind === 'skelet') return this.skeletMove(scene, player, distance, now, world);
    if (this.kind === 'imp') return this.impMove(player, distance, now);
    if (this.kind === 'chort') return this.chortMove(player, distance, now, others, world);
    if (this.kind === 'ogre') return this.ogreMove(player, distance, now);
    if (this.kind === 'wogol') return this.wogolMove(player, distance, now);
    if (this.kind === 'masked_orc') return this.maskedOrcMove(player, distance, now, others, world);
    if (this.kind === 'muddy') return this.muddyMove(player, distance, now);
    if (this.kind === 'ice_zombie') return this.iceZombieMove(player, distance, now);
    if (this.kind === 'necromancer') return this.necromancerMove(player, distance, now, others);
    return this.lizardMove(scene, player, distance, now, world);
  }

  private skeletMove(
    scene: Phaser.Scene,
    player: Phaser.Physics.Arcade.Sprite,
    distance: number,
    now: number,
    world?: EnemyPackWorld,
  ): { vx: number; vy: number } {
    const hold = TILE * 4;
    let vx = 0;
    let vy = 0;
    if (distance < hold - 10) {
      const angle = Phaser.Math.Angle.Between(player.x, player.y, this.sprite.x, this.sprite.y);
      vx = Math.cos(angle) * 46;
      vy = Math.sin(angle) * 46;
    } else if (distance > hold + 12) {
      const angle = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, player.x, player.y);
      vx = Math.cos(angle) * 32;
      vy = Math.sin(angle) * 32;
    }
    const slowed = Boolean(world?.playerSlowed || world?.playerRooted);
    const ready = now >= this.nextAttackAt && this.castUntil <= 0 && distance > 28 && distance < hold + 36;
    if (this.castUntil > 0 && now >= this.castUntil) {
      this.castUntil = 0;
      const aim = this.pendingShot ?? { x: player.x, y: player.y };
      this.pendingShot = null;
      world?.bones.push(this.shootBone(scene, aim.x, aim.y));
      this.nextAttackAt = now + (slowed ? 1600 : 2200);
    } else if (ready && (slowed || distance >= hold - 8)) {
      this.pendingShot = { x: player.x, y: player.y };
      this.beginCast(now, 420);
    }
    return { vx, vy };
  }

  private impMove(player: Phaser.Physics.Arcade.Sprite, distance: number, now: number): { vx: number; vy: number } {
    const angle = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, player.x, player.y);
    if (distance <= 16 && now >= this.nextAttackAt) {
      this.armStrike(now, 5, 18, 'mark');
      this.nextAttackAt = now + 1400;
      const side = this.orbitSign;
      this.jumpX = Math.cos(angle + Math.PI / 2 * side) * 110;
      this.jumpY = Math.sin(angle + Math.PI / 2 * side) * 110;
      this.jumpUntil = now + 220;
      this.orbitSign *= -1;
      return { vx: this.jumpX, vy: this.jumpY };
    }
    return { vx: Math.cos(angle) * 74, vy: Math.sin(angle) * 74 };
  }

  private chortMove(
    player: Phaser.Physics.Arcade.Sprite,
    distance: number,
    now: number,
    others: ForestEnemy[],
    world?: EnemyPackWorld,
  ): { vx: number; vy: number } {
    const lookingAway = this.playerLookingAway(player, others, world);
    const punish = Boolean(world?.playerSlowed || world?.playerRooted || lookingAway);
    if (this.castUntil > 0) {
      if (now >= this.castUntil) {
        this.castUntil = 0;
        const angle = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, player.x, player.y);
        this.dashX = Math.cos(angle) * 168;
        this.dashY = Math.sin(angle) * 168;
        this.dashUntil = now + 280;
        this.dashHit = false;
        this.recoverUntil = now + 980;
        this.nextAttackAt = now + (punish ? 1400 : 2100);
      }
      return { vx: 0, vy: 0 };
    }
    if (now >= this.nextAttackAt && distance < 120 && (punish || distance < 78)) {
      this.beginCast(now, 380);
      return { vx: 0, vy: 0 };
    }
    const angle = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, player.x, player.y);
    const speed = distance > 70 ? 40 : 22;
    return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
  }

  private ogreMove(player: Phaser.Physics.Arcade.Sprite, distance: number, now: number): { vx: number; vy: number } {
    if (this.castUntil > 0 && now >= this.castUntil) {
      this.castUntil = 0;
      this.armStrike(now, 12, 30, 'stagger');
      this.nextAttackAt = now + 2800;
    } else if (this.castUntil <= 0 && distance < 30 && now >= this.nextAttackAt) {
      this.beginCast(now, 700);
    }
    const angle = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, player.x, player.y);
    const speed = distance > 26 ? 28 : 10;
    return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
  }

  private wogolMove(player: Phaser.Physics.Arcade.Sprite, distance: number, now: number): { vx: number; vy: number } {
    if (now >= this.nextHowlAt && distance < 140) {
      this.nextHowlAt = now + 4200;
      this.howlAt = now;
    }
    if (this.castUntil > 0 && now >= this.castUntil) {
      this.castUntil = 0;
      this.armStrike(now, 4, 22, 'none');
      this.nextAttackAt = now + 1600;
    } else if (this.castUntil <= 0 && distance < 22 && now >= this.nextAttackAt) {
      this.beginCast(now, 320);
    }
    const angle = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, player.x, player.y);
    return { vx: Math.cos(angle) * 44, vy: Math.sin(angle) * 44 };
  }

  private maskedOrcMove(
    player: Phaser.Physics.Arcade.Sprite,
    distance: number,
    now: number,
    others: ForestEnemy[],
    world?: EnemyPackWorld,
  ): { vx: number; vy: number } {
    const circled = this.circlePlayer(player, distance);
    const behind = this.playerLookingAway(player, others, world, true);
    if (this.castUntil > 0 && now >= this.castUntil) {
      this.castUntil = 0;
      this.armStrike(now, behind ? 8 : 5, 22, behind ? 'backstab' : 'none');
      this.nextAttackAt = now + 1500;
    } else if (this.castUntil <= 0 && distance < 22 && now >= this.nextAttackAt && (behind || distance < 16)) {
      this.beginCast(now, 280);
    }
    return circled;
  }

  private muddyMove(player: Phaser.Physics.Arcade.Sprite, distance: number, now: number): { vx: number; vy: number } {
    if (distance <= 16 && now >= this.nextAttackAt) {
      this.armStrike(now, 3, 18, 'mud');
      this.nextAttackAt = now + 1200;
    }
    const angle = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, player.x, player.y);
    return { vx: Math.cos(angle) * 32, vy: Math.sin(angle) * 32 };
  }

  private iceZombieMove(player: Phaser.Physics.Arcade.Sprite, distance: number, now: number): { vx: number; vy: number } {
    if (this.castUntil > 0 && now >= this.castUntil) {
      this.castUntil = 0;
      this.armStrike(now, 6, 22, 'ice');
      this.nextAttackAt = now + 1700;
    } else if (this.castUntil <= 0 && distance < 22 && now >= this.nextAttackAt) {
      this.beginCast(now, 360);
    }
    const angle = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, player.x, player.y);
    return { vx: Math.cos(angle) * 34, vy: Math.sin(angle) * 34 };
  }

  private necromancerMove(
    player: Phaser.Physics.Arcade.Sprite,
    distance: number,
    now: number,
    others: ForestEnemy[],
  ): { vx: number; vy: number } {
    if (now >= this.nextHealAt) {
      const wounded = others
        .filter((ally) => ally !== this && ally.alive && isUndeadKind(ally.kind) && ally.hp < ally.maxHp)
        .filter((ally) => Math.hypot(ally.sprite.x - this.sprite.x, ally.sprite.y - this.sprite.y) <= 96)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (wounded) {
        this.healTarget = wounded;
        this.nextHealAt = now + 3400;
      }
    }
    if (this.castUntil > 0 && now >= this.castUntil) {
      this.castUntil = 0;
      this.armStrike(now, 4, 24, 'none');
      this.nextAttackAt = now + 2400;
    } else if (this.castUntil <= 0 && distance < 24 && now >= this.nextAttackAt) {
      this.beginCast(now, 500);
    }
    return this.shamanMove(player, distance);
  }

  private lizardMove(
    scene: Phaser.Scene,
    player: Phaser.Physics.Arcade.Sprite,
    distance: number,
    now: number,
    world?: EnemyPackWorld,
  ): { vx: number; vy: number } {
    let vx = 0;
    let vy = 0;
    if (distance < 56) {
      const angle = Phaser.Math.Angle.Between(player.x, player.y, this.sprite.x, this.sprite.y);
      vx = Math.cos(angle) * 52;
      vy = Math.sin(angle) * 52;
    } else if (distance > 96) {
      const angle = Phaser.Math.Angle.Between(this.sprite.x, this.sprite.y, player.x, player.y);
      vx = Math.cos(angle) * 36;
      vy = Math.sin(angle) * 36;
    }
    const stuck = Boolean(world?.playerInMud || world?.playerSlowed);
    if (this.castUntil > 0 && now >= this.castUntil) {
      this.castUntil = 0;
      const aim = this.pendingShot ?? { x: player.x, y: player.y };
      this.pendingShot = null;
      world?.spits.push(this.shootSpit(scene, aim.x, aim.y));
      this.nextAttackAt = now + (stuck ? 1500 : 2100);
    } else if (this.castUntil <= 0 && distance > 48 && distance < 120 && now >= this.nextAttackAt && (stuck || distance < 100)) {
      this.pendingShot = { x: player.x, y: player.y };
      this.beginCast(now, 480);
    }
    return { vx, vy };
  }

  private playerLookingAway(
    player: Phaser.Physics.Arcade.Sprite,
    others: ForestEnemy[],
    world?: EnemyPackWorld,
    requireFront = false,
  ): boolean {
    const lookX = world?.playerLookX ?? 1;
    const lookY = world?.playerLookY ?? 0;
    const toSelfX = this.sprite.x - player.x;
    const toSelfY = this.sprite.y - player.y;
    const selfLen = Math.hypot(toSelfX, toSelfY) || 1;
    const lookLen = Math.hypot(lookX, lookY) || 1;
    const facingSelf = (lookX / lookLen) * (toSelfX / selfLen) + (lookY / lookLen) * (toSelfY / selfLen);
    if (!requireFront) return facingSelf < 0.25;
    const front = others.find((ally) => ally !== this && ally.alive && holdsFront(ally.kind) && Math.hypot(ally.sprite.x - player.x, ally.sprite.y - player.y) < 48);
    if (!front) return facingSelf < -0.15;
    const toFrontX = front.sprite.x - player.x;
    const toFrontY = front.sprite.y - player.y;
    const frontLen = Math.hypot(toFrontX, toFrontY) || 1;
    const facingFront = (lookX / lookLen) * (toFrontX / frontLen) + (lookY / lookLen) * (toFrontY / frontLen);
    return facingFront > 0.35 && facingSelf < 0.2;
  }

  private armStrike(now: number, damage: number, range: number, effect: 'none' | 'mark' | 'stagger' | 'ice' | 'mud' | 'backstab'): void {
    this.strikeDamage = this.elite ? damage * 2 : damage;
    this.strikeRange = range;
    this.strikeEffect = effect;
    this.sprite.setData('strikeAt', now);
  }

  private shootBone(scene: Phaser.Scene, aimX: number, aimY: number): Phaser.Physics.Arcade.Image {
    return this.shootPackShot(scene, aimX, aimY, 'bone_shot', 160, 1400, 6, 0);
  }

  private shootSpit(scene: Phaser.Scene, aimX: number, aimY: number): Phaser.Physics.Arcade.Image {
    return this.shootPackShot(scene, aimX, aimY, 'poison_spit', 140, 1500, 4, 2);
  }

  private shootPackShot(
    scene: Phaser.Scene,
    aimX: number,
    aimY: number,
    texture: string,
    speed: number,
    life: number,
    damage: number,
    poison: number,
  ): Phaser.Physics.Arcade.Image {
    const angle = Math.atan2(aimY - this.sprite.y, aimX - this.sprite.x);
    const shot = scene.physics.add.image(this.sprite.x + Math.cos(angle) * 12, this.sprite.y - 4 + Math.sin(angle) * 12, texture);
    shot.setDepth(1000);
    shot.setRotation(angle);
    const body = shot.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    shot.setData('damage', this.elite ? damage * 2 : damage);
    shot.setData('poison', this.elite ? poison * 2 : poison);
    scene.time.delayedCall(life, () => {
      if (shot.active) shot.destroy();
    });
    return shot;
  }

  private pickWander(): void {
    const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
    const moving = Phaser.Math.FloatBetween(0, 1) > 0.35;
    this.wanderX = moving ? Math.cos(angle) * 20 : 0;
    this.wanderY = moving ? Math.sin(angle) * 20 : 0;
    this.wanderTimer = Phaser.Math.Between(700, 1600);
  }
}

export function trailHits(trail: SlimeTrail, x: number, y: number): boolean {
  return Math.hypot(trail.x - x, trail.y - y) <= 16;
}
