import type { ForestEnemyKind } from './ForestEnemy';

export type TrophyId =
  | 'skull'
  | 'imp_claw'
  | 'chort_horn'
  | 'ogre_fang'
  | 'wogol_eye'
  | 'orc_mask'
  | 'mud'
  | 'ice_heart'
  | 'necro_ash'
  | 'lizard_scale';

export interface TrophyDef {
  id: TrophyId;
  name: string;
  texture: string;
  from: string;
}

export const TROPHIES: Record<TrophyId, TrophyDef> = {
  skull: { id: 'skull', name: 'Треснувший череп', texture: 'trophy_skull', from: 'Скелет' },
  imp_claw: { id: 'imp_claw', name: 'Коготь беса', texture: 'trophy_imp_claw', from: 'Бес' },
  chort_horn: { id: 'chort_horn', name: 'Рог чорта', texture: 'trophy_chort_horn', from: 'Чорт' },
  ogre_fang: { id: 'ogre_fang', name: 'Клык огра', texture: 'trophy_ogre_fang', from: 'Огр' },
  wogol_eye: { id: 'wogol_eye', name: 'Око вугола', texture: 'trophy_wogol_eye', from: 'Вугол' },
  orc_mask: { id: 'orc_mask', name: 'Маска орка', texture: 'trophy_orc_mask', from: 'Орк в маске' },
  mud: { id: 'mud', name: 'Ком грязи', texture: 'trophy_mud', from: 'Грязевик' },
  ice_heart: { id: 'ice_heart', name: 'Ледяное сердце', texture: 'trophy_ice_heart', from: 'Ледяной зомби' },
  necro_ash: { id: 'necro_ash', name: 'Прах некроманта', texture: 'trophy_necro_ash', from: 'Некромант' },
  lizard_scale: { id: 'lizard_scale', name: 'Ядовитая чешуя', texture: 'trophy_lizard_scale', from: 'Ящер' },
};

export const TROPHY_IDS = new Set<string>(Object.keys(TROPHIES));

export const PACK_KINDS = [
  'skelet',
  'imp',
  'chort',
  'ogre',
  'wogol',
  'masked_orc',
  'muddy',
  'ice_zombie',
  'necromancer',
  'lizard',
] as const;

export type PackKind = (typeof PACK_KINDS)[number];

export interface PackDef {
  kind: PackKind;
  name: string;
  hp: number;
  texture: string;
  idle: string;
  run: string;
  bodyW: number;
  bodyH: number;
  offsetX: number;
  offsetY: number;
  barColor: number;
  markerColor: number;
  trophy: TrophyId;
  damage: number;
  staff?: boolean;
}

export const PACK_DEFS: Record<PackKind, PackDef> = {
  skelet: {
    kind: 'skelet', name: 'Скелет', hp: 10, texture: 'skelet_idle_anim_f0', idle: 'skelet-idle', run: 'skelet-run',
    bodyW: 12, bodyH: 10, offsetX: 2, offsetY: 5, barColor: 0xd8d0b8, markerColor: 0xe8e0c8, trophy: 'skull', damage: 6,
  },
  imp: {
    kind: 'imp', name: 'Бес', hp: 8, texture: 'imp_idle_anim_f0', idle: 'imp-idle', run: 'imp-run',
    bodyW: 12, bodyH: 10, offsetX: 2, offsetY: 5, barColor: 0xd45a3a, markerColor: 0xff6a4a, trophy: 'imp_claw', damage: 5,
  },
  chort: {
    kind: 'chort', name: 'Чорт', hp: 16, texture: 'chort_idle_anim_f0', idle: 'chort-idle', run: 'chort-run',
    bodyW: 12, bodyH: 10, offsetX: 2, offsetY: 12, barColor: 0xc44a3a, markerColor: 0xe06048, trophy: 'chort_horn', damage: 8,
  },
  ogre: {
    kind: 'ogre', name: 'Огр', hp: 28, texture: 'ogre_idle_anim_f0', idle: 'ogre-idle', run: 'ogre-run',
    bodyW: 18, bodyH: 12, offsetX: 7, offsetY: 22, barColor: 0xb85a38, markerColor: 0xd47848, trophy: 'ogre_fang', damage: 12,
  },
  wogol: {
    kind: 'wogol', name: 'Вугол', hp: 14, texture: 'wogol_idle_anim_f0', idle: 'wogol-idle', run: 'wogol-run',
    bodyW: 12, bodyH: 10, offsetX: 2, offsetY: 12, barColor: 0x8a6a3a, markerColor: 0xc4a05a, trophy: 'wogol_eye', damage: 4,
  },
  masked_orc: {
    kind: 'masked_orc', name: 'Орк в маске', hp: 14, texture: 'masked_orc_idle_anim_f0', idle: 'masked-orc-idle', run: 'masked-orc-run',
    bodyW: 12, bodyH: 10, offsetX: 2, offsetY: 12, barColor: 0x6a7a58, markerColor: 0x8aaa68, trophy: 'orc_mask', damage: 5,
  },
  muddy: {
    kind: 'muddy', name: 'Грязевик', hp: 12, texture: 'muddy_anim_f0', idle: 'muddy-idle', run: 'muddy-idle',
    bodyW: 12, bodyH: 10, offsetX: 2, offsetY: 5, barColor: 0x8a6238, markerColor: 0xa87848, trophy: 'mud', damage: 3,
  },
  ice_zombie: {
    kind: 'ice_zombie', name: 'Ледяной зомби', hp: 14, texture: 'ice_zombie_anim_f0', idle: 'ice-zombie-idle', run: 'ice-zombie-idle',
    bodyW: 12, bodyH: 10, offsetX: 2, offsetY: 5, barColor: 0x6ec8e0, markerColor: 0x8ad8f0, trophy: 'ice_heart', damage: 6,
  },
  necromancer: {
    kind: 'necromancer', name: 'Некромант', hp: 12, texture: 'necromancer_anim_f0', idle: 'necromancer-idle', run: 'necromancer-idle',
    bodyW: 12, bodyH: 10, offsetX: 2, offsetY: 12, barColor: 0x8a78b0, markerColor: 0xb09ad8, trophy: 'necro_ash', damage: 4, staff: true,
  },
  lizard: {
    kind: 'lizard', name: 'Ящер', hp: 10, texture: 'lizard_m_idle_anim_f0', idle: 'lizard-idle', run: 'lizard-run',
    bodyW: 12, bodyH: 10, offsetX: 2, offsetY: 16, barColor: 0x5aaa48, markerColor: 0x78c85a, trophy: 'lizard_scale', damage: 4,
  },
};

export const FOREST_SPAWN_KINDS: ForestEnemyKind[] = [
  'slime',
  'orc_warrior',
  'orc_shaman',
  ...PACK_KINDS,
];

export const TEST_ARENA_KINDS: ForestEnemyKind[] = [
  'slime',
  'goblin',
  'orc_warrior',
  'orc_shaman',
  ...PACK_KINDS,
];

export function isPackKind(kind: string): kind is PackKind {
  return kind in PACK_DEFS;
}

export function packDef(kind: ForestEnemyKind): PackDef | null {
  return isPackKind(kind) ? PACK_DEFS[kind] : null;
}

export function trophyFromKind(kind: ForestEnemyKind): TrophyDef | null {
  const def = packDef(kind);
  return def ? TROPHIES[def.trophy] : null;
}

export function isUndeadKind(kind: ForestEnemyKind): boolean {
  return kind === 'skelet' || kind === 'ice_zombie';
}

export function holdsFront(kind: ForestEnemyKind): boolean {
  return kind === 'ogre' || kind === 'ice_zombie' || kind === 'orc_warrior';
}

export const PACK_ANIMS: Array<{ key: string; frames: string[]; frameRate: number }> = [
  { key: 'skelet-idle', frames: [0, 1, 2, 3].map((i) => `skelet_idle_anim_f${i}`), frameRate: 6 },
  { key: 'skelet-run', frames: [0, 1, 2, 3].map((i) => `skelet_run_anim_f${i}`), frameRate: 9 },
  { key: 'imp-idle', frames: [0, 1, 2, 3].map((i) => `imp_idle_anim_f${i}`), frameRate: 7 },
  { key: 'imp-run', frames: [0, 1, 2, 3].map((i) => `imp_run_anim_f${i}`), frameRate: 11 },
  { key: 'chort-idle', frames: [0, 1, 2, 3].map((i) => `chort_idle_anim_f${i}`), frameRate: 6 },
  { key: 'chort-run', frames: [0, 1, 2, 3].map((i) => `chort_run_anim_f${i}`), frameRate: 10 },
  { key: 'ogre-idle', frames: [0, 1, 2, 3].map((i) => `ogre_idle_anim_f${i}`), frameRate: 5 },
  { key: 'ogre-run', frames: [0, 1, 2, 3].map((i) => `ogre_run_anim_f${i}`), frameRate: 7 },
  { key: 'wogol-idle', frames: [0, 1, 2, 3].map((i) => `wogol_idle_anim_f${i}`), frameRate: 6 },
  { key: 'wogol-run', frames: [0, 1, 2, 3].map((i) => `wogol_run_anim_f${i}`), frameRate: 9 },
  { key: 'masked-orc-idle', frames: [0, 1, 2, 3].map((i) => `masked_orc_idle_anim_f${i}`), frameRate: 6 },
  { key: 'masked-orc-run', frames: [0, 1, 2, 3].map((i) => `masked_orc_run_anim_f${i}`), frameRate: 9 },
  { key: 'muddy-idle', frames: [0, 1, 2, 3].map((i) => `muddy_anim_f${i}`), frameRate: 7 },
  { key: 'ice-zombie-idle', frames: [0, 1, 2, 3].map((i) => `ice_zombie_anim_f${i}`), frameRate: 6 },
  { key: 'necromancer-idle', frames: [0, 1, 2, 3].map((i) => `necromancer_anim_f${i}`), frameRate: 6 },
  { key: 'lizard-idle', frames: [0, 1, 2, 3].map((i) => `lizard_m_idle_anim_f${i}`), frameRate: 6 },
  { key: 'lizard-run', frames: [0, 1, 2, 3].map((i) => `lizard_m_run_anim_f${i}`), frameRate: 9 },
];
