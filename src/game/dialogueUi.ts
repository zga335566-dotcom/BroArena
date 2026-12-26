export interface DialogueAction {
  label: string;
  stayOpen?: boolean;
  onPick: () => void;
}

let hideTimer = 0;

export function hideDialogue(): void {
  window.clearTimeout(hideTimer);
  const panel = document.getElementById('npc-dialogue');
  panel?.classList.add('hidden');
}

export function showDialogue(name: string, text: string, actions: DialogueAction[] = []): void {
  const panel = document.getElementById('npc-dialogue');
  const title = document.getElementById('npc-dialogue-name');
  const body = document.getElementById('npc-dialogue-text');
  const buttons = document.getElementById('npc-dialogue-actions');
  if (!panel || !title || !body || !buttons) return;
  window.clearTimeout(hideTimer);
  title.textContent = name;
  body.textContent = text;
  buttons.innerHTML = '';
  const choices = actions.length > 0 ? actions : [{ label: 'Понятно', onPick: () => hideDialogue() }];
  for (const action of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = action.label;
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!action.stayOpen) hideDialogue();
      action.onPick();
    });
    buttons.appendChild(button);
  }
  panel.classList.remove('hidden');
}

export function bindDialogueUi(): void {
  document.getElementById('npc-dialogue-close')?.addEventListener('click', () => hideDialogue());
  window.addEventListener('keydown', (event) => {
    if (event.code !== 'Escape') return;
    const panel = document.getElementById('npc-dialogue');
    if (!panel || panel.classList.contains('hidden')) return;
    hideDialogue();
  });
}
