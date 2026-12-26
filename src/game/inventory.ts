import { WEAPONS, type WeaponId } from './weapons';
import { NEW_WEAPON_SHAPES } from './newWeapons';
import { TROPHIES, TROPHY_IDS, type TrophyId } from './enemyPack';

export const GRID_COLS = 12;
export const GRID_ROWS = 5;

export type EquipSlot =
  | 'weapon1'
  | 'weapon2'
  | 'helmet'
  | 'armor'
  | 'boots'
  | 'belt'
  | 'amulet'
  | `ring${number}`;

export interface ItemCell {
  x: number;
  y: number;
}

export type ItemKind = 'weapon' | 'ring' | 'armor' | 'boots' | 'clump' | 'ear' | 'potion' | 'wood' | 'ore' | 'trophy';
export type ItemQuality = 'common' | 'rare' | 'epic' | 'legendary';
export type WeaponSuffix = 'burn' | 'poison' | 'bleed' | 'shock';

export interface InvItem {
  uid: string;
  kind: ItemKind;
  weapon: WeaponId | null;
  name: string;
  texture: string;
  unique: boolean;
  cells: ItemCell[];
  width: number;
  height: number;
  count: number;
  quality?: ItemQuality;
  damage?: number;
  suffix?: WeaponSuffix;
  suffixValue?: number;
  crafter?: string;
  crafted?: boolean;
  trash?: boolean;
  trophy?: TrophyId;
}

export interface PlacedItem {
  item: InvItem;
  col: number;
  row: number;
}

const SHAPES: Record<WeaponId, ItemCell[]> = {
  sword: [
    { x: 0, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: 2 },
  ],
  longsword: [
    { x: 0, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: 2 },
    { x: 0, y: 3 },
  ],
  axe: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: 2 },
  ],
  bow: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
    { x: 0, y: 2 },
    { x: 1, y: 2 },
  ],
  pickaxe: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 1, y: 1 },
    { x: 1, y: 2 },
    { x: 1, y: 3 },
  ],
  firestaff: [
    { x: 0, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: 2 },
    { x: 0, y: 3 },
  ],
  poisonstaff: [
    { x: 0, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: 2 },
    { x: 0, y: 3 },
  ],
  ...NEW_WEAPON_SHAPES,
};

const RING_SLOTS = 10;
const RING_CELLS: ItemCell[] = [{ x: 0, y: 0 }];

export const ARCHER_RING = {
  name: 'Кольцо',
  texture: 'ring_archer',
  bowCooldownScale: 0.5,
} as const;

export const LEATHER_ARMOR = {
  name: 'Броня',
  texture: 'armor_leather',
} as const;

export const WORN_BOOTS = {
  name: 'Поношенные ботинки мужа',
  texture: 'boots_worn',
  speedBonus: 0.02,
} as const;

export const SLIME_CLUMP = {
  name: 'Сгусток слизи',
  texture: 'slime_clump',
} as const;

export const OGRE_EAR = {
  name: 'Ухо огра',
  texture: 'ogre_ear',
} as const;

export const COURAGE_POTION = {
  name: 'Зелье отваги',
  texture: 'potion_courage',
} as const;

export const WOOD_LOG = {
  name: 'Бревно',
  texture: 'wood_log',
} as const;

export const IRON_ORE = {
  name: 'Железная руда',
  texture: 'iron_ore',
} as const;

export const SLIME_QUEST_COUNT = 5;
export const OGRE_EAR_QUEST_COUNT = 3;
export const SMITH_ORE_COUNT = 2;
export const SMITH_LOG_COUNT = 10;
const STACK_MAX = 99;

const ARMOR_CELLS: ItemCell[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: 1, y: 1 },
  { x: 0, y: 2 },
  { x: 1, y: 2 },
];

const BOOTS_CELLS: ItemCell[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: 1, y: 1 },
];

let nextUid = 1;
let grid: PlacedItem[] = [];
let weapon1: InvItem | null = null;
let weapon2: InvItem | null = null;
let activeSlot: 'weapon1' | 'weapon2' = 'weapon1';
const armorSlots: Record<string, InvItem | null> = {
  helmet: null,
  armor: null,
  boots: null,
  belt: null,
  amulet: null,
};
const rings: Array<InvItem | null> = Array.from({ length: RING_SLOTS }, () => null);
const listeners = new Set<() => void>();

export function onInventoryChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export interface SavedItem {
  uid: string;
  kind: ItemKind;
  weapon: WeaponId | null;
  unique: boolean;
  count?: number;
  quality?: ItemQuality;
  damage?: number;
  suffix?: WeaponSuffix;
  suffixValue?: number;
  crafter?: string;
  crafted?: boolean;
  trash?: boolean;
  trophy?: TrophyId;
}

export interface InventoryState {
  nextUid: number;
  activeSlot: 'weapon1' | 'weapon2';
  weapon1: SavedItem | null;
  weapon2: SavedItem | null;
  helmet: SavedItem | null;
  armor: SavedItem | null;
  boots: SavedItem | null;
  belt: SavedItem | null;
  amulet: SavedItem | null;
  rings: Array<SavedItem | null>;
  grid: Array<{ col: number; row: number; item: SavedItem }>;
}

export function resetInventory(): void {
  restoreInventory(null);
}

export function exportInventory(): InventoryState {
  return {
    nextUid,
    activeSlot,
    weapon1: saveItem(weapon1),
    weapon2: saveItem(weapon2),
    helmet: saveItem(armorSlots.helmet),
    armor: saveItem(armorSlots.armor),
    boots: saveItem(armorSlots.boots),
    belt: saveItem(armorSlots.belt),
    amulet: saveItem(armorSlots.amulet),
    rings: rings.map((item) => saveItem(item)),
    grid: grid.map((placed) => ({
      col: placed.col,
      row: placed.row,
      item: saveItem(placed.item)!,
    })),
  };
}

export function applyTestLoadout(options: {
  weapons: WeaponId[];
  armor: boolean;
  boots: boolean;
  ring: boolean;
}): void {
  const weapons = options.weapons.slice(0, 32);
  const craftedWeapons = new Map(
    listAllItems()
      .filter((item) => item.crafted && item.weapon)
      .map((item) => [item.weapon as WeaponId, item]),
  );
  const weaponItem = (weapon: WeaponId, uid: string): SavedItem => {
    const crafted = craftedWeapons.get(weapon);
    if (crafted) return saveItem(crafted)!;
    return {
      uid,
      kind: 'weapon',
      weapon,
      unique: false,
    };
  };
  restoreInventory({
    nextUid: 20,
    activeSlot: 'weapon1',
    weapon1: weapons[0] ? weaponItem(weapons[0], 'item-1') : null,
    weapon2: weapons[1] ? weaponItem(weapons[1], 'item-2') : null,
    helmet: null,
    armor: options.armor ? { uid: 'item-3', kind: 'armor', weapon: null, unique: false } : null,
    boots: options.boots ? { uid: 'item-4', kind: 'boots', weapon: null, unique: false } : null,
    belt: null,
    amulet: null,
    rings: Array.from({ length: RING_SLOTS }, (_, index) => (
      options.ring && index === 0 ? { uid: 'item-5', kind: 'ring', weapon: null, unique: false } : null
    )),
    grid: [],
  });
  for (const weapon of weapons.slice(2)) tryStoreWeapon(weapon, false);
}

export function restoreInventory(state: InventoryState | null | undefined): void {
  nextUid = 1;
  grid = [];
  weapon1 = null;
  weapon2 = null;
  activeSlot = 'weapon1';
  for (const key of Object.keys(armorSlots)) armorSlots[key] = null;
  rings.fill(null);

  if (!state) {
    weapon1 = createWeaponItem('sword', false);
    emit();
    return;
  }

  const used = new Set<string>();
  weapon1 = loadItem(state.weapon1, used);
  weapon2 = loadItem(state.weapon2, used);
  armorSlots.helmet = loadItem(state.helmet, used);
  armorSlots.armor = loadItem(state.armor, used);
  armorSlots.boots = loadItem(state.boots, used);
  armorSlots.belt = loadItem(state.belt, used);
  armorSlots.amulet = loadItem(state.amulet, used);
  for (let index = 0; index < RING_SLOTS; index += 1) {
    rings[index] = loadItem(state.rings?.[index], used);
  }
  for (const placed of state.grid ?? []) {
    const item = loadItem(placed.item, used);
    if (!item) continue;
    if (!fits(item, placed.col, placed.row)) continue;
    grid.push({ item, col: placed.col, row: placed.row });
  }
  if (!weapon1 && !weapon2 && grid.length === 0 && !armorSlots.armor && !armorSlots.boots && rings.every((item) => !item)) {
    weapon1 = createWeaponItem('sword', false);
  }
  activeSlot = state.activeSlot === 'weapon2' && weapon2 ? 'weapon2' : 'weapon1';
  syncActiveSlot();
  nextUid = Math.max(Number(state.nextUid) || 1, nextUid);
  emit();
}

export function savedItemFromInv(item: InvItem): SavedItem {
  return saveItem(item)!;
}

export function takeEquipped(slot: EquipSlot): InvItem | null {
  const item = getEquipped(slot);
  if (!item) return null;
  clearSlot(slot);
  syncActiveSlot();
  emit();
  return item;
}

function saveItem(item: InvItem | null): SavedItem | null {
  if (!item) return null;
  return {
    uid: item.uid,
    kind: item.kind,
    weapon: item.weapon,
    unique: item.unique,
    count: item.count,
    quality: item.quality,
    damage: item.damage,
    suffix: item.suffix,
    suffixValue: item.suffixValue,
    crafter: item.crafter,
    crafted: item.crafted,
    trash: item.trash,
    trophy: item.trophy,
  };
}

function loadItem(saved: SavedItem | null | undefined, used: Set<string>): InvItem | null {
  if (!saved || used.has(saved.uid)) return null;
  let item: InvItem | null = null;
  if (saved.kind === 'weapon' && saved.weapon && saved.weapon in WEAPONS) {
    item = createWeaponItem(saved.weapon, Boolean(saved.unique));
  } else if (saved.kind === 'ring') {
    item = createRingItem();
  } else if (saved.kind === 'armor') {
    item = createArmorItem();
  } else if (saved.kind === 'boots') {
    item = createBootsItem();
  } else if (saved.kind === 'clump') {
    item = createClumpItem();
  } else if (saved.kind === 'ear') {
    item = createEarItem();
  } else if (saved.kind === 'potion') {
    item = createPotionItem();
  } else if (saved.kind === 'wood') {
    item = createWoodItem();
  } else if (saved.kind === 'ore') {
    item = createOreItem();
  } else if (saved.kind === 'trophy' && saved.trophy && TROPHY_IDS.has(saved.trophy)) {
    item = createTrophyItem(saved.trophy);
  }
  if (!item) return null;
  if (item.kind === 'wood' || item.kind === 'ore') {
    item.count = Math.max(1, Math.min(STACK_MAX, Math.floor(Number(saved.count) || 1)));
  }
  item.uid = saved.uid || item.uid;
  if (saved.quality === 'common' || saved.quality === 'rare' || saved.quality === 'epic' || saved.quality === 'legendary') item.quality = saved.quality;
  if (Number.isFinite(saved.damage)) item.damage = Math.max(1, Math.floor(Number(saved.damage)));
  if (saved.suffix === 'burn' || saved.suffix === 'poison' || saved.suffix === 'bleed' || saved.suffix === 'shock') item.suffix = saved.suffix;
  if (Number.isFinite(saved.suffixValue)) item.suffixValue = Math.max(1, Math.floor(Number(saved.suffixValue)));
  if (typeof saved.crafter === 'string' && saved.crafter.trim()) item.crafter = saved.crafter.trim().slice(0, 16);
  if (saved.crafted) item.crafted = true;
  if (saved.trash) {
    item.trash = true;
    item.name = 'Мусор';
  }
  used.add(item.uid);
  const match = /^item-(\d+)$/.exec(item.uid);
  if (match) nextUid = Math.max(nextUid, Number(match[1]) + 1);
  return item;
}

export function getGridItems(): PlacedItem[] {
  return grid;
}

export function getEquipped(slot: EquipSlot): InvItem | null {
  if (slot === 'weapon1') return weapon1;
  if (slot === 'weapon2') return weapon2;
  if (slot.startsWith('ring')) return rings[Number(slot.slice(4))] ?? null;
  return armorSlots[slot] ?? null;
}

export function getActiveWeapon(): WeaponId | null {
  const item = activeSlot === 'weapon1' ? weapon1 : weapon2;
  return item?.weapon ?? null;
}

export function getActiveItem(): InvItem | null {
  return activeSlot === 'weapon1' ? weapon1 : weapon2;
}

export function tryStoreCraftedLongsword(stats: {
  quality: ItemQuality;
  damage: number;
  suffix: WeaponSuffix;
  suffixValue: number;
  crafter: string;
}): boolean {
  const item = createWeaponItem('longsword', false);
  item.quality = stats.quality;
  item.damage = stats.damage;
  item.suffix = stats.suffix;
  item.suffixValue = stats.suffixValue;
  item.crafter = stats.crafter;
  item.crafted = true;
  return storeItem(item);
}

export function tryStoreCraftedWeapon(weapon: WeaponId, stats: {
  quality: ItemQuality;
  damage: number;
  suffix: WeaponSuffix;
  suffixValue: number;
  crafter: string;
}): boolean {
  const item = createWeaponItem(weapon, false);
  item.quality = stats.quality;
  item.damage = stats.damage;
  item.suffix = stats.suffix;
  item.suffixValue = stats.suffixValue;
  item.crafter = stats.crafter;
  item.crafted = true;
  return storeItem(item);
}

export function tryStoreCraftedStaff(weapon: 'firestaff' | 'poisonstaff', stats: {
  quality: ItemQuality;
  damage: number;
  suffix: WeaponSuffix;
  suffixValue: number;
  crafter: string;
}): boolean {
  const item = createWeaponItem(weapon, false);
  item.quality = stats.quality;
  item.damage = stats.damage;
  item.suffix = stats.suffix;
  item.suffixValue = stats.suffixValue;
  item.crafter = stats.crafter;
  item.crafted = true;
  return storeItem(item);
}

export function tryStoreSavedItem(saved: SavedItem): boolean {
  const used = new Set<string>();
  const item = loadItem(saved, used);
  if (!item) return false;
  if (item.kind === 'wood' || item.kind === 'ore') return tryStoreStackCount(item.kind, item.count);
  return storeItem(item);
}

export function listAllItems(): InvItem[] {
  return allItems();
}

export function bowCooldownScale(): number {
  return rings.some((item) => item?.kind === 'ring') ? ARCHER_RING.bowCooldownScale : 1;
}

export function getActiveSlot(): 'weapon1' | 'weapon2' {
  return activeSlot;
}

export function selectWeaponSlot(slot: 'weapon1' | 'weapon2'): boolean {
  const item = slot === 'weapon1' ? weapon1 : weapon2;
  if (!item || activeSlot === slot) return false;
  activeSlot = slot;
  emit();
  return true;
}

export function tryStoreWeapon(weapon: WeaponId, unique: boolean): boolean {
  return storeItem(createWeaponItem(weapon, unique));
}

export function tryStoreRing(): boolean {
  return storeItem(createRingItem());
}

export function tryStoreArmor(): boolean {
  return storeItem(createArmorItem());
}

export function tryStoreBoots(): boolean {
  return storeItem(createBootsItem());
}

export function tryStoreClump(): boolean {
  return storeItem(createClumpItem());
}

export function tryStoreEar(): boolean {
  return storeItem(createEarItem());
}

export function tryStoreTrophy(trophy: TrophyId): boolean {
  return storeItem(createTrophyItem(trophy));
}

export function tryStorePotion(): boolean {
  return storeItem(createPotionItem());
}

export function tryStoreWood(): boolean {
  return storeStack('wood');
}

export function tryStoreOre(): boolean {
  return storeStack('ore');
}

export function tryStoreStackCount(kind: 'wood' | 'ore', count: number): boolean {
  const amount = Math.max(0, Math.floor(count));
  for (let index = 0; index < amount; index += 1) {
    if (!storeStack(kind)) return false;
  }
  return true;
}

export function canStoreSavedItem(saved: SavedItem): boolean {
  const item = loadItem(saved, new Set());
  if (!item) return false;
  if ((item.kind === 'wood' || item.kind === 'ore') && grid.some((placed) => placed.item.kind === item.kind && placed.item.count < STACK_MAX)) {
    return true;
  }
  return Boolean(findSpot(item));
}

export function canStorePickaxe(): boolean {
  return Boolean(findSpot(createWeaponItem('pickaxe', false)));
}

export function canStoreLongsword(): boolean {
  return Boolean(findSpot(createWeaponItem('longsword', false)));
}

export function canStoreWeapon(weapon: WeaponId): boolean {
  return Boolean(findSpot(createWeaponItem(weapon, false)));
}

export function hasWeapon(weapon: WeaponId): boolean {
  return allItems().some((item) => item.weapon === weapon);
}

export function tryStorePickaxe(): boolean {
  return storeItem(createWeaponItem('pickaxe', false));
}

export function countClumps(): number {
  return allItems().filter((item) => item.kind === 'clump').length;
}

export function countEars(): number {
  return allItems().filter((item) => item.kind === 'ear').length;
}

export function countLogs(): number {
  return allItems().filter((item) => item.kind === 'wood').reduce((sum, item) => sum + item.count, 0);
}

export function countOres(): number {
  return allItems().filter((item) => item.kind === 'ore').reduce((sum, item) => sum + item.count, 0);
}

export function takeGridItem(uid: string): InvItem | null {
  const index = grid.findIndex((placed) => placed.item.uid === uid);
  if (index < 0) return null;
  const [placed] = grid.splice(index, 1);
  emit();
  return placed.item;
}

export function restoreGridItem(item: InvItem): boolean {
  return storeItem(item);
}

export function consumeGridItem(uid: string): InvItem | null {
  return takeGridItem(uid);
}

export function removeClumps(count: number): boolean {
  if (countClumps() < count) return false;
  let left = count;
  grid = grid.filter((placed) => {
    if (left <= 0 || placed.item.kind !== 'clump') return true;
    left -= 1;
    return false;
  });
  emit();
  return left === 0;
}

export function removeLogs(count: number): boolean {
  return removeStacked('wood', count);
}

export function removeOres(count: number): boolean {
  return removeStacked('ore', count);
}

export function bootsEquipped(): boolean {
  return armorSlots.boots?.kind === 'boots';
}

export function bootsSpeedBonus(): number {
  return bootsEquipped() ? WORN_BOOTS.speedBonus : 0;
}

export function ensureTutorialRewards(stashItems: Array<{ kind?: string; weapon?: string | null }> = []): void {
  const items = allItems();
  const hasWeapon = (weapon: WeaponId) => items.some((item) => item.weapon === weapon) || stashItems.some((item) => item.weapon === weapon);
  if (!hasWeapon('sword')) tryStoreWeapon('sword', false);
  if (!hasWeapon('axe')) tryStoreWeapon('axe', false);
  if (!hasWeapon('bow')) tryStoreWeapon('bow', false);
  if (!items.some((item) => item.kind === 'ring') && !rings.some((item) => item?.kind === 'ring') && !stashItems.some((item) => item.kind === 'ring')) tryStoreRing();
  if (!armorSlots.armor && !items.some((item) => item.kind === 'armor') && !stashItems.some((item) => item.kind === 'armor')) tryStoreArmor();
}

export function findGridItem(uid: string): PlacedItem | null {
  return grid.find((placed) => placed.item.uid === uid) ?? null;
}

export function canPlaceGridItem(uid: string, col: number, row: number): boolean {
  const placed = findGridItem(uid);
  if (!placed) return false;
  return fits(placed.item, col, row, uid);
}

export function moveGridItem(uid: string, col: number, row: number): boolean {
  const placed = findGridItem(uid);
  if (!placed) return false;
  if (placed.col === col && placed.row === row) return true;
  if (!fits(placed.item, col, row, uid)) return false;
  placed.col = col;
  placed.row = row;
  emit();
  return true;
}

export function canDropSlotOnGrid(slot: EquipSlot, col: number, row: number): boolean {
  const item = getEquipped(slot);
  if (!item) return false;
  return fits(item, col, row);
}

export function dropSlotOnGrid(slot: EquipSlot, col: number, row: number): boolean {
  const item = getEquipped(slot);
  if (!item || !fits(item, col, row)) return false;
  clearSlot(slot);
  grid.push({ item, col, row });
  syncActiveSlot();
  emit();
  return true;
}

export function canEquipGridItem(uid: string, slot: EquipSlot): boolean {
  const placed = findGridItem(uid);
  return Boolean(placed) && acceptsItem(slot, placed!.item);
}

export function equipGridItemToSlot(uid: string, slot: EquipSlot): boolean {
  const index = grid.findIndex((placed) => placed.item.uid === uid);
  if (index < 0 || !acceptsItem(slot, grid[index].item)) return false;

  const placed = grid[index];
  const previous = getEquipped(slot);
  grid.splice(index, 1);

  if (previous) {
    if (fits(previous, placed.col, placed.row)) {
      grid.push({ item: previous, col: placed.col, row: placed.row });
    } else {
      const spot = findSpot(previous);
      if (!spot) {
        grid.splice(index, 0, placed);
        return false;
      }
      grid.push({ item: previous, col: spot.col, row: spot.row });
    }
  }

  setSlot(slot, placed.item);
  if (slot === 'weapon1' || slot === 'weapon2') activeSlot = slot;
  emit();
  return true;
}

export function moveEquippedItem(from: EquipSlot, to: EquipSlot): boolean {
  if (from === to) return true;
  const item = getEquipped(from);
  if (!item || !acceptsItem(to, item)) return false;
  const previous = getEquipped(to);
  if (previous && !acceptsItem(from, previous)) return false;
  setSlot(to, item);
  setSlot(from, previous);
  if (to === 'weapon1' || to === 'weapon2') activeSlot = to;
  else if (from === 'weapon1' || from === 'weapon2') syncActiveSlot();
  emit();
  return true;
}

export function equipFromGrid(uid: string): boolean {
  const index = grid.findIndex((placed) => placed.item.uid === uid);
  if (index < 0) return false;
  const placed = grid[index];
  if (placed.item.kind === 'ring') return equipRingFromGrid(index);
  if (placed.item.kind === 'armor') return equipGridItemToSlot(placed.item.uid, 'armor');
  if (placed.item.kind === 'boots') return equipGridItemToSlot(placed.item.uid, 'boots');
  if (placed.item.kind === 'clump' || placed.item.kind === 'ear' || placed.item.kind === 'potion' || placed.item.kind === 'wood' || placed.item.kind === 'ore' || placed.item.kind === 'trophy') return false;
  const target: 'weapon1' | 'weapon2' = !weapon1 ? 'weapon1' : !weapon2 ? 'weapon2' : activeSlot;
  const previous = target === 'weapon1' ? weapon1 : weapon2;

  grid.splice(index, 1);
  if (previous) {
    const spot = findSpot(previous);
    if (!spot) {
      grid.splice(index, 0, placed);
      return false;
    }
    grid.push({ item: previous, col: spot.col, row: spot.row });
  }

  if (target === 'weapon1') weapon1 = placed.item;
  else weapon2 = placed.item;
  activeSlot = target;
  emit();
  return true;
}

export function unequipSlot(slot: EquipSlot): boolean {
  if (slot === 'weapon1' || slot === 'weapon2') return false;
  const item = getEquipped(slot);
  if (!item) return false;
  const spot = findSpot(item);
  if (!spot) return false;
  clearSlot(slot);
  grid.push({ item, col: spot.col, row: spot.row });
  emit();
  return true;
}

export function activateOrUnequip(slot: 'weapon1' | 'weapon2'): boolean {
  const item = slot === 'weapon1' ? weapon1 : weapon2;
  if (!item) return false;

  if (activeSlot !== slot) {
    activeSlot = slot;
    emit();
    return true;
  }

  const spot = findSpot(item);
  if (!spot) return false;
  grid.push({ item, col: spot.col, row: spot.row });
  if (slot === 'weapon1') weapon1 = null;
  else weapon2 = null;
  if (!weapon1 && weapon2) activeSlot = 'weapon2';
  else if (weapon1) activeSlot = 'weapon1';
  emit();
  return true;
}

function storeItem(item: InvItem): boolean {
  const spot = findSpot(item);
  if (!spot) return false;
  grid.push({ item, col: spot.col, row: spot.row });
  emit();
  return true;
}

function createWeaponItem(weapon: WeaponId, unique: boolean): InvItem {
  const cells = SHAPES[weapon];
  const width = Math.max(...cells.map((cell) => cell.x)) + 1;
  const height = Math.max(...cells.map((cell) => cell.y)) + 1;
  return {
    uid: `item-${nextUid++}`,
    kind: 'weapon',
    weapon,
    name: WEAPONS[weapon].name,
    texture: WEAPONS[weapon].texture,
    unique,
    cells,
    width,
    height,
    count: 1,
  };
}

function createRingItem(): InvItem {
  return {
    uid: `item-${nextUid++}`,
    kind: 'ring',
    weapon: null,
    name: ARCHER_RING.name,
    texture: ARCHER_RING.texture,
    unique: false,
    cells: RING_CELLS,
    width: 1,
    height: 1,
    count: 1,
  };
}

function createArmorItem(): InvItem {
  return {
    uid: `item-${nextUid++}`,
    kind: 'armor',
    weapon: null,
    name: LEATHER_ARMOR.name,
    texture: LEATHER_ARMOR.texture,
    unique: false,
    cells: ARMOR_CELLS,
    width: 2,
    height: 3,
    count: 1,
  };
}

function createBootsItem(): InvItem {
  return {
    uid: `item-${nextUid++}`,
    kind: 'boots',
    weapon: null,
    name: WORN_BOOTS.name,
    texture: WORN_BOOTS.texture,
    unique: false,
    cells: BOOTS_CELLS,
    width: 2,
    height: 2,
    count: 1,
  };
}

function createClumpItem(): InvItem {
  return {
    uid: `item-${nextUid++}`,
    kind: 'clump',
    weapon: null,
    name: SLIME_CLUMP.name,
    texture: SLIME_CLUMP.texture,
    unique: false,
    cells: RING_CELLS,
    width: 1,
    height: 1,
    count: 1,
  };
}

function createEarItem(): InvItem {
  return {
    uid: `item-${nextUid++}`,
    kind: 'ear',
    weapon: null,
    name: OGRE_EAR.name,
    texture: OGRE_EAR.texture,
    unique: false,
    cells: RING_CELLS,
    width: 1,
    height: 1,
    count: 1,
  };
}

function createPotionItem(): InvItem {
  return {
    uid: `item-${nextUid++}`,
    kind: 'potion',
    weapon: null,
    name: COURAGE_POTION.name,
    texture: COURAGE_POTION.texture,
    unique: false,
    cells: RING_CELLS,
    width: 1,
    height: 1,
    count: 1,
  };
}

function createWoodItem(): InvItem {
  return {
    uid: `item-${nextUid++}`,
    kind: 'wood',
    weapon: null,
    name: WOOD_LOG.name,
    texture: WOOD_LOG.texture,
    unique: false,
    cells: RING_CELLS,
    width: 1,
    height: 1,
    count: 1,
  };
}

function createTrophyItem(trophy: TrophyId): InvItem {
  const def = TROPHIES[trophy];
  return {
    uid: `item-${nextUid++}`,
    kind: 'trophy',
    weapon: null,
    name: def.name,
    texture: def.texture,
    unique: false,
    cells: RING_CELLS,
    width: 1,
    height: 1,
    count: 1,
    trophy,
  };
}

function createOreItem(): InvItem {
  return {
    uid: `item-${nextUid++}`,
    kind: 'ore',
    weapon: null,
    name: IRON_ORE.name,
    texture: IRON_ORE.texture,
    unique: false,
    cells: RING_CELLS,
    width: 1,
    height: 1,
    count: 1,
  };
}

function storeStack(kind: 'wood' | 'ore'): boolean {
  const stacked = grid.find((placed) => placed.item.kind === kind && placed.item.count < STACK_MAX);
  if (stacked) {
    stacked.item.count += 1;
    emit();
    return true;
  }
  return storeItem(kind === 'wood' ? createWoodItem() : createOreItem());
}

function removeStacked(kind: 'wood' | 'ore', count: number): boolean {
  const total = kind === 'wood' ? countLogs() : countOres();
  if (total < count) return false;
  let left = count;
  grid = grid.filter((placed) => {
    if (left <= 0 || placed.item.kind !== kind) return true;
    if (placed.item.count > left) {
      placed.item.count -= left;
      left = 0;
      return true;
    }
    left -= placed.item.count;
    return false;
  });
  emit();
  return left === 0;
}

function allItems(): InvItem[] {
  return [weapon1, weapon2, armorSlots.helmet, armorSlots.armor, armorSlots.boots, armorSlots.belt, armorSlots.amulet, ...rings, ...grid.map((placed) => placed.item)].filter((item): item is InvItem => Boolean(item));
}

function equipRingFromGrid(index: number): boolean {
  const placed = grid[index];
  const empty = rings.findIndex((item) => !item);
  const slotIndex = empty >= 0 ? empty : 0;
  const previous = rings[slotIndex];
  grid.splice(index, 1);

  if (previous) {
    if (fits(previous, placed.col, placed.row)) {
      grid.push({ item: previous, col: placed.col, row: placed.row });
    } else {
      const spot = findSpot(previous);
      if (!spot) {
        grid.splice(index, 0, placed);
        return false;
      }
      grid.push({ item: previous, col: spot.col, row: spot.row });
    }
  }

  rings[slotIndex] = placed.item;
  emit();
  return true;
}

function findSpot(item: InvItem): { col: number; row: number } | null {
  for (let row = 0; row <= GRID_ROWS - item.height; row += 1) {
    for (let col = 0; col <= GRID_COLS - item.width; col += 1) {
      if (fits(item, col, row)) return { col, row };
    }
  }
  return null;
}

function fits(item: InvItem, col: number, row: number, ignoreUid?: string): boolean {
  const occupied = occupiedCells(ignoreUid);
  return item.cells.every((cell) => {
    const x = col + cell.x;
    const y = row + cell.y;
    return x >= 0 && y >= 0 && x < GRID_COLS && y < GRID_ROWS && !occupied.has(`${x},${y}`);
  });
}

function occupiedCells(ignoreUid?: string): Set<string> {
  const occupied = new Set<string>();
  for (const placed of grid) {
    if (placed.item.uid === ignoreUid) continue;
    for (const cell of placed.item.cells) {
      occupied.add(`${placed.col + cell.x},${placed.row + cell.y}`);
    }
  }
  return occupied;
}

function acceptsItem(slot: EquipSlot, item: InvItem): boolean {
  if (item.kind === 'ring') return slot.startsWith('ring');
  if (item.kind === 'armor') return slot === 'armor';
  if (item.kind === 'boots') return slot === 'boots';
  if (item.kind === 'clump' || item.kind === 'ear' || item.kind === 'potion' || item.kind === 'wood' || item.kind === 'ore' || item.kind === 'trophy') return false;
  return slot === 'weapon1' || slot === 'weapon2';
}

function setSlot(slot: EquipSlot, item: InvItem | null): void {
  if (slot === 'weapon1') weapon1 = item;
  else if (slot === 'weapon2') weapon2 = item;
  else if (slot.startsWith('ring')) rings[Number(slot.slice(4))] = item;
  else armorSlots[slot] = item;
}

function clearSlot(slot: EquipSlot): void {
  setSlot(slot, null);
}

function syncActiveSlot(): void {
  if (activeSlot === 'weapon1' && weapon1) return;
  if (activeSlot === 'weapon2' && weapon2) return;
  if (weapon1) activeSlot = 'weapon1';
  else if (weapon2) activeSlot = 'weapon2';
}

function emit(): void {
  for (const listener of listeners) listener();
}
