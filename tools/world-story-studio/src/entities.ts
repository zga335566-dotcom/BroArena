import type { PropType } from '../../../src/game/props';

export type EntityKind = 'npc' | 'monster' | 'player' | 'interactable' | 'container' | 'decoration';
export type EntityBehavior = 'idle' | 'patrol' | 'guard' | 'hostile' | 'vendor' | 'questgiver' | 'passive';

export type NpcActivity = 'idle' | 'work' | 'sleep' | 'patrol';

export interface NpcScheduleEntry {
  id: string;
  label: string;
  startHour: number;
  endHour: number;
  activity: NpcActivity;
  destinationX: number;
  destinationY: number;
}

export interface NpcProfile {
  dialogueLines: string[];
  linkedStoryNodeId?: string;
  interactionRadius: number;
  activeFromHour: number;
  activeToHour: number;
  schedule: NpcScheduleEntry[];
}

export interface EntityDefinition {
  id: string;
  name: string;
  kind: EntityKind;
  visual: PropType;
  behavior: EntityBehavior;
  description: string;
  tags: string[];
  npcProfile?: NpcProfile;
}

export interface EntityValidationContext {
  entityIds: Set<string>;
}

const ENTITY_ID_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;

export function createEntityDefinition(index: number): EntityDefinition {
  return {
    id: `entity_${index}`,
    name: 'Новая сущность',
    kind: 'npc',
    visual: 'goblin',
    behavior: 'idle',
    description: '',
    tags: [],
    npcProfile: { dialogueLines: [], interactionRadius: 2, activeFromHour: 0, activeToHour: 24, schedule: [] },
  };
}

export function validateEntityDefinitions(entities: EntityDefinition[], storyNodeIds: Set<string> = new Set()): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const entity of entities) {
    if (!ENTITY_ID_PATTERN.test(entity.id)) errors.push(`Некорректный ID сущности: ${entity.id}`);
    if (ids.has(entity.id)) errors.push(`Повторяется ID сущности: ${entity.id}`);
    ids.add(entity.id);
    if (!entity.name.trim()) errors.push(`У сущности ${entity.id} отсутствует название.`);
    if (entity.npcProfile) {
      const profile = entity.npcProfile;
      if (!Array.isArray(profile.schedule)) profile.schedule = [];
      const scheduleIds = new Set<string>();
      const orderedSchedule = [...profile.schedule].sort((a, b) => a.startHour - b.startHour);
      for (let index = 0; index < orderedSchedule.length; index++) {
        const entry = orderedSchedule[index];
        if (!/^[a-z][a-z0-9_]{0,63}$/.test(entry.id) || scheduleIds.has(entry.id)) errors.push(`У сущности ${entity.id} некорректный или повторяющийся ID расписания ${entry.id}.`);
        scheduleIds.add(entry.id);
        if (!entry.label.trim()) errors.push(`У сущности ${entity.id} у события расписания отсутствует название.`);
        if (!Number.isInteger(entry.startHour) || entry.startHour < 0 || entry.startHour > 23 || !Number.isInteger(entry.endHour) || entry.endHour < 1 || entry.endHour > 24 || entry.startHour >= entry.endHour) errors.push(`У сущности ${entity.id} некорректный интервал расписания ${entry.id}.`);
        if (!Number.isInteger(entry.destinationX) || !Number.isInteger(entry.destinationY) || entry.destinationX < 0 || entry.destinationY < 0) errors.push(`У сущности ${entity.id} некорректная точка назначения ${entry.id}.`);
        if (index > 0 && orderedSchedule[index - 1].endHour > entry.startHour) errors.push(`У сущности ${entity.id} пересекаются интервалы расписания ${orderedSchedule[index - 1].id} и ${entry.id}.`);
      }
      if (!Number.isFinite(profile.interactionRadius) || profile.interactionRadius < 0 || profile.interactionRadius > 20) errors.push(`У сущности ${entity.id} радиус взаимодействия должен быть от 0 до 20 клеток.`);
      if (!Number.isInteger(profile.activeFromHour) || profile.activeFromHour < 0 || profile.activeFromHour > 23) errors.push(`У сущности ${entity.id} некорректное начало расписания.`);
      if (!Number.isInteger(profile.activeToHour) || profile.activeToHour < 1 || profile.activeToHour > 24) errors.push(`У сущности ${entity.id} некорректный конец расписания.`);
      if (profile.activeFromHour === profile.activeToHour) errors.push(`У сущности ${entity.id} расписание имеет нулевую длительность.`);
      if (profile.linkedStoryNodeId && !storyNodeIds.has(profile.linkedStoryNodeId)) errors.push(`Сущность ${entity.id} связана с отсутствующим сюжетным узлом ${profile.linkedStoryNodeId}.`);
      if (!Array.isArray(profile.dialogueLines) || profile.dialogueLines.some(line => typeof line !== 'string')) errors.push(`У сущности ${entity.id} некорректные реплики.`);
    }
    if (!Array.isArray(entity.tags) || entity.tags.some(tag => typeof tag !== 'string' || !tag.trim())) {
      errors.push(`У сущности ${entity.id} некорректные теги.`);
    }
  }
  return errors;
}

export function entityLabel(entity: EntityDefinition): string {
  return `${entity.name} · ${entity.id}`;
}
