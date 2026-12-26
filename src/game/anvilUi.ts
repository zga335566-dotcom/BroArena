import { rollCraftedFireStaff, rollCraftedLongsword, rollCraftedNewWeapon, rollCraftedPoisonStaff } from './craft';
import { TROPHIES } from './enemyPack';
import {
  canStoreWeapon,
  consumeGridItem,
  findGridItem,
  restoreGridItem,
  tryStoreCraftedStaff,
  tryStoreCraftedWeapon,
  tryStoreStackCount,
  type InvItem,
} from './inventory';
import { hideItemTooltip } from './itemTooltip';
import { setInventoryGridHandlers, toggleInventory } from './inventoryUi';
import { toggleMap } from './mapUi';
import { toggleQuestJournal } from './questJournalUi';
import { toggleSkillTree } from './skillTreeUi';
import { getPlayerSession } from './session';
import { showOutcome } from './hud';
import { NEW_WEAPON_IDS, NEW_WEAPONS, craftHint, type CraftNeed, type NewWeaponId } from './newWeapons';

type AnvilRecipe = 'longsword' | 'firestaff' | 'poisonstaff' | NewWeaponId;
type AnvilSlot = 'wood' | 'ore' | 'ear' | 'clump' | 'trophy';

const BASE_RECIPES: Record<'longsword' | 'firestaff' | 'poisonstaff', { hint: string; button: string; need: CraftNeed }> = {
  longsword: { hint: 'Положи 15 древесины и 2 металлические руды, затем выкуй длинный меч.', button: 'Выковать длинный меч', need: { wood: 15, ore: 2 } },
  firestaff: { hint: 'Положи 3 уха огра и 20 брёвен, затем выкуй огненную палку.', button: 'Выковать огненную палку', need: { wood: 20, ear: 3 } },
  poisonstaff: { hint: 'Положи 5 сгустков слизи и 15 брёвен, затем выкуй ядовитую палку.', button: 'Выковать ядовитую палку', need: { wood: 15, clump: 5 } },
};

let open = false;
let bound = false;
let recipe: AnvilRecipe = 'longsword';
let woodSlot: InvItem | null = null;
let oreSlot: InvItem | null = null;
const earSlots: InvItem[] = [];
const clumpSlots: InvItem[] = [];
const trophySlots: InvItem[] = [];

export function bindAnvilUi(): void {
  if (bound) return;
  bound = true;
  fillRecipeButtons();
  const panel = document.getElementById('anvil');
  document.getElementById('anvil-close')?.addEventListener('click', () => toggleAnvil(false));
  document.getElementById('anvil-craft')?.addEventListener('click', () => craftSelected());
  panel?.addEventListener('click', (event) => {
    const recipeButton = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-anvil-recipe]');
    const next = recipeButton?.dataset.anvilRecipe;
    if (next && isRecipe(next)) {
      setRecipe(next);
      return;
    }
    const slot = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-anvil-slot]');
    if (!slot) return;
    const kind = slot.dataset.anvilSlot;
    if (kind === 'wood' || kind === 'ore' || kind === 'ear' || kind === 'clump' || kind === 'trophy') returnAnvilSlot(kind);
  });
  panel?.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('keydown', (event) => {
    if (event.code !== 'Escape' || !open) return;
    event.preventDefault();
    toggleAnvil(false);
  });
  setInventoryGridHandlers({
    click: (uid) => tryPlaceAnvil(uid),
    drop: (uid, clientX, clientY) => {
      const slot = anvilSlotAt(clientX, clientY);
      return slot !== null && dropOnAnvil(uid, slot);
    },
    close: () => {
      if (!open) return;
      open = false;
      returnAnvilSlots();
      hideItemTooltip();
      document.getElementById('anvil')?.classList.add('hidden');
    },
  });
}

export function toggleAnvil(force?: boolean): void {
  const next = force ?? !open;
  if (next === open) {
    if (open) renderAnvil();
    return;
  }
  open = next;
  if (open) {
    toggleSkillTree(false);
    toggleMap(false);
    toggleQuestJournal(false);
    toggleInventory(true);
  } else {
    returnAnvilSlots();
    hideItemTooltip();
    toggleInventory(false);
  }
  document.getElementById('anvil')?.classList.toggle('hidden', !open);
  renderAnvil();
}

export function isAnvilOpen(): boolean {
  return open;
}

export function tryPlaceAnvil(uid: string): boolean {
  if (!open) return false;
  const placed = findGridItem(uid);
  if (!placed) return false;
  if (placed.item.kind === 'wood' || placed.item.kind === 'ore' || placed.item.kind === 'ear' || placed.item.kind === 'clump') {
    return dropOnAnvil(uid, placed.item.kind);
  }
  if (placed.item.kind === 'trophy') return dropOnAnvil(uid, 'trophy');
  return false;
}

function fillRecipeButtons(): void {
  const host = document.querySelector('.anvil-recipes');
  if (!host) return;
  host.innerHTML = [
    '<button type="button" data-anvil-recipe="longsword" class="active">Длинный меч</button>',
    '<button type="button" data-anvil-recipe="firestaff">Огненная палка</button>',
    '<button type="button" data-anvil-recipe="poisonstaff">Ядовитая палка</button>',
    ...NEW_WEAPON_IDS.map((id) => `<button type="button" data-anvil-recipe="${id}">${NEW_WEAPONS[id].name}</button>`),
  ].join('');
}

function isRecipe(value: string): value is AnvilRecipe {
  return value === 'longsword' || value === 'firestaff' || value === 'poisonstaff' || (NEW_WEAPON_IDS as readonly string[]).includes(value);
}

function currentNeed(): CraftNeed {
  if (recipe === 'longsword' || recipe === 'firestaff' || recipe === 'poisonstaff') return BASE_RECIPES[recipe].need;
  return NEW_WEAPONS[recipe].craft;
}

function setRecipe(next: AnvilRecipe): void {
  if (recipe === next) return;
  recipe = next;
  returnAnvilSlots();
  renderAnvil();
}

function anvilSlotAt(clientX: number, clientY: number): AnvilSlot | null {
  if (!open) return null;
  const node = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-anvil-slot]');
  const kind = node?.dataset.anvilSlot;
  if (kind === 'wood' || kind === 'ore' || kind === 'ear' || kind === 'clump' || kind === 'trophy') return kind;
  return null;
}

function dropOnAnvil(uid: string, slot: AnvilSlot): boolean {
  if (!open) return false;
  if (!slotVisible(slot)) return false;
  const placed = findGridItem(uid);
  if (!placed) return false;
  const need = currentNeed();
  if (slot === 'wood' || slot === 'ore') {
    if (placed.item.kind !== slot) return false;
    const current = slot === 'wood' ? woodSlot : oreSlot;
    if (current) return false;
    const item = consumeGridItem(uid);
    if (!item) return false;
    if (slot === 'wood') woodSlot = item;
    else oreSlot = item;
    renderAnvil();
    return true;
  }
  if (slot === 'trophy') {
    if (placed.item.kind !== 'trophy' || placed.item.trophy !== need.trophy) return false;
    if (trophySlots.length >= (need.trophyCount ?? 0)) return false;
    const item = consumeGridItem(uid);
    if (!item) return false;
    trophySlots.push(item);
    renderAnvil();
    return true;
  }
  if (placed.item.kind !== slot) return false;
  const bag = slot === 'ear' ? earSlots : clumpSlots;
  const limit = slot === 'ear' ? (need.ear ?? 3) : (need.clump ?? 5);
  if (bag.length >= limit) return false;
  const item = consumeGridItem(uid);
  if (!item) return false;
  bag.push(item);
  renderAnvil();
  return true;
}

function returnAnvilSlot(slot: AnvilSlot): void {
  if (slot === 'wood' || slot === 'ore') {
    const item = slot === 'wood' ? woodSlot : oreSlot;
    if (!item) return;
    if (!restoreGridItem(item)) return;
    if (slot === 'wood') woodSlot = null;
    else oreSlot = null;
    renderAnvil();
    return;
  }
  const bag = slot === 'ear' ? earSlots : slot === 'clump' ? clumpSlots : trophySlots;
  while (bag.length > 0) {
    const item = bag[bag.length - 1];
    if (!restoreGridItem(item)) break;
    bag.pop();
  }
  renderAnvil();
}

function returnAnvilSlots(): void {
  if (woodSlot && restoreGridItem(woodSlot)) woodSlot = null;
  if (oreSlot && restoreGridItem(oreSlot)) oreSlot = null;
  for (const bag of [earSlots, clumpSlots, trophySlots]) {
    while (bag.length > 0) {
      const item = bag[bag.length - 1];
      if (!restoreGridItem(item)) break;
      bag.pop();
    }
  }
}

function craftSelected(): void {
  if(goServer){toggleAnvil(false);void goChange('craft',recipe);return} if (recipe === 'firestaff') craftNamedStaff('firestaff');
  else if (recipe === 'poisonstaff') craftNamedStaff('poisonstaff');
  else if (recipe === 'longsword') craftLongsword();
  else craftNewWeapon(recipe);
}

function craftLongsword(): void {
  if (!open) return;
  const wood = woodSlot?.count ?? 0;
  const ore = oreSlot?.count ?? 0;
  if (wood < 15 || ore < 2) {
    showOutcome('Для длинного меча нужно положить 15 древесины и 2 руды.');
    return;
  }
  if (!canStoreWeapon('longsword')) {
    showOutcome('В сумке нет места для длинного меча.');
    return;
  }
  const crafter = getPlayerSession()?.nick || 'Кузнец';
  const rolled = rollCraftedLongsword(crafter);
  const stats = {
    quality: rolled.quality ?? 'common',
    damage: rolled.damage ?? 3,
    suffix: rolled.suffix ?? 'burn',
    suffixValue: rolled.suffixValue ?? 1,
    crafter: rolled.crafter ?? crafter,
  };
  if (!tryStoreCraftedWeapon('longsword', stats)) {
    showOutcome('Меч не поместился в сумку.');
    return;
  }
  const woodLeft = wood - 15;
  const oreLeft = ore - 2;
  woodSlot = null;
  oreSlot = null;
  if (woodLeft > 0) tryStoreStackCount('wood', woodLeft);
  if (oreLeft > 0) tryStoreStackCount('ore', oreLeft);
  renderAnvil();
  showOutcome(stats.quality === 'rare' ? 'Выкован редкий длинный меч.' : 'Выкован длинный меч.');
}

function craftNamedStaff(weapon: 'firestaff' | 'poisonstaff'): void {
  if (!open) return;
  const wood = woodSlot?.count ?? 0;
  if (weapon === 'firestaff' && (earSlots.length < 3 || wood < 20)) {
    showOutcome('Для огненной палки нужно положить 3 уха огра и 20 брёвен.');
    return;
  }
  if (weapon === 'poisonstaff' && (clumpSlots.length < 5 || wood < 15)) {
    showOutcome('Для ядовитой палки нужно положить 5 сгустков слизи и 15 брёвен.');
    return;
  }
  if (!canStoreWeapon(weapon)) {
    showOutcome('В сумке нет места для посоха.');
    return;
  }
  const crafter = getPlayerSession()?.nick || 'Кузнец';
  const rolled = weapon === 'firestaff' ? rollCraftedFireStaff(crafter) : rollCraftedPoisonStaff(crafter);
  const stats = {
    quality: rolled.quality ?? 'common',
    damage: rolled.damage ?? (weapon === 'firestaff' ? 4 : 5),
    suffix: rolled.suffix ?? (weapon === 'firestaff' ? 'burn' : 'poison'),
    suffixValue: rolled.suffixValue ?? 1,
    crafter: rolled.crafter ?? crafter,
  };
  if (!tryStoreCraftedStaff(weapon, stats)) {
    showOutcome('Посох не поместился в сумку.');
    return;
  }
  if (weapon === 'firestaff') earSlots.length = 0;
  else clumpSlots.length = 0;
  const woodLeft = wood - (weapon === 'firestaff' ? 20 : 15);
  woodSlot = null;
  if (woodLeft > 0) tryStoreStackCount('wood', woodLeft);
  renderAnvil();
  const name = weapon === 'firestaff' ? 'огненная палка' : 'ядовитая палка';
  showOutcome(stats.quality === 'rare' ? `Выкована редкая ${name}.` : `Выкована ${name}.`);
}

function craftNewWeapon(weapon: NewWeaponId): void {
  if (!open) return;
  const spec = NEW_WEAPONS[weapon];
  const need = spec.craft;
  const wood = woodSlot?.count ?? 0;
  const ore = oreSlot?.count ?? 0;
  if ((need.wood ?? 0) > wood || (need.ore ?? 0) > ore || (need.ear ?? 0) > earSlots.length || (need.clump ?? 0) > clumpSlots.length || (need.trophyCount ?? 0) > trophySlots.length) {
    showOutcome(`Не хватает материалов для ${spec.name.toLowerCase()}.`);
    return;
  }
  if (!canStoreWeapon(weapon)) {
    showOutcome(`В сумке нет места для ${spec.name.toLowerCase()}.`);
    return;
  }
  const crafter = getPlayerSession()?.nick || 'Кузнец';
  const rolled = rollCraftedNewWeapon(weapon, crafter);
  const stats = {
    quality: rolled.quality ?? 'common',
    damage: rolled.damage ?? spec.damageMin,
    suffix: rolled.suffix ?? spec.suffixes[0],
    suffixValue: rolled.suffixValue ?? 1,
    crafter: rolled.crafter ?? crafter,
  };
  if (!tryStoreCraftedWeapon(weapon, stats)) {
    showOutcome('Оружие не поместилось в сумку.');
    return;
  }
  consumeNeed(need);
  renderAnvil();
  showOutcome(stats.quality === 'rare' ? `Выкован редкий предмет: ${spec.name}.` : `Выковано: ${spec.name}.`);
}

function consumeNeed(need: CraftNeed): void {
  const woodLeft = (woodSlot?.count ?? 0) - (need.wood ?? 0);
  const oreLeft = (oreSlot?.count ?? 0) - (need.ore ?? 0);
  woodSlot = null;
  oreSlot = null;
  earSlots.splice(0, need.ear ?? 0);
  clumpSlots.splice(0, need.clump ?? 0);
  trophySlots.splice(0, need.trophyCount ?? 0);
  if (woodLeft > 0) tryStoreStackCount('wood', woodLeft);
  if (oreLeft > 0) tryStoreStackCount('ore', oreLeft);
}

function slotVisible(slot: AnvilSlot): boolean {
  const need = currentNeed();
  if (slot === 'wood') return (need.wood ?? 0) > 0;
  if (slot === 'ore') return (need.ore ?? 0) > 0;
  if (slot === 'ear') return (need.ear ?? 0) > 0;
  if (slot === 'clump') return (need.clump ?? 0) > 0;
  return (need.trophyCount ?? 0) > 0;
}

function renderAnvil(): void {
  const hint = document.getElementById('anvil-hint');
  const craft = document.getElementById('anvil-craft');
  const specName = recipe === 'longsword' || recipe === 'firestaff' || recipe === 'poisonstaff'
    ? BASE_RECIPES[recipe]
    : { hint: craftHint(recipe), button: `Выковать «${NEW_WEAPONS[recipe].name}»` };
  if (hint) hint.textContent = specName.hint;
  if (craft) craft.textContent = specName.button;
  document.querySelectorAll<HTMLElement>('[data-anvil-recipe]').forEach((button) => {
    button.classList.toggle('active', button.dataset.anvilRecipe === recipe);
  });
  document.querySelectorAll<HTMLElement>('[data-anvil-slot]').forEach((slot) => {
    const kind = slot.dataset.anvilSlot as AnvilSlot | undefined;
    slot.classList.toggle('hidden', !kind || !slotVisible(kind));
  });
  paintSlot('anvil-wood', woodSlot, 'Древесина');
  paintSlot('anvil-ore', oreSlot, 'Руда');
  paintCountSlot('anvil-ear', earSlots, 'Уши огра', 'ogre_ear');
  paintCountSlot('anvil-clump', clumpSlots, 'Сгустки', 'slime_clump');
  const trophy = currentNeed().trophy;
  paintCountSlot('anvil-trophy', trophySlots, trophy ? TROPHIES[trophy].name : 'Трофей', trophy ? TROPHIES[trophy].texture : 'trophy_skull');
}

function paintSlot(id: string, item: InvItem | null, empty: string): void {
  const node = document.getElementById(id);
  if (!node) return;
  node.classList.toggle('filled', Boolean(item));
  node.innerHTML = item
    ? `<img src="/assets/dungeon/${item.texture}.png" alt="${item.name}" draggable="false"><b>${item.count}</b>`
    : `<span>${empty}</span>`;
}

function paintCountSlot(id: string, items: InvItem[], empty: string, texture: string): void {
  const node = document.getElementById(id);
  if (!node) return;
  node.classList.toggle('filled', items.length > 0);
  node.innerHTML = items.length > 0
    ? `<img src="/assets/dungeon/${texture}.png" alt="${empty}" draggable="false"><b>${items.length}</b>`
    : `<span>${empty}</span>`;
}
import {goServer} from './goLink';
import {goChange} from './character';
