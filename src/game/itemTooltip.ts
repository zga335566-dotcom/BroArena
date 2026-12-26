import type { ItemInfo } from './itemInfo';

let tooltip: HTMLElement | null = null;

export function bindItemTooltip(): void {
  tooltip = document.getElementById('item-tooltip');
}

export function showItemTooltip(info: ItemInfo, clientX: number, clientY: number): void {
  const node = tooltip ?? document.getElementById('item-tooltip');
  if (!node) return;
  tooltip = node;
  node.innerHTML = `
    <strong class="${info.quality === 'rare' ? 'rare' : info.unique ? 'unique' : ''}">${info.name}</strong>
    ${info.lines.map((line) => `<p>${line}</p>`).join('')}
  `;
  node.classList.remove('hidden');
  placeTooltip(node, clientX, clientY);
}

export function hideItemTooltip(): void {
  const node = tooltip ?? document.getElementById('item-tooltip');
  if (!node) return;
  tooltip = node;
  node.classList.add('hidden');
}

function placeTooltip(node: HTMLElement, clientX: number, clientY: number): void {
  const pad = 14;
  const rect = node.getBoundingClientRect();
  let left = clientX + 16;
  let top = clientY + 18;
  if (left + rect.width + pad > window.innerWidth) left = clientX - rect.width - 16;
  if (top + rect.height + pad > window.innerHeight) top = clientY - rect.height - 16;
  node.style.left = `${Math.max(pad, left)}px`;
  node.style.top = `${Math.max(pad, top)}px`;
}
