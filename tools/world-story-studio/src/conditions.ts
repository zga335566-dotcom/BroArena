import type { ConditionExpression, ConditionOperator, StoryVariable } from './model';

const OPERATORS: Record<string, ConditionOperator> = {
  '==': 'eq', '!=': 'neq', '>': 'gt', '>=': 'gte', '<': 'lt', '<=': 'lte',
};
const OPERATOR_TEXT: Record<ConditionOperator, string> = {
  eq: '==', neq: '!=', gt: '>', gte: '>=', lt: '<', lte: '<=',
};

export interface ConditionParseResult {
  expression: ConditionExpression | null;
  error: string | null;
}

export function formatCondition(expression: ConditionExpression): string {
  const value = typeof expression.value === 'string'
    ? JSON.stringify(expression.value)
    : String(expression.value);
  return `${expression.variableId} ${OPERATOR_TEXT[expression.operator]} ${value}`;
}

/** Parses only a single typed comparison. Never evaluates source code. */
export function parseCondition(source: string, variables: StoryVariable[]): ConditionParseResult {
  const input = source.trim();
  if (!input) return { expression: null, error: null };
  const match = /^([a-z][a-z0-9_]{0,63})\s*(==|!=|>=|<=|>|<)\s*(true|false|-?\d+(?:\.\d+)?|"(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*')$/.exec(input);
  if (!match) return { expression: null, error: 'Используйте сравнение: variable_id == true, level >= 5 или route == "helped".' };
  const variable = variables.find(item => item.id === match[1]);
  if (!variable) return { expression: null, error: `Переменная «${match[1]}» не объявлена в истории.` };
  const raw = match[3];
  let value: boolean | number | string;
  if (raw === 'true' || raw === 'false') value = raw === 'true';
  else if (/^-?\d/.test(raw)) value = Number(raw);
  else {
    try { value = JSON.parse(raw.startsWith("'") ? JSON.stringify(raw.slice(1, -1)) : raw) as string; }
    catch { return { expression: null, error: 'Некорректная строковая константа.' }; }
  }
  if (typeof value !== variable.type) return { expression: null, error: `Переменная «${variable.id}» имеет тип ${variable.type}, а условие использует ${typeof value}.` };
  const operator = OPERATORS[match[2]];
  if (variable.type !== 'number' && !['eq', 'neq'].includes(operator)) {
    return { expression: null, error: 'Операторы сравнения порядка доступны только для числовых переменных.' };
  }
  return { expression: { variableId: variable.id, operator, value }, error: null };
}

export function evaluateCondition(
  expression: ConditionExpression,
  values: Readonly<Record<string, boolean | number | string>>,
): boolean {
  if (!Object.prototype.hasOwnProperty.call(values, expression.variableId)) return false;
  const actual = values[expression.variableId];
  const expected = expression.value;
  if (typeof actual !== typeof expected) return false;
  switch (expression.operator) {
    case 'eq': return actual === expected;
    case 'neq': return actual !== expected;
    case 'gt': return typeof actual === 'number' && typeof expected === 'number' && actual > expected;
    case 'gte': return typeof actual === 'number' && typeof expected === 'number' && actual >= expected;
    case 'lt': return typeof actual === 'number' && typeof expected === 'number' && actual < expected;
    case 'lte': return typeof actual === 'number' && typeof expected === 'number' && actual <= expected;
  }
}
