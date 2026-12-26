import { NEW_WEAPON_IDS, NEW_WEAPONS, newWeaponMidDamage, type NewWeaponId, type WeaponStyle } from './newWeapons';

export type WeaponId = 'sword' | 'longsword' | 'axe' | 'bow' | 'pickaxe' | 'firestaff' | 'poisonstaff' | NewWeaponId;

export function projectileVisual(kind:string,angle:number){
  const texture=kind==='firestaff'||kind==='orc_shaman'?'fireball':
    kind==='skelet'?'bone_shot':kind==='lizard'?'poison_spit':
    WEAPONS[kind as WeaponId]?.projTexture??'weapon_arrow';
  return {texture,scale:kind==='bow'?.48:texture==='fireball'||texture==='bone_shot'?.7:.9,
    rotation:angle+(kind==='bow'?Math.PI/2:0)};
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  texture: string;
  originX: number;
  originY: number;
  holdX: number;
  holdY: number;
  restAngle: number;
  scale: number;
  damage: number;
  mobScale: number;
  resourceDamage: number;
  cooldownMs: number;
  meleeRange: number;
  slashArc: number;
  cone: number;
  style?: WeaponStyle;
  castMs?: number;
  projSpeed?: number;
  projLife?: number;
  projTexture?: string;
  pierce?: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  sword: {
    id: 'sword',
    name: 'Меч',
    texture: 'weapon_knight_sword',
    originX: 0.5,
    originY: 0.86,
    holdX: 11,
    holdY: 4,
    restAngle: 18,
    scale: 0.42,
    damage: 3,
    mobScale: 1,
    resourceDamage: 0,
    cooldownMs: 2000,
    meleeRange: 26,
    slashArc: 1.45,
    cone: 10,
  },
  longsword: {
    id: 'longsword',
    name: 'Длинный меч',
    texture: 'weapon_longsword',
    originX: 0.5,
    originY: 0.86,
    holdX: 11,
    holdY: 4,
    restAngle: 18,
    scale: 0.48,
    damage: 3,
    mobScale: 1,
    resourceDamage: 0,
    cooldownMs: 2000,
    meleeRange: 34,
    slashArc: 1.89,
    cone: 13,
  },
  axe: {
    id: 'axe',
    name: 'Топор',
    texture: 'weapon_axe',
    originX: 0.38,
    originY: 0.9,
    holdX: 11,
    holdY: 5,
    restAngle: 12,
    scale: 0.45,
    damage: 8,
    mobScale: 1.3,
    resourceDamage: 12,
    cooldownMs: 6000,
    meleeRange: 28,
    slashArc: 1.6,
    cone: 0,
  },
  bow: {
    id: 'bow',
    name: 'Лук',
    texture: 'weapon_bow',
    originX: 0.54,
    originY: 0.5,
    holdX: 8,
    holdY: 8,
    restAngle: 0,
    scale: 0.48,
    damage: 4,
    mobScale: 1,
    resourceDamage: 0,
    cooldownMs: 3000,
    meleeRange: 0,
    slashArc: 0,
    cone: 0,
  },
  pickaxe: {
    id: 'pickaxe',
    name: 'Ржавая кирка',
    texture: 'weapon_pickaxe',
    originX: 0.42,
    originY: 0.88,
    holdX: 11,
    holdY: 5,
    restAngle: 16,
    scale: 0.7,
    damage: 3,
    mobScale: 1,
    resourceDamage: 18,
    cooldownMs: 4500,
    meleeRange: 26,
    slashArc: 1.5,
    cone: 0,
  },
  firestaff: {
    id: 'firestaff',
    name: 'Огненная палка',
    texture: 'weapon_fire_staff',
    originX: 0.5,
    originY: 0.88,
    holdX: 10,
    holdY: 5,
    restAngle: 14,
    scale: 0.52,
    damage: 4,
    mobScale: 1,
    resourceDamage: 0,
    cooldownMs: 3000,
    meleeRange: 0,
    slashArc: 0,
    cone: 0,
  },
  poisonstaff: {
    id: 'poisonstaff',
    name: 'Ядовитая палка',
    texture: 'weapon_poison_staff',
    originX: 0.5,
    originY: 0.88,
    holdX: 10,
    holdY: 5,
    restAngle: 14,
    scale: 0.52,
    damage: 5,
    mobScale: 1,
    resourceDamage: 0,
    cooldownMs: 3000,
    meleeRange: 0,
    slashArc: 0,
    cone: 0,
  },
  ...Object.fromEntries(NEW_WEAPON_IDS.map((id) => {
    const spec = NEW_WEAPONS[id];
    return [id, {
      id,
      name: spec.name,
      texture: spec.texture,
      originX: spec.originX,
      originY: spec.originY,
      holdX: spec.holdX,
      holdY: spec.holdY,
      restAngle: spec.restAngle,
      scale: spec.scale,
      damage: newWeaponMidDamage(id),
      mobScale: 1,
      resourceDamage: 0,
      cooldownMs: spec.cooldownMs,
      meleeRange: spec.meleeRange,
      slashArc: spec.slashArc,
      cone: 0,
      style: spec.style,
      castMs: spec.castMs,
      projSpeed: spec.projSpeed,
      projLife: spec.projLife,
      projTexture: spec.projTexture,
      pierce: spec.pierce,
    } satisfies WeaponDef];
  })) as Record<NewWeaponId, WeaponDef>,
};

export const WEAPON_ORDER: WeaponId[] = ['sword', 'longsword', 'axe', 'bow', 'pickaxe', 'firestaff', 'poisonstaff', ...NEW_WEAPON_IDS];
export const MUD_STAFF_RANGE = 16 * 5;
export const MUD_STAFF_PUDDLE_MS = 5000;
export const MUD_STAFF_RADIUS = 20;
export const FIRE_STAFF_CAST_MS = 1000;
export const FIREBALL_SPEED = 170;
export const FIREBALL_LIFETIME_MS = 1400;
export const POISON_STAFF_RANGE = 16 * 6;
export const POISON_PUDDLE_DELAY_MS = 1400;
export const POISON_PUDDLE_MS = 6000;
export const POISON_PUDDLE_RADIUS = 20;
export const POISON_PUDDLE_STACKS = 5;

export function physicalDamage(amount: number, defense: number): number {
  if (amount <= 0) return 0;
  return Math.max(1, amount - defense);
}

export function weaponMobDamage(id: WeaponId): number {
  const def = WEAPONS[id];
  return Math.round(def.damage * def.mobScale);
}

export const PLAYER_MAX_HP = 100;
export const GOBLIN_MAX_HP = 10;
export const GOBLIN_CONTACT_DAMAGE = 10;
export const GOBLIN_CONTACT_COOLDOWN_MS = 1200;
