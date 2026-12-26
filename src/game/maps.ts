import {
  FOREST_MAP_ID,
  MAP_ID_PATTERN,
  parseLocationMap,
  parseMapIndex,
  type LocationMap,
  type MapIndex,
} from './mapFormat';

export {
  createEmptyMap,
  floorKey,
  isWall,
  MAP_ID_PATTERN,
  EDITOR_MAX_MAP_SIZE,
  FOREST_MAP_ID,
  ARENA_MAP_ID,
  MAX_MAP_SIZE,
  MIN_MAP_SIZE,
  forestFloorKey,
  isForestMap,
  parseLocationMap,
  parseMapIndex,
  resizeMap,
  slugifyMapName,
  wallKey,
  type LocationMap,
  type MapIndex,
  type MapIndexEntry,
  type MapObject,
} from './mapFormat';

export const DRAFT_PREFIX = 'first-hall-map:';
export const ACTIVE_MAP_KEY = 'first-hall-active-map';
export const SAVED_INDEX_KEY = 'first-hall-map-index';

export function draftStorageKey(id: string): string {
  return `${DRAFT_PREFIX}${id}`;
}

export function rememberActiveMap(id: string): void {
  if (MAP_ID_PATTERN.test(id)) localStorage.setItem(ACTIVE_MAP_KEY, id);
}

export function readActiveMap(): string | null {
  const id = localStorage.getItem(ACTIVE_MAP_KEY);
  return id && MAP_ID_PATTERN.test(id) ? id : null;
}

export function readSavedIndex(): MapIndex | null {
  try {
    const raw = localStorage.getItem(SAVED_INDEX_KEY);
    if (!raw) return null;
    return parseMapIndex(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeSavedIndex(index: MapIndex): void {
  localStorage.setItem(SAVED_INDEX_KEY, JSON.stringify(index));
}

export function mergeMapIndex(fileIndex: MapIndex, savedIndex: MapIndex | null): MapIndex {
  if (!savedIndex) return fileIndex;
  const maps = fileIndex.maps.map((entry) => ({ ...entry }));
  for (const entry of savedIndex.maps) {
    const existing = maps.find((item) => item.id === entry.id);
    if (existing) existing.name = entry.name;
    else maps.push({ ...entry });
  }
  const preferred = maps.some((entry) => entry.id === savedIndex.default) ? savedIndex.default : fileIndex.default;
  return { default: preferred, maps };
}

export function readDraft(id: string): LocationMap | null {
  try {
    const raw = localStorage.getItem(draftStorageKey(id));
    if (!raw) return null;
    return parseLocationMap(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeDraft(map: LocationMap): void {
  localStorage.setItem(draftStorageKey(map.id), JSON.stringify(map));
}

export function clearDraft(id: string): void {
  localStorage.removeItem(draftStorageKey(id));
}

export async function readJsonResponse(response: Response): Promise<unknown> {
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok || !type.includes('application/json')) {
    throw new Error('Сервер вернул не данные карты.');
  }
  return response.json();
}

export async function fetchMapIndex(): Promise<MapIndex> {
  const response = await fetch('/maps/index.json', { cache: 'no-store' });
  return parseMapIndex(await readJsonResponse(response));
}

export async function fetchLocationMap(id: string): Promise<LocationMap> {
  if (!MAP_ID_PATTERN.test(id)) throw new Error('Неверное имя локации.');
  const response = await fetch(`/maps/${id}.json`, { cache: 'no-store' });
  try {
    return parseLocationMap(await readJsonResponse(response));
  } catch {
    throw new Error(`Локация «${id}» не найдена.`);
  }
}

export async function loadEditorIndex(): Promise<MapIndex> {
  const fileIndex = await fetchMapIndex();
  const merged = mergeMapIndex(fileIndex, readSavedIndex());
  const maps = merged.maps.filter((entry) => entry.id !== FOREST_MAP_ID);
  const fallback = maps[0]?.id ?? merged.default;
  const selected = maps.some((entry) => entry.id === merged.default) ? merged.default : fallback;
  return { default: selected, maps };
}

export async function loadPlayableMap(): Promise<LocationMap> {
  const params = new URLSearchParams(window.location.search);
  let fileIndex: MapIndex | null = null;
  try {
    fileIndex = await fetchMapIndex();
  } catch {
    fileIndex = null;
  }
  const savedIndex = readSavedIndex();
  const index = fileIndex ? mergeMapIndex(fileIndex, savedIndex) : savedIndex;
  if (!index) throw new Error('Не получилось загрузить список локаций.');

  const requested = params.get('map');
  const id = requested && MAP_ID_PATTERN.test(requested)
    ? requested
    : readActiveMap() ?? index.default;

  const saved = readDraft(id);
  if (saved) return saved;
  return fetchLocationMap(id);
}
