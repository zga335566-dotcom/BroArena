import {createServer} from 'vite';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import https from 'node:https';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const live=process.argv[2];
const server=live?null:await createServer({configFile:false,server:{host:'127.0.0.1',port:43162,strictPort:true},plugins:[{
  name:'test-game',enforce:'pre', transform(code,id){
    if(id.endsWith('/src/main.ts')) return code.replace('const game = new Phaser.Game','const game = window.qaGame = new Phaser.Game');
  }
}]});
await server?.listen();
const browser=await chromium.launch({channel:'chrome'});
try {
 const p=await browser.newPage({viewport:{width:1440,height:900}});
 p.setDefaultTimeout(12000);
 const errors=[];
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 p.on('response',r=>{if(r.status()>=400 && r.status()!==401)errors.push(r.url())});
 if(live){
   if(process.env.QA_BIND){
     const agent=new https.Agent({keepAlive:true,maxSockets:10,localAddress:process.env.QA_BIND});
     await p.route(new URL(live).origin+'/**',async route=>{
       const req=route.request();
       if(req.method()!=='GET')return route.abort();
       try{
         const res=await new Promise((resolve,reject)=>https.get(req.url(),{agent,timeout:15000},resolve)
           .on('timeout',function(){this.destroy()}).on('error',reject));
         const data=[];
         for await(const chunk of res)data.push(chunk);
         await route.fulfill({status:res.statusCode,contentType:res.headers['content-type'],body:Buffer.concat(data)});
       }catch(e){console.error(req.url(),e.message);await route.abort()}
     });
   }
   await p.goto(live);
   await p.locator('#auth-login').waitFor();
   console.log('Live login visible');
 }
 await p.route('**/api/**',r=>r.fulfill({json:r.request().url().endsWith('/auth/me')?{login:'localqa',nick:'Smith'}:{}}));
 await p.goto(live||'http://127.0.0.1:43162/');
 await p.waitForSelector('#game canvas');
 await p.waitForSelector('#loading.hidden',{state:'attached'});
 assert.equal(await p.locator('[data-anvil-recipe]').count(),23);
 assert.equal(await p.locator('[data-gear]').count(),30);
 if(!live){
 await p.waitForFunction(()=>window.qaGame.scene.getScene('hall')?.player?.sprite?.active);
 const ids=await p.evaluate(async()=>{
   const i=await import('/src/game/inventory.ts'), a=await import('/src/game/anvilUi.ts');
   const w=await import('/src/game/newWeapons.ts');
   const h=window.qaGame.scene.getScene('hall');
   window.qa={i,a,w,h}; h.scene.pause(); a.toggleAnvil(true);
   return w.NEW_WEAPON_IDS;
 });
 assert.equal(new Set(ids).size,20);
 for(const id of ids){
   await p.locator('[data-anvil-recipe="'+id+'"]').click();
   await p.evaluate(id=>{
     const {i,w,a,h}=window.qa,s=w.NEW_WEAPONS[id],n=s.craft;
     i.applyTestLoadout({weapons:[]});
     for(const key of [s.texture,s.projTexture].filter(Boolean))if(!h.textures.exists(key))throw Error(key);
     for(const k of ['wood','ore'])if(n[k])i.tryStoreStackCount(k,n[k]);
     for(let x=0;x<n.ear;x++)i.tryStoreEar();
     for(let x=0;x<n.clump;x++)i.tryStoreClump();
     for(let x=0;x<n.trophyCount;x++)i.tryStoreTrophy(n.trophy);
     for(const {item} of [...i.getGridItems()])if(!a.tryPlaceAnvil(item.uid))throw Error(id+' '+item.kind);
   },id);
   await p.locator('#anvil-craft').click();
   await p.evaluate(id=>{
     const {i,w,h}=window.qa,s=w.NEW_WEAPONS[id];
     i.restoreInventory(JSON.parse(JSON.stringify(i.exportInventory())));
     const items=i.listAllItems(),item=items.find(x=>x.weapon===id);
     if(!item?.crafted||!s.suffixes.includes(item.suffix)||items.filter(x=>x.weapon!=='sword').length!==1)throw Error(id+JSON.stringify(items));
     i.applyTestLoadout({weapons:[id]}); h.player.equip(id);
     const t=h.time.now,x=h.player.sprite.x+20,y=h.player.sprite.y;
     if(s.style==='cast'||s.style==='puddle'){
       h.tryStaffAttack(t,x,y);
       if(s.style==='cast'){
         h.updateStaffCast(t+s.castMs+1);
         if(h.playerShots.at(-1)?.getData('weapon')!==id)throw Error(id+' cast');
       }else if(!h.mudStaffMarks.length)throw Error(id);
     }else{
       const r=h.player.attack(h,x,y);
       if(!r.fired||!!r.arrow!==(s.style==='ranged'))throw Error(id);
       if(h.player.canAttack(t))throw Error(id+' ranged cooldown');
       if(id==='crossbow'){
         const shot=r.arrow, effects=[];
         const target={alive:true,sprite:{x:shot.x,y:shot.y},applySuffix:(k,v)=>effects.push([k,v])};
         const scene=Object.create(h);
         scene.goblins=[target]; scene.forestEnemies=[]; scene.playerShots=[shot];
         scene.hurtGoblin=()=>{}; scene.showHitMark=()=>{};
         scene.arenaBlocked=scene.locationHitsWall=()=>false;
         i.applyTestLoadout({weapons:['sword']});
         scene.applyPlayerShotHits(t);
         target.sprite.x++;
         scene.applyPlayerShotHits(t+10);
         if(!shot.active||effects.length!==1||effects[0][0]!==item.suffix)throw Error('pierce or suffix');
         scene.goblins.push({...target});
         scene.applyPlayerShotHits(t+20);
         if(shot.active||effects.length!==2)throw Error('second target');
       }
       r.arrow?.destroy();
     }
     if(id!=='crossbow' && h.player.canAttack(t))throw Error(id+' cooldown');
   },id);
   console.log('OK',id);
 }
 console.log(await p.evaluate(async()=>{
   const {RaidView}=await import('/src/game/raid.ts');
   const {WorldClock}=await import('/src/game/worldClock.ts');
   const view=new RaidView(window.qa.h);
   const clock=new WorldClock();
   let frame=0,due=0,prev=0;
   const steps=[];
   for(let i=0;i<180;i++){
     const ms=i*1000/60;
     while(due<=ms){
       const t=frame*1000/30;
       const x=44+t*.042;
       clock.observe(100000+t,due+10);
       view.update({phase:1,hp:500,zones:[],attack:'',mobs:[{id:1,x,y:80,hp:10}],shots:[{id:2,x,y:90,angle:0,weapon:'bow'}]},100000+t);
       frame++;
       due=Math.max(due+1,frame*1000/30+[25,70,45,30][frame%4]);
     }
     view.render(clock.raidTime(ms+10));
     const x=view.mobs.get(1).x;
     if(x!==view.shots.get(2).x)throw Error('motion clocks diverged');
     if(i>=30)steps.push(x-prev);
     prev=x;
   }
   const min=Math.min(...steps),max=Math.max(...steps);
   if(min<.58||max>.82)throw Error('motion discontinuity '+min+' to '+max);
   return {sampledFrames:steps.length,min,max};
 }));
 }
 assert.deepEqual(errors,[]);
 console.log('OK game loaded, 23 recipes, 30 gear options');
} finally {await browser.close();await server?.close()}




