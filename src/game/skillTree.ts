export interface SkillNode {
  id: string;
  name: string;
  x: number;
  y: number;
  size: 'core' | 'small';
  lines: string[];
}

export interface SkillLink {
  from: string;
  to: string;
}

export const SKILL_NODES: SkillNode[] = [
  { id: 'up3', name: 'Ярость', x: 160, y: 36, size: 'small', lines: ['Перезарядка оружия на 20% быстрее.'] },
  { id: 'up2', name: 'Удар', x: 160, y: 108, size: 'small', lines: ['Дальность ближнего боя +8.'] },
  { id: 'up1', name: 'Сила', x: 160, y: 180, size: 'small', lines: ['Урон всего оружия +1.'] },
  { id: 'core', name: 'Основа', x: 160, y: 268, size: 'core', lines: ['Начальный навык рыцаря.', 'Открывает путь к остальным умениям.'] },
  { id: 'down1', name: 'Стойкость', x: 160, y: 356, size: 'small', lines: ['Получаемый урон −1, но не меньше 1.'] },
  { id: 'down2', name: 'Броня', x: 160, y: 428, size: 'small', lines: ['Получаемый урон −1, но не меньше 1.', 'Складывается со Стойкостью.'] },
  { id: 'down3', name: 'Живучесть', x: 160, y: 500, size: 'small', lines: ['Максимальное здоровье +20.'] },
];

export const SKILL_LINKS: SkillLink[] = [
  { from: 'up3', to: 'up2' },
  { from: 'up2', to: 'up1' },
  { from: 'up1', to: 'core' },
  { from: 'core', to: 'down1' },
  { from: 'down1', to: 'down2' },
  { from: 'down2', to: 'down3' },
];

export function neighborsOf(id: string): string[] {
  const neighbors: string[] = [];
  for (const link of SKILL_LINKS) {
    if (link.from === id) neighbors.push(link.to);
    if (link.to === id) neighbors.push(link.from);
  }
  return neighbors;
}
