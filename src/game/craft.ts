import type { InvItem, InventoryState, SavedItem } from './inventory';
import { NEW_WEAPONS, type NewWeaponId } from './newWeapons';

export type ItemQuality = 'common' | 'rare' | 'epic' | 'legendary';
export type WeaponSuffix = 'burn' | 'poison' | 'bleed' | 'shock';

export const QUALITY_LABEL: Record<ItemQuality, string> = {
  common: 'Обычное',
  rare: 'Редкое',
  epic: 'Эпическое',
  legendary: 'Легендарное',
};

export const SUFFIX_LABEL: Record<WeaponSuffix, string> = {
  burn: 'Горение',
  poison: 'Яд',
  bleed: 'Кровотечение',
  shock: 'Электричество',
};

const SUFFIXES: WeaponSuffix[] = ['burn', 'poison', 'bleed', 'shock'];
const STANDARD_WEAPONS = new Set(['sword', 'axe', 'bow', 'pickaxe']);

export function rollCraftedLongsword(crafter: string): Pick<InvItem, 'quality' | 'damage' | 'suffix' | 'suffixValue' | 'crafter' | 'crafted'> {
  const rare = Math.random() < 0.5;
  const quality: ItemQuality = rare ? 'rare' : 'common';
  const damage = rare ? randomInt(6, 16) : randomInt(3, 8);
  const suffixValue = rare ? randomInt(2, 6) : randomInt(1, 3);
  return {
    quality,
    damage,
    suffix: SUFFIXES[randomInt(0, SUFFIXES.length - 1)],
    suffixValue,
    crafter,
    crafted: true,
  };
}

export function rollCraftedFireStaff(crafter: string): Pick<InvItem, 'quality' | 'damage' | 'suffix' | 'suffixValue' | 'crafter' | 'crafted'> {
  const rare = Math.random() < 0.5;
  const quality: ItemQuality = rare ? 'rare' : 'common';
  const suffixes: WeaponSuffix[] = ['burn', 'shock'];
  return {
    quality,
    damage: randomInt(2, 6),
    suffix: suffixes[randomInt(0, suffixes.length - 1)],
    suffixValue: rare ? randomInt(4, 10) : randomInt(2, 5),
    crafter,
    crafted: true,
  };
}

export function rollCraftedPoisonStaff(crafter: string): Pick<InvItem, 'quality' | 'damage' | 'suffix' | 'suffixValue' | 'crafter' | 'crafted'> {
  const rare = Math.random() < 0.5;
  const quality: ItemQuality = rare ? 'rare' : 'common';
  const suffixes: WeaponSuffix[] = ['poison', 'shock'];
  return {
    quality,
    damage: 5,
    suffix: suffixes[randomInt(0, suffixes.length - 1)],
    suffixValue: rare ? randomInt(2, 4) : randomInt(1, 2),
    crafter,
    crafted: true,
  };
}

export function rollCraftedNewWeapon(weapon: NewWeaponId, crafter: string): Pick<InvItem, 'quality' | 'damage' | 'suffix' | 'suffixValue' | 'crafter' | 'crafted'> {
  const spec = NEW_WEAPONS[weapon];
  const rare = Math.random() < 0.5;
  const quality: ItemQuality = rare ? 'rare' : 'common';
  const min = rare ? Math.round(spec.damageMin * 1.5) : spec.damageMin;
  const max = rare ? Math.round(spec.damageMax * 1.5) : spec.damageMax;
  const suffixValue = rare ? randomInt(2, 6) : randomInt(1, 3);
  return {
    quality,
    damage: randomInt(Math.max(1, min), Math.max(min, max)),
    suffix: spec.suffixes[randomInt(0, spec.suffixes.length - 1)],
    suffixValue,
    crafter,
    crafted: true,
  };
}

export function isStandardGear(item: Pick<InvItem, 'kind' | 'weapon'>): boolean {
  if (item.kind === 'armor' || item.kind === 'ring') return true;
  return item.kind === 'weapon' && Boolean(item.weapon && STANDARD_WEAPONS.has(item.weapon));
}

export function isGatheredLoot(item: Pick<InvItem, 'kind'>): boolean {
  return item.kind === 'wood' || item.kind === 'ore' || item.kind === 'clump' || item.kind === 'ear' || item.kind === 'potion' || item.kind === 'trophy';
}

export function markTrash<T extends InvItem>(item: T): T {
  return { ...item, trash: true, name: 'Мусор' };
}

export function deathLootItem(item: InvItem): InvItem {
  if (item.trash || isStandardGear(item)) return markTrash(item);
  if (isGatheredLoot(item) && Math.random() < 0.2) return markTrash(item);
  return { ...item };
}

export function buildDeathInventory(state: InventoryState, items: InvItem[]): InventoryState {
  const byUid = new Map(items.map((item) => [item.uid, item]));
  const convert = (saved: SavedItem | null): SavedItem | null => {
    if (!saved) return null;
    const item = byUid.get(saved.uid);
    if (!item) return saved;
    return {
      ...saved,
      trash: item.trash || undefined,
    };
  };
  return {
    ...state,
    weapon1: convert(state.weapon1),
    weapon2: convert(state.weapon2),
    armor: convert(state.armor),
    boots: convert(state.boots),
    rings: state.rings.map((item) => convert(item)),
    grid: state.grid.map((placed) => ({ ...placed, item: convert(placed.item)! })),
  };
}

function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}
