import Phaser from 'phaser';
import { bootsEquipped, bootsSpeedBonus, getActiveItem } from './inventory';
import { skillCooldownMs, skillDamage, skillIncomingDamage, skillMaxHp } from './skillBonuses';
import { applySuffix, bleedBonus, createStatusState, tickStatuses, type StatusState } from './statuses';
import type { WeaponSuffix } from './craft';
import { FIREBALL_LIFETIME_MS, PLAYER_MAX_HP, WEAPONS, type WeaponId } from './weapons';

const SPEED = 78;
const HASTE_MS = 5000;
const HASTE_COOLDOWN_MS = 15000;
const HASTE_BONUS = 0.1;
export const CHARACTER_CENTER_Y = 4;

export class Player {
  readonly sprite: Phaser.Physics.Arcade.Sprite;
  readonly weaponSprite: Phaser.GameObjects.Image;
  facing = 1;
  lastDirX = 1;
  lastDirY = 0;
  weapon: WeaponId = 'sword';
  armed = true;
  hp = PLAYER_MAX_HP;
  maxHp = PLAYER_MAX_HP;
  readonly statuses: StatusState = createStatusState();
  private swinging = false;
  private attackTween?: Phaser.Tweens.Tween;
  private readonly readyAt: Partial<Record<WeaponId, number>> = {};
  private rootedUntil = 0;
  private hurtUntil = 0;
  private bowCooldownScale = 1;
  private hasteUntil = 0;
  private hasteReadyAt = 0;
  private slowUntil = 0;
  private slowFactor = 1;
  private iceSlowUntil = 0;
  private mudSlow = false;
  markedUntil = 0;
  private readonly cooldownRing: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.sprite = scene.physics.add.sprite(x, y, 'knight_m_idle_anim_f0');
    this.sprite.setCollideWorldBounds(true);
    this.sprite.setSize(10, 10);
    this.sprite.setOffset(3, 16);
    this.sprite.setDepth(20);
    this.sprite.play('knight-idle');

    this.weaponSprite = scene.add.image(x, y, WEAPONS.sword.texture);
    this.weaponSprite.setDepth(21);
    this.cooldownRing = scene.add.graphics();
    this.equip('sword');
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.syncWeapon, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.syncWeapon, this);
    });
  }

  get alive(): boolean {
    return this.hp > 0;
  }

  equip(id: WeaponId): void {
    this.weapon = id;
    this.armed = true;
    const def = WEAPONS[id];
    this.weaponSprite.setTexture(def.texture);
    this.weaponSprite.setOrigin(def.originX, def.originY);
    this.weaponSprite.setScale(def.scale);
    this.weaponSprite.setVisible(this.alive);
    this.syncWeapon();
  }

  unequip(): void {
    this.armed = false;
    this.weaponSprite.setVisible(false);
  }

  setBowCooldownScale(scale: number): void {
    this.bowCooldownScale = scale;
  }

  cooldownMs(weapon: WeaponId = this.weapon): number {
    const base = WEAPONS[weapon].cooldownMs;
    const scaled = weapon === 'bow' ? base * this.bowCooldownScale : base;
    return skillCooldownMs(scaled);
  }

  applySkillStats(): void {
    const nextMax = skillMaxHp();
    const gained = nextMax - this.maxHp;
    this.maxHp = nextMax;
    if (!this.alive) return;
    if (gained > 0) this.hp = Math.min(this.maxHp, this.hp + gained);
    else this.hp = Math.min(this.hp, this.maxHp);
  }

  cooldownLeft(now: number): number {
    if (!this.armed) return 0;
    return Math.max(0, (this.readyAt[this.weapon] ?? 0) - now);
  }

  tryHaste(now: number): boolean {
    if (!this.alive || !bootsEquipped() || now < this.hasteReadyAt) return false;
    this.hasteUntil = now + HASTE_MS;
    this.hasteReadyAt = now + HASTE_COOLDOWN_MS;
    return true;
  }

  hasteLeft(now: number): number {
    return Math.max(0, this.hasteUntil - now);
  }

  hasteCooldownLeft(now: number): number {
    return Math.max(0, this.hasteReadyAt - now);
  }

  moveSpeed(now: number): number {
    const boots = 1 + bootsSpeedBonus();
    const haste = now < this.hasteUntil ? 1 + HASTE_BONUS : 1;
    const ice = now < this.iceSlowUntil;
    const slow = ice && this.mudSlow ? 0.4 : ice ? 0.6 : this.mudSlow ? 0.55 : now < this.slowUntil ? this.slowFactor : 1;
    return SPEED * boots * haste * slow;
  }

  applyIceSlow(now: number, durationMs = 1600): void {
    this.iceSlowUntil = Math.max(this.iceSlowUntil, now + durationMs);
  }

  setMudSlow(active: boolean): void {
    this.mudSlow = active;
  }

  isSlowed(now: number): boolean {
    return this.mudSlow || now < this.iceSlowUntil || now < this.slowUntil;
  }

  mark(now: number, durationMs = 4000): void {
    this.markedUntil = Math.max(this.markedUntil, now + durationMs);
  }

  consumeMark(now: number): boolean {
    if (now >= this.markedUntil) return false;
    this.markedUntil = 0;
    return true;
  }

  root(now: number, durationMs: number): void {
    this.rootedUntil = Math.max(this.rootedUntil, now + durationMs);
    this.sprite.setVelocity(0, 0);
  }

  clearRoot(): void {
    this.rootedUntil = 0;
  }

  isRooted(now: number): boolean {
    return now < this.rootedUntil;
  }

  update(moveX: number, moveY: number, now: number, cursorX: number, cursorY: number): void {
    if (!this.alive) {
      this.sprite.setVelocity(0, 0);
      this.syncWeapon();
      this.drawCooldownRing(now, cursorX, cursorY);
      return;
    }

    const speed = this.moveSpeed(now);
    if (this.isRooted(now)) this.sprite.setVelocity(0, 0);
    else this.sprite.setVelocity(moveX * speed, moveY * speed);

    if (moveX !== 0) {
      this.facing = moveX < 0 ? -1 : 1;
    }
    if (moveX !== 0 || moveY !== 0) {
      const length = Math.hypot(moveX, moveY);
      this.lastDirX = moveX / length;
      this.lastDirY = moveY / length;
    }
    this.sprite.setFlipX(this.facing < 0);

    if (now < this.hurtUntil) {
      this.sprite.setTint(0xff6b6b);
    } else {
      this.sprite.clearTint();
    }

    if (moveX !== 0 || moveY !== 0) {
      this.sprite.play('knight-run', true);
    } else {
      this.sprite.play('knight-idle', true);
    }

    this.syncWeapon();
    this.drawCooldownRing(now, cursorX, cursorY);
  }

  canAttack(now: number): boolean {
    return this.alive && this.armed && now >= (this.readyAt[this.weapon] ?? 0);
  }

  startCooldown(now: number): void {
    this.readyAt[this.weapon] = now + this.cooldownMs();
  }

  attack(scene: Phaser.Scene, aimX: number, aimY: number): { fired: boolean; arrow: Phaser.Physics.Arcade.Image | null } {
    if (!this.canAttack(scene.time.now)) return { fired: false, arrow: null };
    const def = WEAPONS[this.weapon];
    if (this.weapon === 'firestaff' || this.weapon === 'poisonstaff' || def.style === 'cast' || def.style === 'puddle') {
      return { fired: false, arrow: null };
    }

    this.startCooldown(scene.time.now);

    if (this.weapon === 'bow') {
      return { fired: true, arrow: this.shoot(scene, aimX, aimY) };
    }
    if (def.style === 'ranged') {
      return { fired: true, arrow: this.shootProjectile(scene, aimX, aimY, def) };
    }

    this.swing(scene);
    return { fired: true, arrow: null };
  }

  shootProjectile(scene: Phaser.Scene, aimX: number, aimY: number, def = WEAPONS[this.weapon]): Phaser.Physics.Arcade.Image {
    const originY = this.sprite.y + CHARACTER_CENTER_Y;
    const shot = scene.physics.add.image(this.sprite.x, originY, def.projTexture ?? 'weapon_arrow');
    shot.setOrigin(0.5, 0.5);
    shot.setScale(def.projTexture === 'bone_shot' ? 0.7 : 0.9);
    shot.setDepth(1000);
    const angle = Math.atan2(aimY - originY, aimX - this.sprite.x);
    shot.setRotation(angle);
    shot.setData('angle', angle);
    shot.setData('owner', 'player');
    shot.setData('weapon', this.weapon);
    shot.setData('pierce', def.pierce ?? 0);
    shot.setData('hitTargets', new Set());
    shot.setData('sourceItem', getActiveItem());
    const life = def.projLife ?? 900;
    scene.time.delayedCall(life, () => {
      if (shot.active) shot.destroy();
    });
    return shot;
  }

  shootFireball(scene: Phaser.Scene, aimX: number, aimY: number): Phaser.Physics.Arcade.Image {
    const originY = this.sprite.y + CHARACTER_CENTER_Y;
    const ball = scene.physics.add.image(this.sprite.x, originY, 'fireball');
    ball.setOrigin(0.5, 0.5);
    ball.setScale(0.7);
    ball.setDepth(1000);
    const angle = Math.atan2(aimY - originY, aimX - this.sprite.x);
    ball.setRotation(angle);
    ball.setData('angle', angle);
    ball.setData('owner', 'player');
    scene.time.delayedCall(FIREBALL_LIFETIME_MS, () => {
      if (ball.active) ball.destroy();
    });
    return ball;
  }

  heal(amount: number): void {
    if (!this.alive || amount <= 0) return;
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  takeDamage(amount: number, now: number): void {
    if (!this.alive) return;
    this.applyAuthoritativeHp(this.hp - skillIncomingDamage(amount + bleedBonus(this.statuses)), now);
  }

  applySuffix(suffix: WeaponSuffix, value: number, now: number): void {
    if (!this.alive) return;
    applySuffix(this.statuses, suffix, value, now);
  }

  tickDots(now: number): void {
    if (!this.alive) return;
    const bleed = bleedBonus(this.statuses);
    const damage = tickStatuses(this.statuses, now);
    if (damage <= 0) return;
    this.applyAuthoritativeHp(this.hp - (damage + bleed), now);
  }

  applyAuthoritativeHp(hp: number, now: number): void {
    if (!this.alive) return;
    const next = Math.max(0, hp);
    if (next >= this.hp) {
      this.hp = next;
      return;
    }
    this.hp = next;
    this.hurtUntil = now + 180;
    this.sprite.setTexture('knight_m_hit_anim_f0');
    if (this.hp <= 0) {
      this.sprite.setVelocity(0, 0);
      this.sprite.setTint(0x666666);
      this.weaponSprite.setVisible(false);
    }
  }

  private swing(scene: Phaser.Scene): void {
    this.swinging = true;
    const start = this.facing > 0 ? -50 : 50;
    const end = this.facing > 0 ? 70 : -70;
    this.weaponSprite.setAngle(start);
    this.attackTween?.stop();
    this.attackTween = scene.tweens.add({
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

  private shoot(scene: Phaser.Scene, aimX: number, aimY: number): Phaser.Physics.Arcade.Image {
    const originY = this.sprite.y + CHARACTER_CENTER_Y;
    const arrow = scene.physics.add.image(this.sprite.x, originY, 'weapon_arrow');
    arrow.setOrigin(0.5, 0.5);
    arrow.setScale(0.48);
    arrow.setDepth(1000);
    const angle = Math.atan2(aimY - originY, aimX - this.sprite.x);
    arrow.setRotation(angle + Math.PI / 2);
    arrow.setData('damage', skillDamage(WEAPONS.bow.damage));
    arrow.setData('angle', angle);
    scene.time.delayedCall(900, () => {
      if (arrow.active) arrow.destroy();
    });
    return arrow;
  }

  syncWeapon(): void {
    if (!this.armed) {
      this.sprite.setDepth(this.sprite.y);
      return;
    }
    const style = WEAPONS[this.weapon].style;
    if (this.swinging && this.weapon !== 'bow' && this.weapon !== 'firestaff' && this.weapon !== 'poisonstaff' && style !== 'ranged' && style !== 'cast' && style !== 'puddle') return;
    const def = WEAPONS[this.weapon];
    this.weaponSprite.setPosition(
      this.sprite.x + def.holdX * this.facing,
      this.sprite.y + def.holdY,
    );
    this.weaponSprite.setFlipX(this.facing < 0);
    this.weaponSprite.setAngle(def.restAngle * this.facing);
    this.weaponSprite.setDepth(this.sprite.y + 1);
    this.sprite.setDepth(this.sprite.y);
  }

  private drawCooldownRing(now: number, cursorX: number, cursorY: number): void {
    this.cooldownRing.clear();
    if (!this.alive) return;

    const left = this.cooldownLeft(now);
    if (left <= 0) return;

    const remaining = left / this.cooldownMs();
    const start = -Math.PI / 2;
    const end = start + Math.PI * 2 * remaining;
    this.cooldownRing.setDepth(2000);
    this.cooldownRing.lineStyle(1.5, 0x3d8bff, 0.95);
    this.cooldownRing.beginPath();
    this.cooldownRing.arc(cursorX, cursorY, 4, start, end, false);
    this.cooldownRing.strokePath();
  }
}
