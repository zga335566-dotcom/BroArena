import { itemInfo } from './itemInfo';
import {
  canStoreSavedItem,
  findGridItem,
  getEquipped,
  savedItemFromInv,
  takeEquipped,
  takeGridItem,
  tryStoreSavedItem,
  restoreGridItem,
  type EquipSlot,
  type SavedItem,
} from './inventory';
import { addToStash, canFitStash, fetchStash, getStash, onStashChange, saveStash, takeFromStash } from './stash';
import { hideItemTooltip, showItemTooltip } from './itemTooltip';
import { setInventoryGridHandlers, toggleInventory } from './inventoryUi';
import { showOutcome } from './hud';
import { closeGrave } from './graveUi';

const CELL = 32;
let open = false;
let bound = false;
let busy = false;

export function bindStashUi(): void {
  if (bound) return;
  bound = true;
  document.getElementById('stash-close')?.addEventListener('click', () => closeStash());
  document.getElementById('stash-inventory')?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-stash-item]');
    if (!button?.dataset.stashItem) return;
    void withdraw(button.dataset.stashItem);
  });
  document.getElementById('stash-inventory')?.addEventListener('pointermove', (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-stash-item]');
    const item = button?.dataset.stashItem ? getStash().grid.find((placed) => placed.item.uid === button.dataset.stashItem)?.item : null;
    if (!item) {
      hideItemTooltip();
      return;
    }
    showItemTooltip(itemInfo(savedToInfo(item)), event.clientX, event.clientY);
  });
  setInventoryGridHandlers({
    click: (uid) => {
      if (!open) return false;
      void depositGrid(uid);
      return true;
    },
    slotClick: (slot) => {
      if (!open) return false;
      void depositSlot(slot);
      return true;
    },
    close: () => {
      if (open) closeStash(false);
    },
  });
  onStashChange(() => {
    if (open) renderStash();
  });
}

export async function openStash(): Promise<void> {
  closeGrave();
  try {
    await fetchStash();
  } catch (error) {
    showOutcome(error instanceof Error ? error.message : 'Не получилось открыть хранилище.');
    return;
  }
  open = true;
  toggleInventory(true);
  document.getElementById('stash-inventory')?.classList.add('open');
  renderStash();
}

export function closeStash(closeInventory = true): void {
  open = false;
  document.getElementById('stash-inventory')?.classList.remove('open');
  hideItemTooltip();
  if (closeInventory) toggleInventory(false);
}

export function isStashOpen(): boolean {
  return open;
}

async function depositGrid(uid: string): Promise<void> {
  if (busy) return;
  const placed = findGridItem(uid);
  if (!placed) return;
  const saved = savedItemFromInv(placed.item);
  if (!canFitStash(saved)) {
    showOutcome('В хранилище нет места.');
    return;
  }
  const item = takeGridItem(uid);
  if (!item) return;
  if (!addToStash(savedItemFromInv(item))) {
    restoreGridItem(item);
    showOutcome('В хранилище нет места.');
    return;
  }
  await persist();
}

async function depositSlot(slot: EquipSlot): Promise<void> {
  if (busy) return;
  const equipped = getEquipped(slot);
  if (!equipped) return;
  const saved = savedItemFromInv(equipped);
  if (!canFitStash(saved)) {
    showOutcome('В хранилище нет места.');
    return;
  }
  const item = takeEquipped(slot);
  if (!item) return;
  if (!addToStash(savedItemFromInv(item))) {
    tryStoreSavedItem(savedItemFromInv(item));
    showOutcome('В хранилище нет места.');
    return;
  }
  await persist();
}

async function withdraw(uid: string): Promise<void> {
  if (busy) return;
  const item = getStash().grid.find((placed) => placed.item.uid === uid)?.item;
  if (!item) return;
  if (!canStoreSavedItem(item)) {
    showOutcome('В сумке нет места.');
    return;
  }
  const taken = takeFromStash(uid);
  if (!taken) return;
  if (!tryStoreSavedItem(taken)) {
    addToStash(taken);
    showOutcome('В сумке нет места.');
    return;
  }
  await persist();
}

async function persist(): Promise<void> {
  busy = true;
  try {
    await saveStash();
  } catch (error) {
    showOutcome(error instanceof Error ? error.message : 'Не получилось сохранить хранилище.');
    try {
      await fetchStash();
    } catch {
      // Keep the last local stash if reload fails.
    }
  } finally {
    busy = false;
    renderStash();
  }
}

function renderStash(): void {
  const board = document.getElementById('stash-items');
  if (!board) return;
  board.innerHTML = getStash().grid
    .map((placed) => {
      const rare = placed.item.quality === 'rare' ? ' rare' : '';
      const texture = textureFor(placed.item);
      const cells = sizeOf(placed.item);
      return `<button type="button" class="inv-item${rare}" data-stash-item="${placed.item.uid}" style="left:${placed.col * CELL}px;top:${placed.row * CELL}px;width:${cells.w * CELL}px;height:${cells.h * CELL}px"><img src="/assets/dungeon/${texture}.png" alt="Предмет" draggable="false"></button>`;
    })
    .join('');
}

function sizeOf(item: SavedItem): { w: number; h: number } {
  if (item.kind === 'ring' || item.kind === 'clump' || item.kind === 'ear' || item.kind === 'potion' || item.kind === 'wood' || item.kind === 'ore' || item.kind === 'trophy') return { w: 1, h: 1 };
  if (item.kind === 'boots') return { w: 2, h: 2 };
  if (item.kind === 'armor' || item.weapon === 'bow') return { w: 2, h: 3 };
  if (item.weapon === 'axe') return { w: 2, h: 3 };
  if (item.weapon === 'pickaxe') return { w: 3, h: 4 };
  if (item.weapon === 'longsword' || item.weapon === 'firestaff' || item.weapon === 'poisonstaff') return { w: 1, h: 4 };
  if (item.weapon === 'bonedagger' || item.weapon === 'impclaw' || item.weapon === 'sling' || item.weapon === 'throwingknife' || item.weapon === 'icestaff' || item.weapon === 'wogolstaff' || item.weapon === 'ashstaff' || item.weapon === 'mudstaff' || item.weapon === 'bonestaff') return { w: 1, h: 2 };
  if (item.weapon === 'summonhorn') return { w: 2, h: 2 };
  return { w: 1, h: 3 };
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
  if (item.kind === 'boots') return 'boots_worn';
  if (item.kind === 'ring') return 'ring_archer';
  if (item.kind === 'wood') return 'wood_log';
  if (item.kind === 'ore') return 'iron_ore';
  if (item.kind === 'trophy' && item.trophy) return `trophy_${item.trophy}`;
  if (item.kind === 'clump') return 'slime_clump';
  if (item.kind === 'potion') return 'potion_heal';
  return 'weapon_knight_sword';
}

function savedToInfo(item: SavedItem) {
  const size = sizeOf(item);
  return {
    uid: item.uid,
    kind: item.kind,
    weapon: item.weapon,
    name: 'Предмет',
    texture: textureFor(item),
    unique: item.unique,
    cells: [{ x: 0, y: 0 }],
    width: size.w,
    height: size.h,
    count: item.count ?? 1,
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
