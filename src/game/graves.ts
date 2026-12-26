import { authHeaders } from './tabSession';
import type { InventoryState, SavedItem } from './inventory';

export interface GraveState {
  id: string;
  map: string;
  x: number;
  y: number;
  nick: string;
  expiresAt: number;
  inventory: InventoryState;
}

export async function fetchGraves(map: string): Promise<GraveState[]> {
  const response = await fetch(`/api/graves?map=${encodeURIComponent(map)}`, {
    credentials: 'same-origin',
    headers: authHeaders(),
  });
  const payload = await response.json() as { graves?: GraveState[]; error?: string };
  if (!response.ok) throw new Error(payload.error || 'Не получилось загрузить могилы.');
  return payload.graves ?? [];
}

export async function createGrave(grave: { map: string; x: number; y: number; inventory: InventoryState }): Promise<GraveState> {
  const response = await fetch('/api/graves', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(grave),
  });
  const payload = await response.json() as GraveState & { error?: string };
  if (!response.ok) throw new Error(payload.error || 'Не получилось оставить могилу.');
  return payload;
}

export async function takeGraveItem(id: string, uid: string): Promise<SavedItem> {
  const response = await fetch('/api/graves/take', {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id, uid }),
  });
  const payload = await response.json() as { item?: SavedItem; error?: string };
  if (!response.ok || !payload.item) throw new Error(payload.error || 'Не получилось забрать предмет.');
  return payload.item;
}
