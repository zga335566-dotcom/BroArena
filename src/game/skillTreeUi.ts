import { getProgress, isSkillUnlocked, onProgressChange, tryUnlockSkill } from './progress';
import { SKILL_LINKS, SKILL_NODES, neighborsOf } from './skillTree';
import { hideItemTooltip, showItemTooltip } from './itemTooltip';
import { toggleInventory } from './inventoryUi';
import { toggleQuestJournal } from './questJournalUi';

let open = false;
let studying=false;

export function bindSkillTreeUi(): void {
  const panel = document.getElementById('skill-tree');
  const board = document.getElementById('skill-board');
  if (!panel || !board) return;

  board.innerHTML = `
    <svg class="skill-links" viewBox="0 0 320 540" aria-hidden="true">
      ${SKILL_LINKS.map((link) => {
        const from = SKILL_NODES.find((node) => node.id === link.from)!;
        const to = SKILL_NODES.find((node) => node.id === link.to)!;
        return `<line data-link="${link.from}-${link.to}" x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}"></line>`;
      }).join('')}
    </svg>
    ${SKILL_NODES.map((node) => `
      <button type="button" class="skill-node ${node.size}" data-skill="${node.id}" style="left:${node.x}px;top:${node.y}px">
        <span>${node.name}</span>
      </button>
    `).join('')}
  `;

  board.addEventListener('click', async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-skill]');
    const id = button?.dataset.skill;
    if (!id) return;
    if(!goServer){tryUnlockSkill(id,neighborsOf(id));return}
    const node=SKILL_NODES.find(n=>n.id===id);
    const status=document.getElementById('skill-status');
    if(!node||!status||studying)return;
    if(isSkillUnlocked(id)){
      status.textContent='«'+node.name+'» уже изучен. '+node.lines[0];
      return;
    }
    if(!getProgress().skillPoints||!neighborsOf(id).some(isSkillUnlocked)){
      status.textContent=skillStatusLine(id);
      return;
    }
    studying=true;
    status.textContent='Изучаем навык…';
    try{
      await goChange('skill',id);
      status.textContent=isSkillUnlocked(id)
        ? 'Изучен навык «'+node.name+'». '+node.lines[0]
        : !getProgress().skillPoints ? 'Нужно очко навыка.' : 'Не удалось подтвердить изучение навыка. Попробуйте ещё раз.';
      if(open&&button?.matches(':hover'))updateSkillTooltip(button,event.clientX,event.clientY);
    }finally{studying=false}
  });

  board.addEventListener('pointermove', (event) => {
    updateSkillTooltip(event.target as HTMLElement | null, event.clientX, event.clientY);
  });
  board.addEventListener('pointerleave', () => hideItemTooltip());
  panel.addEventListener('pointerleave', () => hideItemTooltip());

  window.addEventListener('keydown', (event) => {
    if (event.code !== 'KeyP' || event.repeat) return;
    event.preventDefault();
    toggleSkillTree();
  });

  onProgressChange(() => renderSkillTree());
  renderSkillTree();
}

export function toggleSkillTree(force?: boolean): void {
  open = force ?? !open;
  if (open) {
    const status=document.getElementById('skill-status');
    if(status&&!studying)status.textContent='';
    toggleInventory(false);
    toggleQuestJournal(false);
  }
  document.getElementById('skill-tree')?.classList.toggle('open', open);
  if (open) renderSkillTree();
  else hideItemTooltip();
}

export function isSkillTreeOpen(): boolean {
  return open;
}

function renderSkillTree(): void {
  const points = document.getElementById('skill-points');
  if (points) points.textContent = `Очки: ${getProgress().skillPoints}`;

  for (const node of SKILL_NODES) {
    const button = document.querySelector<HTMLButtonElement>(`[data-skill="${node.id}"]`);
    if (!button) continue;
    const unlocked = isSkillUnlocked(node.id);
    const linked = neighborsOf(node.id).some((neighbor) => isSkillUnlocked(neighbor) && unlocked);
    button.classList.toggle('unlocked', unlocked);
    button.classList.toggle('linked', linked);
  }

  for (const link of SKILL_LINKS) {
    const line = document.querySelector(`[data-link="${link.from}-${link.to}"]`);
    const lit = isSkillUnlocked(link.from) && isSkillUnlocked(link.to);
    line?.classList.toggle('linked', lit);
  }
}

function updateSkillTooltip(target: HTMLElement | null, clientX: number, clientY: number): void {
  if (!open) {
    hideItemTooltip();
    return;
  }
  const button = target?.closest<HTMLElement>('[data-skill]');
  const id = button?.dataset.skill;
  const node = SKILL_NODES.find((entry) => entry.id === id);
  if (!node) {
    hideItemTooltip();
    return;
  }
  showItemTooltip({
    name: node.name,
    unique: isSkillUnlocked(node.id),
    lines: [...node.lines, skillStatusLine(node.id)],
  }, clientX, clientY);
}

function skillStatusLine(id: string): string {
  if (isSkillUnlocked(id)) return 'Изучен.';
  if (getProgress().skillPoints <= 0) return 'Нужно очко навыка.';
  if (!neighborsOf(id).some((neighbor) => isSkillUnlocked(neighbor))) return 'Сначала изучите соседний навык.';
  return 'Можно изучить за 1 очко.';
}
import {goServer} from './goLink';
import {goChange} from './character';
