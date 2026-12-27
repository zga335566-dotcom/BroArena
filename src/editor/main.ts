import '../style.css';
import './editor.css';
import { ASSET_ROOT, FRAME_KEYS } from '../game/assets';
import {
  clearDraft,
  createEmptyMap,
  fetchLocationMap,
  floorKey,
  isWall,
  MAP_ID_PATTERN,
  loadEditorIndex,
  parseLocationMap,
  parseMapIndex,
  readDraft,
  readJsonResponse,
  rememberActiveMap,
  resizeMap,
  slugifyMapName,
  wallKey,
  writeDraft,
  writeSavedIndex,
  type LocationMap,
  type MapIndex,
  type MapObject,
} from '../game/maps';
import { PROPS, PROP_LIST, TILE, tileCenter, type PropType } from '../game/props';

type Tool = 'wall' | 'floor' | 'place' | 'select' | 'erase';

const canvas = document.querySelector<HTMLCanvasElement>('#map-canvas');
const statusLine = document.querySelector('#status-line');
const mapList = document.querySelector('#map-list');
const palette = document.querySelector('#palette');
const playLink = document.querySelector<HTMLAnchorElement>('#play-link');
const nameInput = document.querySelector<HTMLInputElement>('#map-name');
const widthInput = document.querySelector<HTMLInputElement>('#map-width');
const heightInput = document.querySelector<HTMLInputElement>('#map-height');
const collisionToggle = document.querySelector<HTMLInputElement>('#collision-toggle');

if (!canvas || !statusLine || !mapList || !palette || !playLink || !nameInput || !widthInput || !heightInput || !collisionToggle) {
  throw new Error('Редактор не собрал интерфейс.');
}

const view = canvas;
const status = statusLine;
const mapsNode = mapList;
const paletteNode = palette;
const playNode = playLink;
const nameNode = nameInput;
const widthNode = widthInput;
const heightNode = heightInput;
const collisionNode = collisionToggle;
const ctx = view.getContext('2d');
if (!ctx) throw new Error('Браузер не дал холст для редактора.');
const context = ctx;

const images = new Map<string, HTMLImageElement>();
let index: MapIndex = { default: 'first-hall', maps: [] };
let map: LocationMap | null = null;
let tool: Tool = 'place';
let selectedProp: PropType = 'column';
let selectedObjectId: string | null = null;
let zoom = 3;
let panX = 24;
let panY = 24;
let painting = false;
let panning = false;
let lastPan = { x: 0, y: 0 };
let hover: { x: number; y: number } | null = null;
let undoStack: string[] = [];
let dirty = false;
let diskSaveAvailable = false;

void boot();

async function boot(): Promise<void> {
  try {
    await loadImages();
    diskSaveAvailable = await probeDiskSave();
    index = await loadIndex();
    renderMapList();
    renderPalette();
    bindUi();
    const first = new URLSearchParams(location.search).get('map') ?? index.default;
    await openMap(first);
    resizeCanvas();
    draw();
  } catch (error) {
    setStatus(error instanceof Error ? error.message : 'Редактор не открылся.');
  }
}

async function loadImages(): Promise<void> {
  await Promise.all(FRAME_KEYS.map((key) => new Promise<void>((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      images.set(key, image);
      resolve();
    };
    image.onerror = () => reject(new Error(`Не загрузился спрайт ${key}`));
    image.src = `${ASSET_ROOT}/${key}.png`;
  })));
}

async function probeDiskSave(): Promise<boolean> {
  try {
    const response = await fetch('/api/maps', { method: 'GET', cache: 'no-store' });
    parseMapIndex(await readJsonResponse(response));
    return true;
  } catch {
    return false;
  }
}

async function loadIndex(): Promise<MapIndex> {
  if (diskSaveAvailable) {
    const response = await fetch('/api/maps', { cache: 'no-store' });
    return parseMapIndex(await readJsonResponse(response));
  }
  return loadEditorIndex();
}

async function openMap(id: string): Promise<void> {
  const draft = readDraft(id);
  map = draft ?? await fetchLocationMap(id);
  selectedObjectId = null;
  undoStack = [];
  dirty = Boolean(draft);
  rememberActiveMap(map.id);
  syncForm();
  updatePlayLink();
  setStatus(draft
    ? `Открыта сохранённая локация «${map.name}».`
    : `Открыта локация «${map.name}».`);
  renderMapList();
  draw();
}

function bindUi(): void {
  window.addEventListener('resize', () => {
    resizeCanvas();
    draw();
  });

  document.querySelector('#tool-row')?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest('button');
    const next = button?.dataset.tool as Tool | undefined;
    if (!next) return;
    tool = next;
    document.querySelectorAll('#tool-row button').forEach((node) => {
      node.classList.toggle('active', node === button);
    });
  });

  collisionNode.addEventListener('change', draw);
  nameNode.addEventListener('change', () => {
    if (!map) return;
    pushUndo();
    map.name = nameNode.value.trim() || map.name;
    markDirty();
    renderMapList();
    draw();
  });

  document.querySelector('#save-btn')?.addEventListener('click', () => void saveMap());
  playNode.addEventListener('click', (event) => {
    event.preventDefault();
    void playCurrentMap();
  });
  document.querySelector('#download-btn')?.addEventListener('click', downloadMap);
  document.querySelector('#undo-btn')?.addEventListener('click', undo);
  document.querySelector('#new-map-btn')?.addEventListener('click', () => void createMap());
  document.querySelector('#resize-btn')?.addEventListener('click', applyResize);
  document.querySelector('#reset-btn')?.addEventListener('click', () => void resetMap());
  document.querySelector('#delete-map-btn')?.addEventListener('click', () => void deleteMap());

  view.addEventListener('pointerdown', onPointerDown);
  view.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', () => {
    painting = false;
    panning = false;
  });
  view.addEventListener('wheel', onWheel, { passive: false });
  view.addEventListener('contextmenu', (event) => event.preventDefault());

  window.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLInputElement) return;
    if ((event.ctrlKey || event.metaKey) && event.code === 'KeyZ') {
      event.preventDefault();
      undo();
    }
    if ((event.ctrlKey || event.metaKey) && event.code === 'KeyS') {
      event.preventDefault();
      void saveMap();
    }
    if (event.code === 'Delete' || event.code === 'Backspace') removeSelected();
  });
}

function renderMapList(): void {
  mapsNode.replaceChildren();
  for (const entry of index.maps) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = entry.id === map?.id ? map.name : entry.name;
    button.classList.toggle('active', entry.id === map?.id);
    button.addEventListener('click', () => void openMap(entry.id));
    item.append(button);
    mapsNode.append(item);
  }
}

function renderPalette(): void {
  paletteNode.replaceChildren();
  let currentGroup = '';
  for (const prop of PROP_LIST) {
    if (prop.group !== currentGroup) {
      currentGroup = prop.group;
      const title = document.createElement('p');
      title.className = 'palette-group';
      title.textContent = currentGroup;
      paletteNode.append(title);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'palette-item';
    button.classList.toggle('active', prop.type === selectedProp);
    const image = document.createElement('img');
    image.src = `${ASSET_ROOT}/${prop.texture}.png`;
    image.alt = '';
    const label = document.createElement('span');
    label.textContent = prop.name;
    button.append(image, label);
    button.addEventListener('click', () => {
      selectedProp = prop.type;
      tool = 'place';
      document.querySelectorAll('#tool-row button').forEach((node) => {
        node.classList.toggle('active', (node as HTMLButtonElement).dataset.tool === 'place');
      });
      renderPalette();
    });
    paletteNode.append(button);
  }
}

function syncForm(): void {
  if (!map) return;
  nameNode.value = map.name;
  widthNode.value = String(map.width);
  heightNode.value = String(map.height);
}

function updatePlayLink(): void {
  if (!map) return;
  playNode.href = `/?map=${encodeURIComponent(map.id)}&preview=1`;
}

async function playCurrentMap(): Promise<void> {
  const saved = await saveMap();
  if (!saved || !map) return;
  rememberActiveMap(map.id);
  window.location.href = `/?map=${encodeURIComponent(map.id)}&preview=1`;
}

function resizeCanvas(): void {
  const rect = view.getBoundingClientRect();
  view.width = Math.max(1, Math.floor(rect.width));
  view.height = Math.max(1, Math.floor(rect.height));
}

function draw(): void {
  context.imageSmoothingEnabled = false;
  context.fillStyle = '#0d0a08';
  context.fillRect(0, 0, view.width, view.height);
  if (!map) return;

  context.save();
  context.translate(panX, panY);
  context.scale(zoom, zoom);

  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      const key = isWall(map, x, y) ? wallKey(map, x, y) : floorKey(x, y);
      drawImage(key, x * TILE, y * TILE, TILE, TILE);
    }
  }

  const ordered = [...map.objects].sort((a, b) => a.y - b.y);
  for (const object of ordered) drawObject(object);

  if (collisionNode.checked) drawCollisions();

  context.strokeStyle = 'rgba(243, 230, 208, 0.12)';
  context.lineWidth = 1 / zoom;
  for (let x = 0; x <= map.width; x += 1) {
    context.beginPath();
    context.moveTo(x * TILE, 0);
    context.lineTo(x * TILE, map.height * TILE);
    context.stroke();
  }
  for (let y = 0; y <= map.height; y += 1) {
    context.beginPath();
    context.moveTo(0, y * TILE);
    context.lineTo(map.width * TILE, y * TILE);
    context.stroke();
  }

  if (hover) {
    context.strokeStyle = '#d7a15a';
    context.lineWidth = 1 / zoom;
    context.strokeRect(hover.x * TILE + 0.5, hover.y * TILE + 0.5, TILE - 1, TILE - 1);
  }

  context.restore();
}

function drawObject(object: MapObject): void {
  const def = PROPS[object.type];
  const image = images.get(def.texture);
  if (!image) return;
  const width = image.width * def.scale;
  const height = image.height * def.scale;
  const x = tileCenter(object.x) - width / 2;
  const y = tileCenter(object.y) + def.offsetY - height / 2;
  context.drawImage(image, x, y, width, height);
  if (object.id === selectedObjectId) {
    context.strokeStyle = '#7dba6a';
    context.lineWidth = 1 / zoom;
    context.strokeRect(object.x * TILE + 0.5, object.y * TILE + 0.5, TILE - 1, TILE - 1);
  }
}

function drawCollisions(): void {
  if (!map) return;
  context.fillStyle = 'rgba(196, 91, 69, 0.35)';
  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      if (isWall(map, x, y)) context.fillRect(x * TILE, y * TILE, TILE, TILE);
    }
  }
  for (const object of map.objects) {
    const def = PROPS[object.type];
    if (!def.solid) continue;
    if (def.collision) {
      context.fillRect(object.x * TILE, object.y * TILE, def.collision.width, def.collision.height);
    } else {
      context.fillRect(object.x * TILE, object.y * TILE, TILE, TILE);
    }
  }
}

function drawImage(key: string, x: number, y: number, width: number, height: number): void {
  const image = images.get(key);
  if (image) context.drawImage(image, x, y, width, height);
}

function onPointerDown(event: PointerEvent): void {
  view.setPointerCapture(event.pointerId);
  if (event.button === 1 || event.button === 2 && event.shiftKey) {
    panning = true;
    lastPan = { x: event.clientX, y: event.clientY };
    return;
  }
  const cell = cellFromEvent(event);
  if (!cell || !map) return;
  hover = cell;
  if (event.button === 2 || tool === 'erase') {
    pushUndo();
    eraseCell(cell.x, cell.y);
    painting = true;
    return;
  }
  if (event.button !== 0) return;
  if (tool === 'select') {
    selectedObjectId = objectAt(cell.x, cell.y)?.id ?? null;
    painting = Boolean(selectedObjectId);
    if (painting) pushUndo();
    draw();
    return;
  }
  pushUndo();
  paintCell(cell.x, cell.y);
  painting = true;
}

function onPointerMove(event: PointerEvent): void {
  if (panning) {
    panX += event.clientX - lastPan.x;
    panY += event.clientY - lastPan.y;
    lastPan = { x: event.clientX, y: event.clientY };
    draw();
    return;
  }
  const cell = cellFromEvent(event);
  hover = cell;
  if (painting && cell && map) {
    if (tool === 'erase' || event.buttons === 2) eraseCell(cell.x, cell.y);
    else if (tool === 'wall' || tool === 'floor') paintCell(cell.x, cell.y);
  }
  if (tool === 'select' && painting && selectedObjectId && cell && map) {
    moveSelected(cell.x, cell.y);
  }
  draw();
  if (cell) setStatus(`Клетка ${cell.x}, ${cell.y}. ${toolLabel()} ${monsterCountLabel()}`);
}

function onWheel(event: WheelEvent): void {
  event.preventDefault();
  const next = Math.min(6, Math.max(2, zoom + (event.deltaY > 0 ? -1 : 1)));
  if (next === zoom) return;
  const rect = view.getBoundingClientRect();
  const mx = event.clientX - rect.left;
  const my = event.clientY - rect.top;
  const worldX = (mx - panX) / zoom;
  const worldY = (my - panY) / zoom;
  zoom = next;
  panX = mx - worldX * zoom;
  panY = my - worldY * zoom;
  draw();
}

function paintCell(x: number, y: number): void {
  if (!map) return;
  if (tool === 'wall' || tool === 'floor') {
    setTile(x, y, tool === 'wall' ? '#' : '.');
    markDirty();
    draw();
    return;
  }
  if (tool !== 'place') return;
  placeProp(selectedProp, x, y);
}

function eraseCell(x: number, y: number): void {
  if (!map) return;
  const existing = objectAt(x, y);
  if (existing) {
    map.objects = map.objects.filter((object) => object.id !== existing.id);
    if (selectedObjectId === existing.id) selectedObjectId = null;
  } else if (!isWall(map, x, y)) {
    setTile(x, y, '.');
  } else {
    setTile(x, y, '.');
  }
  markDirty();
  draw();
}

function placeProp(type: PropType, x: number, y: number): void {
  if (!map) return;
  if (isWall(map, x, y) && type !== 'banner' && type !== 'door') {
    setStatus('Этот предмет ставится на пол.');
    return;
  }
  const def = PROPS[type];
  map.objects = map.objects.filter((object) => !(object.x === x && object.y === y));
  if (def.unique) map.objects = map.objects.filter((object) => object.type !== type);
  const object = { id: `${type}-${Date.now()}`, type, x, y };
  map.objects.push(object);
  selectedObjectId = object.id;
  markDirty();
  if (type === 'goblin') {
    const count = map.objects.filter((item) => item.type === 'goblin').length;
    setStatus(`Гоблинов на карте: ${count}.`);
  }
  draw();
}

function moveSelected(x: number, y: number): void {
  if (!map || !selectedObjectId) return;
  const object = map.objects.find((item) => item.id === selectedObjectId);
  if (!object) return;
  if (map.objects.some((item) => item.id !== object.id && item.x === x && item.y === y)) return;
  object.x = x;
  object.y = y;
  markDirty();
}

function removeSelected(): void {
  if (!map || !selectedObjectId) return;
  pushUndo();
  map.objects = map.objects.filter((object) => object.id !== selectedObjectId);
  selectedObjectId = null;
  markDirty();
  draw();
}

function objectAt(x: number, y: number): MapObject | undefined {
  return map?.objects.find((object) => object.x === x && object.y === y);
}

function setTile(x: number, y: number, value: '#' | '.'): void {
  if (!map) return;
  const row = map.tiles[y];
  map.tiles[y] = `${row.slice(0, x)}${value}${row.slice(x + 1)}`;
  if (value === '#') {
    map.objects = map.objects.filter((object) => object.x !== x || object.y !== y || object.type === 'banner' || object.type === 'door');
  }
}

function cellFromEvent(event: PointerEvent): { x: number; y: number } | null {
  if (!map) return null;
  const rect = view.getBoundingClientRect();
  const x = Math.floor(((event.clientX - rect.left) - panX) / zoom / TILE);
  const y = Math.floor(((event.clientY - rect.top) - panY) / zoom / TILE);
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null;
  return { x, y };
}

function applyResize(): void {
  if (!map) return;
  pushUndo();
  map = resizeMap(map, Number(widthNode.value), Number(heightNode.value));
  syncForm();
  markDirty();
  draw();
}

async function createMap(): Promise<void> {
  const name = window.prompt('Название новой локации', 'Новая локация');
  if (!name) return;
  let id = slugifyMapName(name);
  let suffix = 2;
  while (index.maps.some((entry) => entry.id === id) || !MAP_ID_PATTERN.test(id)) {
    id = `${slugifyMapName(name)}-${suffix}`;
    suffix += 1;
  }
  const created = createEmptyMap(id, name.trim());
  index.maps.push({ id, name: created.name, file: `${id}.json` });
  index.default = id;
  writeDraft(created);
  writeSavedIndex(index);
  rememberActiveMap(id);
  if (diskSaveAvailable) {
    const response = await fetch('/api/maps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(created),
    });
    parseLocationMap(await readJsonResponse(response));
    index = await loadIndex();
  }
  await openMap(id);
}

async function saveMap(): Promise<boolean> {
  if (!map) return false;
  try {
    const parsed = parseLocationMap(map);
    if (!parsed.objects.some((object) => object.type === 'player')) {
      setStatus('Поставьте рыцаря: без него локацию нельзя запустить.');
      return false;
    }
    writeDraft(parsed);
    rememberActiveMap(parsed.id);
    const entry = index.maps.find((item) => item.id === parsed.id);
    if (entry) entry.name = parsed.name;
    index.default = parsed.id;
    writeSavedIndex(index);
    if (diskSaveAvailable) {
      const response = await fetch(`/api/maps/${parsed.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      parseLocationMap(await readJsonResponse(response));
      index = await loadIndex();
      dirty = false;
      setStatus(`Локация «${parsed.name}» сохранена. Игра откроет эту расстановку.`);
    } else {
      dirty = false;
      setStatus(`Локация «${parsed.name}» сохранена в этом браузере. Игра откроет эту расстановку.`);
    }
    renderMapList();
    updatePlayLink();
    return true;
  } catch (error) {
    setStatus(error instanceof Error ? error.message : 'Не получилось сохранить локацию.');
    return false;
  }
}

function downloadMap(): void {
  if (!map) return;
  const blob = new Blob([`${JSON.stringify(map, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${map.id}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

async function resetMap(): Promise<void> {
  if (!map) return;
  clearDraft(map.id);
  map = await fetchLocationMap(map.id);
  dirty = false;
  undoStack = [];
  syncForm();
  setStatus(`Локация «${map.name}» снова взята из файла.`);
  draw();
}

async function deleteMap(): Promise<void> {
  if (!map) return;
  if (index.maps.length < 2) {
    setStatus('Последнюю локацию удалить нельзя.');
    return;
  }
  if (!window.confirm(`Удалить локацию «${map.name}»?`)) return;
  const id = map.id;
  clearDraft(id);
  index.maps = index.maps.filter((entry) => entry.id !== id);
  if (index.default === id) index.default = index.maps[0].id;
  writeSavedIndex(index);
  rememberActiveMap(index.default);
  if (diskSaveAvailable) {
    const response = await fetch(`/api/maps/${id}`, { method: 'DELETE' });
    await readJsonResponse(response);
    index = await loadIndex();
  }
  await openMap(index.default);
}

function undo(): void {
  const previous = undoStack.pop();
  if (!previous) return;
  map = parseLocationMap(JSON.parse(previous));
  selectedObjectId = null;
  syncForm();
  markDirty();
  renderMapList();
  draw();
}

function pushUndo(): void {
  if (!map) return;
  undoStack.push(JSON.stringify(map));
  if (undoStack.length > 60) undoStack.shift();
}

function markDirty(): void {
  dirty = true;
  if (map) writeDraft(map);
}

function setStatus(text: string): void {
  status.textContent = dirty ? `${text} Есть несохранённые правки.` : text;
}

function monsterCountLabel(): string {
  if (!map) return '';
  const count = map.objects.filter((object) => object.type === 'goblin').length;
  return `Гоблинов: ${count}.`;
}

function toolLabel(): string {
  if (tool === 'wall') return 'Рисуем стены.';
  if (tool === 'floor') return 'Рисуем пол.';
  if (tool === 'place') return `Ставим: ${PROPS[selectedProp].name}.`;
  if (tool === 'select') return 'Выбор и перенос предмета.';
  return 'Ластик.';
}
