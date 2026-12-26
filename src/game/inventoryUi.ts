import {
  GRID_COLS,
  GRID_ROWS,
  activateOrUnequip,
  canDropSlotOnGrid,
  canEquipGridItem,
  canPlaceGridItem,
  dropSlotOnGrid,
  equipFromGrid,
  equipGridItemToSlot,
  unequipSlot,
  getActiveSlot,
  getEquipped,
  getGridItems,
  moveEquippedItem,
  moveGridItem,
  onInventoryChange,
  consumeGridItem,
  findGridItem,
  type EquipSlot,
  type InvItem,
} from './inventory';
import { itemInfo } from './itemInfo';
import { startCourage } from './buffs';
import { hideItemTooltip, showItemTooltip } from './itemTooltip';
import { toggleSkillTree } from './skillTreeUi';
import { refreshQuestJournal, toggleQuestJournal } from './questJournalUi';

const CELL = 32;
const DRAG_THRESHOLD = 5;
const EQUIP_SLOTS: Array<{ slot: EquipSlot; label: string; className: string }> = [
  { slot: 'weapon1', label: 'Оружие', className: 'slot-weapon' },
  { slot: 'helmet', label: 'Шлем', className: 'slot-helmet' },
  { slot: 'weapon2', label: 'Оружие', className: 'slot-weapon' },
  { slot: 'armor', label: 'Броня', className: 'slot-armor' },
  { slot: 'boots', label: 'Ботинки', className: 'slot-boots' },
  { slot: 'belt', label: 'Пояс', className: 'slot-belt' },
  { slot: 'amulet', label: 'Амулет', className: 'slot-amulet' },
];

type DragSource = { kind: 'grid'; uid: string } | { kind: 'slot'; slot: EquipSlot };

interface DragState {
  source: DragSource;
  item: InvItem;
  grabX: number;
  grabY: number;
  startX: number;
  startY: number;
  moved: boolean;
  ghost: HTMLElement | null;
  pointerId: number;
}

let open = false;
let drag: DragState | null = null;
let hoverX = 0;
let hoverY = 0;
const gridClickHandlers: Array<(uid: string) => boolean> = [];
const slotClickHandlers: Array<(slot: EquipSlot) => boolean> = [];
const gridDropHandlers: Array<(uid: string, clientX: number, clientY: number) => boolean> = [];
const inventoryCloseHandlers: Array<() => void> = [];

export function setInventoryGridHandlers(handlers: {
  click?: (uid: string) => boolean;
  slotClick?: (slot: EquipSlot) => boolean;
  drop?: (uid: string, clientX: number, clientY: number) => boolean;
  close?: () => void;
}): void {
  if (handlers.click) gridClickHandlers.push(handlers.click);
  if (handlers.slotClick) slotClickHandlers.push(handlers.slotClick);
  if (handlers.drop) gridDropHandlers.push(handlers.drop);
  if (handlers.close) inventoryCloseHandlers.push(handlers.close);
}

export function bindInventoryUi(): void {
  const panel = document.getElementById('inventory');
  const equip = document.getElementById('equip-slots');
  const rings = document.getElementById('ring-slots');
  const board = document.getElementById('inv-board');
  if (!panel || !equip || !rings || !board) return;

  equip.innerHTML = EQUIP_SLOTS.map((entry) => slotHtml(entry.slot, entry.label, entry.className)).join('');
  rings.innerHTML = Array.from({ length: 10 }, (_, index) => slotHtml(`ring${index}`, 'Кольцо', 'slot-ring')).join('');
  board.innerHTML = `
    <div class="inv-cells">${'<span></span>'.repeat(GRID_COLS * GRID_ROWS)}</div>
    <div class="inv-items" id="inv-items"></div>
  `;

  panel.addEventListener('pointerdown', onPointerDown);
  panel.addEventListener('pointermove', onInventoryHover);
  panel.addEventListener('pointerleave', () => hideItemTooltip());
  panel.addEventListener('contextmenu', onInventoryContextMenu);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);

  document.getElementById('inventory-btn')?.addEventListener('click', () => toggleInventory());
  window.addEventListener('keydown', (event) => {
    if (event.code !== 'KeyI' || event.repeat) return;
    event.preventDefault();
    toggleInventory();
  });

  onInventoryChange(() => {
    if (drag?.moved) cancelDrag();
    renderInventory();
  });
  renderInventory();
}

export function toggleInventory(force?: boolean): void {
  open = force ?? !open;
  if (open) {
    toggleSkillTree(false);
    toggleQuestJournal(false);
  }
  document.getElementById('inventory')?.classList.toggle('open', open);
  if (!open) {
    cancelDrag();
    hideItemTooltip();
    for (const handler of inventoryCloseHandlers) handler();
  }
  refreshQuestJournal();
}

export function isInventoryOpen(): boolean {
  return open;
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || drag) return;
  const target = event.target as HTMLElement;
  const gridItem = target.closest<HTMLElement>('[data-grid-item]');
  const slotNode = target.closest<HTMLElement>('[data-slot]');

  if (gridItem?.dataset.gridItem) {
    const placed = getGridItems().find((entry) => entry.item.uid === gridItem.dataset.gridItem);
    if (!placed) return;
    const rect = gridItem.getBoundingClientRect();
    beginDrag(event, { kind: 'grid', uid: placed.item.uid }, placed.item, event.clientX - rect.left, event.clientY - rect.top);
    return;
  }

  const slot = slotNode?.dataset.slot as EquipSlot | undefined;
  if (!slot) return;
  const item = getEquipped(slot);
  if (!item || !slotNode) return;
  const rect = slotNode.getBoundingClientRect();
  beginDrag(event, { kind: 'slot', slot }, item, Math.min(CELL / 2, event.clientX - rect.left), Math.min(CELL / 2, event.clientY - rect.top));
}

function beginDrag(event: PointerEvent, source: DragSource, item: InvItem, grabX: number, grabY: number): void {
  event.preventDefault();
  drag = {
    source,
    item,
    grabX,
    grabY,
    startX: event.clientX,
    startY: event.clientY,
    moved: false,
    ghost: null,
    pointerId: event.pointerId,
  };
  (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId);
}

function onPointerMove(event: PointerEvent): void {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const distance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
  if (!drag.moved && distance < DRAG_THRESHOLD) return;
  if (!drag.moved) {
    drag.moved = true;
    hideItemTooltip();
    drag.ghost = createGhost(drag.item);
    document.body.appendChild(drag.ghost);
    markSourceDragging(true);
  }
  moveGhost(event.clientX, event.clientY);
  paintDropPreview(event.clientX, event.clientY);
}

function onPointerUp(event: PointerEvent): void {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const current = drag;
  if (!current.moved) {
    cancelDrag();
    handleClick(current.source);
    return;
  }

  const slot = slotAt(event.clientX, event.clientY);
  const cell = cellAt(event.clientX, event.clientY, current.grabX, current.grabY);
  let placed = false;

  if (current.source.kind === 'grid' && gridDropHandlers.some((handler) => handler(current.source.kind === 'grid' ? current.source.uid : '', event.clientX, event.clientY))) {
    placed = true;
  } else if (slot) {
    if (current.source.kind === 'grid') placed = equipGridItemToSlot(current.source.uid, slot);
    else placed = moveEquippedItem(current.source.slot, slot);
  } else if (cell) {
    if (current.source.kind === 'grid') placed = moveGridItem(current.source.uid, cell.col, cell.row);
    else placed = dropSlotOnGrid(current.source.slot, cell.col, cell.row);
  }

  cancelDrag();
  if (!placed) renderInventory();
}

function onPointerCancel(event: PointerEvent): void {
  if (!drag || event.pointerId !== drag.pointerId) return;
  cancelDrag();
  renderInventory();
}

function handleClick(source: DragSource): void {
  if (source.kind === 'grid') {
    if (gridClickHandlers.some((handler) => handler(source.uid))) return;
    equipFromGrid(source.uid);
    return;
  }
  if (slotClickHandlers.some((handler) => handler(source.slot))) return;
  if (source.slot === 'weapon1' || source.slot === 'weapon2') activateOrUnequip(source.slot);
  else unequipSlot(source.slot);
}

function cancelDrag(): void {
  drag?.ghost?.remove();
  markSourceDragging(false);
  clearDropPreview();
  drag = null;
}

function createGhost(item: InvItem): HTMLElement {
  const ghost = document.createElement('div');
  ghost.className = 'inv-item inv-ghost';
  if (item.weapon) ghost.dataset.weapon = item.weapon;
  ghost.style.width = `${item.width * CELL}px`;
  ghost.style.height = `${item.height * CELL}px`;
  ghost.innerHTML = itemMarkup(item);
  return ghost;
}

function moveGhost(clientX: number, clientY: number): void {
  if (!drag?.ghost) return;
  drag.ghost.style.left = `${clientX - drag.grabX}px`;
  drag.ghost.style.top = `${clientY - drag.grabY}px`;
}

function paintDropPreview(clientX: number, clientY: number): void {
  clearDropPreview();
  if (!drag) return;
  const slot = slotAt(clientX, clientY);
  if (slot) {
    const allowed = drag.source.kind === 'grid'
      ? canEquipGridItem(drag.source.uid, slot)
      : slot === drag.source.slot || canAcceptMove(drag.source.slot, slot);
    document.querySelector(`[data-slot="${slot}"]`)?.classList.add(allowed ? 'drop-ok' : 'drop-bad');
    return;
  }

  const cell = cellAt(clientX, clientY, drag.grabX, drag.grabY);
  if (!cell) return;
  const allowed = drag.source.kind === 'grid'
    ? canPlaceGridItem(drag.source.uid, cell.col, cell.row)
    : canDropSlotOnGrid(drag.source.slot, cell.col, cell.row);
  for (const offset of drag.item.cells) {
    const x = cell.col + offset.x;
    const y = cell.row + offset.y;
    if (x < 0 || y < 0 || x >= GRID_COLS || y >= GRID_ROWS) continue;
    const node = document.querySelectorAll('.inv-cells span')[y * GRID_COLS + x];
    node?.classList.add(allowed ? 'drop-ok' : 'drop-bad');
  }
}

function canAcceptMove(from: EquipSlot, to: EquipSlot): boolean {
  const item = getEquipped(from);
  if (!item) return false;
  if (item.kind === 'ring') {
    if (!to.startsWith('ring')) return false;
    const previous = getEquipped(to);
    return !previous || previous.kind === 'ring';
  }
  if (item.kind === 'armor') {
    if (to !== 'armor') return false;
    const previous = getEquipped(to);
    return !previous || previous.kind === 'armor';
  }
  if (item.kind === 'boots') {
    if (to !== 'boots') return false;
    const previous = getEquipped(to);
    return !previous || previous.kind === 'boots';
  }
  if (item.kind === 'clump' || item.kind === 'ear' || item.kind === 'potion' || item.kind === 'wood' || item.kind === 'ore' || item.kind === 'trophy') return false;
  if (to !== 'weapon1' && to !== 'weapon2') return false;
  const previous = getEquipped(to);
  return !previous || from === 'weapon1' || from === 'weapon2';
}

function clearDropPreview(): void {
  document.querySelectorAll('.drop-ok, .drop-bad').forEach((node) => {
    node.classList.remove('drop-ok', 'drop-bad');
  });
}

function markSourceDragging(active: boolean): void {
  if (!drag) return;
  if (drag.source.kind === 'grid') {
    document.querySelector(`[data-grid-item="${drag.source.uid}"]`)?.classList.toggle('dragging', active);
    return;
  }
  document.querySelector(`[data-slot="${drag.source.slot}"]`)?.classList.toggle('dragging', active);
}

function slotAt(clientX: number, clientY: number): EquipSlot | null {
  const node = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-slot]');
  return (node?.dataset.slot as EquipSlot | undefined) ?? null;
}

function cellAt(clientX: number, clientY: number, grabX: number, grabY: number): { col: number; row: number } | null {
  const board = document.getElementById('inv-board');
  if (!board) return null;
  const rect = board.getBoundingClientRect();
  const cell = rect.width / GRID_COLS;
  const originX = clientX - grabX;
  const originY = clientY - grabY;
  if (originX + dragItemWidth() < rect.left || originY + dragItemHeight() < rect.top) return null;
  if (originX > rect.right || originY > rect.bottom) return null;
  return {
    col: Math.round((originX - rect.left) / cell),
    row: Math.round((originY - rect.top) / cell),
  };
}

function dragItemWidth(): number {
  return (drag?.item.width ?? 1) * CELL;
}

function dragItemHeight(): number {
  return (drag?.item.height ?? 1) * CELL;
}

function onInventoryHover(event: PointerEvent): void {
  hoverX = event.clientX;
  hoverY = event.clientY;
  if (drag?.moved) {
    hideItemTooltip();
    return;
  }
  updateInventoryTooltip(event.target as HTMLElement | null, event.clientX, event.clientY);
}

function updateInventoryTooltip(target: HTMLElement | null, clientX: number, clientY: number): void {
  if (!open) {
    hideItemTooltip();
    return;
  }
  const node = target ?? (document.elementFromPoint(clientX, clientY) as HTMLElement | null);
  const gridItem = node?.closest<HTMLElement>('[data-grid-item]');
  if (gridItem?.dataset.gridItem) {
    const placed = getGridItems().find((entry) => entry.item.uid === gridItem.dataset.gridItem);
    if (placed) {
      showItemTooltip(itemInfo(placed.item), clientX, clientY);
      return;
    }
  }

  const slotNode = node?.closest<HTMLElement>('[data-slot]');
  const slot = slotNode?.dataset.slot as EquipSlot | undefined;
  const item = slot ? getEquipped(slot) : null;
  if (item) {
    showItemTooltip(itemInfo(item), clientX, clientY);
    return;
  }
  hideItemTooltip();
}

function onInventoryContextMenu(event: MouseEvent): void {
  event.preventDefault();
  const target = event.target as HTMLElement | null;
  const gridItem = target?.closest<HTMLElement>('[data-grid-item]');
  if (!gridItem?.dataset.gridItem) return;
  const placed = findGridItem(gridItem.dataset.gridItem);
  if (!placed || placed.item.kind !== 'potion') return;
  if(goServer){void goChange('drink');return} if (!consumeGridItem(placed.item.uid)) return;
  startCourage();
}

function renderInventory(): void {
  for (const entry of EQUIP_SLOTS) paintSlot(entry.slot);
  for (let index = 0; index < 10; index += 1) paintSlot(`ring${index}`);

  const items = document.getElementById('inv-items');
  if (!items) return;
  items.innerHTML = getGridItems()
    .map((placed) => {
      const weapon = placed.item.weapon ? ` data-weapon="${placed.item.weapon}"` : '';
      const rare = placed.item.quality === 'rare' ? ' rare' : '';
      const trash = placed.item.trash ? ' trash' : '';
      return `<button type="button" class="inv-item${rare}${trash}" data-grid-item="${placed.item.uid}"${weapon} style="left:${placed.col * CELL}px;top:${placed.row * CELL}px;width:${placed.item.width * CELL}px;height:${placed.item.height * CELL}px;clip-path:${itemClipPath(placed.item)}">${itemMarkup(placed.item)}</button>`;
    })
    .join('');
  if (open && !drag?.moved) updateInventoryTooltip(null, hoverX, hoverY);
}

function paintSlot(slot: EquipSlot): void {
  const node = document.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
  if (!node) return;
  const item = getEquipped(slot);
  const active = (slot === 'weapon1' || slot === 'weapon2') && getActiveSlot() === slot && Boolean(item);
  node.classList.toggle('filled', Boolean(item));
  node.classList.toggle('active', active);
  node.classList.toggle('rare', item?.quality === 'rare');
  node.classList.toggle('trash', Boolean(item?.trash));
  node.innerHTML = item ? itemHtml(item) : `<span>${node.dataset.label ?? ''}</span>`;
}

function slotHtml(slot: EquipSlot, label: string, className: string): string {
  return `<button type="button" class="equip-slot ${className}" data-slot="${slot}" data-label="${label}"><span>${label}</span></button>`;
}

function itemHtml(item: InvItem): string {
  const count = item.count > 1 ? `<b class="inv-count">${item.count}</b>` : '';
  return `<img src="/assets/dungeon/${item.texture}.png" alt="${item.name}" draggable="false"><span>${item.name}</span>${count}`;
}

function itemClipPath(item: InvItem): string {
  const parts = item.cells.map((cell) => {
    const x = cell.x * CELL;
    const y = cell.y * CELL;
    return `M${x} ${y}h${CELL}v${CELL}h-${CELL}z`;
  });
  return `path('${parts.join(' ')}')`;
}

function itemMarkup(item: InvItem): string {
  const cells = item.cells
    .map((cell) => `<i style="left:${cell.x * CELL}px;top:${cell.y * CELL}px"></i>`)
    .join('');
  const count = item.count > 1 ? `<b class="inv-count">${item.count}</b>` : '';
  const texture = item.weapon === 'pickaxe' ? 'weapon_pickaxe_inv' : item.texture;
  return `${cells}<img src="/assets/dungeon/${texture}.png" alt="${item.name}" draggable="false">${count}`;
}
import {goServer} from './goLink';
import {goChange} from './character';
