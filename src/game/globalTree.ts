import catalog from '../../backend/internal/progression/tree.json';
import { changeNode } from './character';
import { getProgress, onProgressChange } from './progress';
import { hideItemTooltip, showItemTooltip } from './itemTooltip';
import './globalTree.css';

const nodes=catalog.nodes;
type Node=typeof nodes[number];
const byID=(id:string)=>nodes.find(n=>n.id===id)!;
const color=(i:number)=>i===0?'gold':i<=10?'ruby':i<=15?'violet':i<=20?'blue':'jade';
const ordered=['core','up1','up2','up3','might','training','focus','flame','steel','agility','wind','mind','rune','star','sun','moon','down1','down2','down3','guard','life','smith','forge','survival','scout'];

function blocked(n:Node,p:ReturnType<typeof getProgress>){
  const need=n.requirements;
  const rival=nodes.find(k=>p.unlocked.includes(k.id)&&k.exclusion_groups?.some(g=>n.exclusion_groups?.includes(g)));
  if(rival)return 'Исключает навык «'+rival.name+'».';
  if(p.level<(need.min_character_level??0))return 'Нужен уровень '+need.min_character_level+'.';
  if(need.required_achievements?.some(a=>!p.achievements?.includes(a)))return 'Выполните задание кузнеца.';
  const missing=need.required_nodes?.filter(k=>!p.unlocked.includes(k));
  if(missing?.length)return 'Сначала изучите '+missing.map(id=>'«'+byID(id).name+'»').join(', ')+'.';
  if(n.cost.resource==='profession')return (p.profession??0)<n.cost.amount?'Нужно очко профессии.':'';
  if(p.skillPoints<n.cost.amount)return n.cost.amount===1?'Нужно очко навыка.':'Нужно 2 очка навыка.';
  return '';
}

export function bindGlobalTree(panel:HTMLElement,close:()=>void){
  panel.classList.add('constellation');
  const links=nodes.flatMap(n=>n.connections.filter(k=>k>n.id).map(k=>{
    const a=n.position,b=byID(k).position;
    return '<line data-path="'+n.id+' '+k+'" x1="'+a.x+'" y1="'+a.y+'" x2="'+b.x+'" y2="'+b.y+'"/>';
  }));
  panel.innerHTML=`
    <header><div><small>РАЗВИТИЕ ПЕРСОНАЖА</small><h2>Древо навыков</h2></div>
      <div id="skill-points"></div><button class="tree-close" aria-label="Закрыть">×</button>
    </header>
    <div class="tree-space"><div class="atlas" id="skill-board">
      <svg viewBox="0 0 720 544" aria-hidden="true">
        <g fill="none" stroke="#907244" opacity=".28">
          <circle cx="360" cy="300" r="211"/><circle cx="360" cy="300" r="205" stroke-dasharray="1 7" stroke-width="5"/>
          <circle cx="360" cy="300" r="133"/><circle cx="360" cy="300" r="59"/>
          <path d="M360 37L611 300L360 520L109 300Z M360 157L510 300L360 443L210 300Z"/>
        </g>
        ${links.join('')}
      </svg>
      ${nodes.map(n=>`<button class="talent ${color(ordered.indexOf(n.id))} ${n.type}" data-skill="${n.id}" aria-label="${n.name}" style="left:${n.position.x/7.2}%;top:${n.position.y/5.44}%;--glyph:url('/assets/skills/${n.id}.svg')"><i></i></button>`).join('')}
      <b class="violet">Разум</b><b class="blue">Защита</b><b class="ruby">Бой</b><b class="jade">Ремесло</b>
    </div></div>
    <footer><span role="status" id="skill-status"></span><button class="respec">Сброс узлов</button></footer>`;
  const status=panel.querySelector<HTMLElement>('#skill-status')!;
  const points=panel.querySelector<HTMLElement>('#skill-points')!;
  const reset=panel.querySelector<HTMLButtonElement>('.respec')!;
  const buttons=Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-skill]'));
  let busy=false,refunding=false,confirm='';
  function render(){
    const p=getProgress(),known=p.unlocked;
    points.textContent='Очки: '+p.skillPoints+'   ·   Профессия: '+p.profession+'   ·   '+known.length+' / '+nodes.length;
    for(const btn of buttons){
      const n=byID(btn.dataset.skill!);
      btn.classList.toggle('unlocked',known.includes(n.id));
      btn.classList.toggle('available',!known.includes(n.id)&&!blocked(n,p));
    }
    panel.querySelectorAll('[data-path]').forEach(el=>el.classList.toggle('lit',el.getAttribute('data-path')!.split(' ').every(id=>known.includes(id))));
    reset.textContent=refunding?'Отмена':'Сброс узлов';
    panel.classList.toggle('refunding',refunding);
  }
  function hint(){
    confirm='';hideItemTooltip();render();
    status.textContent=refunding?'Выберите изученный узел для возврата очков.':'Наведите на узел, чтобы узнать бонус. Нажмите, чтобы изучить.';
  }
  panel.querySelector('.tree-close')!.addEventListener('click',close);
  reset.onclick=()=>{if(!busy){refunding=!refunding;hint()}};
  for(const btn of buttons){
    const n=byID(btn.dataset.skill!);
    btn.onpointermove=e=>{
      const p=getProgress(),learned=p.unlocked.includes(n.id);
      const cost=n.cost.resource==='profession'?'Очки профессии':'Очки навыков';
      showItemTooltip({name:n.name,unique:learned,lines:[n.description,learned?'Изучено':cost+' · '+n.cost.amount,learned?'':blocked(n,p)].filter(Boolean)},e.clientX,e.clientY);
    };
    btn.onpointerleave=hideItemTooltip;
    btn.onclick=async()=>{
      if(busy)return;
      hideItemTooltip();
      const p=getProgress(),known=p.unlocked.includes(n.id);
      if(refunding){
        if(!known||n.id==='core'){status.textContent='Выберите изученный узел, кроме основы.';confirm='';return}
        if(confirm!==n.id){
          const lost=new Set([n.id]);
          for(let i=0;i<nodes.length;i++)for(const k of nodes)if(p.unlocked.includes(k.id)&&k.requirements.required_nodes?.some(id=>lost.has(id)))lost.add(k.id);
          confirm=n.id;
          status.textContent='Сбросить «'+n.name+'» и зависимые узлы ('+lost.size+' всего)? Нажмите ещё раз.';
          return;
        }
      }else{
        const reason=known?n.description:blocked(n,p);
        if(reason){status.textContent=reason;return}
      }
      busy=true;
      const op=refunding?'reset':'learn';
      status.textContent='Сохранение…';
      const ok=await changeNode(op,n.id,catalog.version);
      busy=false;refunding=false;confirm='';render();
      status.textContent=ok?(op==='learn'?'Изучено · '+n.name+' — '+n.description:'Очки возвращены.'): 'Не удалось изменить навык. Проверьте состояние персонажа.';
    };
  }
  onProgressChange(render);
  return (open:boolean)=>{panel.inert=!open;refunding=false;hint()};
}
