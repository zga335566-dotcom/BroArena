import type { WeaponSuffix } from './craft';

export interface StatusState {
  burn: number;
  poison: number;
  bleed: number;
  shock: number;
  resistance: number;
  nextBurnAt: number;
  nextSecondAt: number;
}

export function createStatusState(): StatusState {
  return {
    burn: 0,
    poison: 0,
    bleed: 0,
    shock: 0,
    resistance: 1,
    nextBurnAt: 0,
    nextSecondAt: 0,
  };
}

export function applySuffix(state: StatusState, suffix: WeaponSuffix, value: number, now: number): void {
  if (value <= 0) return;
  if (suffix === 'burn') state.burn += value;
  if (suffix === 'poison') state.poison += value;
  if (suffix === 'bleed') state.bleed += value;
  if (suffix === 'shock') state.shock += value;
  if (state.nextBurnAt <= 0) state.nextBurnAt = now + 500;
  if (state.nextSecondAt <= 0) state.nextSecondAt = now + 1000;
}

export function bleedBonus(state: StatusState): number {
  return Math.max(0, state.bleed);
}

export function tickStatuses(state: StatusState, now: number): number {
  let damage = 0;
  const shockBonus = state.shock > 0 ? Math.floor(state.shock * 0.25) : 0;
  while (state.burn > 0 && state.nextBurnAt > 0 && now >= state.nextBurnAt) {
    damage += state.burn + shockBonus;
    state.nextBurnAt += 500;
  }
  while (state.nextSecondAt > 0 && now >= state.nextSecondAt) {
    if (state.poison > 0) damage += state.poison + shockBonus;
    if (state.shock > 0) damage += Math.floor(state.shock * 0.5);
    state.burn = Math.max(0, state.burn - 3);
    state.poison = Math.max(0, state.poison - state.resistance);
    state.bleed = Math.max(0, state.bleed - state.resistance);
    state.shock = Math.max(0, state.shock - state.resistance);
    state.nextSecondAt += 1000;
  }
  if (state.burn <= 0 && state.poison <= 0 && state.bleed <= 0 && state.shock <= 0) {
    state.nextBurnAt = 0;
    state.nextSecondAt = 0;
  }
  return damage;
}
