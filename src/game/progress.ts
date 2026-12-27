export const XP_PER_GOBLIN = 5;
export const XP_TO_SECOND_LEVEL = 25;

export interface ProgressState {
  profession?: number;
  achievements?: string[];
  stats?: Readonly<Record<string, number>>;
  unlocks?: string[];
  level: number;
  xp: number;
  skillPoints: number;
  unlocked: string[];
}

const CORE_NODE = 'core';
let serverStats: ProgressState['stats'];
let grants = new Set<string>();
export function progressionStats() { return serverStats; }
export function hasGrant(id:string) { return grants.has(id); }

let level = 1;
let xp = 0;
let skillPoints = 0;
let profession=0, achievements:string[]=[];
const unlocked = new Set<string>([CORE_NODE]);
const listeners = new Set<() => void>();

export function onProgressChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetProgress(): void {
  profession=0; achievements=[];
  serverStats=undefined;
  grants.clear();
  level = 1;
  xp = 0;
  skillPoints = 0;
  unlocked.clear();
  unlocked.add(CORE_NODE);
  emit();
}

export function penalizeDeath(): void {
  profession=0; achievements=[];
  serverStats=undefined;
  grants.clear();
  level = Math.max(1, level - 1);
  xp = 0;
  skillPoints = Math.max(0, level - 1);
  unlocked.clear();
  unlocked.add(CORE_NODE);
  emit();
}

export function getProgress(): ProgressState {
  return {
    level,
    xp,
    skillPoints,
    profession,achievements:[...achievements],
    unlocked: [...unlocked],
    stats: serverStats,
    unlocks: [...grants],
  };
}

export function xpToNext(currentLevel = level): number {
  return XP_TO_SECOND_LEVEL * currentLevel;
}

export function addXp(amount: number): { gained: number; leveled: boolean } {
  if (amount <= 0) return { gained: 0, leveled: false };
  xp += amount;
  let leveled = false;
  while (xp >= xpToNext()) {
    xp -= xpToNext();
    level += 1;
    skillPoints += 1;
    leveled = true;
  }
  emit();
  return { gained: amount, leveled };
}

export function isSkillUnlocked(id: string): boolean {
  return unlocked.has(id);
}

export function tryUnlockSkill(id: string, neighbors: string[]): boolean {
  if (unlocked.has(id) || skillPoints <= 0) return false;
  if (!neighbors.some((neighbor) => unlocked.has(neighbor))) return false;
  unlocked.add(id);
  skillPoints -= 1;
  emit();
  return true;
}

export function restoreProgress(state: ProgressState | null | undefined): void {
  if (!state) {
    resetProgress();
    return;
  }
  serverStats=state.stats;
  profession=state.profession??0;
  achievements=state.achievements??[];
  grants=new Set(state.unlocks);
  level = Math.max(1, Math.floor(state.level) || 1);
  xp = Math.max(0, Math.floor(state.xp) || 0);
  skillPoints = Math.max(0, Math.floor(state.skillPoints) || 0);
  unlocked.clear();
  unlocked.add(CORE_NODE);
  for (const id of state.unlocked ?? []) unlocked.add(id);
  emit();
}

function emit(): void {
  for (const listener of listeners) listener();
}
