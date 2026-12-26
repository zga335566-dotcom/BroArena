export const COURAGE_MS = 4 * 60 * 1000;
export const COURAGE_DAMAGE = 5;

export interface BuffState {
  courageUntil: number;
}

const listeners = new Set<() => void>();
let courageUntil = 0;

export function onBuffsChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetBuffs(): void {
  restoreBuffs(null);
}

export function getBuffs(): BuffState {
  return { courageUntil };
}

export function restoreBuffs(state: BuffState | null | undefined): void {
  const until = Number(state?.courageUntil) || 0;
  courageUntil = until > Date.now() ? Math.min(until, Date.now() + COURAGE_MS) : 0;
  emit();
}

export function startCourage(now = Date.now()): void {
  courageUntil = now + COURAGE_MS;
  emit();
}

export function courageActive(now = Date.now()): boolean {
  return courageUntil > now;
}

export function courageBonus(now = Date.now()): number {
  return courageActive(now) ? COURAGE_DAMAGE : 0;
}

export function courageRemainingMs(now = Date.now()): number {
  return Math.max(0, courageUntil - now);
}

function emit(): void {
  for (const listener of listeners) listener();
}
