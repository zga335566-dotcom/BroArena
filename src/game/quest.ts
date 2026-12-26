export type SlimeQuestStage = 'none' | 'accepted' | 'done';
export type HusbandQuestStage = 'none' | 'accepted' | 'ready';
export type SmithQuestStage = 'none' | 'accepted' | 'done';

export interface QuestState {
  slime: SlimeQuestStage;
  metNiece: boolean;
  husband: HusbandQuestStage;
  smith: SmithQuestStage;
}

const listeners = new Set<() => void>();

let slime: SlimeQuestStage = 'none';
let metNiece = false;
let husband: HusbandQuestStage = 'none';
let smith: SmithQuestStage = 'none';

export function onQuestChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetQuest(): void {
  restoreQuest(null);
}

export function getQuest(): QuestState {
  return { slime, metNiece, husband, smith };
}

export function restoreQuest(state: QuestState | null | undefined): void {
  slime = state?.slime === 'accepted' || state?.slime === 'done' ? state.slime : 'none';
  metNiece = Boolean(state?.metNiece);
  husband = state?.husband === 'accepted' || state?.husband === 'ready' ? state.husband : 'none';
  smith = state?.smith === 'accepted' || state?.smith === 'done' ? state.smith : 'none';
  emit();
}

export function markNieceMet(): void {
  if (metNiece) return;
  metNiece = true;
  emit();
}

export function acceptSlimeQuest(): boolean {
  if (slime !== 'none') return false;
  slime = 'accepted';
  metNiece = true;
  emit();
  return true;
}

export function completeSlimeQuest(): boolean {
  if (slime !== 'accepted') return false;
  slime = 'done';
  emit();
  return true;
}

export function acceptHusbandQuest(): boolean {
  if (slime !== 'done' || husband !== 'none') return false;
  husband = 'accepted';
  emit();
  return true;
}

export function unlockAlchemy(): boolean {
  if (husband !== 'accepted') return false;
  husband = 'ready';
  emit();
  return true;
}

export function nieceShowsMark(): boolean {
  return slime === 'none';
}

export function husbandShowsExclaim(): boolean {
  return slime === 'done' && husband === 'none';
}

export function husbandShowsQuestion(): boolean {
  return husband === 'accepted';
}

export function alchemyUnlocked(): boolean {
  return husband === 'ready';
}

export function acceptSmithQuest(): boolean {
  if (husband !== 'ready' || smith !== 'none') return false;
  smith = 'accepted';
  emit();
  return true;
}

export function completeSmithQuest(): boolean {
  if (smith !== 'accepted') return false;
  smith = 'done';
  emit();
  return true;
}

export function smithShowsExclaim(): boolean {
  return husband === 'ready' && smith === 'none';
}

export function smithShowsQuestion(): boolean {
  return smith === 'accepted';
}

function emit(): void {
  for (const listener of listeners) listener();
}
