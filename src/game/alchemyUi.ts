import {
  consumeGridItem,
  findGridItem,
  restoreGridItem,
  tryStorePotion,
  type InvItem,
} from './inventory';
import { hideItemTooltip } from './itemTooltip';
import { setInventoryGridHandlers, toggleInventory } from './inventoryUi';
import { toggleMap } from './mapUi';
import { toggleQuestJournal } from './questJournalUi';
import { toggleSkillTree } from './skillTreeUi';

const SLOT_COUNT = 3;
const slots: Array<InvItem | null> = Array.from({ length: SLOT_COUNT }, () => null);
let open = false;
let bound = false;

export function bindAlchemyUi(): void {
  if (bound) return;
  bound = true;
  const panel = document.getElementById('alchemy');
  document.getElementById('alchemy-close')?.addEventListener('click', () => toggleAlchemy(false));
  document.getElementById('alchemy-brew')?.addEventListener('click', () => brewCourage());
  panel?.addEventListener('click', (event) => {
    const slot = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-alchemy-slot]');
    if (!slot) return;
    const index = Number(slot.dataset.alchemySlot);
    returnAlchemySlot(index);
  });
  panel?.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('keydown', (event) => {
    if (event.code !== 'Escape' || !open) return;
    event.preventDefault();
    toggleAlchemy(false);
  });
  setInventoryGridHandlers({
    click: (uid) => tryPlaceEar(uid),
    drop: (uid, clientX, clientY) => {
      const index = alchemySlotAt(clientX, clientY);
      return index !== null && dropEarOnAlchemy(uid, index);
    },
    close: () => {
      if (!open) return;
      open = false;
      returnAlchemySlots();
      hideItemTooltip();
      document.getElementById('alchemy')?.classList.add('hidden');
    },
  });
}

export function toggleAlchemy(force?: boolean): void {
  const next = force ?? !open;
  if (next === open) {
    if (open) renderAlchemy();
    return;
  }
  open = next;
  if (open) {
    toggleSkillTree(false);
    toggleMap(false);
    toggleQuestJournal(false);
    toggleInventory(true);
  } else {
    returnAlchemySlots();
    hideItemTooltip();
    toggleInventory(false);
  }
  document.getElementById('alchemy')?.classList.toggle('hidden', !open);
  renderAlchemy();
}

export function isAlchemyOpen(): boolean {
  return open;
}

export function tryPlaceEar(uid: string): boolean {
  if (!open) return false;
  const placed = findGridItem(uid);
  if (!placed || placed.item.kind !== 'ear') return false;
  const index = slots.findIndex((item) => !item);
  if (index < 0) return false;
  const item = consumeGridItem(uid);
  if (!item) return false;
  slots[index] = item;
  renderAlchemy();
  return true;
}

export function alchemySlotAt(clientX: number, clientY: number): number | null {
  if (!open) return null;
  const node = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-alchemy-slot]');
  if (!node) return null;
  const index = Number(node.dataset.alchemySlot);
  return Number.isInteger(index) ? index : null;
}

export function dropEarOnAlchemy(uid: string, index: number): boolean {
  if (!open || index < 0 || index >= SLOT_COUNT || slots[index]) return false;
  const placed = findGridItem(uid);
  if (!placed || placed.item.kind !== 'ear') return false;
  const item = consumeGridItem(uid);
  if (!item) return false;
  slots[index] = item;
  renderAlchemy();
  return true;
}

function returnAlchemySlot(index: number): void {
  const item = slots[index];
  if (!item) return;
  if (!restoreGridItem(item)) return;
  slots[index] = null;
  renderAlchemy();
}

function returnAlchemySlots(): void {
  for (let index = 0; index < SLOT_COUNT; index += 1) {
    const item = slots[index];
    if (!item) continue;
    if (restoreGridItem(item)) slots[index] = null;
  }
}

function brewCourage(): void {
  if (!open || slots.some((item) => !item)) return;
  if(goServer){toggleAlchemy(false);void goChange('brew');return} if (!tryStorePotion()) return;
  for (let index = 0; index < SLOT_COUNT; index += 1) slots[index] = null;
  renderAlchemy();
}

function renderAlchemy(): void {
  const board = document.getElementById('alchemy-slots');
  const brew = document.getElementById('alchemy-brew') as HTMLButtonElement | null;
  if (!board) return;
  board.innerHTML = slots.map((item, index) => {
    const content = item
      ? `<img src="/assets/dungeon/${item.texture}.png" alt="${item.name}" draggable="false">`
      : '<span>Ухо</span>';
    return `<button type="button" class="alchemy-slot${item ? ' filled' : ''}" data-alchemy-slot="${index}">${content}</button>`;
  }).join('');
  if (brew) brew.disabled = slots.some((item) => !item);
}
import {goServer} from './goLink';
import {goChange} from './character';
