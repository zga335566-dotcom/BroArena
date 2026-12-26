import type { TrophyId } from './enemyPack';
import type { WeaponSuffix } from './craft';

export const NEW_WEAPON_IDS = [
  'bonedagger',
  'impclaw',
  'horncleaver',
  'ogrefang',
  'maskedblade',
  'scalesickle',
  'mudmace',
  'icehammer',
  'spear',
  'funeralscythe',
  'crossbow',
  'sling',
  'throwingknife',
  'blowgun',
  'icestaff',
  'wogolstaff',
  'ashstaff',
  'mudstaff',
  'bonestaff',
  'summonhorn',
] as const;

export type NewWeaponId = (typeof NEW_WEAPON_IDS)[number];

export type WeaponStyle = 'melee' | 'ranged' | 'cast' | 'puddle' | 'circle' | 'shout';

export interface CraftNeed {
  wood?: number;
  ore?: number;
  ear?: number;
  clump?: number;
  trophy?: TrophyId;
  trophyCount?: number;
}

export interface NewWeaponSpec {
  id: NewWeaponId;
  name: string;
  texture: string;
  style: WeaponStyle;
  damageMin: number;
  damageMax: number;
  cooldownMs: number;
  meleeRange: number;
  slashArc: number;
  holdX: number;
  holdY: number;
  restAngle: number;
  originX: number;
  originY: number;
  scale: number;
  shape: Array<{ x: number; y: number }>;
  craft: CraftNeed;
  suffixes: WeaponSuffix[];
  blurb: string;
  castMs?: number;
  projSpeed?: number;
  projLife?: number;
  projTexture?: string;
  pierce?: number;
  poisonMin?: number;
  poisonMax?: number;
}

const COL2 = [{ x: 0, y: 0 }, { x: 0, y: 1 }];
const COL3 = [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 }];
const SQUARE = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }];
const ALL_SUFFIX: WeaponSuffix[] = ['burn', 'poison', 'bleed', 'shock'];

export const NEW_WEAPONS: Record<NewWeaponId, NewWeaponSpec> = {
  bonedagger: {
    id: 'bonedagger', name: 'Костяной кинжал', texture: 'weapon_bone_dagger', style: 'melee',
    damageMin: 2, damageMax: 4, cooldownMs: 800, meleeRange: 18, slashArc: 0.45,
    holdX: 8, holdY: 1, restAngle: 20, originX: 0.2, originY: 0.8, scale: 0.85, shape: COL2,
    craft: { wood: 8, ore: 1, trophy: 'skull', trophyCount: 2 }, suffixes: ALL_SUFFIX,
    blurb: 'Быстрый укол. Если у цели меньше 30% здоровья, урон удваивается.',
  },
  impclaw: {
    id: 'impclaw', name: 'Коготь беса', texture: 'weapon_imp_claw', style: 'melee',
    damageMin: 3, damageMax: 5, cooldownMs: 1200, meleeRange: 22, slashArc: 1.1,
    holdX: 8, holdY: 1, restAngle: 18, originX: 0.2, originY: 0.8, scale: 0.9, shape: COL2,
    craft: { wood: 10, trophy: 'imp_claw', trophyCount: 3 }, suffixes: ALL_SUFFIX,
    blurb: 'Короткий взмах. Попадание метит цель: следующий удар любым оружием сильнее на 2.',
  },
  horncleaver: {
    id: 'horncleaver', name: 'Рогатый тесак', texture: 'weapon_horn_cleaver', style: 'melee',
    damageMin: 4, damageMax: 7, cooldownMs: 2400, meleeRange: 28, slashArc: 1.2,
    holdX: 9, holdY: 1, restAngle: 22, originX: 0.2, originY: 0.85, scale: 1, shape: COL3,
    craft: { wood: 12, ore: 2, trophy: 'chort_horn', trophyCount: 2 }, suffixes: ALL_SUFFIX,
    blurb: 'Удар тесаком. При атаке герой делает шаг на клетку к курсору.',
  },
  ogrefang: {
    id: 'ogrefang', name: 'Клык огра', texture: 'weapon_ogre_fang', style: 'melee',
    damageMin: 8, damageMax: 12, cooldownMs: 3500, meleeRange: 28, slashArc: 1.15,
    holdX: 9, holdY: 1, restAngle: 24, originX: 0.2, originY: 0.85, scale: 1, shape: COL3,
    craft: { wood: 14, ore: 3, trophy: 'ogre_fang', trophyCount: 2 }, suffixes: ALL_SUFFIX,
    blurb: 'Тяжёлый удар. Игнорирует 2 защиты цели.',
  },
  maskedblade: {
    id: 'maskedblade', name: 'Маскарадный клинок', texture: 'weapon_masked_blade', style: 'melee',
    damageMin: 4, damageMax: 6, cooldownMs: 1800, meleeRange: 26, slashArc: 1.15,
    holdX: 9, holdY: 1, restAngle: 20, originX: 0.2, originY: 0.8, scale: 0.95, shape: COL3,
    craft: { wood: 12, ore: 2, trophy: 'orc_mask', trophyCount: 1 }, suffixes: ALL_SUFFIX,
    blurb: 'Попадание сбивает текущую атаку обычного моба.',
  },
  scalesickle: {
    id: 'scalesickle', name: 'Чешуйчатый серп', texture: 'weapon_scale_sickle', style: 'melee',
    damageMin: 3, damageMax: 5, cooldownMs: 1600, meleeRange: 30, slashArc: 1.9,
    holdX: 9, holdY: 1, restAngle: 28, originX: 0.15, originY: 0.85, scale: 1, shape: COL3,
    craft: { wood: 10, ore: 1, trophy: 'lizard_scale', trophyCount: 3 }, suffixes: ['poison', 'shock'],
    poisonMin: 1, poisonMax: 2,
    blurb: 'Широкий взмах. Накладывает яд 1–2.',
  },
  mudmace: {
    id: 'mudmace', name: 'Болотная булава', texture: 'weapon_mud_mace', style: 'melee',
    damageMin: 5, damageMax: 8, cooldownMs: 2800, meleeRange: 26, slashArc: 1.2,
    holdX: 9, holdY: 1, restAngle: 20, originX: 0.2, originY: 0.85, scale: 1, shape: COL3,
    craft: { wood: 16, ore: 2, trophy: 'mud', trophyCount: 4 }, suffixes: ALL_SUFFIX,
    blurb: 'Медленный удар. Цель замедляется до 55% на 1,6 с.',
  },
  icehammer: {
    id: 'icehammer', name: 'Ледяной молот', texture: 'weapon_ice_hammer', style: 'melee',
    damageMin: 6, damageMax: 9, cooldownMs: 3200, meleeRange: 28, slashArc: 1.2,
    holdX: 9, holdY: 1, restAngle: 22, originX: 0.2, originY: 0.85, scale: 1, shape: COL3,
    craft: { wood: 16, ore: 3, trophy: 'ice_heart', trophyCount: 2 }, suffixes: ['shock', 'bleed'],
    blurb: 'Удар останавливает цель на 0,45 с.',
  },
  spear: {
    id: 'spear', name: 'Копьё следопыта', texture: 'weapon_spear', style: 'melee',
    damageMin: 4, damageMax: 7, cooldownMs: 2200, meleeRange: 48, slashArc: 0.38,
    holdX: 10, holdY: 0, restAngle: 8, originX: 0.1, originY: 0.5, scale: 1, shape: COL3,
    craft: { wood: 18, ore: 2 }, suffixes: ALL_SUFFIX,
    blurb: 'Прямой выпад на 3 клетки. Попадает в одну цель.',
  },
  funeralscythe: {
    id: 'funeralscythe', name: 'Погребальная коса', texture: 'weapon_funeral_scythe', style: 'circle',
    damageMin: 4, damageMax: 6, cooldownMs: 2600, meleeRange: 28, slashArc: Math.PI * 2,
    holdX: 9, holdY: 0, restAngle: 30, originX: 0.15, originY: 0.85, scale: 1, shape: COL3,
    craft: { wood: 20, ore: 2, trophy: 'necro_ash', trophyCount: 2 }, suffixes: ALL_SUFFIX,
    blurb: 'Круговой взмах. Бьёт всех в радиусе 28.',
  },
  crossbow: {
    id: 'crossbow', name: 'Охотничий арбалет', texture: 'weapon_crossbow', style: 'ranged',
    damageMin: 8, damageMax: 12, cooldownMs: 4500, meleeRange: 0, slashArc: 0,
    holdX: 8, holdY: 2, restAngle: 0, originX: 0.2, originY: 0.5, scale: 0.95, shape: COL3,
    craft: { wood: 16, ore: 3 }, suffixes: ALL_SUFFIX,
    projSpeed: 280, projLife: 1100, projTexture: 'weapon_bolt', pierce: 1,
    blurb: 'Медленный сильный выстрел. Болт пробивает одну цель и летит ещё 2 клетки.',
  },
  sling: {
    id: 'sling', name: 'Праща', texture: 'weapon_sling', style: 'ranged',
    damageMin: 2, damageMax: 3, cooldownMs: 1400, meleeRange: 0, slashArc: 0,
    holdX: 8, holdY: 2, restAngle: 10, originX: 0.3, originY: 0.5, scale: 0.9, shape: COL2,
    craft: { wood: 6, clump: 4 }, suffixes: ALL_SUFFIX,
    projSpeed: 180, projLife: 620, projTexture: 'weapon_stone',
    blurb: 'Дешёвый камень. Летит ближе, чем стрела.',
  },
  throwingknife: {
    id: 'throwingknife', name: 'Метательные ножи', texture: 'weapon_throwing_knife', style: 'ranged',
    damageMin: 2, damageMax: 4, cooldownMs: 900, meleeRange: 0, slashArc: 0,
    holdX: 8, holdY: 1, restAngle: 16, originX: 0.2, originY: 0.8, scale: 0.85, shape: COL2,
    craft: { wood: 8, ore: 2, trophy: 'imp_claw', trophyCount: 2 }, suffixes: ALL_SUFFIX,
    projSpeed: 210, projLife: 320, projTexture: 'weapon_knife_shot',
    blurb: 'Частые короткие броски. Дальность 4 клетки.',
  },
  blowgun: {
    id: 'blowgun', name: 'Духовая трубка', texture: 'weapon_blowgun', style: 'ranged',
    damageMin: 1, damageMax: 2, cooldownMs: 1500, meleeRange: 0, slashArc: 0,
    holdX: 10, holdY: 1, restAngle: 0, originX: 0.1, originY: 0.5, scale: 1, shape: COL3,
    craft: { wood: 10, clump: 3, trophy: 'lizard_scale', trophyCount: 2 }, suffixes: ['poison', 'shock'],
    projSpeed: 200, projLife: 700, projTexture: 'weapon_dart', poisonMin: 2, poisonMax: 3,
    blurb: 'Ядовитый дротик. Накладывает яд 2–3.',
  },
  icestaff: {
    id: 'icestaff', name: 'Ледяной посох', texture: 'weapon_ice_staff', style: 'cast',
    damageMin: 2, damageMax: 4, cooldownMs: 3000, meleeRange: 0, slashArc: 0,
    holdX: 8, holdY: 0, restAngle: 12, originX: 0.5, originY: 0.9, scale: 1, shape: COL2,
    craft: { wood: 18, ear: 3, trophy: 'ice_heart', trophyCount: 2 }, suffixes: ['shock', 'bleed'],
    castMs: 800, projSpeed: 170, projLife: 1400, projTexture: 'ice_shot',
    blurb: 'Каст 0,8 с. Попадание замедляет цель до 60% на 1,6 с.',
  },
  wogolstaff: {
    id: 'wogolstaff', name: 'Посох вугола', texture: 'weapon_wogol_staff', style: 'cast',
    damageMin: 3, damageMax: 5, cooldownMs: 3200, meleeRange: 0, slashArc: 0,
    holdX: 8, holdY: 0, restAngle: 12, originX: 0.5, originY: 0.9, scale: 1, shape: COL2,
    craft: { wood: 18, trophy: 'wogol_eye', trophyCount: 2 }, suffixes: ['shock'],
    castMs: 1000, projSpeed: 170, projLife: 1400, projTexture: 'lightning_shot',
    blurb: 'Каст 1 с. После попадания бьёт ближайшую другую цель на половину урона и накладывает электричество 1–2.',
  },
  ashstaff: {
    id: 'ashstaff', name: 'Посох праха', texture: 'weapon_ash_staff', style: 'cast',
    damageMin: 3, damageMax: 5, cooldownMs: 3000, meleeRange: 0, slashArc: 0,
    holdX: 8, holdY: 0, restAngle: 12, originX: 0.5, originY: 0.9, scale: 1, shape: COL2,
    craft: { wood: 15, trophy: 'necro_ash', trophyCount: 3 }, suffixes: ['burn', 'bleed'],
    castMs: 1000, projSpeed: 170, projLife: 1400, projTexture: 'ash_shot',
    blurb: 'Каст 1 с. Если цель умирает от этого снаряда, герой восстанавливает 4 здоровья.',
  },
  mudstaff: {
    id: 'mudstaff', name: 'Грязевой посох', texture: 'weapon_mud_staff', style: 'puddle',
    damageMin: 1, damageMax: 1, cooldownMs: 3000, meleeRange: 0, slashArc: 0,
    holdX: 8, holdY: 0, restAngle: 12, originX: 0.5, originY: 0.9, scale: 1, shape: COL2,
    craft: { wood: 15, clump: 4, trophy: 'mud', trophyCount: 5 }, suffixes: ['poison', 'shock'],
    blurb: 'Клик в радиусе 5 клеток ставит лужу на 5 с. В ней цель замедляется до 55% и получает 1 урон в секунду.',
  },
  bonestaff: {
    id: 'bonestaff', name: 'Костяной посох', texture: 'weapon_bone_staff', style: 'ranged',
    damageMin: 4, damageMax: 6, cooldownMs: 2400, meleeRange: 0, slashArc: 0,
    holdX: 8, holdY: 0, restAngle: 12, originX: 0.5, originY: 0.9, scale: 1, shape: COL2,
    craft: { wood: 16, trophy: 'skull', trophyCount: 4 }, suffixes: ALL_SUFFIX,
    projSpeed: 190, projLife: 900, projTexture: 'bone_shot',
    blurb: 'Простой магический выстрел без стихии. Летит прямо к курсору.',
  },
  summonhorn: {
    id: 'summonhorn', name: 'Рог призыва', texture: 'weapon_summon_horn', style: 'shout',
    damageMin: 3, damageMax: 5, cooldownMs: 5000, meleeRange: 48, slashArc: Math.PI * 2,
    holdX: 8, holdY: 2, restAngle: 0, originX: 0.3, originY: 0.5, scale: 0.95, shape: SQUARE,
    craft: { wood: 12, ear: 2, trophy: 'chort_horn', trophyCount: 3 }, suffixes: ALL_SUFFIX,
    blurb: 'Крик вокруг героя. Бьёт всех в радиусе 3 клеток. Обычные мобы на 1 с теряют цель и отступают.',
  },
};

export const NEW_WEAPON_SHAPES: Record<NewWeaponId, Array<{ x: number; y: number }>> = Object.fromEntries(
  NEW_WEAPON_IDS.map((id) => [id, NEW_WEAPONS[id].shape]),
) as Record<NewWeaponId, Array<{ x: number; y: number }>>;

export function isNewWeapon(id: string | null | undefined): id is NewWeaponId {
  return Boolean(id && (NEW_WEAPON_IDS as readonly string[]).includes(id));
}

export function newWeaponMidDamage(id: NewWeaponId): number {
  const spec = NEW_WEAPONS[id];
  return Math.round((spec.damageMin + spec.damageMax) / 2);
}

export function craftHint(id: NewWeaponId): string {
  const spec = NEW_WEAPONS[id];
  const parts: string[] = [];
  if (spec.craft.wood) parts.push(`${spec.craft.wood} древесины`);
  if (spec.craft.ore) parts.push(`${spec.craft.ore} руды`);
  if (spec.craft.ear) parts.push(`${spec.craft.ear} уха огра`);
  if (spec.craft.clump) parts.push(`${spec.craft.clump} сгустков слизи`);
  const count = spec.craft.trophyCount;
  if (count) parts.push(`${count} ${count === 1 ? 'трофей' : count < 5 ? 'трофея' : 'трофеев'}`);
  return `Для ковки нужно ${parts.join(', ')}.`;
}
