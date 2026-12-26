import { TILE } from './props';
import type { LocationMap } from './mapFormat';
import type { VillageHouse } from './village';
import { toggleQuestJournal } from './questJournalUi';

export interface MapMarker {
  x: number;
  y: number;
  color: string;
  size?: number;
}

export interface MapQuestMark {
  x: number;
  y: number;
  symbol: '!' | '?';
  color: string;
  blink?: boolean;
}

export interface MapViewState {
  map: LocationMap;
  playerX: number;
  playerY: number;
  playerFacing: number;
  viewX: number;
  viewY: number;
  viewW: number;
  viewH: number;
  trunks?: Set<string>;
  houses?: readonly VillageHouse[];
  remotes?: Array<{ x: number; y: number }>;
  questMarks?: MapQuestMark[];
}

const TILE_COLORS: Record<string, [number, number, number]> = {
  '#': [28, 22, 18],
  '.': [118, 98, 78],
  ',': [34, 98, 26],
  '=': [176, 132, 76],
  v: [62, 128, 46],
};

let open = false;
let bound = false;
let staticKey = '';
let staticCanvas: HTMLCanvasElement | null = null;
let latest: MapViewState | null = null;

export function bindMapUi(): void {
  if (bound) return;
  bound = true;
  document.getElementById('minimap')?.addEventListener('click', () => toggleMap(true));
  document.getElementById('map-btn')?.addEventListener('click', () => toggleMap());
  document.getElementById('world-map-close')?.addEventListener('click', () => toggleMap(false));
  document.getElementById('world-map')?.addEventListener('click', (event) => {
    if (event.target === event.currentTarget) toggleMap(false);
  });
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.code === 'KeyM') {
      event.preventDefault();
      toggleMap();
      return;
    }
    if (event.code === 'Escape' && open) {
      event.preventDefault();
      toggleMap(false);
    }
  });
  window.addEventListener('resize', () => {
    if (latest) drawMaps(latest);
  });
}

export function toggleMap(force?: boolean): void {
  open = force ?? !open;
  if (open) toggleQuestJournal(false);
  document.getElementById('world-map')?.classList.toggle('hidden', !open);
  if (open && latest) drawMaps(latest);
}

export function isMapOpen(): boolean {
  return open;
}

export function clearMapUi(): void {
  latest = null;
  staticKey = '';
  staticCanvas = null;
  toggleMap(false);
}

export function updateMapUi(state: MapViewState): void {
  latest = state;
  const hud = document.getElementById('hud');
  if (!hud || hud.classList.contains('hidden')) return;
  drawMaps(state);
}

function drawMaps(state: MapViewState): void {
  ensureStaticMap(state);
  const mini = document.getElementById('minimap-canvas') as HTMLCanvasElement | null;
  if (mini) paintMinimap(mini, state);
  if (!open) return;
  const full = document.getElementById('world-map-canvas') as HTMLCanvasElement | null;
  const title = document.getElementById('world-map-title');
  if (title) title.textContent = state.map.name;
  if (full) {
    const maxW = Math.max(240, Math.floor(window.innerWidth * 0.82));
    const maxH = Math.max(180, Math.floor(window.innerHeight * 0.72));
    paintView(full, state, maxW, maxH, true);
  }
}

function ensureStaticMap(state: MapViewState): void {
  const key = `${state.map.id}:${state.map.width}x${state.map.height}:${state.trunks?.size ?? 0}:${state.houses?.length ?? 0}`;
  if (staticCanvas && staticKey === key) return;
  staticKey = key;
  staticCanvas = document.createElement('canvas');
  staticCanvas.width = state.map.width;
  staticCanvas.height = state.map.height;
  const ctx = staticCanvas.getContext('2d');
  if (!ctx) return;
  const image = ctx.createImageData(state.map.width, state.map.height);
  for (let y = 0; y < state.map.height; y += 1) {
    for (let x = 0; x < state.map.width; x += 1) {
      const tile = state.map.tiles[y]?.[x] ?? '#';
      const color = state.trunks?.has(`${x},${y}`)
        ? [18, 72, 28]
        : TILE_COLORS[tile] ?? TILE_COLORS['.'];
      const i = (y * state.map.width + x) * 4;
      image.data[i] = color[0];
      image.data[i + 1] = color[1];
      image.data[i + 2] = color[2];
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  if (state.houses) {
    ctx.fillStyle = '#8a5a32';
    for (const house of state.houses) ctx.fillRect(house.x, house.y, house.w, house.h);
  }
  for (const object of state.map.objects) {
    if (object.type === 'column') ctx.fillStyle = '#6d6258';
    else if (object.type === 'crate') ctx.fillStyle = '#a56a32';
    else if (object.type === 'door') ctx.fillStyle = '#f0c36a';
    else if (object.type === 'portal') ctx.fillStyle = '#6ec8ff';
    else if (object.type === 'chest') ctx.fillStyle = '#e0b84a';
    else continue;
    ctx.fillRect(object.x, object.y, 1, 1);
  }
}

function paintMinimap(canvas: HTMLCanvasElement, state: MapViewState): void {
  if (!staticCanvas) return;
  const viewTilesW = Math.max(8, state.viewW / TILE);
  const viewTilesH = Math.max(6, state.viewH / TILE);
  const tilesW = Math.min(state.map.width, viewTilesW * 2);
  const tilesH = Math.min(state.map.height, viewTilesH * 2);
  const maxW = 168;
  const maxH = 120;
  const scale = Math.min(maxW / tilesW, maxH / tilesH);
  const width = Math.max(1, Math.round(tilesW * scale));
  const height = Math.max(1, Math.round(tilesH * scale));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const srcX = clamp(state.playerX / TILE - tilesW / 2, 0, Math.max(0, state.map.width - tilesW));
  const srcY = clamp(state.playerY / TILE - tilesH / 2, 0, Math.max(0, state.map.height - tilesH));
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#120e0b';
  ctx.fillRect(0, 0, width, height);

  const clipX = Math.max(0, srcX);
  const clipY = Math.max(0, srcY);
  const clipR = Math.min(state.map.width, srcX + tilesW);
  const clipB = Math.min(state.map.height, srcY + tilesH);
  if (clipR > clipX && clipB > clipY) {
    ctx.drawImage(
      staticCanvas,
      clipX,
      clipY,
      clipR - clipX,
      clipB - clipY,
      ((clipX - srcX) / tilesW) * width,
      ((clipY - srcY) / tilesH) * height,
      ((clipR - clipX) / tilesW) * width,
      ((clipB - clipY) / tilesH) * height,
    );
  }

  const viewLeft = ((state.viewX / TILE - srcX) / tilesW) * width;
  const viewTop = ((state.viewY / TILE - srcY) / tilesH) * height;
  const viewWidth = (state.viewW / TILE / tilesW) * width;
  const viewHeight = (state.viewH / TILE / tilesH) * height;
  ctx.strokeStyle = 'rgba(243, 230, 208, 0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(viewLeft + 0.5, viewTop + 0.5, Math.max(1, viewWidth - 1), Math.max(1, viewHeight - 1));

  drawMarkers(ctx, state, (x, y) => ({
    x: ((x / TILE - srcX) / tilesW) * width,
    y: ((y / TILE - srcY) / tilesH) * height,
  }), Math.max(4, scale * 0.9), false);
}

function paintView(
  canvas: HTMLCanvasElement,
  state: MapViewState,
  maxW: number,
  maxH: number,
  large: boolean,
): void {
  if (!staticCanvas) return;
  const scale = Math.min(maxW / state.map.width, maxH / state.map.height);
  const width = Math.max(1, Math.round(state.map.width * scale));
  const height = Math.max(1, Math.round(state.map.height * scale));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(staticCanvas, 0, 0, width, height);
  const tilePx = width / state.map.width;
  drawMarkers(ctx, state, (x, y) => ({
    x: (x / TILE / state.map.width) * width,
    y: (y / TILE / state.map.height) * height,
  }), Math.max(large ? 8 : 4, tilePx * (large ? 0.85 : 0.7)), large);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function drawMarkers(
  ctx: CanvasRenderingContext2D,
  state: MapViewState,
  project: (x: number, y: number) => { x: number; y: number },
  playerSize: number,
  large: boolean,
): void {
  const markers: MapMarker[] = [];
  for (const remote of state.remotes ?? []) {
    markers.push({ x: remote.x, y: remote.y, color: '#ff4a4a', size: large ? 5 : 3 });
  }
  for (const marker of markers) {
    const point = project(marker.x, marker.y);
    if (point.x < -4 || point.y < -4 || point.x > ctx.canvas.width + 4 || point.y > ctx.canvas.height + 4) continue;
    const size = marker.size ?? 4;
    ctx.fillStyle = '#140f0c';
    ctx.fillRect(point.x - size / 2 - 1, point.y - size / 2 - 1, size + 2, size + 2);
    ctx.fillStyle = marker.color;
    ctx.fillRect(point.x - size / 2, point.y - size / 2, size, size);
  }
  const now = Date.now();
  const blink = 0.28 + ((Math.sin(now / 140) + 1) / 2) * 0.72;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${large ? 13 : 10}px "Trebuchet MS", "Segoe UI", sans-serif`;
  for (const mark of state.questMarks ?? []) {
    const point = project(mark.x, mark.y);
    if (point.x < -8 || point.y < -8 || point.x > ctx.canvas.width + 8 || point.y > ctx.canvas.height + 8) continue;
    ctx.globalAlpha = mark.blink ? blink : 1;
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#140f0c';
    ctx.strokeText(mark.symbol, point.x, point.y - (large ? 8 : 5));
    ctx.fillStyle = mark.color;
    ctx.fillText(mark.symbol, point.x, point.y - (large ? 8 : 5));
    ctx.globalAlpha = 1;
  }
  const player = project(state.playerX, state.playerY);
  if (player.x >= -8 && player.y >= -8 && player.x <= ctx.canvas.width + 8 && player.y <= ctx.canvas.height + 8) {
    if (large) drawPlayerCursor(ctx, player.x, player.y, state.playerFacing, Math.max(12, playerSize * 1.35));
    else {
      ctx.fillStyle = '#140f0c';
      ctx.fillRect(player.x - playerSize / 2 - 1, player.y - playerSize / 2 - 1, playerSize + 2, playerSize + 2);
      ctx.fillStyle = '#7dffb3';
      ctx.fillRect(player.x - playerSize / 2, player.y - playerSize / 2, playerSize, playerSize);
    }
  }
}

function drawPlayerCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: number,
  size: number,
): void {
  const dir = facing < 0 ? -1 : 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.72, -size * 0.62);
  ctx.lineTo(-size * 0.28, 0);
  ctx.lineTo(-size * 0.72, size * 0.62);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#140f0c';
  ctx.stroke();
  ctx.fillStyle = '#7dffb3';
  ctx.fill();
  ctx.restore();
}
