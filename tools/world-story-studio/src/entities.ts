import type { PropType } from '../../../src/game/props';

export type EntityKind = 'npc' | 'monster' | 'interactable' | 'container' | 'decoration';
export type EntityBehavior = 'idle' | 'patrol' | 'guard' | 'hostile' | 'vendor' | 'questgiver' | 'passive';

export interface EntityDefinition {
  id: string;
  name: string;
  kind: EntityKind;
  visual: PropType;
  behavior: EntityBehavior;
  description: string;
  tags: string[];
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
  };
}

export function validateEntityDefinitions(entities: EntityDefinition[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const entity of entities) {
    if (!ENTITY_ID_PATTERN.test(entity.id)) errors.push(`Некорректный ID сущности: ${entity.id}`);
    if (ids.has(entity.id)) errors.push(`Повторяется ID сущности: ${entity.id}`);
    ids.add(entity.id);
    if (!entity.name.trim()) errors.push(`У сущности ${entity.id} отсутствует название.`);
    if (!Array.isArray(entity.tags) || entity.tags.some(tag => typeof tag !== 'string' || !tag.trim())) {
      errors.push(`У сущности ${entity.id} некорректные теги.`);
    }
  }
  return errors;
}

export function entityLabel(entity: EntityDefinition): string {
  return `${entity.name} · ${entity.id}`;
}
