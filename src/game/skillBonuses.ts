import { courageBonus } from './buffs';
import { getActiveItem } from './inventory';
import { isSkillUnlocked } from './progress';
import { PLAYER_MAX_HP, weaponMobDamage, type WeaponId } from './weapons';

export function skillDamage(base: number): number {
  return base + (isSkillUnlocked('up1') ? 1 : 0) + courageBonus();
}

export function skillWeaponDamage(weapon: WeaponId): number {
  const item = getActiveItem();
  const base = item?.weapon === weapon && item.damage ? item.damage : weaponMobDamage(weapon);
  return skillDamage(base);
}

export function skillMeleeRange(base: number): number {
  if (base <= 0) return base;
  return base + (isSkillUnlocked('up2') ? 8 : 0);
}

export function skillCooldownMs(base: number): number {
  return isSkillUnlocked('up3') ? Math.round(base * 0.8) : base;
}

export function skillIncomingDamage(amount: number): number {
  if (amount <= 0) return 0;
  let reduction = 0;
  if (isSkillUnlocked('down1')) reduction += 1;
  if (isSkillUnlocked('down2')) reduction += 1;
  return Math.max(1, amount - reduction);
}

export function skillMaxHp(): number {
  return PLAYER_MAX_HP + (isSkillUnlocked('down3') ? 20 : 0);
}
