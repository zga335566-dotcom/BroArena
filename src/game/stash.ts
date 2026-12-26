import { authHeaders } from './tabSession';
import type { SavedItem } from './inventory';

export const STASH_COLS = 12;
export const STASH_ROWS = 10;

export interface StashState {
  nextUid: number;
  grid: Array<{ col: number; row: number; item: SavedItem }>;
}

let stash: StashState = emptyStash();
const listeners = new Set<() => void>();

export function emptyStash(): StashState {
  return { nextUid: 1, grid: [] };
}

export function getStash(): StashState {
  return stash;
}

export function onStashChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function restoreStash(state: StashState | null | undefined): void {
  stash = state ? { nextUid: Math.max(1, state.nextUid || 1), grid: [...(state.grid ?? [])] } : emptyStash();
  emit();
}

export async function fetchStash(): Promise<StashState> {
  const response = await fetch('/api/stash', {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: authHeaders(),
  });
  const payload = await response.json() as StashState & { error?: string };
  if (!response.ok) throw new Error(payload.error || 'Не получилось открыть хранилище.');
  restoreStash(payload);
  return stash;
}

export async function saveStash(): Promise<void> {
  if((await import('./goLink')).goServer){await (await import('./character')).goChange('layout');return}
  const response = await fetch('/api/stash', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(stash),
  });
  const payload = await response.json() as StashState & { error?: string };
  if (!response.ok) throw new Error(payload.error || 'Не получилось сохранить хранилище.');
  restoreStash(payload);
}

export function canFitStash(item: SavedItem): boolean {
  if ((item.kind === 'wood' || item.kind === 'ore') && stash.grid.some((placed) => placed.item.kind === item.kind && (placed.item.count ?? 1) < 99)) {
    return true;
  }
  return Boolean(findSpot(item));
}

export function addToStash(item: SavedItem): boolean {
  if (item.kind === 'wood' || item.kind === 'ore') {
    const stacked = stash.grid.find((placed) => placed.item.kind === item.kind && (placed.item.count ?? 1) < 99);
    if (stacked) {
      const room = 99 - (stacked.item.count ?? 1);
      const add = Math.min(room, item.count ?? 1);
      stacked.item.count = (stacked.item.count ?? 1) + add;
      const left = (item.count ?? 1) - add;
      if (left <= 0) {
        emit();
        return true;
      }
      item = { ...item, count: left, uid: `${item.uid}-s` };
    }
  }
  const spot = findSpot(item);
  if (!spot) return false;
  stash.grid.push({ col: spot.col, row: spot.row, item: { ...item } });
  emit();
  return true;
}

export function takeFromStash(uid: string): SavedItem | null {
  const index = stash.grid.findIndex((placed) => placed.item.uid === uid);
  if (index < 0) return null;
  const [placed] = stash.grid.splice(index, 1);
  emit();
  return placed.item;
}

export function stashItemCells(item: SavedItem): Array<[number, number]> {
  if (item.kind === 'ring' || item.kind === 'clump' || item.kind === 'ear' || item.kind === 'potion' || item.kind === 'wood' || item.kind === 'ore' || item.kind === 'trophy') return [[0, 0]];
  if (item.kind === 'boots') return [[0, 0], [1, 0], [0, 1], [1, 1]];
  if (item.kind === 'armor') return [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]];
  if (item.weapon === 'axe') return [[0, 0], [1, 0], [0, 1], [0, 2]];
  if (item.weapon === 'bow') return [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]];
  if (item.weapon === 'pickaxe') return [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2], [1, 3]];
  if (item.weapon === 'longsword' || item.weapon === 'firestaff' || item.weapon === 'poisonstaff') return [[0, 0], [0, 1], [0, 2], [0, 3]];
  if (item.weapon === 'bonedagger' || item.weapon === 'impclaw' || item.weapon === 'sling' || item.weapon === 'throwingknife' || item.weapon === 'icestaff' || item.weapon === 'wogolstaff' || item.weapon === 'ashstaff' || item.weapon === 'mudstaff' || item.weapon === 'bonestaff') return [[0, 0], [0, 1]];
  if (item.weapon === 'summonhorn') return [[0, 0], [1, 0], [0, 1], [1, 1]];
  return [[0, 0], [0, 1], [0, 2]];
}

function findSpot(item: SavedItem): { col: number; row: number } | null {
  const cells = stashItemCells(item);
  const height = Math.max(...cells.map((cell) => cell[1])) + 1;
  const width = Math.max(...cells.map((cell) => cell[0])) + 1;
  for (let row = 0; row <= STASH_ROWS - height; row += 1) {
    for (let col = 0; col <= STASH_COLS - width; col += 1) {
      if (fits(item, col, row)) return { col, row };
    }
  }
  return null;
}

function fits(item: SavedItem, col: number, row: number): boolean {
  const occupied = occupiedCells();
  return stashItemCells(item).every(([cellX, cellY]) => {
    const x = col + cellX;
    const y = row + cellY;
    return x >= 0 && y >= 0 && x < STASH_COLS && y < STASH_ROWS && !occupied.has(`${x},${y}`);
  });
}

function occupiedCells(): Set<string> {
  const occupied = new Set<string>();
  for (const placed of stash.grid) {
    for (const [cellX, cellY] of stashItemCells(placed.item)) {
      occupied.add(`${placed.col + cellX},${placed.row + cellY}`);
    }
  }
  return occupied;
}

function emit(): void {
  for (const listener of listeners) listener();
}
