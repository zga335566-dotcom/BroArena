import { authHeaders } from './tabSession';
import { RAID, type RaidState } from './raid';
import type { WeaponId } from './weapons';

export const SHARED_MAP_ID = 'common-hall';

export interface WorldPlayerState {
  sampleTime?: number;
  login: string;
  nick: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  facing: number;
  weapon: WeaponId | null;
  moving: boolean;
  alive: boolean;
  sleeping: boolean;
}

export interface WorldShot {
  login: string;
  seq: number;
  x: number;
  y: number;
  aimX: number;
  aimY: number;
  kind?: 'bow' | 'fire';
}

export interface WorldPuddle {
  login: string;
  seq: number;
  x: number;
  y: number;
  readyAt: number;
  until: number;
}

export interface WorldSwing {
  login: string;
  seq: number;
}

export interface LocalWorldState {
  map: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  facing: number;
  weapon: WeaponId | null;
  moving: boolean;
  skills?: string[];
  reset?: boolean;
  pierce?: { angle: number; suffix?: string; suffixValue?: number };
  attack?: {
    weapon?: WeaponId;
    speed?: number;
    burn?: number;
    rare?: boolean;
    damage?: number;
    reach?: number;
    arc?: number;
    cooldown?: number;
    seq: number;
    kind: 'melee' | 'bow' | 'fire' | 'puddle';
    aimX: number;
    aimY: number;
    suffix?: string;
    suffixValue?: number;
  };
  hits?: { target: string; damage: number; seq: number; suffix?: string; suffixValue?: number; burn?: number }[];
}

export interface WorldSnapshot {
  raid?: RaidState;
  t: number;
  hp: number;
  x: number;
  y: number;
  facing: number;
  wake: boolean;
  players: WorldPlayerState[];
  shots: WorldShot[];
  swings: WorldSwing[];
  puddles?: WorldPuddle[];
}

export interface WorldStatus {
  present: boolean;
  dead: boolean;
  sleeping: boolean;
  map?: string;
  x?: number;
  y?: number;
  hp?: number;
  facing?: number;
}

export async function syncWorld(state: LocalWorldState): Promise<WorldSnapshot> {
  const response = await fetch(state.map === RAID ? '/api/world/raid' : '/api/world/sync', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(state),
  });
  const payload = await response.json() as WorldSnapshot & { error?: string };
  if (!response.ok) throw new Error(payload.error || 'Не получилось связаться с залом.');
  return payload;
}

export async function fetchWorldStatus(): Promise<WorldStatus> {
  const response = await fetch('/api/world/status', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: '{}',
  });
  const payload = await response.json() as WorldStatus & { error?: string };
  if (!response.ok) throw new Error(payload.error || 'Не получилось проверить персонажа.');
  return payload;
}

export async function leaveWorld(raid = false): Promise<void> {
  try {
    await fetch(raid ? '/api/world/raid' : '/api/world/leave', {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: raid ? '{"leave":true}' : '{}',
    });
  } catch {
    // The next timeout will leave a stale player asleep.
  }
}

export async function forgetWorld(): Promise<void> {
  try {
    await fetch('/api/world/forget', {
      method: 'POST',
      credentials: 'same-origin',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: '{}',
    });
  } catch {
    // A new character still starts even if the old body could not be cleared.
  }
}
