import { courageBonus } from './buffs';
import { getActiveItem } from './inventory';
import { isSkillUnlocked, progressionStats, hasGrant } from './progress';
import { PLAYER_MAX_HP, weaponMobDamage, type WeaponId } from './weapons';

export function skillDamage(base: number): number {
  return base + (isSkillUnlocked('up1') ? 1 : 0) + courageBonus();
}

export function skillWeaponDamage(weapon: WeaponId): number {
  const item = getActiveItem();
  const base = item?.weapon === weapon && item.damage ? item.damage : weaponMobDamage(weapon);
  const stats = progressionStats();
  if (stats) {
    const extra = weapon === 'firestaff' ? Math.round(stats.magic)
      : weapon === 'sword' && hasGrant('sword_mastery') ? 1 : 0;
    return Math.round((base + Math.round(stats.damage) + extra + courageBonus()) * stats.damage_factor);
  }
  return skillDamage(base);
}

export function skillMeleeRange(base: number): number {
  if (base <= 0) return base;
  return base + (progressionStats()?.reach ?? (isSkillUnlocked('up2') ? 8 : 0));
}

export function skillCooldownMs(base: number): number {
  return Math.round(base * (progressionStats()?.cooldown ?? (isSkillUnlocked('up3') ? 0.8 : 1)));
}

export function skillIncomingDamage(amount: number): number {
  if (amount <= 0) return 0;
  let reduction = 0;
  if (isSkillUnlocked('down1')) reduction += 1;
  if (isSkillUnlocked('down2')) reduction += 1;
  return Math.max(1, amount - reduction);
}

export function skillMaxHp(): number {
  return Math.round(progressionStats()?.health ?? (PLAYER_MAX_HP + (isSkillUnlocked('down3') ? 20 : 0)));
}
