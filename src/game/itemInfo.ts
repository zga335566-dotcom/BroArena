import { QUALITY_LABEL, SUFFIX_LABEL } from './craft';
import { ARCHER_RING, COURAGE_POTION, IRON_ORE, OGRE_EAR, SLIME_CLUMP, WOOD_LOG, WORN_BOOTS, type InvItem } from './inventory';
import { TROPHIES } from './enemyPack';
import { WEAPONS, weaponMobDamage, type WeaponId } from './weapons';
import { isNewWeapon, NEW_WEAPONS } from './newWeapons';

export interface ItemInfo {
  name: string;
  unique: boolean;
  quality?: InvItem['quality'];
  lines: string[];
}

export function itemInfo(item: InvItem): ItemInfo {
  if (item.trash) {
    return { name: 'Мусор', unique: false, lines: ['Сломанная вещь.', 'Пользы от неё больше нет.'] };
  }
  if (item.kind === 'armor') return armorInfo();
  if (item.kind === 'boots') return bootsInfo();
  if (item.kind === 'clump') return clumpInfo();
  if (item.kind === 'ear') return earInfo();
  if (item.kind === 'potion') return potionInfo();
  if (item.kind === 'wood') return woodInfo(item.count);
  if (item.kind === 'ore') return oreInfo(item.count);
  if (item.kind === 'trophy') return trophyInfo(item);
  if (item.kind === 'ring' || !item.weapon) return ringInfo();
  return weaponInfo(item.weapon, item.unique, item);
}

export function weaponInfo(weapon: WeaponId, unique = false, item?: InvItem): ItemInfo {
  const def = WEAPONS[weapon];
  if (weapon === 'bow') {
    return {
      name: def.name,
      unique,
      lines: [
        'Стреляет стрелами по курсору.',
        `Урон ${def.damage}.`,
        `Перезарядка ${formatSeconds(def.cooldownMs)} с.`,
        `С кольцом лучника перезарядка ${formatSeconds(def.cooldownMs * ARCHER_RING.bowCooldownScale)} с.`,
      ],
    };
  }

  if (isNewWeapon(weapon)) {
    const spec = NEW_WEAPONS[weapon];
    const lines = [
      spec.blurb,
      `Урон ${item?.damage ?? weaponMobDamage(weapon)}.`,
      `Перезарядка ${formatSeconds(def.cooldownMs)} с.`,
    ];
    if (spec.castMs) lines.push(`Перед кастом задержка ${formatSeconds(spec.castMs)} с.`);
    if (item?.quality) lines.push(`Качество: ${QUALITY_LABEL[item.quality]}.`);
    if (item?.suffix && item.suffixValue) lines.push(`${SUFFIX_LABEL[item.suffix]} ${item.suffixValue}.`);
    if (item?.crafter) lines.push(`Изготовил: ${item.crafter}.`);
    return {
      name: def.name,
      unique,
      quality: item?.quality,
      lines,
    };
  }

  if (weapon === 'firestaff' || weapon === 'poisonstaff') {
    const lines = weapon === 'firestaff'
      ? [
        'Стреляет огненными шарами по курсору.',
        `Накладывает ${item?.damage ?? def.damage} огня.`,
        'Перед кастом задержка 1 с.',
        `Перезарядка ${formatSeconds(def.cooldownMs)} с.`,
      ]
      : [
        'Клик по месту в радиусе 6 клеток создаёт ядовитую лужу.',
        'Через 1,4 с круг становится токсичной лужей.',
        'Кто стоит в луже, получает 5 яда каждую секунду.',
        `Перезарядка ${formatSeconds(def.cooldownMs)} с.`,
      ];
    if (item?.quality) lines.push(`Качество: ${QUALITY_LABEL[item.quality]}.`);
    if (item?.suffix && item.suffixValue) lines.push(`${SUFFIX_LABEL[item.suffix]} ${item.suffixValue}.`);
    if (item?.crafter) lines.push(`Изготовил: ${item.crafter}.`);
    return {
      name: def.name,
      unique,
      quality: item?.quality,
      lines,
    };
  }

  const lines = [
    'Оружие ближнего боя.',
    `Урон по мобам ${item?.damage ?? weaponMobDamage(weapon)}.`,
    `Перезарядка ${formatSeconds(def.cooldownMs)} с.`,
  ];
  if (item?.quality) lines.push(`Качество: ${QUALITY_LABEL[item.quality]}.`);
  if (item?.suffix && item.suffixValue) lines.push(`${SUFFIX_LABEL[item.suffix]} ${item.suffixValue}.`);
  if (item?.crafter) lines.push(`Изготовил: ${item.crafter}.`);
  if (def.cone > 0) lines.push(`Конус удара ${def.cone}.`);
  if (weapon === 'longsword') {
    lines.push('Клавиша E — «Пронзание»: удар на 4 клетки, 10 урона.');
    lines.push('Попавшие враги на 13 с теряют 3 защиты.');
  }
  if (weapon === 'axe') {
    lines.push(`Урон по дереву ${def.resourceDamage}.`);
    lines.push('Рубит деревья в лесу.');
  }
  if (weapon === 'pickaxe') {
    lines.push(`Урон по железу ${def.resourceDamage}.`);
    lines.push('Добывает железную руду из залежей.');
  }
  return {
    name: def.name,
    unique,
    quality: item?.quality,
    lines,
  };
}

export function armorInfo(): ItemInfo {
  return {
    name: 'Броня',
    unique: false,
    lines: [
      'Надевается в слот брони.',
      'Защищает рыцаря в бою.',
    ],
  };
}

export function bootsInfo(): ItemInfo {
  return {
    name: WORN_BOOTS.name,
    unique: false,
    lines: [
      'Надевается в слот ботинок.',
      'Пока надеты, скорость бега выше на 2%.',
      'Дарует способность «Ускорение 1»: на 5 с бег на 10% быстрее.',
      'Перезарядка 15 с. Клавиша Shift.',
    ],
  };
}

export function clumpInfo(): ItemInfo {
  return {
    name: SLIME_CLUMP.name,
    unique: false,
    lines: [
      'Квестовый предмет из лесной слизи.',
      'Можно положить в сумку.',
      'В слот оружия не кладётся.',
    ],
  };
}

export function earInfo(): ItemInfo {
  return {
    name: OGRE_EAR.name,
    unique: false,
    lines: [
      'Добыча с огра-шамана.',
      'Нужно для приготовления зелий.',
      'В слот оружия не кладётся.',
    ],
  };
}

export function woodInfo(count = 1): ItemInfo {
  return {
    name: WOOD_LOG.name,
    unique: false,
    lines: [
      count > 1 ? `Связка брёвен: ${count}.` : 'Обычное бревно из лесного дерева.',
      'Нужно кузнецу Виссёру.',
      'В слот оружия не кладётся.',
    ],
  };
}

export function oreInfo(count = 1): ItemInfo {
  return {
    name: IRON_ORE.name,
    unique: false,
    lines: [
      count > 1 ? `Куски руды: ${count}.` : 'Кусок железной руды.',
      'Добывается киркой из залежей.',
      'В слот оружия не кладётся.',
    ],
  };
}

export function trophyInfo(item: Pick<InvItem, 'name' | 'trophy'>): ItemInfo {
  const def = item.trophy ? TROPHIES[item.trophy] : null;
  return {
    name: def?.name ?? item.name,
    unique: false,
    lines: [
      def ? `Добыча с врага: ${def.from}.` : 'Добыча с лесного врага.',
      'Можно положить в сумку.',
      'В слот оружия не кладётся.',
    ],
  };
}

export function potionInfo(): ItemInfo {
  return {
    name: COURAGE_POTION.name,
    unique: false,
    lines: [
      'На 4 минуты увеличивает урон от оружия на 5.',
      'Правый клик в инвентаре — выпить.',
    ],
  };
}

export function ringInfo(): ItemInfo {
  return {
    name: ARCHER_RING.name,
    unique: false,
    lines: [
      'Надевается в слот кольца.',
      `Пока надето, лук перезаряжается за ${formatSeconds(WEAPONS.bow.cooldownMs * ARCHER_RING.bowCooldownScale)} с вместо ${formatSeconds(WEAPONS.bow.cooldownMs)} с.`,
    ],
  };
}

function formatSeconds(cooldownMs: number): string {
  const seconds = cooldownMs / 1000;
  return Number.isInteger(seconds) ? seconds.toFixed(0) : seconds.toFixed(1).replace('.', ',');
}
