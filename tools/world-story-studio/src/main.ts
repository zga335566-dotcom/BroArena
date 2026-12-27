import './studio.css';
import { ASSET_ROOT } from '../../../src/game/assets';
import { PROPS, PROP_LIST, TILE, type PropType } from '../../../src/game/props';
import {
  fetchMapIndex, fetchLocationMap, readDraft, writeDraft,
  floorKey, forestFloorKey, isForestMap, isWall, wallKey,
  type LocationMap, type MapObject,
} from '../../../src/game/maps';
import { createStory, validateStory, type StoryDefinition, type StoryNode, type StoryNodeType, type StoryVariable, type StoryValueType, type StateScope } from './model';
import { parseCondition, evaluateCondition } from './conditions';
import { createEntityDefinition, validateEntityDefinitions, entityLabel, type EntityDefinition, type EntityKind, type EntityBehavior, type NpcActivity } from './entities';

type Mode = 'world' | 'story';
type Tool = 'select' | 'place' | 'erase';
interface PlacementRule { objectId: string; entityId?: string; scope: StateScope; facing?: 'north'|'east'|'south'|'west'; patrolPath?: {x:number;y:number}[]; visibleWhen: string; spawnWhen: string; interactionWhen: string; variantWhen: string; }
interface StudioProject { schemaVersion: 1; mapId: string; map: LocationMap; story: StoryDefinition; placementRules: PlacementRule[]; entityDefinitions: EntityDefinition[]; }
const STORAGE = 'broarena-world-story-studio:project:v1';
const $ = <T extends HTMLElement>(selector: string) => {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Не найден элемент: ${selector}`);
  return element;
};
let tool: Tool = 'select';
let selectedProp: PropType = 'goblin';
let selectedObjectId: string | null = null;
let pendingEntityId: string | null = null;
let selectedNodeId = '';
let previewNodeId: string | null = null;
let previewValues: Record<string, boolean | number | string> = {};
let currentMap: LocationMap | null = null;
let story = createStory();
let rules: PlacementRule[] = [];
let entityDefinitions: EntityDefinition[] = [];
let maps: Awaited<ReturnType<typeof fetchMapIndex>>['maps'] = [];
let zoom = 2.5, panX = 28, panY = 28, panning = false;
let pointerStart = {x:0,y:0};
const canvas = $('#world-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('Canvas 2D недоступен.');
const images = new Map<string, HTMLImageElement>();

const STORY_LIBRARY_PREFIX = 'broarena-world-story-studio:library:v1:';
interface StoryLibrary { schemaVersion: 1; mapId: string; activeStoryId: string; stories: StoryDefinition[]; }
function storyLibraryKey(mapId: string): string { return `${STORY_LIBRARY_PREFIX}${mapId}`; }
function readStoryLibrary(mapId: string): StoryLibrary | null {
  try {
    const raw = localStorage.getItem(storyLibraryKey(mapId));
    if (!raw) return null;
    const library = JSON.parse(raw) as StoryLibrary;
    if (library.schemaVersion !== 1 || library.mapId !== mapId || !Array.isArray(library.stories) || !library.stories.length) return null;
    const stories = library.stories.filter(item => item && item.schemaVersion === 1 && typeof item.id === 'string' && Array.isArray(item.nodes));
    return stories.length ? { ...library, stories } : null;
  } catch { return null; }
}
function persistStoryLibrary(previousStoryId?: string): void {
  if (!currentMap) return;
  const library = readStoryLibrary(currentMap.id) ?? { schemaVersion: 1 as const, mapId: currentMap.id, activeStoryId: story.id, stories: [] };
  const existing = library.stories.findIndex(item => item.id === story.id || (!!previousStoryId && item.id === previousStoryId));
  if (existing >= 0) library.stories[existing] = story;
  else library.stories.push(story);
  library.activeStoryId = story.id;
  localStorage.setItem(storyLibraryKey(currentMap.id), JSON.stringify(library));
  renderStoryLibrarySelect();
}
function restoreStoryLibrary(mapId: string): void {
  const library = readStoryLibrary(mapId);
  if (library) {
    const active = library.stories.find(item => item.id === library.activeStoryId) ?? library.stories[0];
    story = active;
  } else {
    story.mapId = mapId;
    const migrated: StoryLibrary = { schemaVersion: 1, mapId, activeStoryId: story.id, stories: [story] };
    localStorage.setItem(storyLibraryKey(mapId), JSON.stringify(migrated));
  }
  selectedNodeId = story.startNodeId;
  previewNodeId = null;
  previewValues = {};
  renderStoryLibrarySelect();
}
function renderStoryLibrarySelect(): void {
  const select = document.querySelector<HTMLSelectElement>('#story-library-select');
  if (!select || !currentMap) return;
  const library = readStoryLibrary(currentMap.id);
  const stories = library?.stories ?? [story];
  select.replaceChildren();
  for (const item of stories) {
    const option = document.createElement('option');
    option.value = item.id;
    option.textContent = `${item.title} · ${item.category === 'main' ? 'Основной сюжет' : 'Дополнительная'}`;
    select.append(option);
  }
  select.value = story.id;
}
function saveProject(previousStoryId?: string): void {
  if (!currentMap) return;
  const project: StudioProject = { schemaVersion: 1, mapId: currentMap.id, map: currentMap, story, placementRules: rules, entityDefinitions };
  localStorage.setItem(STORAGE, JSON.stringify(project));
  writeDraft(currentMap);
  persistStoryLibrary(previousStoryId);
  $('#draft-status').textContent = 'Черновик и библиотека историй сохранены локально';
}
function loadProjectDraft(mapId: string): boolean {
  try {
    const raw = localStorage.getItem(STORAGE);
    if (!raw) return false;
    const project = JSON.parse(raw) as StudioProject;
    if (project.schemaVersion !== 1 || project.mapId !== mapId || !Array.isArray(project.placementRules)) return false;
    currentMap = project.map;
    story = project.story;
    rules = project.placementRules;
    entityDefinitions = Array.isArray(project.entityDefinitions) ? project.entityDefinitions : [];
    selectedNodeId = story.startNodeId;
    return true;
  } catch { return false; }
}
function imageFor(key: string): HTMLImageElement {
  let image = images.get(key);
  if (!image) {
    image = new Image();
    image.src = `${ASSET_ROOT}/${key}.png`;
    image.onload = drawMap;
    images.set(key, image);
  }
  return image;
}
async function boot(): Promise<void> {
  const index = await fetchMapIndex();
  maps = index.maps;
  const select = $('#map-select') as HTMLSelectElement;
  select.replaceChildren();
  for (const entry of maps) {
    const option = document.createElement('option');
    option.value = entry.id; option.textContent = entry.name; select.append(option);
  }
  const initial = new URLSearchParams(location.search).get('map') ?? index.default;
  select.value = maps.some(item => item.id === initial) ? initial : index.default;
  select.addEventListener('change', () => void openMap(select.value));
  renderPalette();
  bindUi();
  await openMap(select.value);
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();
}
function syncCharacterEntitiesFromMap():number {
  if(!currentMap)return 0;
  let created=0;
  const builtInNpcs:Pick<EntityDefinition,'id'|'name'|'visual'|'description'|'tags'>[]=[
    {id:'npc_niece',name:'Племянница',visual:'npc_niece',description:'Племянница из общего зала. Даёт первое задание — помочь её тёте.',tags:['npc','questgiver','common-hall']},
    {id:'npc_aunt',name:'Тётя',visual:'npc_aunt',description:'Жительница деревни на окраине леса. Принимает сгустки слизи и выдаёт награду.',tags:['npc','questgiver','dense-forest']},
    {id:'npc_zatupkovich',name:'Затупкович',visual:'npc_zatupkovich',description:'Муж тёти. Обучает алхимии и выдаёт задание на уши огров.',tags:['npc','questgiver','alchemy','dense-forest']},
    {id:'npc_visser',name:'Виссёр',visual:'npc_visser',description:'Кузнец. Выдаёт задание на железную руду и брёвна, обучает кузнечному делу.',tags:['npc','questgiver','blacksmith','dense-forest']},
  ];
  for(const definition of builtInNpcs){
    if(entityDefinitions.some(item=>item.id===definition.id))continue;
    const entity=createEntityDefinition(entityDefinitions.length+1);
    entity.id=definition.id;
    entity.name=definition.name;
    entity.kind='npc';
    entity.visual=definition.visual;
    entity.behavior='questgiver';
    entity.description=definition.description;
    entity.tags=[...definition.tags];
    entity.npcProfile={dialogueLines:[],interactionRadius:2,activeFromHour:0,activeToHour:24,schedule:[]};
    entityDefinitions.push(entity);
    created++;
  }
  const actorObjects=currentMap.objects.filter(object=>PROPS[object.type].group==='Персонажи'&&object.type!=='spawn');
  for(const propType of [...new Set(actorObjects.map(object=>object.type))]){
    let entity=entityDefinitions.find(item=>item.visual===propType&&(item.kind==='npc'||item.kind==='monster'||item.kind==='player'));
    if(!entity){
      const index=entityDefinitions.length+1;
      entity=createEntityDefinition(index);
      const baseId=`map_${currentMap.id.replace(/[^a-z0-9]+/g,'_')}_${propType}`;
      let id=baseId,suffix=2;
      while(entityDefinitions.some(item=>item.id===id)){id=`${baseId}_${suffix++}`;}
      entity.id=id;
      entity.name=PROPS[propType].name;
      entity.visual=propType;
      const isNpc=propType.startsWith('npc_');
      entity.kind=propType==='player'?'player':isNpc?'npc':'monster';
      entity.behavior=propType==='player'?'idle':isNpc?'questgiver':'hostile';
      if(isNpc)entity.npcProfile={dialogueLines:[],interactionRadius:2,activeFromHour:0,activeToHour:24,schedule:[]};
      else delete entity.npcProfile;
      entityDefinitions.push(entity);
      created++;
    }
    for(const object of actorObjects.filter(item=>item.type===propType)){
      let rule=rules.find(item=>item.objectId===object.id);
      if(!rule){
        rule={objectId:object.id,scope:'character',visibleWhen:'',spawnWhen:'',interactionWhen:'',variantWhen:''};
        rules.push(rule);
      }
      if(!rule.entityId)rule.entityId=entity.id;
    }
  }
  if(created)saveProject();
  return created;
}

async function openMap(id: string): Promise<void> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error('Некорректный ID карты.');
  const hasProject = loadProjectDraft(id);
  if (!hasProject) {
    currentMap = readDraft(id) ?? await fetchLocationMap(id);
    rules = [];
    entityDefinitions = [];
    story = createStory(); story.mapId = id; selectedNodeId = story.startNodeId;
  }
  restoreStoryLibrary(id);
  syncCharacterEntitiesFromMap();
  selectedObjectId = null;
  $('#object-inspector').hidden = true;
  drawMap(); renderObjectInspector(); renderEntityCatalog(); renderProjectValidation(); saveProject();
}
function resizeCanvas(): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.floor(rect.width*dpr));
  canvas.height = Math.max(1, Math.floor(rect.height*dpr));
  drawMap();
}
function drawMap(): void {
  if (!currentMap) return;
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  ctx!.setTransform(dpr,0,0,dpr,0,0);
  ctx!.imageSmoothingEnabled = false;
  const rect = canvas.getBoundingClientRect();
  ctx!.fillStyle = '#100d0a'; ctx!.fillRect(0,0,rect.width,rect.height);
  ctx!.save(); ctx!.translate(panX,panY); ctx!.scale(zoom,zoom);
  for(let y=0;y<currentMap.height;y++) for(let x=0;x<currentMap.width;x++){
    const key = isWall(currentMap,x,y) ? wallKey(currentMap,x,y) : isForestMap(currentMap) ? forestFloorKey(currentMap,x,y) : floorKey(x,y);
    const img=imageFor(key); if(img.complete && img.naturalWidth) ctx!.drawImage(img,x*TILE,y*TILE,TILE,TILE);
  }
  const previewEnabled=($('#preview-conditions') as HTMLInputElement).checked;
  const previewState=previewEnabled&&previewNodeId?previewValues:Object.fromEntries((story.variables??[]).map(variable=>[variable.id,variable.defaultValue]));
  for(const object of [...currentMap.objects].sort((a,b)=>a.y-b.y)){
    const rule=rules.find(item=>item.objectId===object.id);
    const visibilityChecks=[rule?.visibleWhen,rule?.spawnWhen].filter((value):value is string=>!!value);
    const hiddenByCondition=visibilityChecks.some(value=>{
      const parsed=parseCondition(value,story.variables??[]);
      return !!parsed.error || (!!parsed.expression && !evaluateCondition(parsed.expression,previewState));
    });
    if(previewEnabled&&hiddenByCondition)continue;
    const def=PROPS[object.type]; const img=imageFor(def.texture);
    if(img.complete && img.naturalWidth){
      const w=img.width*def.scale,h=img.height*def.scale;
      ctx!.drawImage(img,object.x*TILE+TILE/2-w/2,object.y*TILE+TILE/2+def.offsetY-h/2,w,h);
    }
    if(rule?.patrolPath && rule.patrolPath.length){
      ctx!.save();ctx!.strokeStyle='#e8bd70';ctx!.fillStyle='#f3d59a';ctx!.lineWidth=1.5/zoom;ctx!.setLineDash([3/zoom,2/zoom]);
      ctx!.beginPath();rule.patrolPath.forEach((point,index)=>{const px=point.x*TILE+TILE/2,py=point.y*TILE+TILE/2;if(index===0)ctx!.moveTo(px,py);else ctx!.lineTo(px,py);});ctx!.stroke();ctx!.setLineDash([]);
      for(const point of rule.patrolPath){ctx!.beginPath();ctx!.arc(point.x*TILE+TILE/2,point.y*TILE+TILE/2,2.5/zoom,0,Math.PI*2);ctx!.fill();}ctx!.restore();
    }
    if(rule?.visibleWhen || rule?.spawnWhen || rule?.interactionWhen || rule?.variantWhen){
      ctx!.strokeStyle='#d6a65d';ctx!.lineWidth=1/zoom;ctx!.strokeRect(object.x*TILE+1,object.y*TILE+1,TILE-2,TILE-2);
    }
    if(object.id===selectedObjectId){ctx!.strokeStyle='#8bd17c';ctx!.lineWidth=1.5/zoom;ctx!.strokeRect(object.x*TILE,object.y*TILE,TILE,TILE);}
  }
  if(($('#show-grid') as HTMLInputElement).checked){
    ctx!.strokeStyle='rgba(240,220,195,.17)';ctx!.lineWidth=.5/zoom;
    for(let x=0;x<=currentMap.width;x++){ctx!.beginPath();ctx!.moveTo(x*TILE,0);ctx!.lineTo(x*TILE,currentMap.height*TILE);ctx!.stroke();}
    for(let y=0;y<=currentMap.height;y++){ctx!.beginPath();ctx!.moveTo(0,y*TILE);ctx!.lineTo(currentMap.width*TILE,y*TILE);ctx!.stroke();}
  }
  ctx!.restore();
}
function cellAt(event: PointerEvent): {x:number;y:number}|null {
  if(!currentMap)return null;
  const rect=canvas.getBoundingClientRect();
  const x=Math.floor((event.clientX-rect.left-panX)/zoom/TILE);
  const y=Math.floor((event.clientY-rect.top-panY)/zoom/TILE);
  return x>=0&&y>=0&&x<currentMap.width&&y<currentMap.height?{x,y}:null;
}
function placeAt(x:number,y:number):void {
  if(!currentMap)return;
  if(tool==='erase'){
    const object=[...currentMap.objects].reverse().find(item=>item.x===x&&item.y===y);
    if(object){currentMap.objects=currentMap.objects.filter(item=>item.id!==object.id);rules=rules.filter(rule=>rule.objectId!==object.id);selectedObjectId=null;}
  } else if(tool==='place'){
    const def=PROPS[selectedProp];
    if(def.unique && currentMap.objects.some(item=>item.type===selectedProp)) return;
    const object:MapObject={id:`obj-${crypto.randomUUID()}`,type:selectedProp,x,y};
    currentMap.objects.push(object);selectedObjectId=object.id;
    if(pendingEntityId){rules.push({objectId:object.id,entityId:pendingEntityId,scope:'character',visibleWhen:'',spawnWhen:'',interactionWhen:'',variantWhen:''});pendingEntityId=null;}
  } else {
    selectedObjectId=[...currentMap.objects].reverse().find(item=>item.x===x&&item.y===y)?.id??null;
  }
  saveProject();renderObjectInspector();drawMap();renderProjectValidation();
}
function renderPalette():void {
  const palette=$('#palette');palette.replaceChildren();
  let group='';
  for(const prop of PROP_LIST){
    if(prop.group!==group){group=prop.group;const heading=document.createElement('p');heading.className='palette-group';heading.textContent=group;palette.append(heading);}
    const button=document.createElement('button');button.className='palette-item';button.classList.toggle('active',prop.type===selectedProp);
    const img=document.createElement('img');img.src=`${ASSET_ROOT}/${prop.texture}.png`;img.alt='';
    const label=document.createElement('span');label.textContent=prop.name;button.append(img,label);
    button.addEventListener('click',()=>{pendingEntityId=null;selectedProp=prop.type;tool='place';document.querySelectorAll('[data-tool]').forEach(node=>node.classList.toggle('active',(node as HTMLElement).dataset.tool==='place'));renderPalette();});
    palette.append(button);
  }
}
function renderEntityCatalog():void {
  const host=$('#entity-list');host.replaceChildren();
  const kinds:[EntityKind,string][]=[['npc','NPC'],['monster','Монстр'],['player','Игрок / протагонист'],['interactable','Интерактивный объект'],['container','Контейнер'],['decoration','Декорация']];
  const behaviors:[EntityBehavior,string][]=[['idle','Без движения'],['patrol','Патрулирует'],['guard','Охраняет'],['hostile','Враждебный'],['vendor','Торговец'],['questgiver','Выдаёт задания'],['passive','Пассивный']];
  for(const entity of entityDefinitions){
    const card=document.createElement('article');card.className='entity-card';
    const identity=document.createElement('div');identity.className='entity-identity';
    const id=document.createElement('input');id.value=entity.id;id.title='Стабильный ID сущности';
    id.addEventListener('change',()=>{
      const next=id.value.trim();
      if(!/^[a-z][a-z0-9_]{1,63}$/.test(next)||entityDefinitions.some(item=>item!==entity&&item.id===next)){id.value=entity.id;return;}
      const previous=entity.id;entity.id=next;
      for(const rule of rules)if(rule.entityId===previous)rule.entityId=next;
      for(const node of story.nodes){
        if(node.speakerEntityId===previous)node.speakerEntityId=next;
        node.participantEntityIds=node.participantEntityIds?.map(id=>id===previous?next:id);
        for(const line of node.dialogueLines??[])if(line.speakerEntityId===previous)line.speakerEntityId=next;
      }
      saveProject();renderEntityCatalog();renderObjectInspector();
    });
    const name=document.createElement('input');name.value=entity.name;name.placeholder='Название сущности';
    name.addEventListener('change',()=>{entity.name=name.value.trim();saveProject();renderEntityCatalog();renderObjectInspector();});
    identity.append(id,name);
    const settings=document.createElement('div');settings.className='entity-settings';
    const kind=document.createElement('select');
    for(const [value,label] of kinds){const option=document.createElement('option');option.value=value;option.textContent=label;kind.append(option);}
    kind.value=entity.kind;kind.addEventListener('change',()=>{entity.kind=kind.value as EntityKind;saveProject();});
    const visual=document.createElement('select');
    for(const prop of PROP_LIST){const option=document.createElement('option');option.value=prop.type;option.textContent=prop.name;visual.append(option);}
    visual.value=entity.visual;visual.addEventListener('change',()=>{entity.visual=visual.value as PropType;saveProject();renderObjectInspector();renderProjectValidation();});
    const behavior=document.createElement('select');
    for(const [value,label] of behaviors){const option=document.createElement('option');option.value=value;option.textContent=label;behavior.append(option);}
    behavior.value=entity.behavior;behavior.addEventListener('change',()=>{entity.behavior=behavior.value as EntityBehavior;saveProject();});
    settings.append(kind,visual,behavior);
    const place=document.createElement('button');place.textContent='Разместить на карте';place.addEventListener('click',()=>{
      selectedProp=entity.visual;pendingEntityId=entity.id;tool='place';
      document.querySelectorAll('[data-tool]').forEach(node=>node.classList.toggle('active',(node as HTMLElement).dataset.tool==='place'));
      setMode('world');renderPalette();setStatus(`Выбрана сущность «${entity.name}». Щёлкните по карте, чтобы разместить.`);
    });
    const description=document.createElement('textarea');description.value=entity.description;description.placeholder='Описание и заметки для автора';description.rows=2;
    description.addEventListener('change',()=>{entity.description=description.value;saveProject();});
    const tags=document.createElement('input');tags.value=entity.tags.join(', ');tags.placeholder='Теги через запятую';
    tags.addEventListener('change',()=>{entity.tags=[...new Set(tags.value.split(',').map(tag=>tag.trim()).filter(Boolean))];saveProject();});
    if(entity.kind==='npc'||entity.kind==='monster'||entity.kind==='player'||entity.behavior==='questgiver'){
      if(!entity.npcProfile)entity.npcProfile={dialogueLines:[],interactionRadius:2,activeFromHour:0,activeToHour:24,schedule:[]};
      if(!Array.isArray(entity.npcProfile.schedule))entity.npcProfile.schedule=[];
      const profile=entity.npcProfile;
      const npcPanel=document.createElement('section');npcPanel.className='npc-profile';
      const npcHeading=document.createElement('strong');npcHeading.textContent='Профиль NPC';npcPanel.append(npcHeading);
      const storyLinkLabel=document.createElement('label');storyLinkLabel.textContent='Связанный сюжетный узел';
      const storyLink=document.createElement('select');
      const noStoryLink=document.createElement('option');noStoryLink.value='';noStoryLink.textContent='Не связан';storyLink.append(noStoryLink);
      for(const node of story.nodes){const option=document.createElement('option');option.value=node.id;option.textContent=`${node.title} · ${node.id}`;storyLink.append(option);}
      storyLink.value=profile.linkedStoryNodeId??'';
      storyLink.addEventListener('change',()=>{profile.linkedStoryNodeId=storyLink.value||undefined;saveProject();renderProjectValidation();});
      storyLinkLabel.append(storyLink);npcPanel.append(storyLinkLabel);
      const dialogueLabel=document.createElement('label');dialogueLabel.textContent='Реплики NPC (каждая строка — отдельная реплика)';
      const dialogue=document.createElement('textarea');dialogue.rows=4;dialogue.value=profile.dialogueLines.join('\\n');dialogue.placeholder='Привет, путник!\\nЧто привело тебя сюда?';
      dialogue.addEventListener('change',()=>{profile.dialogueLines=dialogue.value.split('\\n').map(line=>line.trim()).filter(Boolean);saveProject();});
      dialogueLabel.append(dialogue);npcPanel.append(dialogueLabel);
      const npcNumbers=document.createElement('div');npcNumbers.className='npc-numbers';
      const numberField=(labelText:string,value:number,min:number,max:number,onChange:(value:number)=>void)=>{
        const label=document.createElement('label');label.textContent=labelText;
        const input=document.createElement('input');input.type='number';input.min=String(min);input.max=String(max);input.step='1';input.value=String(value);
        input.addEventListener('change',()=>{const next=Number(input.value);if(!Number.isFinite(next)||next<min||next>max){input.value=String(value);return;}onChange(next);saveProject();renderProjectValidation();});
        label.append(input);npcNumbers.append(label);
      };
      numberField('Радиус взаимодействия (клетки)',profile.interactionRadius,0,20,value=>{profile.interactionRadius=value;});
      numberField('Активен с (час)',profile.activeFromHour,0,23,value=>{profile.activeFromHour=value;});
      numberField('Активен до (час)',profile.activeToHour,1,24,value=>{profile.activeToHour=value;});
      npcPanel.append(npcNumbers);
      const scheduleSection=document.createElement('section');scheduleSection.className='npc-schedule';
      const scheduleHeading=document.createElement('strong');scheduleHeading.textContent='Ежедневное расписание';scheduleSection.append(scheduleHeading);
      const scheduleHint=document.createElement('small');scheduleHint.textContent='Интервалы задаются по игровым часам. Координаты — клетки текущей карты.';scheduleSection.append(scheduleHint);
      for(const entry of profile.schedule){
        const scheduleRow=document.createElement('div');scheduleRow.className='npc-schedule-row';
        const rowTitle=document.createElement('input');rowTitle.value=entry.label;rowTitle.placeholder='Название действия';
        rowTitle.addEventListener('change',()=>{entry.label=rowTitle.value.trim();saveProject();renderProjectValidation();});
        const activity=document.createElement('select');
        const activities:[NpcActivity,string][]=[['idle','Свободное время'],['work','Работа'],['sleep','Сон'],['patrol','Патруль']];
        for(const [value,label] of activities){const option=document.createElement('option');option.value=value;option.textContent=label;activity.append(option);}
        activity.value=entry.activity;activity.addEventListener('change',()=>{entry.activity=activity.value as NpcActivity;saveProject();});
        const from=document.createElement('input');from.type='number';from.min='0';from.max='23';from.value=String(entry.startHour);from.title='Начало, час';
        from.addEventListener('change',()=>{const value=Number(from.value);if(!Number.isInteger(value)||value<0||value>23){from.value=String(entry.startHour);return;}entry.startHour=value;saveProject();renderProjectValidation();});
        const to=document.createElement('input');to.type='number';to.min='1';to.max='24';to.value=String(entry.endHour);to.title='Окончание, час';
        to.addEventListener('change',()=>{const value=Number(to.value);if(!Number.isInteger(value)||value<1||value>24){to.value=String(entry.endHour);return;}entry.endHour=value;saveProject();renderProjectValidation();});
        const x=document.createElement('input');x.type='number';x.min='0';x.value=String(entry.destinationX);x.title='Координата X';
        const y=document.createElement('input');y.type='number';y.min='0';y.value=String(entry.destinationY);y.title='Координата Y';
        const updatePoint=()=>{const px=Number(x.value),py=Number(y.value);if(!Number.isInteger(px)||!Number.isInteger(py)||px<0||py<0){x.value=String(entry.destinationX);y.value=String(entry.destinationY);return;}entry.destinationX=px;entry.destinationY=py;saveProject();renderProjectValidation();};
        x.addEventListener('change',updatePoint);y.addEventListener('change',updatePoint);
        const removeSchedule=document.createElement('button');removeSchedule.className='danger';removeSchedule.textContent='×';removeSchedule.title='Удалить интервал';
        removeSchedule.addEventListener('click',()=>{profile.schedule=profile.schedule.filter(item=>item!==entry);saveProject();renderEntityCatalog();renderProjectValidation();});
        scheduleRow.append(rowTitle,activity,from,to,x,y,removeSchedule);scheduleSection.append(scheduleRow);
      }
      const addSchedule=document.createElement('button');addSchedule.textContent='Добавить событие расписания';
      addSchedule.addEventListener('click',()=>{
        let index=profile.schedule.length+1;let id=`schedule_${index}`;
        while(profile.schedule.some(item=>item.id===id)){index++;id=`schedule_${index}`;}
        profile.schedule.push({id,label:'Новое действие',startHour:9,endHour:17,activity:'work',destinationX:0,destinationY:0});
        saveProject();renderEntityCatalog();renderProjectValidation();
      });
      scheduleSection.append(addSchedule);npcPanel.append(scheduleSection);card.append(npcPanel);
    }
    const remove=document.createElement('button');remove.className='danger';remove.textContent='Удалить сущность';
    remove.addEventListener('click',()=>{
      const used=rules.some(rule=>rule.entityId===entity.id);
      if(used&&!confirm('Сущность назначена объектам карты. Удалить её и снять все связи?'))return;
      entityDefinitions=entityDefinitions.filter(item=>item!==entity);
      for(const rule of rules)if(rule.entityId===entity.id)delete rule.entityId;
      saveProject();renderEntityCatalog();renderObjectInspector();renderProjectValidation();
    });
    card.append(identity,settings,place,description,tags,remove);host.append(card);
  }
}
function addEntity():void {
  let index=entityDefinitions.length+1;
  let entity=createEntityDefinition(index);
  while(entityDefinitions.some(item=>item.id===entity.id)){index++;entity=createEntityDefinition(index);}
  entityDefinitions.push(entity);saveProject();renderEntityCatalog();
}
function renderObjectInspector():void {
  const section=$('#object-inspector');const fields=$('#object-fields');fields.replaceChildren();
  const object=currentMap?.objects.find(item=>item.id===selectedObjectId);
  if(!object){section.hidden=true;return;}
  section.hidden=false;
  const title=document.createElement('p');title.textContent=`${PROPS[object.type].name} · ${object.x}, ${object.y}`;fields.append(title);
  let rule=rules.find(item=>item.objectId===object.id);
  if(!rule){rule={objectId:object.id,scope:'character',visibleWhen:'',spawnWhen:'',interactionWhen:'',variantWhen:''};rules.push(rule);}
  const descriptions:[ 'visibleWhen' | 'spawnWhen' | 'interactionWhen' | 'variantWhen',string][]=[
    ['visibleWhen','Показывать, если (условие)'],['spawnWhen','Создавать, если (условие)'],['interactionWhen','Разрешить взаимодействие, если'],['variantWhen','Вариант внешнего вида, если']];
  const entityLabelElement=document.createElement('label');entityLabelElement.textContent='Шаблон сущности';
  const entitySelect=document.createElement('select');
  const noEntity=document.createElement('option');noEntity.value='';noEntity.textContent='Не связан с каталогом';entitySelect.append(noEntity);
  for(const entity of entityDefinitions.filter(item=>item.visual===object.type)){const option=document.createElement('option');option.value=entity.id;option.textContent=entityLabel(entity);entitySelect.append(option);}
  entitySelect.value=rule.entityId??'';
  entitySelect.addEventListener('change',()=>{rule!.entityId=entitySelect.value||undefined;saveProject();renderProjectValidation();});
  entityLabelElement.append(entitySelect);fields.append(entityLabelElement);
  const scopeLabel=document.createElement('label');scopeLabel.textContent='Область действия состояния';
  const scopeSelect=document.createElement('select');
  const scopeOptions:[StateScope,string][]=[['character','Персонально для персонажа'],['party_instance','Для экземпляра группы'],['world','Глобально для мира']];
  for(const [value,text] of scopeOptions){const option=document.createElement('option');option.value=value;option.textContent=text;scopeSelect.append(option);}
  scopeSelect.value=rule.scope??'character';
  scopeSelect.addEventListener('change',()=>{rule!.scope=scopeSelect.value as StateScope;saveProject();renderProjectValidation();});
  scopeLabel.append(scopeSelect);fields.append(scopeLabel);
  const facingLabel=document.createElement('label');facingLabel.textContent='Направление взгляда';
  const facingSelect=document.createElement('select');
  const directions:[NonNullable<PlacementRule['facing']>,string][]=[['south','Вниз'],['north','Вверх'],['west','Влево'],['east','Вправо']];
  for(const [value,label] of directions){const option=document.createElement('option');option.value=value;option.textContent=label;facingSelect.append(option);}
  facingSelect.value=rule.facing??'south';
  facingSelect.addEventListener('change',()=>{rule!.facing=facingSelect.value as PlacementRule['facing'];saveProject();});
  facingLabel.append(facingSelect);fields.append(facingLabel);
  const patrolLabel=document.createElement('label');patrolLabel.textContent='Маршрут патруля (x,y; x,y)';
  const patrolInput=document.createElement('textarea');patrolInput.rows=2;patrolInput.placeholder='Например: 4,5; 8,5; 8,9';
  patrolInput.value=(rule.patrolPath??[]).map(point=>`${point.x},${point.y}`).join('; ');
  patrolInput.addEventListener('change',()=>{
    const raw=patrolInput.value.trim();
    if(!raw){rule!.patrolPath=[];saveProject();drawMap();renderProjectValidation();return;}
    const points=raw.split(';').map(part=>part.trim()).filter(Boolean).map(part=>part.split(',').map(value=>value.trim()));
    if(points.some(point=>point.length!==2||!point.every(value=>/^-?\\d+$/.test(value)))){setStatus('Маршрут должен содержать целочисленные координаты x,y через точку с запятой.');patrolInput.value=(rule!.patrolPath??[]).map(point=>`${point.x},${point.y}`).join('; ');return;}
    rule!.patrolPath=points.map(([x,y])=>({x:Number(x),y:Number(y)}));saveProject();drawMap();renderProjectValidation();
  });
  patrolLabel.append(patrolInput);fields.append(patrolLabel);
  for(const [key,labelText] of descriptions){
    fields.append(conditionField(labelText,rule[key],value=>{rule![key]=value;saveProject();drawMap();renderProjectValidation();}));
  }
  const remove=document.createElement('button');remove.className='danger';remove.textContent='Удалить объект';
  remove.addEventListener('click',()=>{currentMap!.objects=currentMap!.objects.filter(item=>item.id!==object.id);rules=rules.filter(item=>item.objectId!==object.id);selectedObjectId=null;saveProject();renderObjectInspector();drawMap();});
  fields.append(remove);
}
function setMode(next:Mode):void {
  $('#world-tools').hidden=next!=='world';$('#story-tools').hidden=next!=='story';
  $('#world-workspace').hidden=next!=='world';$('#story-workspace').hidden=next!=='story';
  $('#object-inspector').hidden=next!=='world'||!selectedObjectId;
  $('#workspace-title').textContent=next==='world'?'Редактор мира':'Редактор историй';
  document.querySelectorAll('[data-mode]').forEach(node=>node.classList.toggle('active',(node as HTMLElement).dataset.mode===next));
  if(next==='story'){renderVariables();renderStory();}
  if(next==='world')renderEntityCatalog();
}
function graphNodePosition(node: StoryNode, index: number): {x:number;y:number} {
  if (!node.position) node.position = { x: 36 + (index % 3) * 285, y: 36 + Math.floor(index / 3) * 190 };
  return node.position;
}
function renderGraphEdges(svg: SVGSVGElement): void {
  if (!svg) return;
  svg.replaceChildren();
  for (const source of story.nodes) {
    const sourceIndex = story.nodes.indexOf(source);
    const from = graphNodePosition(source, sourceIndex);
    for (const edge of source.transitions) {
      const targetIndex = story.nodes.findIndex(node => node.id === edge.target);
      if (targetIndex < 0) continue;
      const to = graphNodePosition(story.nodes[targetIndex], targetIndex);
      const x1 = from.x + 220, y1 = from.y + 48;
      const x2 = to.x, y2 = to.y + 48;
      const path = document.createElementNS('http://www.w3.org/2000/svg','path');
      const bend = Math.max(48, Math.abs(x2-x1)*0.45);
      path.setAttribute('d', `M ${x1} ${y1} C ${x1+bend} ${y1}, ${x2-bend} ${y2}, ${x2} ${y2}`);
      path.setAttribute('fill','none'); path.setAttribute('stroke','#b58a58'); path.setAttribute('stroke-width','2');
      path.setAttribute('marker-end','url(#graph-arrow)');
      svg.append(path);
      if (edge.label) {
        const text = document.createElementNS('http://www.w3.org/2000/svg','text');
        text.setAttribute('x',String((x1+x2)/2)); text.setAttribute('y',String((y1+y2)/2-7));
        text.setAttribute('fill','#d7c1a5'); text.setAttribute('font-size','11'); text.setAttribute('text-anchor','middle');
        text.textContent=edge.label; svg.append(text);
      }
    }
  }
}
function renderVariables():void {
  if(!story.variables)story.variables=[];
  const host=$('#variable-list');host.replaceChildren();
  for(const variable of story.variables){
    const row=document.createElement('div');row.className='variable-row';
    const name=document.createElement('input');name.value=variable.id;name.title='Стабильный ID переменной';
    name.addEventListener('change',()=>{
      const next=name.value.trim();
      if(!/^[a-z][a-z0-9_]{0,63}$/.test(next)||story.variables!.some(item=>item!==variable&&item.id===next)){name.value=variable.id;return;}
      const previous=variable.id;variable.id=next;
      for(const node of story.nodes)for(const edge of node.transitions)if(edge.condition&&edge.condition.startsWith(previous))edge.condition=next+edge.condition.slice(previous.length);
      for(const node of story.nodes)for(const edge of node.transitions)for(const effect of edge.effects??[])if(effect.variableId===previous)effect.variableId=next;
      for(const rule of rules)for(const key of ['visibleWhen','spawnWhen','interactionWhen','variantWhen'] as const)rule[key]=rule[key].replace(new RegExp('^'+previous+'\\b'),next);
      saveProject();renderVariables();
    });
    const label=document.createElement('input');label.value=variable.label;label.placeholder='Название переменной';
    label.addEventListener('change',()=>{variable.label=label.value;saveProject();});
    const type=document.createElement('select');
    for(const value of ['boolean','number','string'] as StoryValueType[]){const option=document.createElement('option');option.value=value;option.textContent=value;type.append(option);}
    type.value=variable.type;type.addEventListener('change',()=>{variable.type=type.value as StoryValueType;variable.defaultValue=variable.type==='boolean'?false:variable.type==='number'?0:'';saveProject();renderVariables();});
    const scope=document.createElement('select');
    const scopes:[StateScope,string][]=[['character','Персонаж'],['party_instance','Экземпляр группы'],['world','Мир']];
    for(const [value,text] of scopes){const option=document.createElement('option');option.value=value;option.textContent=text;scope.append(option);}
    scope.value=variable.scope;scope.addEventListener('change',()=>{variable.scope=scope.value as StateScope;saveProject();});
    const defaultInput=document.createElement('input');defaultInput.value=String(variable.defaultValue);defaultInput.placeholder='Начальное значение';
    defaultInput.addEventListener('change',()=>{
      if(variable.type==='boolean')variable.defaultValue=defaultInput.value==='true';
      else if(variable.type==='number'){const parsed=Number(defaultInput.value);if(!Number.isFinite(parsed)){defaultInput.value=String(variable.defaultValue);return;}variable.defaultValue=parsed;}
      else variable.defaultValue=defaultInput.value;
      saveProject();
    });
    const remove=document.createElement('button');remove.textContent='×';remove.title='Удалить переменную';
    remove.addEventListener('click',()=>{story.variables=story.variables!.filter(item=>item!==variable);saveProject();renderVariables();});
    row.append(name,label,type,scope,defaultInput,remove);host.append(row);
  }
}
function addVariable():void {
  if(!story.variables)story.variables=[];
  let index=story.variables.length+1;
  let id=`story_flag_${index}`;
  while(story.variables.some(item=>item.id===id)){index++;id=`story_flag_${index}`;}
  const variable:StoryVariable={id,label:'Новая переменная',type:'boolean',scope:'character',defaultValue:false};
  story.variables.push(variable);saveProject();renderVariables();
}
function conditionField(labelText:string,value:string,onChange:(value:string)=>void):HTMLElement {
  const label=document.createElement('label');label.textContent=labelText;
  const input=document.createElement('input');input.value=value;
  input.placeholder='Например: shepherd_helped == true';
  input.addEventListener('change',()=>{onChange(input.value.trim());saveProject();});
  label.append(input);
  const hint=document.createElement('small');hint.className='condition-hint';
  const parsed=parseCondition(value,story.variables??[]);
  hint.textContent=parsed.error??(value?'Условие распознано':'Пустое условие — ограничений нет');
  hint.classList.toggle('invalid',!!parsed.error);label.append(hint);
  return label;
}
function renderStory():void {
  if(!story.variables)story.variables=[];
  ($('#story-title') as HTMLInputElement).value=story.title;
  ($('#story-id') as HTMLInputElement).value=story.id;
  ($('#story-category') as HTMLSelectElement).value=story.category;
  renderStoryLibrarySelect();
  const list=$('#node-list'),flow=$('#story-flow');list.replaceChildren();flow.replaceChildren();
  const width=Math.max(960,Math.ceil(story.nodes.length/3)*285+40);
  const height=Math.max(570,Math.ceil(story.nodes.length/3)*190+60);
  flow.style.width=`${width}px`;flow.style.height=`${height}px`;
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('class','graph-connections');svg.setAttribute('width',String(width));svg.setAttribute('height',String(height));
  const defs=document.createElementNS('http://www.w3.org/2000/svg','defs');
  const marker=document.createElementNS('http://www.w3.org/2000/svg','marker');
  marker.setAttribute('id','graph-arrow');marker.setAttribute('markerWidth','8');marker.setAttribute('markerHeight','8');
  marker.setAttribute('refX','6');marker.setAttribute('refY','3');marker.setAttribute('orient','auto');
  const arrow=document.createElementNS('http://www.w3.org/2000/svg','path');
  arrow.setAttribute('d','M0,0 L0,6 L7,3 z');arrow.setAttribute('fill','#b58a58');marker.append(arrow);defs.append(marker);svg.append(defs);
  flow.append(svg);
  story.nodes.forEach((node,index)=>{
    const position=graphNodePosition(node,index);
    const button=document.createElement('button');button.type='button';button.className='graph-node';
    button.classList.toggle('selected',node.id===selectedNodeId);
    button.style.left=`${position.x}px`;button.style.top=`${position.y}px`;
    const type=document.createElement('small');type.textContent=node.type.toUpperCase();
    const heading=document.createElement('strong');heading.textContent=node.title;
    const linkedCount=entityDefinitions.filter(entity=>entity.npcProfile?.linkedStoryNodeId===node.id).length;
    const meta=document.createElement('span');meta.textContent=`${node.transitions.length} переход(ов · ${linkedCount} NPC)`;
    button.append(type,heading,meta);
    button.addEventListener('click',()=>{selectedNodeId=node.id;renderStory();});
    button.addEventListener('pointerdown',event=>{
      if(event.button!==0)return;
      event.preventDefault();event.stopPropagation();
      const origin={x:event.clientX,y:event.clientY,left:position.x,top:position.y};
      button.setPointerCapture(event.pointerId);
      const move=(moveEvent:PointerEvent)=>{
        position.x=Math.max(0,origin.left+moveEvent.clientX-origin.x);
        position.y=Math.max(0,origin.top+moveEvent.clientY-origin.y);
        button.style.left=`${position.x}px`;button.style.top=`${position.y}px`;
        renderGraphEdges(svg);
      };
      const up=()=>{
        button.removeEventListener('pointermove',move);
        button.removeEventListener('pointerup',up);
        button.removeEventListener('pointercancel',up);
        node.position={x:Math.round(position.x),y:Math.round(position.y)};
        selectedNodeId=node.id;saveProject();renderNodeInspector();
      };
      button.addEventListener('pointermove',move);
      button.addEventListener('pointerup',up);
      button.addEventListener('pointercancel',up);
    });
    flow.append(button);
    const item=document.createElement('button');item.textContent=`${node.title} · ${node.type}`;
    item.classList.toggle('selected',node.id===selectedNodeId);
    item.addEventListener('click',()=>{selectedNodeId=node.id;renderStory();});list.append(item);
  });
  renderGraphEdges(svg);
  renderVariables();
  renderNodeInspector();
  renderEntityCatalog();
}
function renderNodeInspector():void {
  const host=$('#node-inspector');host.replaceChildren();
  const node=story.nodes.find(item=>item.id===selectedNodeId);if(!node)return;
  const addField=(labelText:string,value:string,onChange:(value:string)=>void,tag:'input'|'textarea'='input')=>{
    const label=document.createElement('label');label.textContent=labelText;
    const input=document.createElement(tag);input.value=value;
    input.addEventListener('change',()=>{onChange(input.value);saveProject();});
    label.append(input);host.append(label);
  };
  addField('Название узла',node.title,value=>{node.title=value;renderStory();});
  const typeLabel=document.createElement('label');typeLabel.textContent='Тип узла';
  const select=document.createElement('select');
  const types:StoryNodeType[]=['start','dialogue','choice','condition','event','interaction','investigation','combat','reward','journal','end'];
  for(const type of types){const option=document.createElement('option');option.value=type;option.textContent=type;select.append(option);}
  select.value=node.type;select.addEventListener('change',()=>{node.type=select.value as StoryNodeType;if(node.type==='end')node.transitions=[];saveProject();renderStory();});typeLabel.append(select);host.append(typeLabel);
  if(['dialogue','journal','end'].includes(node.type))addField('Текст / запись дневника',node.text??'',value=>{node.text=value;},'textarea');
  if(node.type==='dialogue'){
    const participantLabel=document.createElement('label');participantLabel.textContent='Персонажи сцены (Ctrl / Shift для выбора нескольких)';
    const participantSelect=document.createElement('select');participantSelect.multiple=true;participantSelect.size=4;
    const npcs=entityDefinitions.filter(item=>item.kind==='npc'||item.kind==='monster'||item.kind==='player'||item.behavior==='questgiver');
    for(const entity of npcs){const option=document.createElement('option');option.value=entity.id;option.textContent=entityLabel(entity);option.selected=(node.participantEntityIds??(node.speakerEntityId?[node.speakerEntityId]:[])).includes(entity.id);participantSelect.append(option);}
    participantSelect.addEventListener('change',()=>{
      node.participantEntityIds=[...participantSelect.selectedOptions].map(option=>option.value);
      node.speakerEntityId=node.participantEntityIds[0];
      saveProject();renderNodeInspector();
    });
    participantLabel.append(participantSelect);host.append(participantLabel);
    const participantHint=document.createElement('small');participantHint.textContent='Выбранные персонажи доступны сцене. Реплики ниже могут переключать говорящего.';host.append(participantHint);
    if(!node.dialogueLines)node.dialogueLines=[];
    const linesPanel=document.createElement('section');linesPanel.className='dialogue-lines-editor';
    const linesHeading=document.createElement('h3');linesHeading.textContent=`Реплики сцены (${node.dialogueLines.length})`;linesPanel.append(linesHeading);
    for(const [lineIndex,line] of node.dialogueLines.entries()){
      const lineCard=document.createElement('div');lineCard.className='dialogue-line-card';
      const lineTop=document.createElement('div');lineTop.className='dialogue-line-top';
      const lineNumber=document.createElement('strong');lineNumber.textContent=`Реплика ${lineIndex+1}`;lineTop.append(lineNumber);
      const removeLine=document.createElement('button');removeLine.className='danger';removeLine.textContent='Удалить';
      removeLine.addEventListener('click',()=>{node.dialogueLines=node.dialogueLines?.filter(item=>item!==line);saveProject();renderNodeInspector();});
      lineTop.append(removeLine);lineCard.append(lineTop);
      const lineSpeakerLabel=document.createElement('label');lineSpeakerLabel.textContent='Говорящий';
      const lineSpeaker=document.createElement('select');
      const noLineSpeaker=document.createElement('option');noLineSpeaker.value='';noLineSpeaker.textContent='Без персонажа';lineSpeaker.append(noLineSpeaker);
      for(const entity of npcs){const option=document.createElement('option');option.value=entity.id;option.textContent=entity.name;lineSpeaker.append(option);}
      lineSpeaker.value=line.speakerEntityId??'';
      lineSpeaker.addEventListener('change',()=>{line.speakerEntityId=lineSpeaker.value||undefined;saveProject();});
      lineSpeakerLabel.append(lineSpeaker);lineCard.append(lineSpeakerLabel);
      const emotionLabel=document.createElement('label');emotionLabel.textContent='Эмоция';
      const emotion=document.createElement('select');
      const emotions:[string,string][]=[['neutral','Нейтральная'],['happy','Радость'],['sad','Грусть'],['angry','Злость'],['worried','Тревога']];
      for(const [value,label] of emotions){const option=document.createElement('option');option.value=value;option.textContent=label;emotion.append(option);}
      emotion.value=line.emotion??'neutral';emotion.addEventListener('change',()=>{line.emotion=emotion.value as typeof line.emotion;saveProject();});
      emotionLabel.append(emotion);lineCard.append(emotionLabel);
      const lineTextLabel=document.createElement('label');lineTextLabel.textContent='Текст реплики';
      const lineText=document.createElement('textarea');lineText.rows=3;lineText.value=line.text;lineText.placeholder='Введите реплику персонажа…';
      lineText.addEventListener('change',()=>{line.text=lineText.value;saveProject();});
      lineTextLabel.append(lineText);lineCard.append(lineTextLabel);linesPanel.append(lineCard);
    }
    const addLine=document.createElement('button');addLine.textContent='Добавить реплику';
    addLine.addEventListener('click',()=>{node.dialogueLines??=[];node.dialogueLines.push({id:`line-${crypto.randomUUID().slice(0,8)}`,speakerEntityId:node.participantEntityIds?.[0]??node.speakerEntityId,text:'',emotion:'neutral'});saveProject();renderNodeInspector();});
    linesPanel.append(addLine);host.append(linesPanel);
  }
  if(node.type!=='end'){
    const heading=document.createElement('h3');heading.textContent='Переходы';host.append(heading);
    for(const edge of node.transitions){
      const row=document.createElement('div');row.className='transition-row';
      const label=document.createElement('input');label.value=edge.label;label.placeholder='Название выбора';
      const condition=conditionField('Условие перехода',edge.condition??'',value=>{edge.condition=value||undefined;});
      label.addEventListener('change',()=>{edge.label=label.value;saveProject();});
      const target=document.createElement('select');
      for(const candidate of story.nodes){const option=document.createElement('option');option.value=candidate.id;option.textContent=candidate.title;target.append(option);}
      target.value=edge.target;target.addEventListener('change',()=>{edge.target=target.value;saveProject();});
      row.append(label,target,condition);host.append(row);
      const effectsPanel=document.createElement('div');effectsPanel.className='transition-effects';
      const effectsTitle=document.createElement('strong');effectsTitle.textContent='Изменения переменных при выборе';effectsPanel.append(effectsTitle);
      if(!edge.effects)edge.effects=[];
      for(const effect of edge.effects){
        const effectRow=document.createElement('div');effectRow.className='effect-row';
        const variableSelect=document.createElement('select');
        for(const variable of story.variables??[]){const option=document.createElement('option');option.value=variable.id;option.textContent=variable.label||variable.id;variableSelect.append(option);}
        variableSelect.value=effect.variableId;
        variableSelect.addEventListener('change',()=>{const variable=(story.variables??[]).find(item=>item.id===variableSelect.value);if(!variable)return;effect.variableId=variable.id;effect.value=variable.defaultValue;saveProject();renderNodeInspector();});
        const variable=story.variables?.find(item=>item.id===effect.variableId);
        let valueControl:HTMLInputElement|HTMLSelectElement;
        if(variable?.type==='boolean'){
          const boolSelect=document.createElement('select');
          for(const [value,text] of [['true','Да'],['false','Нет']]){const option=document.createElement('option');option.value=value;option.textContent=text;boolSelect.append(option);}
          boolSelect.value=String(effect.value);
          boolSelect.addEventListener('change',()=>{effect.value=boolSelect.value==='true';saveProject();});
          valueControl=boolSelect;
        }else{
          const input=document.createElement('input');input.type=variable?.type==='number'?'number':'text';input.value=String(effect.value);
          input.addEventListener('change',()=>{effect.value=variable?.type==='number'?Number(input.value):input.value;saveProject();});
          valueControl=input;
        }
        const removeEffect=document.createElement('button');removeEffect.className='danger';removeEffect.textContent='×';removeEffect.title='Удалить изменение';
        removeEffect.addEventListener('click',()=>{edge.effects=edge.effects?.filter(item=>item!==effect);saveProject();renderNodeInspector();});
        effectRow.append(variableSelect,valueControl,removeEffect);effectsPanel.append(effectRow);
      }
      const addEffect=document.createElement('button');addEffect.textContent='Добавить изменение переменной';addEffect.disabled=!(story.variables?.length);
      addEffect.addEventListener('click',()=>{const variable=story.variables?.[0];if(!variable)return;edge.effects??=[];edge.effects.push({variableId:variable.id,value:variable.defaultValue});saveProject();renderNodeInspector();});
      effectsPanel.append(addEffect);host.append(effectsPanel);
    }
    const add=document.createElement('button');add.textContent='Добавить переход';
    add.addEventListener('click',()=>{const target=story.nodes.find(item=>item.id!==node.id);if(!target)return;node.transitions.push({id:`edge-${crypto.randomUUID()}`,label:'Новый выбор',target:target.id});saveProject();renderStory();});host.append(add);
  }
  const linkedEntities=entityDefinitions.filter(entity=>entity.npcProfile?.linkedStoryNodeId===node.id);
  if(linkedEntities.length){
    const linkedSection=document.createElement('section');linkedSection.className='linked-entities';
    const linkedHeading=document.createElement('h3');linkedHeading.textContent=`Связанные NPC (${linkedEntities.length})`;linkedSection.append(linkedHeading);
    for(const entity of linkedEntities){
      const row=document.createElement('div');row.className='linked-entity-row';
      const name=document.createElement('span');name.textContent=entityLabel(entity);row.append(name);
      const placement=rules.find(rule=>rule.entityId===entity.id&&currentMap?.objects.some(object=>object.id===rule.objectId));
      if(placement){
        const locate=document.createElement('button');locate.textContent='Показать на карте';
        locate.addEventListener('click',()=>{selectedObjectId=placement.objectId;setMode('world');renderObjectInspector();drawMap();});
        row.append(locate);
      }else{
        const note=document.createElement('small');note.textContent='Нет размещения на текущей карте';row.append(note);
      }
      linkedSection.append(row);
    }
    host.append(linkedSection);
  }
  const previewSection=document.createElement('section');previewSection.className='story-preview';
  const previewHeading=document.createElement('h3');previewHeading.textContent='Предпросмотр прохождения';previewSection.append(previewHeading);
  const previewButton=document.createElement('button');previewButton.textContent=previewNodeId?'Сбросить тест':'Начать тест с начала';
  previewButton.addEventListener('click',()=>{previewNodeId=previewNodeId?null:story.startNodeId;previewValues=Object.fromEntries((story.variables??[]).map(variable=>[variable.id,variable.defaultValue]));renderNodeInspector();});
  previewSection.append(previewButton);
  if(previewNodeId){
    const current=story.nodes.find(item=>item.id===previewNodeId);
    if(!current){previewNodeId=story.startNodeId;}
    else{
      for(const variable of story.variables??[]){
      const valueLabel=document.createElement('label');valueLabel.textContent=`Тест: ${variable.label} (${variable.scope})`;
      let control:HTMLInputElement|HTMLSelectElement;
      if(variable.type==='boolean'){
        const select=document.createElement('select');
        for(const value of ['false','true']){const option=document.createElement('option');option.value=value;option.textContent=value==='true'?'Да':'Нет';select.append(option);}
        select.value=String(previewValues[variable.id]??variable.defaultValue);select.addEventListener('change',()=>{previewValues[variable.id]=select.value==='true';renderNodeInspector();drawMap();});control=select;
      }else{
        const input=document.createElement('input');input.type=variable.type==='number'?'number':'text';input.value=String(previewValues[variable.id]??variable.defaultValue);
        input.addEventListener('change',()=>{previewValues[variable.id]=variable.type==='number'?Number(input.value):input.value;renderNodeInspector();drawMap();});control=input;
      }
      valueLabel.append(control);previewSection.append(valueLabel);
    }
    const currentTitle=document.createElement('strong');currentTitle.textContent=current.title;previewSection.append(currentTitle);
      const participantIds=current.participantEntityIds??(current.speakerEntityId?[current.speakerEntityId]:[]);
      for(const participantId of participantIds){const participant=entityDefinitions.find(entity=>entity.id===participantId);const participantName=document.createElement('strong');participantName.textContent=participant?participant.name:`[Неизвестный NPC: ${participantId}]`;previewSection.append(participantName);}
      if(current.type==='dialogue'&&current.dialogueLines?.length){
        const conversation=document.createElement('div');conversation.className='dialogue-preview-conversation';
        for(const line of current.dialogueLines){
          const speaker=entityDefinitions.find(entity=>entity.id===line.speakerEntityId);
          const bubble=document.createElement('article');bubble.className=`dialogue-preview-line emotion-${line.emotion??'neutral'}`;
          const speakerName=document.createElement('strong');speakerName.textContent=speaker?.name??'Рассказчик';
          const lineText=document.createElement('p');lineText.textContent=line.text;
          bubble.append(speakerName,lineText);conversation.append(bubble);
        }
        previewSection.append(conversation);
      }else if(current.text){const paragraph=document.createElement('p');paragraph.textContent=current.text;previewSection.append(paragraph);}
      if(current.type==='end'){const finished=document.createElement('p');finished.textContent='Конец тестового прохождения.';previewSection.append(finished);}
      for(const transition of current.transitions){
        const parsed=parseCondition(transition.condition??'',story.variables??[]);
        const values=previewValues;
        if(parsed.expression&&!evaluateCondition(parsed.expression,values))continue;
        if(parsed.error)continue;
        const choice=document.createElement('button');choice.className='preview-choice';choice.textContent=transition.label||'Продолжить';
        choice.addEventListener('click',()=>{
          for(const effect of transition.effects??[])previewValues[effect.variableId]=effect.value;
          previewNodeId=transition.target;renderNodeInspector();
        });
        previewSection.append(choice);
      }
    }
  }
  host.append(previewSection);
  for(const edge of node.transitions){
    const parsed=parseCondition(edge.condition??'',story.variables??[]);
    if(parsed.error){const warning=document.createElement('p');warning.className='condition-error';warning.textContent=`Переход «${edge.label}»: ${parsed.error}`;host.append(warning);}
  }
    const remove=document.createElement('button');remove.className='danger';remove.textContent='Удалить узел';remove.disabled=node.type==='start';
  remove.addEventListener('click',()=>{story.nodes=story.nodes.filter(item=>item.id!==node.id);for(const item of story.nodes)item.transitions=item.transitions.filter(edge=>edge.target!==node.id);selectedNodeId=story.startNodeId;saveProject();renderStory();});host.append(remove);
}
function addNode():void {
  const id=`node-${crypto.randomUUID().slice(0,8)}`;
  const node:StoryNode={id,type:'dialogue',title:'Новый диалог',text:'',transitions:[]};
  story.nodes.push(node);selectedNodeId=id;saveProject();renderStory();
}
function validateStoryUi():void {
  const errors=validateStory(story),list=$('#validation-list');list.replaceChildren();
  for(const message of errors){const li=document.createElement('li');li.textContent=message;list.append(li);}
  if(!errors.length){const li=document.createElement('li');li.textContent='Граф прошёл базовую проверку достижимости. Серверная проверка ещё не подключена.';list.append(li);}
}
function collectProjectErrors():string[] {
  const items:string[]=[];
  items.push(...validateEntityDefinitions(entityDefinitions,new Set(story.nodes.map(node=>node.id))));
  if(!currentMap){items.push('Карта не загружена.');return items;}
  for(const entity of entityDefinitions)for(const entry of entity.npcProfile?.schedule??[]){
    if(entry.destinationX>=currentMap.width||entry.destinationY>=currentMap.height)items.push(`Расписание NPC ${entity.id} содержит точку назначения вне карты: ${entry.destinationX},${entry.destinationY}.`);
  }
  const ids=new Set(currentMap.objects.map(item=>item.id));
  for(const rule of rules){
    if(!ids.has(rule.objectId))items.push(`Правило ссылается на отсутствующий объект ${rule.objectId}.`);
    const linkedObject=currentMap.objects.find(item=>item.id===rule.objectId);
    const linkedEntity=rule.entityId?entityDefinitions.find(item=>item.id===rule.entityId):undefined;
    if(rule.entityId&&!linkedEntity)items.push(`Объект ${rule.objectId} ссылается на отсутствующую сущность ${rule.entityId}.`);
    else if(linkedEntity&&linkedObject&&linkedEntity.visual!==linkedObject.type)items.push(`Сущность ${linkedEntity.id} использует визуальный тип ${linkedEntity.visual}, несовместимый с объектом ${linkedObject.type}.`);
    for(const point of rule.patrolPath??[])if(!Number.isInteger(point.x)||!Number.isInteger(point.y)||point.x<0||point.y<0||point.x>=currentMap.width||point.y>=currentMap.height)items.push(`Маршрут объекта ${rule.objectId} содержит точку вне карты: ${point.x},${point.y}.`);
    for(const value of [rule.visibleWhen,rule.spawnWhen,rule.interactionWhen,rule.variantWhen]){
      const parsed=parseCondition(value,story.variables??[]);
      if(parsed.error)items.push(`Объект ${rule.objectId}: ${parsed.error}`);
    }
  }
  for(const node of story.nodes){
    for(const participantId of node.participantEntityIds??(node.speakerEntityId?[node.speakerEntityId]:[]))if(!entityDefinitions.some(entity=>entity.id===participantId&&(entity.kind==='npc'||entity.kind==='monster'||entity.kind==='player'||entity.behavior==='questgiver')))items.push(`Диалоговый узел ${node.id} ссылается на отсутствующего или неподходящего NPC ${participantId}.`);
    for(const line of node.dialogueLines??[])if(line.speakerEntityId&&!entityDefinitions.some(entity=>entity.id===line.speakerEntityId&&(entity.kind==='npc'||entity.kind==='monster'||entity.kind==='player'||entity.behavior==='questgiver')))items.push(`Реплика ${line.id} ссылается на отсутствующего или неподходящего NPC ${line.speakerEntityId}.`);
  }
  for(const node of story.nodes)for(const edge of node.transitions){
    const parsed=parseCondition(edge.condition??'',story.variables??[]);
    if(parsed.error)items.push(`Переход «${edge.label}»: ${parsed.error}`);
  }
  return items;
}
function renderProjectValidation():void {
  const list=$('#project-validation-list');list.replaceChildren();
  const items=collectProjectErrors();
  if(!items.length&&currentMap)items.push(`Карта «${currentMap.name}»: ${currentMap.objects.length} объектов, ${rules.length} объектов с сюжетными правилами. Ошибок условий не обнаружено.`);
  for(const item of items){const li=document.createElement('li');li.textContent=item;list.append(li);}
}
function exportProject():void {
  if(!currentMap)return;
  const errors=[...validateStory(story),...collectProjectErrors()];
  if(errors.length){
    validateStoryUi();
    const list=$('#project-validation-list');list.replaceChildren();
    for(const error of errors){const li=document.createElement('li');li.textContent=error;list.append(li);}
    setStatus('Экспорт остановлен: исправьте ошибки проверки проекта.');
    return;
  }
  const bundle:StudioProject={schemaVersion:1,mapId:currentMap.id,map:currentMap,story,placementRules:rules,entityDefinitions};
  const blob=new Blob([JSON.stringify(bundle,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);const link=document.createElement('a');
  link.href=url;link.download=`${currentMap.id}-world-story.bundle.json`;link.click();URL.revokeObjectURL(url);
  setStatus('Пакет проекта экспортирован. Он ещё не опубликован в игру.');
}
function setStatus(message:string):void {$('#draft-status').textContent=message;}
function bindUi():void {
  document.querySelectorAll('[data-mode]').forEach(node=>node.addEventListener('click',()=>setMode((node as HTMLElement).dataset.mode as Mode)));
  document.querySelectorAll('[data-tool]').forEach(node=>node.addEventListener('click',()=>{
    tool=(node as HTMLElement).dataset.tool as Tool;
    if(tool!=='place')pendingEntityId=null;
    document.querySelectorAll('[data-tool]').forEach(item=>item.classList.toggle('active',item===node));
  }));
  canvas.addEventListener('pointerdown',event=>{
    canvas.setPointerCapture(event.pointerId);
    if(event.button===1||event.shiftKey){panning=true;pointerStart={x:event.clientX-panX,y:event.clientY-panY};return;}
    const cell=cellAt(event);if(cell)placeAt(cell.x,cell.y);
  });
  canvas.addEventListener('pointermove',event=>{if(panning){panX=event.clientX-pointerStart.x;panY=event.clientY-pointerStart.y;drawMap();}});
  canvas.addEventListener('pointerup',()=>{panning=false;});
  canvas.addEventListener('pointercancel',()=>{panning=false;});
  canvas.addEventListener('wheel',event=>{event.preventDefault();zoom=Math.min(6,Math.max(1,zoom*(event.deltaY<0?1.12:.89)));drawMap();},{passive:false});
  $('#show-grid').addEventListener('change',drawMap);
  $('#preview-conditions').addEventListener('change',drawMap);
  $('#story-title').addEventListener('change',event=>{story.title=(event.target as HTMLInputElement).value;saveProject();});
  $('#story-id').addEventListener('change',event=>{
    const input=event.target as HTMLInputElement;
    const previous=story.id;
    const next=input.value.trim();
    if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(next) || (readStoryLibrary(currentMap!.id)?.stories.some(item=>item.id===next && item.id!==previous))){
      input.value=previous;setStatus('ID истории должен быть уникальным и содержать строчные латинские буквы, цифры и дефисы.');return;
    }
    story.id=next;saveProject(previous);renderStoryLibrarySelect();
  });
  $('#story-category').addEventListener('change',event=>{story.category=(event.target as HTMLSelectElement).value as StoryDefinition['category'];saveProject();});
  $('#add-node').addEventListener('click',addNode);
  $('#add-variable').addEventListener('click',addVariable);
  $('#add-entity').addEventListener('click',addEntity);
  $('#sync-map-characters').addEventListener('click',()=>{const count=syncCharacterEntitiesFromMap();renderEntityCatalog();renderProjectValidation();setStatus(count?`Импортировано шаблонов персонажей: ${count}.`:'Новых персонажей для импорта нет.');});
  $('#validate-story').addEventListener('click',validateStoryUi);
  $('#new-story').addEventListener('click',()=>{if(!confirm('Создать новую историю? Текущая история останется в библиотеке.'))return;story=createStory();story.id=`story-${crypto.randomUUID().slice(0,8)}`;story.mapId=currentMap?.id??'';selectedNodeId=story.startNodeId;previewNodeId=null;saveProject();renderStory();});
  $('#create-story').addEventListener('click',()=>{
    if(!currentMap)return;
    const next=createStory();next.id=`story-${crypto.randomUUID().slice(0,8)}`;next.mapId=currentMap.id;
    story=next;selectedNodeId=story.startNodeId;previewNodeId=null;saveProject();renderStory();setStatus('Новая история добавлена в библиотеку этой локации.');
  });
  $('#duplicate-story').addEventListener('click',()=>{
    if(!currentMap)return;
    const copy=JSON.parse(JSON.stringify(story)) as StoryDefinition;
    copy.id=`story-${crypto.randomUUID().slice(0,8)}`;copy.title=`${story.title} (копия)`;copy.version=1;
    story=copy;selectedNodeId=story.startNodeId;previewNodeId=null;saveProject();renderStory();setStatus('Копия истории создана.');
  });
  $('#delete-story').addEventListener('click',()=>{
    if(!currentMap)return;
    const library=readStoryLibrary(currentMap.id);
    const stories=library?.stories??[story];
    if(stories.length<=1){setStatus('Нельзя удалить последнюю историю локации. Создайте другую историю перед удалением.');return;}
    if(!confirm(`Удалить историю «${story.title}»? Это действие нельзя отменить.`))return;
    const remaining=stories.filter(item=>item.id!==story.id);
    const next=remaining[0];
    localStorage.setItem(storyLibraryKey(currentMap.id),JSON.stringify({schemaVersion:1,mapId:currentMap.id,activeStoryId:next.id,stories:remaining}));
    story=next;selectedNodeId=story.startNodeId;previewNodeId=null;saveProject();renderStory();setStatus('История удалена из локальной библиотеки.');
  });
  $('#story-library-select').addEventListener('change',event=>{
    const id=(event.target as HTMLSelectElement).value;
    const selected=readStoryLibrary(currentMap!.id)?.stories.find(item=>item.id===id);
    if(!selected)return;
    story=selected;selectedNodeId=story.startNodeId;previewNodeId=null;previewValues={};saveProject();renderStory();
  });
  $('#export-story').addEventListener('click',()=>{
    const blob=new Blob([JSON.stringify(story,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=`${story.id}.story.json`;link.click();URL.revokeObjectURL(url);
    setStatus('История экспортирована в отдельный JSON-файл.');
  });
  $('#import-story').addEventListener('click',()=>($('#import-story-file') as HTMLInputElement).click());
  $('#import-story-file').addEventListener('change',event=>{
    const input=event.target as HTMLInputElement;const file=input.files?.[0];if(!file||!currentMap)return;
    const reader=new FileReader();
    reader.onload=()=>{
      try{
        const imported=JSON.parse(String(reader.result)) as StoryDefinition;
        const errors=validateStory(imported);
        if(imported.schemaVersion!==1||!Array.isArray(imported.nodes)||errors.length)throw new Error(errors[0]??'Неподдерживаемая версия истории.');
        const library=readStoryLibrary(currentMap!.id);
        const baseId=/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(imported.id)?imported.id:`story-${crypto.randomUUID().slice(0,8)}`;
        let id=baseId,suffix=2;
        while(library?.stories.some(item=>item.id===id)){id=`${baseId}-${suffix++}`;}
        imported.id=id;imported.mapId=currentMap!.id;imported.version=Math.max(1,imported.version||1);
        story=imported;selectedNodeId=story.startNodeId;previewNodeId=null;saveProject();renderStory();setStatus('История импортирована и добавлена в библиотеку.');
      }catch(error){setStatus(error instanceof Error?`Импорт отклонён: ${error.message}`:'Не удалось импортировать историю.');}
      input.value='';
    };
    reader.onerror=()=>{setStatus('Не удалось прочитать файл истории.');input.value='';};
    reader.readAsText(file);
  });
  $('#export-project').addEventListener('click',exportProject);
}
void boot().catch(error=>setStatus(error instanceof Error?error.message:'Не удалось открыть редактор.'));
