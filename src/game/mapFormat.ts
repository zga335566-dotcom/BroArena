import { isPropType, type PropType } from './props.ts';

export const MAP_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MIN_MAP_SIZE = 8;
export const MAX_MAP_SIZE = 640;
export const EDITOR_MAX_MAP_SIZE = 48;
export const FOREST_MAP_ID = 'dense-forest';
export const ARENA_MAP_ID = 'wave-arena';
export const TEST_ARENA_MAP_ID = 'test-arena';

export interface MapObject {
  id: string;
  type: PropType;
  x: number;
  y: number;
}

export interface LocationMap {
  id: string;
  name: string;
  width: number;
  height: number;
  tiles: string[];
  objects: MapObject[];
}

export interface MapIndexEntry {
  id: string;
  name: string;
  file: string;
}

export interface MapIndex {
  default: string;
  maps: MapIndexEntry[];
}

export function isWall(map: LocationMap, x: number, y: number): boolean {
  if (y < 0 || x < 0 || y >= map.height || x >= map.width) return true;
  return map.tiles[y]?.[x] === '#';
}

export function isForestMap(map: LocationMap): boolean {
  return map.id === FOREST_MAP_ID;
}

export function floorKey(x: number, y: number): string {
  return `floor_${((x * 3 + y * 5) % 8) + 1}`;
}

export function tileHash(x: number, y: number): number {
  let n = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801);
  n = Math.imul(n ^ (n >>> 16), 2246822507);
  n = Math.imul(n ^ (n >>> 13), 3266489909);
  return (n ^ (n >>> 16)) >>> 0;
}

export function forestFloorKey(map: LocationMap, x: number, y: number): string {
  const tile = map.tiles[y]?.[x] ?? ',';
  if (tile === '=') {
    const north = map.tiles[y - 1]?.[x] !== '=';
    const south = map.tiles[y + 1]?.[x] !== '=';
    const west = map.tiles[y]?.[x - 1] !== '=';
    const east = map.tiles[y]?.[x + 1] !== '=';
    if (north && !south) return 'forest_road_edge_n';
    if (south && !north) return 'forest_road_edge_s';
    if (west && !east) return 'forest_road_edge_w';
    if (east && !west) return 'forest_road_edge_e';
    return `forest_road_${(tileHash(x, y) % 5) + 1}`;
  }
  if (tile === 'v') return 'forest_village';
  const patch = tileHash(x >> 2, y >> 2);
  const local = tileHash(x, y);
  if (local % 29 === 0) return 'forest_grass_15';
  if (local % 31 === 0) return 'forest_grass_16';
  if (local % 11 === 0) return `forest_grass_${13 + (local % 2)}`;
  return `forest_grass_${(patch % 4) * 3 + (local % 3) + 1}`;
}

export function wallKey(map: LocationMap, x: number, y: number): string {
  if (isForestMap(map)) return 'forest_wall';
  if (y === 0) {
    if (x === 0) return 'wall_top_left';
    if (x === map.width - 1) return 'wall_top_right';
    return 'wall_top_mid';
  }
  if (x === 0) return 'wall_left';
  if (x === map.width - 1) return 'wall_right';
  return 'wall_mid';
}

export function slugifyMapName(name: string): string {
  const table: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
    и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
    с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
    ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  };
  const slug = [...name.trim().toLowerCase()]
    .map((char) => table[char] ?? char)
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'location';
}

export function createEmptyMap(id: string, name: string, width = 18, height = 12): LocationMap {
  const tiles = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => (x === 0 || y === 0 || x === width - 1 || y === height - 1 ? '#' : '.')).join(''),
  );
  return {
    id,
    name,
    width,
    height,
    tiles,
    objects: [
      { id: 'player-1', type: 'player', x: Math.floor(width / 2), y: Math.floor(height / 2) },
    ],
  };
}

export function resizeMap(map: LocationMap, width: number, height: number): LocationMap {
  const nextWidth = clampSize(width);
  const nextHeight = clampSize(height);
  const tiles = Array.from({ length: nextHeight }, (_, y) => {
    let row = '';
    for (let x = 0; x < nextWidth; x += 1) {
      if (y < map.height && x < map.width) row += map.tiles[y][x] === '#' ? '#' : '.';
      else row += x === 0 || y === 0 || x === nextWidth - 1 || y === nextHeight - 1 ? '#' : '.';
    }
    return row;
  });

  return {
    ...map,
    width: nextWidth,
    height: nextHeight,
    tiles,
    objects: map.objects.filter((object) => object.x < nextWidth && object.y < nextHeight),
  };
}

export function parseMapIndex(value: unknown): MapIndex {
  if (!value || typeof value !== 'object') throw new Error('Список локаций повреждён.');
  const raw = value as Partial<MapIndex>;
  if (!Array.isArray(raw.maps) || raw.maps.length === 0) throw new Error('В списке нет локаций.');
  const maps = raw.maps.map((entry, index) => {
    if (!entry || typeof entry !== 'object') throw new Error(`Локация ${index + 1} записана неверно.`);
    const id = String(entry.id ?? '');
    const name = String(entry.name ?? '').trim();
    const file = String(entry.file ?? `${id}.json`);
    if (!MAP_ID_PATTERN.test(id) || !name || file !== `${id}.json`) {
      throw new Error(`Локация ${index + 1} записана неверно.`);
    }
    return { id, name, file };
  });
  const fallback = maps[0].id;
  const selected = typeof raw.default === 'string' && maps.some((entry) => entry.id === raw.default)
    ? raw.default
    : fallback;
  return { default: selected, maps };
}

export function parseLocationMap(value: unknown): LocationMap {
  if (!value || typeof value !== 'object') throw new Error('Файл локации повреждён.');
  const raw = value as Partial<LocationMap>;
  const id = String(raw.id ?? '');
  const name = String(raw.name ?? '').trim();
  const width = Number(raw.width);
  const height = Number(raw.height);
  if (!MAP_ID_PATTERN.test(id)) throw new Error('У локации неверное имя файла.');
  if (!name) throw new Error('У локации нет названия.');
  if (!Number.isInteger(width) || !Number.isInteger(height)) throw new Error('Размер локации задан неверно.');
  if (width < MIN_MAP_SIZE || height < MIN_MAP_SIZE || width > MAX_MAP_SIZE || height > MAX_MAP_SIZE) {
    throw new Error(`Размер локации должен быть от ${MIN_MAP_SIZE} до ${MAX_MAP_SIZE} клеток.`);
  }
  if (!Array.isArray(raw.tiles) || raw.tiles.length !== height) throw new Error('Сетка локации не совпадает с высотой.');

  const tiles = raw.tiles.map((row, y) => {
    if (typeof row !== 'string' || row.length !== width || /[^#.,=v]/.test(row)) {
      throw new Error(`Ряд ${y + 1} сетки записан неверно.`);
    }
    return row;
  });

  if (!Array.isArray(raw.objects)) throw new Error('В локации нет списка предметов.');
  const seen = new Set<string>();
  const objects = raw.objects.map((item, index) => {
    if (!item || typeof item !== 'object') throw new Error(`Предмет ${index + 1} записан неверно.`);
    const object = item as Partial<MapObject>;
    const type = String(object.type ?? '');
    const x = Number(object.x);
    const y = Number(object.y);
    const objectId = String(object.id ?? `${type}-${index + 1}`);
    if (!isPropType(type)) throw new Error(`Неизвестный предмет: ${type || 'без типа'}.`);
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= width || y >= height) {
      throw new Error(`Предмет «${type}» стоит вне сетки.`);
    }
    if (seen.has(objectId)) throw new Error('У предметов повторяются номера.');
    seen.add(objectId);
    return { id: objectId, type, x, y };
  });

  return { id, name, width, height, tiles, objects };
}

function clampSize(value: number): number {
  if (!Number.isFinite(value)) return MIN_MAP_SIZE;
  return Math.min(EDITOR_MAX_MAP_SIZE, Math.max(MIN_MAP_SIZE, Math.round(value)));
}
