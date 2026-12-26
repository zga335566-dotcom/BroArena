import { countClumps, countEars, countLogs, countOres, onInventoryChange, OGRE_EAR_QUEST_COUNT, SLIME_QUEST_COUNT, SMITH_LOG_COUNT, SMITH_ORE_COUNT } from './inventory';
import { getQuest, onQuestChange } from './quest';

let open = false;
let bound = false;
let closeOtherPanels: (() => void) | null = null;

export function bindQuestJournalUi(closePanels?: () => void): void {
  if (bound) return;
  bound = true;
  closeOtherPanels = closePanels ?? null;

  document.getElementById('quest-tracker')?.addEventListener('click', () => toggleQuestJournal(true));
  document.getElementById('quest-journal-close')?.addEventListener('click', () => toggleQuestJournal(false));
  document.getElementById('quest-journal')?.addEventListener('click', (event) => {
    if (event.target === event.currentTarget) toggleQuestJournal(false);
  });

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.code === 'KeyJ') {
      event.preventDefault();
      toggleQuestJournal();
      return;
    }
    if (event.code === 'Escape' && open) {
      event.preventDefault();
      toggleQuestJournal(false);
    }
  });

  onQuestChange(() => renderQuestJournal());
  onInventoryChange(() => renderQuestJournal());
  renderQuestJournal();
}

export function toggleQuestJournal(force?: boolean): void {
  open = force ?? !open;
  if (open) closeOtherPanels?.();
  document.getElementById('quest-journal')?.classList.toggle('hidden', !open);
  renderQuestJournal();
}

export function isQuestJournalOpen(): boolean {
  return open;
}

export function refreshQuestJournal(): void {
  renderQuestJournal();
}

function renderQuestJournal(): void {
  const quest = getQuest();
  const clumps = Math.min(countClumps(), SLIME_QUEST_COUNT);
  const ears = Math.min(countEars(), OGRE_EAR_QUEST_COUNT);
  const ores = Math.min(countOres(), SMITH_ORE_COUNT);
  const logs = Math.min(countLogs(), SMITH_LOG_COUNT);
  const tracker = document.getElementById('quest-tracker');
  const title = document.getElementById('quest-tracker-title');
  const text = document.getElementById('quest-tracker-text');
  const progress = document.getElementById('quest-tracker-progress');
  const list = document.getElementById('quest-journal-list');
  const hudReady = !document.getElementById('hud')?.classList.contains('hidden');
  const inventoryOpen = document.getElementById('inventory')?.classList.contains('open');
  const hasQuest = quest.slime !== 'none' || quest.husband !== 'none' || quest.smith !== 'none';
  const hasActiveQuest = quest.slime === 'accepted' || quest.husband === 'accepted' || quest.smith === 'accepted';
  const showTracker = hudReady && hasActiveQuest && !open && !inventoryOpen;

  tracker?.classList.toggle('hidden', !showTracker);

  if (quest.smith === 'accepted') {
    if (title) title.textContent = 'Руда и брёвна для Виссёра';
    if (text) text.textContent = 'Принеси кузнецу Виссёру 2 железные руды и 10 брёвен. Он в следующем доме деревни.';
    if (progress) progress.textContent = `Руда: ${ores} / ${SMITH_ORE_COUNT} · Брёвна: ${logs} / ${SMITH_LOG_COUNT}`;
  } else if (quest.husband === 'accepted') {
    if (title) title.textContent = 'Уши для Затупковича';
    if (text) text.textContent = 'Принеси Затупковичу 3 уха огра. Он стоит рядом с тётей в первом большом доме деревни.';
    if (progress) progress.textContent = `Уши огра: ${ears} / ${OGRE_EAR_QUEST_COUNT}`;
  } else if (quest.slime === 'accepted') {
    if (title) title.textContent = 'Сгустки для тёти';
    if (text) text.textContent = 'Собери 5 сгустков слизи и отнеси их тёте в первый большой дом деревни.';
    if (progress) progress.textContent = `Сгустки: ${clumps} / ${SLIME_QUEST_COUNT}`;
  }

  if (!list) return;
  if (!hasQuest) {
    list.innerHTML = '<p class="quest-journal-empty">Пока нет заданий.</p>';
    return;
  }

  const cards: string[] = [];
  if (quest.slime !== 'none') {
    const status = quest.slime === 'done' ? 'Выполнено' : 'В процессе';
    const detail = quest.slime === 'done'
      ? 'Тётя получила пять сгустков слизи и подарила поношенные ботинки мужа.'
      : 'Племянница попросила найти в лесу пять сгустков слизи и отнести их тёте. Тётя ждёт в первом большом доме деревни на окраине.';
    const reward = quest.slime === 'done'
      ? 'Награда получена: Поношенные ботинки мужа.'
      : 'Награда: Поношенные ботинки мужа.';
    cards.push(`
      <article class="quest-card ${quest.slime === 'done' ? 'done' : ''}">
        <header>
          <strong>Сгустки для тёти</strong>
          <span>${status}</span>
        </header>
        <p>${detail}</p>
        <p>Сгустки: ${quest.slime === 'done' ? SLIME_QUEST_COUNT : clumps} / ${SLIME_QUEST_COUNT}</p>
        <p>${reward}</p>
      </article>
    `);
  }
  if (quest.husband !== 'none') {
    const done = quest.husband === 'ready';
    cards.push(`
      <article class="quest-card ${done ? 'done' : ''}">
        <header>
          <strong>Уши для Затупковича</strong>
          <span>${done ? 'Выполнено' : 'В процессе'}</span>
        </header>
        <p>${done
          ? 'Затупкович научил готовить зелье отваги из трёх ушей огра.'
          : 'Затупкович просит принести 3 уха огра. Они падают с огров-шаманов в лесу.'}</p>
        <p>Уши огра: ${done ? OGRE_EAR_QUEST_COUNT : ears} / ${OGRE_EAR_QUEST_COUNT}</p>
        <p>${done ? 'Награда получена: приготовление зелий.' : 'Награда: приготовление зелий.'}</p>
      </article>
    `);
  }
  if (quest.smith !== 'none') {
    const done = quest.smith === 'done';
    cards.push(`
      <article class="quest-card ${done ? 'done' : ''}">
        <header>
          <strong>Руда и брёвна для Виссёра</strong>
          <span>${done ? 'Выполнено' : 'В процессе'}</span>
        </header>
        <p>${done
          ? 'Виссёр получил две железные руды и десять брёвен.'
          : 'Кузнец Виссёр просит две железные руды и десять обычных брёвен. Он стоит в следующем доме деревни.'}</p>
        <p>Руда: ${done ? SMITH_ORE_COUNT : ores} / ${SMITH_ORE_COUNT}</p>
        <p>Брёвна: ${done ? SMITH_LOG_COUNT : logs} / ${SMITH_LOG_COUNT}</p>
        <p>${done ? 'Награда получена: длинный меч.' : 'Награда: ржавая кирка, затем длинный меч.'}</p>
      </article>
    `);
  }
  list.innerHTML = cards.join('');
}
