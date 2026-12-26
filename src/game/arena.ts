import type { ForestEnemyKind } from './ForestEnemy';
import { PACK_KINDS } from './enemyPack';

export const ARENA_MAP_ID = 'wave-arena';
export const TEST_ARENA_MAP_ID = 'test-arena';
export const ARENA_WAVE_COUNT = 5;
export const ARENA_WAVE_MS = 60_000;
export const ARENA_FIRST_WAVE = 4;
export const ARENA_KINDS: ForestEnemyKind[] = ['slime', 'goblin', 'orc_warrior', 'orc_shaman'];
export const ARENA_LATE_KINDS: ForestEnemyKind[] = [...ARENA_KINDS, ...PACK_KINDS];

export function isArenaMap(id: string): boolean {
  return id === ARENA_MAP_ID;
}

export function isTestArenaMap(id: string): boolean {
  return id === TEST_ARENA_MAP_ID;
}

export function isFightArenaMap(id: string): boolean {
  return isArenaMap(id) || isTestArenaMap(id);
}

export function arenaWaveSize(wave: number): number {
  return ARENA_FIRST_WAVE + Math.max(0, wave - 1);
}

export function pickArenaWave(wave: number): ForestEnemyKind[] {
  if (wave <= 1) return [...ARENA_KINDS];
  const pool = wave <= 1 ? ARENA_KINDS : ARENA_LATE_KINDS;
  return Array.from({ length: arenaWaveSize(wave) }, () => pool[Math.floor(Math.random() * pool.length)]);
}

export function arenaSpawnPoints(count: number): Array<{ x: number; y: number }> {
  const spots = [
    { x: 5, y: 5 },
    { x: 34, y: 5 },
    { x: 5, y: 34 },
    { x: 34, y: 34 },
    { x: 20, y: 5 },
    { x: 20, y: 34 },
    { x: 5, y: 20 },
    { x: 34, y: 20 },
    { x: 10, y: 8 },
    { x: 29, y: 8 },
    { x: 10, y: 31 },
    { x: 29, y: 31 },
  ];
  return Array.from({ length: count }, (_, index) => spots[index % spots.length]);
}
