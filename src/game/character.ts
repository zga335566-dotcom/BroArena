import { authHeaders } from './tabSession';
import {command,goServer} from './goLink';
import { ensureTutorialRewards, exportInventory, onInventoryChange, restoreInventory, type InventoryState } from './inventory';
import { fetchStash,getStash } from './stash';

let inventorySaveSnapshot: InventoryState | null = null;

export function setInventorySaveSnapshot(state: InventoryState | null): void {
  inventorySaveSnapshot = state;
}
import { getProgress, onProgressChange, restoreProgress, type ProgressState } from './progress';
import { getQuest, onQuestChange, restoreQuest, type QuestState } from './quest';
import { getBuffs, onBuffsChange, restoreBuffs, type BuffState } from './buffs';

export interface CharacterLocation {
  map: string;
  x: number;
  y: number;
  facing: number;
  hp: number;
}

export interface CharacterState {
  revision?:number;
  inventory: InventoryState;
  progress: ProgressState;
  location: CharacterLocation | null;
  tutorialDone: boolean;
  quest: QuestState;
  buffs: BuffState;
}

let readLocation: (() => CharacterLocation | null) | null = null;
let tutorialDone = false;

export function bindCharacterLocation(reader: (() => CharacterLocation | null) | null): void {
  readLocation = reader;
}

let saveTimer = 0;
let saving = false;
let pending = false;
let ready = false;

export async function fetchCharacter(): Promise<CharacterState> {
  const response = await fetch('/api/character', {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: authHeaders(),
  });
  const payload = await response.json() as CharacterState & { error?: string };
  if (!response.ok) throw new Error(payload.error || 'Не получилось загрузить персонажа.');
  return payload;
}

export async function resetCharacter(): Promise<CharacterState> {
  const wasReady = ready;
  ready = false;
  pending = false;
  window.clearTimeout(saveTimer);
  while (saving) {
    await new Promise((resolve) => window.setTimeout(resolve, 20));
  }
  try {
    const response = await fetch('/api/character/reset', {
      method: 'POST',
      credentials: 'same-origin',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: '{}',
    });
    const payload = await response.json() as CharacterState & { error?: string };
    if (!response.ok) throw new Error(payload.error || 'Не получилось создать персонажа.');
    return payload;
  } catch (error) {
    ready = wasReady;
    throw error;
  }
}

export function applyCharacter(state: CharacterState | null | undefined): void {
  if(goServer){ready=false;practice=state?.location?.map==='test-arena';revision=state?.revision??0;window.clearTimeout(saveTimer)}
  restoreInventory(state?.inventory);
  restoreProgress(state?.progress);
  restoreQuest(state?.quest);
  restoreBuffs(state?.buffs);
  tutorialDone = Boolean(state?.tutorialDone);
  if (tutorialDone && !goServer) ensureTutorialRewards(getStash().grid.map((placed) => placed.item));
  if(goServer){baseline=layout();previousQuest=getQuest()}
  ready = true;
}

export function isTutorialDone(): boolean {
  return tutorialDone;
}

export function markTutorialDone(): void {
  if(goServer)return;
  if (tutorialDone) {
    ensureTutorialRewards(getStash().grid.map((placed) => placed.item));
    return;
  }
  tutorialDone = true;
  ensureTutorialRewards(getStash().grid.map((placed) => placed.item));
  queueCharacterSave();
}

export function characterIsReady(): boolean {
  return ready;
}

let practice=false;
let revision=0;
let previousQuest:QuestState;
let chain=Promise.resolve();
function layout(){
  const i=exportInventory();
  const moves:{uid:string;to:string;col?:number;row?:number}[]=[];
  for(const to of ['weapon1','weapon2','boots','armor'] as const){
    const item=i[to]; if(item)moves.push({uid:item.uid,to});
  }
  i.rings.forEach((item,k)=>{if(item)moves.push({uid:item.uid,to:'ring'+k})});
  for(const to of ['grid','stash']) for(const {item,col,row} of to==='grid'?i.grid:getStash().grid)moves.push({uid:item.uid,to,col,row});
  moves.sort((a,b)=>a.uid.localeCompare(b.uid));
  return {value:i.activeSlot,moves};
}
let baseline:ReturnType<typeof layout>;
export function changeNode(op:'learn'|'reset',node:string,version:string){
  if(practice)return Promise.resolve(false);
  const change=chain.then(async()=>{
    try{
      const result=await command<{revision:number}>('progression/'+op,{node,version,revision});
      revision=result.revision;
    }finally{await refreshGoCharacter()}
  });
  chain=change.catch(()=>undefined);
  return change.then(()=>true,()=>false);
}
export async function refreshGoCharacter(){
  const [state]=await Promise.all([fetchCharacter(),fetchStash()]);
  applyCharacter(state);
}
export function goChange(kind:string,value=''){
  if(practice)return chain;
  const data=kind==='layout'?layout():{value};
  chain=chain.then(async()=>{
    if('moves' in data){
      if(JSON.stringify(data)===JSON.stringify(baseline)||data.moves.length!==baseline.moves.length||data.moves.some((m,k)=>m.uid!==baseline.moves[k].uid))return;
    }
    const response=await command<{revision:number}>('character/command',{kind,revision,...data});
    revision=response.revision;
    if('moves' in data)baseline=data;
    else await refreshGoCharacter();
  }).catch(async()=>{
    await refreshGoCharacter().catch(()=>undefined);
    if(kind==='skill')return; // The tree reports the confirmed unlock after refresh.
    const {showOutcome}=await import('./hud');
    showOutcome('Сервер не подтвердил действие. Проверьте расстояние и содержимое сумки.');
  });
  return chain;
}
export function bindCharacterSave(): void {
  if(goServer){
    onInventoryChange(()=>{
      if(!ready)return;
      window.clearTimeout(saveTimer);
      saveTimer=window.setTimeout(()=>void goChange('layout'),60);
    });
    onQuestChange(()=>{
      if(!ready)return;
      const q=getQuest(),old=previousQuest;previousQuest=q;
      const value=q.slime!==old.slime?(q.slime==='done'?'boots':'slime'):q.husband!==old.husband?(q.husband==='ready'?'alchemy':'husband'):q.smith!==old.smith?(q.smith==='done'?'sword':'smith'):q.metNiece&&!old.metNiece?'met':'';
      if(value)void goChange('quest',value);
    });
    return;
  }
  onInventoryChange(() => queueCharacterSave());
  onProgressChange(() => queueCharacterSave());
  onQuestChange(() => queueCharacterSave());
  onBuffsChange(() => queueCharacterSave());
  window.addEventListener('pagehide', () => {
    void flushCharacterSave(true);
  });
  window.addEventListener('beforeunload', () => {
    void flushCharacterSave(true);
  });
}

export function queueCharacterSave(): void {
  if(goServer)return;
  if (!ready) return;
  pending = true;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    void flushCharacterSave(false);
  }, 200);
}

export async function flushCharacterSave(keepalive: boolean): Promise<void> {
  if(goServer){if(ready)await goChange('layout');return}
  if (!ready) return;
  if (saving) {
    pending = true;
    return;
  }
  pending = false;
  saving = true;
  try {
    await fetch('/api/character', {
      method: 'PUT',
      credentials: 'same-origin',
      keepalive,
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        inventory: inventorySaveSnapshot ?? exportInventory(),
        progress: getProgress(),
        location: readLocation?.() ?? null,
        tutorialDone,
        quest: getQuest(),
        buffs: getBuffs(),
      }),
    });
  } catch {
    pending = true;
  } finally {
    saving = false;
    if (pending) queueCharacterSave();
  }
}
