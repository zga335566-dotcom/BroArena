import { itemInfo } from './itemInfo';
import { canStoreSavedItem, tryStoreSavedItem, type InventoryState, type SavedItem } from './inventory';
import { takeGraveItem, type GraveState } from './graves';
import { hideItemTooltip, showItemTooltip } from './itemTooltip';
import { toggleInventory } from './inventoryUi';
import { showOutcome } from './hud';

const CELL = 32;
let open = false;
let grave: GraveState | null = null;
let bound = false;
let onChange: (() => void) | null = null;

export function bindGraveUi(refresh: () => void): void {
  onChange = refresh;
  if (bound) return;
  bound = true;
  document.getElementById('grave-close')?.addEventListener('click', () => closeGrave());
  document.getElementById('grave-inventory')?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-grave-item]');
    if (!button?.dataset.graveItem || !grave) return;
    void lootGraveItem(button.dataset.graveItem);
  });
  document.getElementById('grave-inventory')?.addEventListener('pointermove', (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-grave-item]');
    const item = button?.dataset.graveItem ? findGraveItem(button.dataset.graveItem) : null;
    if (!item) {
      hideItemTooltip();
      return;
    }
    showItemTooltip(itemInfo(savedToInfo(item)), event.clientX, event.clientY);
  });
}

export function openGrave(next: GraveState): void {
  grave = next;
  open = true;
  toggleInventory(true);
  document.getElementById('grave-inventory')?.classList.add('open');
  renderGrave();
}

export function closeGrave(): void {
  open = false;
  grave = null;
  document.getElementById('grave-inventory')?.classList.remove('open');
  hideItemTooltip();
}

export function isGraveOpen(): boolean {
  return open;
}

export function currentGraveId(): string | null {
  return grave?.id ?? null;
}

export function replaceGrave(next: GraveState | null): void {
  if (!open) return;
  if (!next) {
    closeGrave();
    return;
  }
  grave = next;
  renderGrave();
}

async function lootGraveItem(uid: string): Promise<void> {
  if (!grave) return;
  const item = findGraveItem(uid);
  if (!item) return;
  if (item.trash) {
    showOutcome('Мусор нельзя забрать.');
    return;
  }
  if (!canStoreSavedItem(item)) {
    showOutcome('В сумке нет места.');
    return;
  }
  try {
    const taken = await takeGraveItem(grave.id, uid);
    if(goServer)await refreshGoCharacter();
    else if (!tryStoreSavedItem(taken)) {
      showOutcome('В сумке нет места.');
      return;
    }
    grave = {
      ...grave,
      inventory: removeUid(grave.inventory, uid),
    };
    renderGrave();
    onChange?.();
  } catch (error) {
    showOutcome(error instanceof Error ? error.message : 'Не получилось забрать предмет.');
  }
}

function renderGrave(): void {
  const title = document.getElementById('grave-title');
  const board = document.getElementById('grave-items');
  if (title) title.textContent = grave ? grave.nick : 'Могила';
  if (!board || !grave) return;
  board.innerHTML = graveItems(grave.inventory)
    .map((placed) => {
      const rare = placed.item.quality === 'rare' ? ' rare' : '';
      const trash = placed.item.trash ? ' trash' : '';
      const texture = placed.item.trash ? 'weapon_knight_sword' : textureFor(placed.item);
      return `<button type="button" class="inv-item${rare}${trash}" data-grave-item="${placed.item.uid}" style="left:${placed.col * CELL}px;top:${placed.row * CELL}px;width:${CELL}px;height:${CELL}px"><img src="/assets/dungeon/${texture}.png" alt="${placed.item.trash ? 'Мусор' : 'Предмет'}" draggable="false"></button>`;
    })
    .join('');
}

function graveItems(inventory: InventoryState): Array<{ col: number; row: number; item: SavedItem }> {
  const items = [...inventory.grid];
  const occupied = new Set(inventory.grid.map((placed) => `${placed.col},${placed.row}`));
  const extras = [inventory.weapon1, inventory.weapon2, inventory.armor, inventory.boots, ...inventory.rings];
  for (const item of extras) {
    if (!item) continue;
    let placed = false;
    for (let row = 0; row < 5 && !placed; row += 1) {
      for (let col = 0; col < 12 && !placed; col += 1) {
        const key = `${col},${row}`;
        if (occupied.has(key)) continue;
        occupied.add(key);
        items.push({ col, row, item });
        placed = true;
      }
    }
  }
  return items;
}

function findGraveItem(uid: string): SavedItem | null {
  if (!grave) return null;
  return graveItems(grave.inventory).find((placed) => placed.item.uid === uid)?.item ?? null;
}

function removeUid(inventory: InventoryState, uid: string): InventoryState {
  return {
    ...inventory,
    weapon1: inventory.weapon1?.uid === uid ? null : inventory.weapon1,
    weapon2: inventory.weapon2?.uid === uid ? null : inventory.weapon2,
    armor: inventory.armor?.uid === uid ? null : inventory.armor,
    boots: inventory.boots?.uid === uid ? null : inventory.boots,
    rings: inventory.rings.map((item) => (item?.uid === uid ? null : item)),
    grid: inventory.grid.filter((placed) => placed.item.uid !== uid),
  };
}

function textureFor(item: SavedItem): string {
  if (item.kind === 'weapon' && item.weapon === 'longsword') return 'weapon_longsword';
  if (item.kind === 'weapon' && item.weapon === 'axe') return 'weapon_axe';
  if (item.kind === 'weapon' && item.weapon === 'bow') return 'weapon_bow';
  if (item.kind === 'weapon' && item.weapon === 'pickaxe') return 'weapon_pickaxe_inv';
  if (item.kind === 'weapon' && item.weapon === 'firestaff') return 'weapon_fire_staff';
  if (item.kind === 'weapon' && item.weapon === 'poisonstaff') return 'weapon_poison_staff';
  if (item.kind === 'weapon' && item.weapon === 'bonedagger') return 'weapon_bone_dagger';
  if (item.kind === 'weapon' && item.weapon === 'impclaw') return 'weapon_imp_claw';
  if (item.kind === 'weapon' && item.weapon === 'horncleaver') return 'weapon_horn_cleaver';
  if (item.kind === 'weapon' && item.weapon === 'ogrefang') return 'weapon_ogre_fang';
  if (item.kind === 'weapon' && item.weapon === 'maskedblade') return 'weapon_masked_blade';
  if (item.kind === 'weapon' && item.weapon === 'scalesickle') return 'weapon_scale_sickle';
  if (item.kind === 'weapon' && item.weapon === 'mudmace') return 'weapon_mud_mace';
  if (item.kind === 'weapon' && item.weapon === 'icehammer') return 'weapon_ice_hammer';
  if (item.kind === 'weapon' && item.weapon === 'spear') return 'weapon_spear';
  if (item.kind === 'weapon' && item.weapon === 'funeralscythe') return 'weapon_funeral_scythe';
  if (item.kind === 'weapon' && item.weapon === 'crossbow') return 'weapon_crossbow';
  if (item.kind === 'weapon' && item.weapon === 'sling') return 'weapon_sling';
  if (item.kind === 'weapon' && item.weapon === 'throwingknife') return 'weapon_throwing_knife';
  if (item.kind === 'weapon' && item.weapon === 'blowgun') return 'weapon_blowgun';
  if (item.kind === 'weapon' && item.weapon === 'icestaff') return 'weapon_ice_staff';
  if (item.kind === 'weapon' && item.weapon === 'wogolstaff') return 'weapon_wogol_staff';
  if (item.kind === 'weapon' && item.weapon === 'ashstaff') return 'weapon_ash_staff';
  if (item.kind === 'weapon' && item.weapon === 'mudstaff') return 'weapon_mud_staff';
  if (item.kind === 'weapon' && item.weapon === 'bonestaff') return 'weapon_bone_staff';
  if (item.kind === 'weapon' && item.weapon === 'summonhorn') return 'weapon_summon_horn';
  if (item.kind === 'armor') return 'armor_leather';
  if (item.kind === 'ring') return 'ring_archer';
  if (item.kind === 'wood') return 'wood_log';
  if (item.kind === 'ore') return 'iron_ore';
  return 'weapon_knight_sword';
}

function savedToInfo(item: SavedItem) {
  return {
    uid: item.uid,
    kind: item.kind,
    weapon: item.weapon,
    name: item.trash ? 'Мусор' : 'Предмет',
    texture: textureFor(item),
    unique: item.unique,
    cells: [{ x: 0, y: 0 }],
    width: 1,
    height: 1,
    count: item.count ?? 1,
    quality: item.quality,
    damage: item.damage,
    suffix: item.suffix,
    suffixValue: item.suffixValue,
    crafter: item.crafter,
    crafted: item.crafted,
    trash: item.trash,
  };
}
import {goServer} from './goLink';
import {refreshGoCharacter} from './character';
