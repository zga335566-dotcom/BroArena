import './studio.css';
import { createStory, validateStory, type StoryDefinition, type StoryNode, type StoryNodeType } from './model';

const STORAGE_KEY = 'broarena-world-story-studio:draft:v1';
const $ = <T extends HTMLElement>(selector: string) => {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Не найден элемент интерфейса: ${selector}`);
  return node;
};
let story = loadDraft();
let selectedNodeId = story.startNodeId;
const nodeList = $('#node-list');
const flow = $('#story-flow');
const inspector = $('#node-inspector');
const validation = $('#validation-list');

function loadDraft(): StoryDefinition {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as StoryDefinition;
  } catch { /* corrupted drafts are ignored; the starter template remains available */ }
  return createStory();
}
function persist(): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(story));
  $('#draft-status').textContent = 'Черновик сохранён локально';
  $('#active-story-label').textContent = story.title;
}
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function render(): void {
  $('#story-title').setAttribute('value', story.title);
  ($('#story-title') as HTMLInputElement).value = story.title;
  ($('#story-id') as HTMLInputElement).value = story.id;
  ($('#story-category') as HTMLSelectElement).value = story.category;
  nodeList.replaceChildren();
  flow.replaceChildren();
  for (const node of story.nodes) {
    const button = el('button', `${node.title} · ${node.type}`);
    button.className = node.id === selectedNodeId ? 'selected' : '';
    button.addEventListener('click', () => { selectedNodeId = node.id; render(); });
    nodeList.append(button);
    const card = el('article');
    card.className = `flow-node ${node.id === selectedNodeId ? 'selected' : ''}`;
    card.append(el('strong', node.title), el('small', node.id), el('span', `${node.transitions.length} переход(ов)`));
    card.addEventListener('click', () => { selectedNodeId = node.id; render(); });
    flow.append(card);
  }
  renderInspector();
  persist();
}
function renderInspector(): void {
  const node = story.nodes.find(item => item.id === selectedNodeId);
  inspector.replaceChildren();
  if (!node) return;
  const title = el('label', 'Название узла');
  const titleInput = el('input'); titleInput.value = node.title;
  titleInput.addEventListener('input', () => { node.title = titleInput.value; persist(); renderListsOnly(); });
  title.append(titleInput);
  const typeLabel = el('label', 'Тип узла');
  const typeSelect = el('select');
  const types: StoryNodeType[] = ['start','dialogue','choice','condition','event','interaction','investigation','combat','reward','journal','end'];
  for (const type of types) { const option = el('option', type); option.value = type; typeSelect.append(option); }
  typeSelect.value = node.type;
  typeSelect.addEventListener('change', () => { node.type = typeSelect.value as StoryNodeType; if (node.type === 'end') node.transitions = []; persist(); render(); });
  typeLabel.append(typeSelect);
  inspector.append(title, typeLabel);
  if (['dialogue','journal','end'].includes(node.type)) {
    const textLabel = el('label', node.type === 'journal' ? 'Текст записи дневника' : 'Текст');
    const textarea = el('textarea'); textarea.rows = 5; textarea.value = node.text ?? '';
    textarea.addEventListener('input', () => { node.text = textarea.value; persist(); });
    textLabel.append(textarea); inspector.append(textLabel);
  }
  if (node.type !== 'end') {
    const transitionsTitle = el('h3', 'Переходы');
    inspector.append(transitionsTitle);
    for (const edge of node.transitions) {
      const group = el('div'); group.className = 'transition-row';
      const label = el('input'); label.value = edge.label; label.placeholder = 'Вариант / действие';
      label.addEventListener('input', () => { edge.label = label.value; persist(); });
      const target = el('select');
      for (const candidate of story.nodes) { const option = el('option', candidate.title); option.value = candidate.id; target.append(option); }
      target.value = edge.target;
      target.addEventListener('change', () => { edge.target = target.value; persist(); });
      group.append(label, target); inspector.append(group);
    }
    const addEdge = el('button', 'Добавить переход');
    addEdge.addEventListener('click', () => {
      const target = story.nodes.find(item => item.id !== node.id)?.id;
      if (!target) return;
      node.transitions.push({ id: `edge-${crypto.randomUUID()}`, label: 'Новый вариант', target });
      render();
    });
    inspector.append(addEdge);
  }
  const deleteNode = el('button', 'Удалить узел'); deleteNode.className = 'danger';
  deleteNode.disabled = node.type === 'start';
  deleteNode.addEventListener('click', () => {
    story.nodes = story.nodes.filter(item => item.id !== node.id);
    for (const item of story.nodes) item.transitions = item.transitions.filter(edge => edge.target !== node.id);
    selectedNodeId = story.startNodeId; render();
  });
  inspector.append(deleteNode);
}
function renderListsOnly(): void {
  nodeList.replaceChildren();
  flow.replaceChildren();
  for (const node of story.nodes) {
    const button = el('button', `${node.title} · ${node.type}`);
    button.className = node.id === selectedNodeId ? 'selected' : '';
    button.addEventListener('click', () => { selectedNodeId = node.id; render(); });
    nodeList.append(button);
    const card = el('article'); card.className = 'flow-node';
    card.append(el('strong', node.title), el('small', node.id), el('span', `${node.transitions.length} переход(ов)`));
    flow.append(card);
  }
}
function addNode(): void {
  const id = `node-${story.nodes.length + 1}-${Math.random().toString(36).slice(2, 6)}`;
  const node: StoryNode = { id, type: 'dialogue', title: 'Новый диалог', text: '', transitions: [] };
  story.nodes.push(node); selectedNodeId = id; render();
}
function validate(): void {
  const errors = validateStory(story);
  validation.replaceChildren();
  if (!errors.length) validation.append(el('li', 'Базовая проверка пройдена. Перед production всё равно потребуется повторная серверная валидация.'));
  else for (const error of errors) validation.append(el('li', error));
}
function exportDraft(): void {
  const errors = validateStory(story);
  if (errors.length) { validate(); return; }
  const blob = new Blob([JSON.stringify(story, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = el('a'); link.href = url; link.download = `${story.id}.story.json`; link.click();
  URL.revokeObjectURL(url);
}
async function loadMaps(): Promise<void> {
  const select = $('#map-select') as HTMLSelectElement;
  try {
    const response = await fetch('/maps/index.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Не удалось получить индекс карт.');
    const data = await response.json() as { maps?: { id: string; name: string }[] };
    select.replaceChildren();
    for (const map of data.maps ?? []) { const option = el('option', map.name); option.value = map.id; select.append(option); }
    select.value = story.mapId;
    select.addEventListener('change', () => { story.mapId = select.value; persist(); });
  } catch {
    select.replaceChildren(el('option', 'Каталог карт недоступен')); select.disabled = true;
  }
}
$('#story-title').addEventListener('input', event => { story.title = (event.target as HTMLInputElement).value; persist(); });
$('#story-id').addEventListener('change', event => { story.id = (event.target as HTMLInputElement).value; persist(); });
$('#story-category').addEventListener('change', event => { story.category = (event.target as HTMLSelectElement).value as StoryDefinition['category']; persist(); });
$('#add-node').addEventListener('click', addNode);
$('#validate-story').addEventListener('click', validate);
$('#export-story').addEventListener('click', exportDraft);
$('#new-story').addEventListener('click', () => { if (!confirm('Создать новую историю? Текущий черновик будет заменён.')) return; story = createStory(); selectedNodeId = story.startNodeId; render(); });
void loadMaps();
render();
