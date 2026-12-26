import { WEAPONS, type WeaponId } from './weapons';
import { courageRemainingMs } from './buffs';
import { getProgress, xpToNext } from './progress';
import { refreshQuestJournal } from './questJournalUi';

export function showHud(): void {
  document.getElementById('loading')?.classList.add('hidden');
  document.getElementById('hud')?.classList.remove('hidden');
  document.getElementById('vitals')?.classList.remove('hidden');
  document.getElementById('touch')?.classList.remove('hidden');
  document.getElementById('minimap')?.classList.remove('hidden');
  refreshQuestJournal();
}

export function setZoneLabel(name: string | null): void {
  const label = document.getElementById('zone-label');
  if (!label) return;
  if (!name) {
    label.classList.add('hidden');
    label.textContent = '';
    return;
  }
  label.textContent = name;
  label.classList.remove('hidden');
}

export function setLoadingProgress(value: number): void {
  const fill = document.getElementById('loading-fill');
  const label = document.getElementById('loading-label');
  const percent = Math.round(value * 100);
  if (fill) fill.style.width = `${percent}%`;
  if (label) label.textContent = `Загрузка спрайтов… ${percent}%`;
}

export function showError(message: string): void {
  document.getElementById('loading')?.classList.add('hidden');
  const error = document.getElementById('error');
  const text = document.getElementById('error-text');
  error?.classList.remove('hidden');
  if (text) text.textContent = message;
}

export function setLocationName(name: string): void {
  document.title = name;
}

export function setWeaponLabel(id: WeaponId | null, cooldownMs?: number, damage?: number): void {
  const name = document.getElementById('weapon-name');
  const stats = document.getElementById('weapon-stats');
  if (!id) {
    if (name) name.textContent = 'Нет оружия';
    if (stats) stats.textContent = 'Пустые руки';
    return;
  }

  const def = WEAPONS[id];
  const cooldown = cooldownMs ?? def.cooldownMs;
  if (name) name.textContent = def.name;
  if (stats) {
    const courageLeft = courageRemainingMs();
    const courage = courageLeft > 0 ? ` · Отвага ${formatCourage(courageLeft)}` : '';
    if (id === 'firestaff') stats.textContent = `Огонь ${damage ?? def.damage} · КД ${formatCooldown(cooldown)} с${courage}`;
    else if (id === 'poisonstaff') stats.textContent = `Яд 5/с · КД ${formatCooldown(cooldown)} с${courage}`;
    else if (id === 'mudstaff') stats.textContent = `Лужа 1/с · КД ${formatCooldown(cooldown)} с${courage}`;
    else stats.textContent = `Урон ${damage ?? def.damage} · КД ${formatCooldown(cooldown)} с${courage}`;
  }
}

function formatCourage(remainingMs: number): string {
  const total = Math.ceil(remainingMs / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function formatCooldown(cooldownMs: number): string {
  const seconds = cooldownMs / 1000;
  return Number.isInteger(seconds) ? seconds.toFixed(0) : seconds.toFixed(1);
}

export function setCombatHud(
  playerHp: number,
  playerMax: number,
  cooldownLeftMs: number,
): void {
  const player = document.getElementById('player-hp');
  const hpFill = document.getElementById('hp-fill');
  const cooldown = document.getElementById('weapon-cooldown');
  const ratio = playerMax > 0 ? Math.max(0, Math.min(1, playerHp / playerMax)) : 0;
  if (player) player.textContent = `${playerHp} / ${playerMax}`;
  if (hpFill) hpFill.style.width = `${ratio * 100}%`;
  if (cooldown) {
    cooldown.textContent = cooldownLeftMs > 0 ? `КД ${(cooldownLeftMs / 1000).toFixed(1)} с` : 'Готово';
  }
  refreshProgressHud();
}

export function setBootsAbilityHud(equipped: boolean, hasteLeftMs: number, cooldownLeftMs: number): void {
  const panel = document.getElementById('boots-ability');
  const status = document.getElementById('boots-ability-status');
  const button = document.getElementById('boots-btn');
  panel?.classList.toggle('hidden', !equipped);
  button?.classList.toggle('hidden', !equipped);
  if (!equipped) return;
  const text = hasteLeftMs > 0
    ? `Ускорение ${(hasteLeftMs / 1000).toFixed(1)} с`
    : cooldownLeftMs > 0
      ? `КД ${(cooldownLeftMs / 1000).toFixed(1)} с`
      : 'Shift';
  if (status) status.textContent = text;
  if (button) button.textContent = hasteLeftMs > 0 ? 'Бег' : cooldownLeftMs > 0 ? 'КД' : 'Ускорение';
}

export function refreshProgressHud(): void {
  const progress = getProgress();
  const needed = xpToNext(progress.level);
  const level = document.getElementById('player-level');
  const xp = document.getElementById('player-xp');
  const xpFill = document.getElementById('xp-fill');
  if (level) level.textContent = String(progress.level);
  if (xp) xp.textContent = `${progress.xp} / ${needed}`;
  if (xpFill) xpFill.style.width = `${needed > 0 ? (progress.xp / needed) * 100 : 0}%`;
}

export function showDeathScreen(): void {
  document.getElementById('death')?.classList.remove('hidden');
}

export function hideDeathScreen(): void {
  document.getElementById('death')?.classList.add('hidden');
}

export function showOutcome(text: string | null, banner = false): void {
  const outcome = document.getElementById('outcome');
  if (!outcome) return;
  outcome.classList.toggle('banner', banner && Boolean(text));
  if (!text) {
    outcome.classList.add('hidden');
    outcome.textContent = '';
    return;
  }
  outcome.textContent = text;
  outcome.classList.remove('hidden');
}
