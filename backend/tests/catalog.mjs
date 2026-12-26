// Compare the server balance table against the original client without building Vite.
import {stripTypeScriptTypes} from 'node:module'
import {readFile,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const load=async name=>stripTypeScriptTypes(await readFile(new URL('../../src/game/'+name+'.ts',import.meta.url),'utf8'))
const uri=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64')
const newer=uri(await load('newWeapons'))
const {WEAPONS,weaponMobDamage}=await import(uri((await load('weapons')).replace("'./newWeapons'",JSON.stringify(newer))))
const table=Object.values(WEAPONS).map(w=>({id:w.id,damage:weaponMobDamage(w.id),cooldown:w.cooldownMs,reach:w.meleeRange,arc:['shout','circle'].includes(w.style)?2*Math.PI:w.slashArc,resource:w.resourceDamage,speed:w.projSpeed??(w.id==='firestaff'?170:w.id==='bow'?220:0),life:w.projLife??(w.id==='firestaff'?1400:w.id==='bow'?900:0),cast:w.castMs??(w.id==='firestaff'?1000:0)}))
assert.equal(table.length,27)
const file=new URL('../internal/combat/weapons.json',import.meta.url)
if(process.argv.includes('--generate'))await writeFile(file,'[\n'+table.map(w=>'  '+JSON.stringify(w)).join(',\n')+'\n]\n')
assert.deepEqual(JSON.parse(await readFile(file,'utf8')),table)
const {NEW_WEAPONS}=await import(newer)
const recipes=Object.fromEntries(Object.entries(NEW_WEAPONS).map(([id,{craft,damageMin,damageMax,suffixes}])=>[id,{craft,damageMin,damageMax,suffixes}]))
const book=new URL('../internal/persistence/recipes.json',import.meta.url)
if(process.argv.includes('--generate'))await writeFile(book,JSON.stringify(recipes,null,2)+'\n')
assert.deepEqual(JSON.parse(await readFile(book,'utf8')),recipes)
console.log('OK 27 server weapon definitions and recipes')
