// Compare the original client placement code in isolation with Go.
import {readFile} from 'node:fs/promises'
import {stripTypeScriptTypes} from 'node:module'
import {createHash} from 'node:crypto'
const read=name=>readFile(new URL('../../src/game/'+name+'.ts',import.meta.url),'utf8')
const map=JSON.parse(await readFile(new URL('../../public/maps/dense-forest.json',import.meta.url),'utf8'))
const forest=(await read('forest')).replace(/^import .*$/gm,'')
const zones=(await read('zones')).replace(/^import .*$/gm,'')
const village=(await read('village')).match(/export const VILLAGE_SAFE = [^;]+;/)[0]
const src=stripTypeScriptTypes('const TILE=16; const tileCenter=n=>n*16+8;'+village+zones+forest)
const {ForestWorld}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))
for(const name of ['paintGround','drawSafeRoads','placeDecor'])ForestWorld.prototype[name]=()=>{}
const f=new ForestWorld(null,map)
const list=[...f.trees,...f.veins].map(n=>[n.kind??'vein',n.tileX,n.tileY].join(':')).sort()
console.log(list.length,createHash('sha256').update(list.join('\n')).digest('hex'))
