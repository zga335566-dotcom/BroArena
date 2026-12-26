import { TILE } from './props';
import { VILLAGE_SAFE } from './village';

export type ForestZoneId = 'village' | 'boss' | 'mine' | 'enchanted' | 'haven' | 'southeast' | 'southwest' | 'forest';

export interface ForestZone {
  id: ForestZoneId;
  name: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const FOREST_ZONES: ForestZone[] = [
  { id: 'village', name: 'Деревня', minX: VILLAGE_SAFE.minX, minY: VILLAGE_SAFE.minY, maxX: VILLAGE_SAFE.maxX, maxY: VILLAGE_SAFE.maxY },
  { id: 'haven', name: 'Тихая поляна', minX: 280, minY: 168, maxX: 360, maxY: 232 },
  { id: 'mine', name: 'Рудник', minX: 171, minY: 1, maxX: 469, maxY: 125 },
  { id: 'boss', name: 'Логово босса', minX: 475, minY: 131, maxX: 638, maxY: 317 },
  { id: 'enchanted', name: 'Зачарованный лес', minX: 171, minY: 323, maxX: 469, maxY: 398 },
  { id: 'southeast', name: 'Юго-восточная опушка', minX: 475, minY: 323, maxX: 638, maxY: 398 },
  { id: 'southwest', name: 'Юго-западная опушка', minX: 1, minY: 323, maxX: 165, maxY: 398 },
];

export const MINE_ZONE = FOREST_ZONES.find((zone) => zone.id === 'mine')!;
export const MINE_BLEND = 10;

export function zoneAtTile(tileX: number, tileY: number): ForestZone {
  for (const zone of FOREST_ZONES) {
    if (tileX >= zone.minX && tileX <= zone.maxX && tileY >= zone.minY && tileY <= zone.maxY) return zone;
  }
  return { id: 'forest', name: 'Густой лес', minX: 0, minY: 0, maxX: 639, maxY: 399 };
}

export function zoneAtWorld(x: number, y: number): ForestZone {
  return zoneAtTile(Math.floor(x / TILE), Math.floor(y / TILE));
}

export function zoneBlocksSpawns(id: ForestZoneId): boolean {
  return id === 'village' || id === 'haven' || id === 'boss';
}

export function zoneIsSafe(id: ForestZoneId): boolean {
  return id === 'village' || id === 'haven';
}

export function mineStrength(tileX: number, tileY: number): number {
  const dx = tileX < MINE_ZONE.minX ? MINE_ZONE.minX - tileX : tileX > MINE_ZONE.maxX ? tileX - MINE_ZONE.maxX : 0;
  const dy = tileY < MINE_ZONE.minY ? MINE_ZONE.minY - tileY : tileY > MINE_ZONE.maxY ? tileY - MINE_ZONE.maxY : 0;
  const dist = Math.max(dx, dy);
  if (dist <= 0) return 1;
  if (dist >= MINE_BLEND) return 0;
  return 1 - dist / MINE_BLEND;
}

export function inVillageTile(tileX: number, tileY: number): boolean {
  return tileX >= VILLAGE_SAFE.minX && tileX <= VILLAGE_SAFE.maxX && tileY >= VILLAGE_SAFE.minY && tileY <= VILLAGE_SAFE.maxY;
}
