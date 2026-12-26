import { authHeaders } from './tabSession';
import type { ForestEnemyKind } from './ForestEnemy';

export interface SavedForestMob {
  id: string;
  spawnId: string;
  slot: number;
  kind: ForestEnemyKind;
  x: number;
  y: number;
  hp: number;
}

export interface SavedForestSpawn {
  id: string;
  readyInMs: number;
}

export interface ForestMobState {
  shared?: boolean;
  mobs: SavedForestMob[];
  spawns: SavedForestSpawn[];
  gone?: string[];
}

export async function fetchForestMobs(): Promise<ForestMobState | null> {
  const response = await fetch('/api/forest/mobs', {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: authHeaders(),
  });
  if (response.status === 404) return null;
  const payload = await response.json() as ForestMobState & { error?: string };
  if (!response.ok) throw new Error(payload.error || 'Не получилось загрузить мобов.');
  return {
    shared: payload.shared === true,
    mobs: Array.isArray(payload.mobs) ? payload.mobs : [],
    spawns: Array.isArray(payload.spawns) ? payload.spawns : [],
    gone: Array.isArray(payload.gone) ? payload.gone : [],
  };
}

export async function saveForestMobs(state: ForestMobState, keepalive = false): Promise<void> {
  if (state.mobs.length === 0 && state.spawns.length === 0 && !(state.gone && state.gone.length > 0)) return;
  await fetch('/api/forest/mobs', {
    method: 'PUT',
    credentials: 'same-origin',
    keepalive,
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(state),
  });
}
