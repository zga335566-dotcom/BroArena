export const TILE = 16;

export type PropType =
  | 'column'
  | 'crate'
  | 'banner'
  | 'coin'
  | 'chest'
  | 'door'
  | 'player'
  | 'goblin'
  | 'npc_niece'
  | 'npc_aunt'
  | 'npc_zatupkovich'
  | 'npc_visser'
  | 'axe'
  | 'bow'
  | 'house'
  | 'portal'
  | 'spawn';

export interface CollisionBox {
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
}

export interface PropDef {
  type: PropType;
  name: string;
  texture: string;
  group: 'Окружение' | 'Персонажи' | 'Добыча';
  solid: boolean;
  unique: boolean;
  offsetY: number;
  scale: number;
  depthBias: number;
  collision?: CollisionBox;
  animated?: 'coin-spin';
}

export const PROPS: Record<PropType, PropDef> = {
  column: {
    type: 'column',
    name: 'Колонна',
    texture: 'column',
    group: 'Окружение',
    solid: true,
    unique: false,
    offsetY: -8,
    scale: 1,
    depthBias: 0,
    collision: { width: TILE, height: TILE, offsetX: 0, offsetY: 24 },
  },
  crate: {
    type: 'crate',
    name: 'Ящик',
    texture: 'crate',
    group: 'Окружение',
    solid: true,
    unique: false,
    offsetY: 2,
    scale: 1,
    depthBias: 0,
  },
  banner: {
    type: 'banner',
    name: 'Знамя',
    texture: 'wall_banner_red',
    group: 'Окружение',
    solid: false,
    unique: false,
    offsetY: -8,
    scale: 1,
    depthBias: 1,
  },
  coin: {
    type: 'coin',
    name: 'Монета',
    texture: 'coin_anim_f0',
    group: 'Окружение',
    solid: false,
    unique: false,
    offsetY: 0,
    scale: 1,
    depthBias: 2,
    animated: 'coin-spin',
  },
  chest: {
    type: 'chest',
    name: 'Сундук',
    texture: 'chest_closed',
    group: 'Окружение',
    solid: true,
    unique: false,
    offsetY: 0,
    scale: 1,
    depthBias: 0,
  },
  door: {
    type: 'door',
    name: 'Дверь',
    texture: 'doors_leaf_closed',
    group: 'Окружение',
    solid: false,
    unique: false,
    offsetY: -6,
    scale: 0.7,
    depthBias: 3,
  },
  player: {
    type: 'player',
    name: 'Рыцарь',
    texture: 'knight_m_idle_anim_f0',
    group: 'Персонажи',
    solid: false,
    unique: true,
    offsetY: 0,
    scale: 1,
    depthBias: 20,
  },
  goblin: {
    type: 'goblin',
    name: 'Гоблин',
    texture: 'goblin_idle_anim_f0',
    group: 'Персонажи',
    solid: false,
    unique: false,
    offsetY: 0,
    scale: 1,
    depthBias: 20,
  },
  npc_niece: {
    type: 'npc_niece',
    name: 'Племянница',
    texture: 'npc_niece_idle_anim_f0',
    group: 'Персонажи',
    solid: false,
    unique: false,
    offsetY: 0,
    scale: 1.35,
    depthBias: 20,
  },
  npc_aunt: {
    type: 'npc_aunt',
    name: 'Тётя',
    texture: 'npc_aunt_idle_anim_f0',
    group: 'Персонажи',
    solid: false,
    unique: false,
    offsetY: 0,
    scale: 1.35,
    depthBias: 20,
  },
  npc_zatupkovich: {
    type: 'npc_zatupkovich',
    name: 'Затупкович',
    texture: 'npc_zatupkovich_idle_anim_f0',
    group: 'Персонажи',
    solid: false,
    unique: false,
    offsetY: 0,
    scale: 1.35,
    depthBias: 20,
  },
  npc_visser: {
    type: 'npc_visser',
    name: 'Виссёр',
    texture: 'npc_visser_idle_anim_f0',
    group: 'Персонажи',
    solid: false,
    unique: false,
    offsetY: 0,
    scale: 1.35,
    depthBias: 20,
  },
  axe: {
    type: 'axe',
    name: 'Топор',
    texture: 'weapon_axe',
    group: 'Добыча',
    solid: false,
    unique: false,
    offsetY: 0,
    scale: 0.7,
    depthBias: 4,
  },
  bow: {
    type: 'bow',
    name: 'Лук',
    texture: 'weapon_bow',
    group: 'Добыча',
    solid: false,
    unique: false,
    offsetY: 0,
    scale: 0.7,
    depthBias: 4,
  },
  house: {
    type: 'house',
    name: 'Дом',
    texture: 'village_house',
    group: 'Окружение',
    solid: true,
    unique: false,
    offsetY: -8,
    scale: 1,
    depthBias: 0,
    collision: { width: 28, height: 16, offsetX: 2, offsetY: 16 },
  },
  portal: {
    type: 'portal',
    name: 'Портал',
    texture: 'portal',
    group: 'Окружение',
    solid: false,
    unique: false,
    offsetY: 0,
    scale: 1,
    depthBias: 2,
  },
  spawn: {
    type: 'spawn',
    name: 'Спавн',
    texture: 'slime_trail',
    group: 'Персонажи',
    solid: false,
    unique: false,
    offsetY: 0,
    scale: 0.7,
    depthBias: 2,
  },
};

export const PROP_LIST = Object.values(PROPS);

export function isPropType(value: string): value is PropType {
  return value in PROPS;
}

export function tileCenter(tile: number): number {
  return tile * TILE + TILE / 2;
}
