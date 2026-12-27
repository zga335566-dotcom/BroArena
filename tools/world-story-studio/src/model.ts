export type StoryCategory = 'main' | 'side';
export type StoryNodeType = 'start' | 'dialogue' | 'choice' | 'condition' | 'event' | 'interaction' | 'investigation' | 'combat' | 'reward' | 'journal' | 'end';
export type StateScope = 'character' | 'party_instance' | 'world';
export type StoryValueType = 'boolean' | 'number' | 'string';
export interface StoryVariable {
  id: string;
  label: string;
  type: StoryValueType;
  scope: StateScope;
  defaultValue: boolean | number | string;
}
export type ConditionOperator = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte';
export interface ConditionExpression {
  variableId: string;
  operator: ConditionOperator;
  value: boolean | number | string;
}

export interface StoryVariableEffect {
  variableId: string;
  value: boolean | number | string;
}

export interface StoryTransition {
  id: string;
  label: string;
  target: string;
  condition?: string;
  effects?: StoryVariableEffect[];
}

export type DialogueEmotion = 'neutral' | 'happy' | 'sad' | 'angry' | 'worried';
export interface DialogueLine {
  id: string;
  speakerEntityId?: string;
  text: string;
  emotion: DialogueEmotion;
}

export interface StoryNode {
  id: string;
  type: StoryNodeType;
  title: string;
  text?: string;
  speakerEntityId?: string;
  participantEntityIds?: string[];
  dialogueLines?: DialogueLine[];
  transitions: StoryTransition[];
  position?: { x: number; y: number };
}

export interface StoryDefinition {
  schemaVersion: 1;
  id: string;
  version: number;
  title: string;
  category: StoryCategory;
  startNodeId: string;
  mapId: string;
  nodes: StoryNode[];
  variables?: StoryVariable[];
}

export interface ConditionalPlacement {
  placementId: string;
  mapId: string;
  entityId: string;
  x: number;
  y: number;
  scope: StateScope;
  visibleWhen?: string;
  spawnWhen?: string;
  interactionWhen?: string;
  variantWhen?: string;
}

export function createStory(): StoryDefinition {
  return {
    schemaVersion: 1,
    id: 'new-story',
    version: 1,
    title: 'Новая история',
    category: 'side',
    startNodeId: 'start',
    mapId: 'dense-forest',
    variables: [],
    nodes: [
      { id: 'start', type: 'start', title: 'Начало истории', transitions: [{ id: 'next', label: 'Продолжить', target: 'dialogue' }] },
      { id: 'dialogue', type: 'dialogue', title: 'Первая встреча', text: 'Добавьте текст диалога…', transitions: [{ id: 'finish', label: 'Завершить пример', target: 'ending' }] },
      { id: 'ending', type: 'end', title: 'Финал', text: 'История завершена.', transitions: [] },
    ],
  };
}

export function validateStory(story: StoryDefinition): string[] {
  const errors: string[] = [];
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(story.id)) errors.push('ID истории должен содержать только строчные латинские буквы, цифры и дефисы.');
  if (!story.title.trim()) errors.push('Укажите название истории.');
  if (!story.nodes.length) errors.push('В истории нет узлов.');
  const variableIds = new Set<string>();
  for (const variable of story.variables ?? []) {
    if (!/^[a-z][a-z0-9_]{0,63}$/.test(variable.id)) errors.push(`Некорректный ID переменной: ${variable.id}`);
    if (variableIds.has(variable.id)) errors.push(`Повторяется ID переменной: ${variable.id}`);
    variableIds.add(variable.id);
    if (!variable.label.trim()) errors.push(`У переменной ${variable.id} отсутствует название.`);
    if (typeof variable.defaultValue !== variable.type) errors.push(`Начальное значение переменной ${variable.id} не соответствует типу ${variable.type}.`);
  }

  for (const node of story.nodes) {
    for (const edge of node.transitions) {
      for (const effect of edge.effects ?? []) {
        const variable = (story.variables ?? []).find(item => item.id === effect.variableId);
        if (!variable) errors.push(`Переход ${edge.id} изменяет неизвестную переменную ${effect.variableId}.`);
        else if (typeof effect.value !== variable.type) errors.push(`Значение эффекта ${effect.variableId} не соответствует типу переменной.`);
      }
    }
  }

  const ids = new Set<string>();
  for (const node of story.nodes) {
    if (ids.has(node.id)) errors.push(`Повторяется ID узла: ${node.id}`);
    ids.add(node.id);
    if (!node.title.trim()) errors.push(`У узла ${node.id} отсутствует название.`);
  }
  if (!ids.has(story.startNodeId)) errors.push('Стартовый узел не существует.');
  for (const node of story.nodes) {
    for (const edge of node.transitions) {
      if (!ids.has(edge.target)) errors.push(`Переход «${edge.label}» из ${node.id} ведёт в неизвестный узел ${edge.target}.`);
    }
    if (node.type === 'end' && node.transitions.length) errors.push(`Финальный узел ${node.id} не должен иметь исходящих переходов.`);
    if (node.type !== 'end' && node.transitions.length === 0) errors.push(`Узел ${node.id} не имеет продолжения и может создать тупик.`);
  }
  const byId = new Map(story.nodes.map(node => [node.id, node]));
  const reachable = new Set<string>();
  const queue = [story.startNodeId];
  while (queue.length) {
    const id = queue.shift()!;
    if (reachable.has(id)) continue;
    reachable.add(id);
    for (const edge of byId.get(id)?.transitions ?? []) queue.push(edge.target);
  }
  for (const node of story.nodes) if (!reachable.has(node.id)) errors.push(`Узел ${node.id} недостижим из начала истории.`);
  const canEnd = new Set(story.nodes.filter(node => node.type === 'end').map(node => node.id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of story.nodes) {
      if (!canEnd.has(node.id) && node.transitions.some(edge => canEnd.has(edge.target))) {
        canEnd.add(node.id);
        changed = true;
      }
    }
  }
  if (!canEnd.has(story.startNodeId)) errors.push('Из стартового узла не найден путь к финалу.');
  for (const node of story.nodes) if (reachable.has(node.id) && !canEnd.has(node.id)) errors.push(`Из узла ${node.id} нет пути к финалу.`);
  return [...new Set(errors)];
}
