import Phaser from 'phaser';
import { resolveArcadeBodyAgainstTiles } from './arcadeBody';
import { forestFloorKey, isWall, tileHash, type LocationMap } from './mapFormat';
import { TILE, tileCenter } from './props';
import { inVillageTile, mineStrength } from './zones';

export type TreeKind = 'oak' | 'pine' | 'round';

export const TREE_HP = 27;
export const WOOD_DROP = 15;
export const IRON_HP = 54;
export const IRON_DROP = 2;

export interface ForestTree {
  kind: TreeKind;
  tileX: number;
  tileY: number;
  x: number;
  y: number;
  hp: number;
  alive: boolean;
  sprite: Phaser.GameObjects.Image | null;
  respawnAt: number;
}

export interface IronVein {
  id: string;
  tileX: number;
  tileY: number;
  x: number;
  y: number;
  hp: number;
  alive: boolean;
  sprite: Phaser.GameObjects.Image | null;
  respawnAt: number;
}

interface ForestClearing {
  x: number;
  y: number;
  r: number;
}

interface ForestDecor {
  x: number;
  y: number;
  key: string;
  sprite: Phaser.GameObjects.Image | null;
}

const CHUNK = 32;
const RESPAWN_MS = 60_000;
const ROAD_CLEAR = 2;

function hash2(x: number, y: number): number {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return Math.abs(n | 0);
}

function nearRoad(map: LocationMap, x: number, y: number, radius: number): boolean {
  for (let yy = y - radius; yy <= y + radius; yy += 1) {
    for (let xx = x - radius; xx <= x + radius; xx += 1) {
      if (map.tiles[yy]?.[xx] === '=') return true;
    }
  }
  return false;
}

export class ForestWorld {
  private byID = new Map<string,ForestTree|IronVein>();
  private removed = new Set<string>();
  readonly trees: ForestTree[] = [];
  readonly veins: IronVein[] = [];
  readonly trunks = new Set<string>();
  private readonly chunks: Phaser.GameObjects.RenderTexture[] = [];
  private readonly clearings: ForestClearing[] = [];
  private readonly decor: ForestDecor[] = [];
  private readonly scene: Phaser.Scene;
  private readonly map: LocationMap;

  constructor(scene: Phaser.Scene, map: LocationMap, serverOre=false) {
    this.scene = scene;
    this.map = map;
    this.buildClearings();
    this.paintGround();
    this.drawSafeRoads();
    this.plantTrees();
    if(!serverOre)this.placeVeins();
    for(const tree of this.trees)this.byID.set('tree-'+tree.tileX+'-'+tree.tileY,tree);
    for(const vein of this.veins)this.byID.set(vein.id,vein);
    this.placeDecor();
  }

  // Go sends all veins within interest range, including relocated deposits.
  syncOre(objects:readonly {id:string;kind:string;x:number;y:number;hp?:number}[]):void{
    const live=new Map(objects.filter(o=>o.kind==='vein'&&o.hp).map(o=>[o.id,o]));
    for(let i=this.veins.length-1;i>=0;i--){
      const v=this.veins[i],o=live.get(v.id);
      if(o&&o.x===v.x&&o.y===v.y){v.hp=o.hp!;live.delete(v.id);continue}
      v.sprite?.destroy();
      for(let a=0;a<2;a++)for(let b=0;b<2;b++)this.trunks.delete((v.tileX+a)+','+(v.tileY+b));
      this.veins.splice(i,1);
    }
    for(const o of live.values()){
      const tileX=o.x/TILE-1,tileY=o.y/TILE-2;
      this.veins.push({id:o.id,x:o.x,y:o.y,tileX,tileY,hp:o.hp!,alive:true,sprite:null,respawnAt:0});
      for(let a=0;a<2;a++)for(let b=0;b<2;b++)this.trunks.add((tileX+a)+','+(tileY+b));
    }
  }

  receive(node:{id:string;kind:string;x:number;y:number;hp?:number;gen?:number}):void{
    const removed=node.kind==='removed';
    const id=removed?node.id.slice(5):node.id;
    const r=this.byID.get(id);
    if(!r||removed&&this.removed.has(id))return;
    if(removed){
      this.removed.add(id);
      if(r.x!==node.x||r.y!==node.y)return;
    }
    const alive=!removed&&!!node.hp;
    if(r.x===node.x&&r.y===node.y&&r.alive===alive){r.hp=node.hp??0;return}
    const cells=(add:boolean)=>{
      const wide=!('kind' in r)||r.kind==='round';
      for(let y=0;y<=('kind' in r?0:1);y++)for(let x=0;x<=(wide?1:0);x++){
        const k=(r.tileX+x)+','+(r.tileY+y);
        if(add)this.trunks.add(k);else this.trunks.delete(k);
      }
    };
    if(r.alive)cells(false);
    r.sprite?.destroy();r.sprite=null;
    r.x=node.x;r.y=node.y;r.hp=node.hp??0;r.alive=alive;
    if(!alive)return;
    if('kind' in r)r.kind=node.kind as TreeKind;
    r.tileX=(r.x-('kind' in r&&r.kind!=='round'?8:16))/16;
    r.tileY=r.y/16-('kind' in r?1:2);
    cells(true);
  }

  updateVisible(camera: Phaser.Cameras.Scene2D.Camera): void {
    const view = camera.worldView;
    const pad = 80;
    for (const tree of this.trees) {
      const visible = tree.x > view.x - pad
        && tree.x < view.right + pad
        && tree.y > view.y - pad
        && tree.y < view.bottom + pad + 48;
      if (!tree.alive) {
        tree.sprite?.destroy();
        tree.sprite = null;
        continue;
      }
      if (visible && !tree.sprite) {
        const key = tree.kind === 'oak' ? 'tree_oak' : tree.kind === 'pine' ? 'tree_pine' : 'tree_round';
        const sprite = this.scene.add.image(tree.x, tree.y, key);
        sprite.setOrigin(0.5, 1);
        sprite.setDepth(tree.y);
        tree.sprite = sprite;
      } else if (!visible && tree.sprite) {
        tree.sprite.destroy();
        tree.sprite = null;
      }
    }
    for (const vein of this.veins) {
      const visible = vein.x > view.x - pad
        && vein.x < view.right + pad
        && vein.y > view.y - pad
        && vein.y < view.bottom + pad + 24;
      if (!vein.alive) {
        vein.sprite?.destroy();
        vein.sprite = null;
        continue;
      }
      if (visible && !vein.sprite) {
        const sprite = this.scene.add.image(vein.x, vein.y, 'iron_vein');
        sprite.setOrigin(0.5, 1);
        sprite.setDepth(vein.y);
        sprite.setScale(1.35);
        vein.sprite = sprite;
      } else if (!visible && vein.sprite) {
        vein.sprite.destroy();
        vein.sprite = null;
      }
    }
    for (const item of this.decor) {
      const visible = item.x > view.x - pad
        && item.x < view.right + pad
        && item.y > view.y - pad
        && item.y < view.bottom + pad;
      if (visible && !item.sprite) {
        const sprite = this.scene.add.image(item.x, item.y, item.key);
        sprite.setDepth(item.y);
        item.sprite = sprite;
      } else if (!visible && item.sprite) {
        item.sprite.destroy();
        item.sprite = null;
      }
    }
  }

  blocks(x: number, y: number): boolean {
    const tileX = Math.floor(x / TILE);
    const tileY = Math.floor(y / TILE);
    if (isWall(this.map, tileX, tileY)) return true;
    return this.trunks.has(`${tileX},${tileY}`);
  }

  isRoad(x: number, y: number): boolean {
    const tileX = Math.floor(x / TILE);
    const tileY = Math.floor(y / TILE);
    return this.map.tiles[tileY]?.[tileX] === '=';
  }

  touchesRoad(x: number, y: number, pad = 10): boolean {
    if (this.isRoad(x, y)) return true;
    const minTileX = Math.floor((x - pad) / TILE);
    const maxTileX = Math.floor((x + pad) / TILE);
    const minTileY = Math.floor((y - pad) / TILE);
    const maxTileY = Math.floor((y + pad) / TILE);
    for (let tileY = minTileY; tileY <= maxTileY; tileY += 1) {
      for (let tileX = minTileX; tileX <= maxTileX; tileX += 1) {
        if (this.map.tiles[tileY]?.[tileX] !== '=') continue;
        const nearestX = Math.max(tileX * TILE, Math.min(x, tileX * TILE + TILE));
        const nearestY = Math.max(tileY * TILE, Math.min(y, tileY * TILE + TILE));
        if (Math.hypot(x - nearestX, y - nearestY) <= pad) return true;
      }
    }
    return false;
  }

  drawSafeRoads(): void {
    const overlay = this.scene.add.graphics().setDepth(3);
    const glow = this.scene.add.graphics().setDepth(3);
    overlay.lineStyle(3, 0x3dff6a, 0.95);
    glow.lineStyle(8, 0x3dff6a, 0.22);
    for (let y = 0; y < this.map.height; y += 1) {
      for (let x = 0; x < this.map.width; x += 1) {
        if (this.map.tiles[y]?.[x] !== '=') continue;
        const left = x * TILE;
        const top = y * TILE;
        const right = left + TILE;
        const bottom = top + TILE;
        if (this.map.tiles[y]?.[x - 1] !== '=') {
          overlay.lineBetween(left, top, left, bottom);
          glow.lineBetween(left, top, left, bottom);
        }
        if (this.map.tiles[y]?.[x + 1] !== '=') {
          overlay.lineBetween(right, top, right, bottom);
          glow.lineBetween(right, top, right, bottom);
        }
        if (this.map.tiles[y - 1]?.[x] !== '=') {
          overlay.lineBetween(left, top, right, top);
          glow.lineBetween(left, top, right, top);
        }
        if (this.map.tiles[y + 1]?.[x] !== '=') {
          overlay.lineBetween(left, bottom, right, bottom);
          glow.lineBetween(left, bottom, right, bottom);
        }
      }
    }
  }

  hitsWall(x: number, y: number): boolean {
    return isWall(this.map, Math.floor(x / TILE), Math.floor(y / TILE));
  }

  resolve(sprite: Phaser.Physics.Arcade.Sprite): void {
    resolveArcadeBodyAgainstTiles(sprite, (x, y) => this.blocks(x, y));
  }

  destroy(): void {
    for (const tree of this.trees) tree.sprite?.destroy();
    for (const vein of this.veins) vein.sprite?.destroy();
    for (const item of this.decor) item.sprite?.destroy();
    for (const chunk of this.chunks) chunk.destroy();
  }

  findTreeNear(x: number, y: number, range: number): ForestTree | null {
    let best: ForestTree | null = null;
    let bestDist = range;
    for (const tree of this.trees) {
      if (!tree.alive) continue;
      const dist = Math.hypot(tree.x - x, tree.y - 8 - y);
      if (dist <= bestDist) {
        best = tree;
        bestDist = dist;
      }
    }
    return best;
  }

  findVeinNear(x: number, y: number, range: number): IronVein | null {
    let best: IronVein | null = null;
    let bestDist = range;
    for (const vein of this.veins) {
      if (!vein.alive) continue;
      const dist = Math.hypot(vein.x - x, vein.y - 8 - y);
      if (dist <= bestDist) {
        best = vein;
        bestDist = dist;
      }
    }
    return best;
  }

  hitTree(tree: ForestTree, damage: number): boolean {
    if (!tree.alive || damage <= 0) return false;
    tree.hp = Math.max(0, tree.hp - damage);
    tree.sprite?.setTint(0xffe0b0);
    this.scene.time.delayedCall(90, () => tree.sprite?.clearTint());
    if (tree.hp > 0) return false;
    tree.alive = false;
    tree.sprite?.destroy();
    tree.sprite = null;
    this.trunks.delete(`${tree.tileX},${tree.tileY}`);
    if (tree.kind === 'round') this.trunks.delete(`${tree.tileX + 1},${tree.tileY}`);
    tree.respawnAt = this.scene.time.now + RESPAWN_MS;
    return true;
  }

  hitVein(vein: IronVein, damage: number): boolean {
    if (!vein.alive || damage <= 0) return false;
    vein.hp = Math.max(0, vein.hp - damage);
    vein.sprite?.setTint(0xffe0b0);
    this.scene.time.delayedCall(90, () => vein.sprite?.clearTint());
    if (vein.hp > 0) return false;
    vein.alive = false;
    vein.sprite?.destroy();
    vein.sprite = null;
    this.trunks.delete(`${vein.tileX},${vein.tileY}`);
    this.trunks.delete(`${vein.tileX + 1},${vein.tileY}`);
    this.trunks.delete(`${vein.tileX},${vein.tileY + 1}`);
    this.trunks.delete(`${vein.tileX + 1},${vein.tileY + 1}`);
    vein.respawnAt = this.scene.time.now + RESPAWN_MS;
    return true;
  }

  updateRespawns(now: number): void {
    for (const tree of this.trees) {
      if (tree.alive || tree.respawnAt <= 0 || now < tree.respawnAt) continue;
      if (!this.relocateTree(tree)) {
        tree.respawnAt = now + 1000;
        continue;
      }
      tree.respawnAt = 0;
    }
    for (const vein of this.veins) {
      if (vein.alive || vein.respawnAt <= 0 || now < vein.respawnAt) continue;
      if (!this.relocateVein(vein)) {
        vein.respawnAt = now + 1000;
        continue;
      }
      vein.respawnAt = 0;
    }
  }

  private buildClearings(): void {
    for (let y = 22; y < this.map.height - 22; y += 34) {
      for (let x = 22; x < this.map.width - 22; x += 34) {
        const n = hash2(x, y);
        if (n % 3 !== 0) continue;
        const cx = x + (n % 9) - 4;
        const cy = y + (Math.floor(n / 9) % 9) - 4;
        const tile = this.map.tiles[cy]?.[cx];
        if (!tile || tile === '#' || tile === '=' || tile === 'v') continue;
        this.clearings.push({ x: cx, y: cy, r: 5 + (n % 4) });
      }
    }
  }

  private inClearing(x: number, y: number): boolean {
    return this.clearings.some((clearing) => {
      const dx = x - clearing.x;
      const dy = y - clearing.y;
      return dx * dx + dy * dy <= clearing.r * clearing.r;
    });
  }

  private paintGround(): void {
    for (let cy = 0; cy < this.map.height; cy += CHUNK) {
      for (let cx = 0; cx < this.map.width; cx += CHUNK) {
        const cw = Math.min(CHUNK, this.map.width - cx);
        const ch = Math.min(CHUNK, this.map.height - cy);
        const rt = this.scene.add.renderTexture(cx * TILE, cy * TILE, cw * TILE, ch * TILE);
        rt.setOrigin(0, 0);
        rt.setDepth(0);
        for (let y = 0; y < ch; y += 1) {
          for (let x = 0; x < cw; x += 1) {
            const tx = cx + x;
            const ty = cy + y;
            let key = isWall(this.map, tx, ty) ? 'forest_wall' : forestFloorKey(this.map, tx, ty);
            if (!isWall(this.map, tx, ty) && this.map.tiles[ty]?.[tx] === ',' && this.inClearing(tx, ty)) {
              key = `forest_meadow_${(tileHash(tx, ty) % 8) + 1}`;
            }
            const mine = mineStrength(tx, ty);
            if (mine > 0 && isWall(this.map, tx, ty) && mine >= 0.35) key = 'mine_wall';
            if (mine > 0 && !isWall(this.map, tx, ty) && this.map.tiles[ty]?.[tx] !== '=') {
              const n = tileHash(tx + 7, ty + 13);
              if ((n % 1000) / 1000 < mine) {
                key = mine >= 0.55 ? `mine_floor_${(n % 6) + 1}` : `mine_dirt_${(n % 4) + 1}`;
              }
            }
            rt.stamp(key, undefined, x * TILE, y * TILE, { originX: 0, originY: 0 });
          }
        }
        rt.render();
        this.chunks.push(rt);
      }
    }
  }

  private nearKeepClear(x: number, y: number): boolean {
    for (const object of this.map.objects) {
      if (object.type !== 'spawn' && object.type !== 'player' && object.type !== 'door' && object.type !== 'house' && object.type !== 'crate') continue;
      const radius = object.type === 'house' || object.type === 'spawn' ? 2 : 1;
      if (Math.abs(object.x - x) <= radius && Math.abs(object.y - y) <= radius) return true;
    }
    return false;
  }

  private canPlant(x: number, y: number): boolean {
    const tile = this.map.tiles[y]?.[x];
    if (tile !== ',') return false;
    if (nearRoad(this.map, x, y, 1)) return false;
    if (this.nearKeepClear(x, y)) return false;
    if (this.inClearing(x, y)) return false;
    if (this.trunks.has(`${x},${y}`)) return false;
    if (mineStrength(x, y) >= 0.45) return false;
    return true;
  }

  private canRespawnTree(x: number, y: number): boolean {
    const tile = this.map.tiles[y]?.[x];
    if (tile !== ',') return false;
    if (inVillageTile(x, y)) return false;
    if (nearRoad(this.map, x, y, ROAD_CLEAR)) return false;
    if (this.nearKeepClear(x, y)) return false;
    if (this.trunks.has(`${x},${y}`)) return false;
    return true;
  }

  private relocateTree(tree: ForestTree): boolean {
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const x = 4 + Math.floor(Math.random() * (this.map.width - 8));
      const y = 4 + Math.floor(Math.random() * (this.map.height - 8));
      if (!this.canRespawnTree(x, y)) continue;
      let kind = tree.kind;
      if (kind === 'round' && (!this.canRespawnTree(x + 1, y) || nearRoad(this.map, x + 1, y, ROAD_CLEAR))) {
        kind = Math.random() < 0.5 ? 'oak' : 'pine';
      }
      tree.kind = kind;
      tree.tileX = x;
      tree.tileY = y;
      tree.x = kind === 'round' ? tileCenter(x) + TILE / 2 : tileCenter(x);
      tree.y = (y + 1) * TILE;
      tree.hp = TREE_HP;
      tree.alive = true;
      tree.sprite = null;
      this.trunks.add(`${x},${y}`);
      if (kind === 'round') this.trunks.add(`${x + 1},${y}`);
      return true;
    }
    return false;
  }

  private relocateVein(vein: IronVein): boolean {
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const x = 6 + Math.floor(Math.random() * (this.map.width - 12));
      const y = 6 + Math.floor(Math.random() * (this.map.height - 12));
      if (!this.canRespawnVein(x, y)) continue;
      vein.tileX = x;
      vein.tileY = y;
      vein.x = tileCenter(x) + TILE / 2;
      vein.y = (y + 2) * TILE;
      vein.hp = IRON_HP;
      vein.alive = true;
      vein.sprite = null;
      this.trunks.add(`${x},${y}`);
      this.trunks.add(`${x + 1},${y}`);
      this.trunks.add(`${x},${y + 1}`);
      this.trunks.add(`${x + 1},${y + 1}`);
      return true;
    }
    return false;
  }

  private canRespawnVein(x: number, y: number): boolean {
    for (let yy = y; yy <= y + 1; yy += 1) {
      for (let xx = x; xx <= x + 1; xx += 1) {
        if (!this.canRespawnTree(xx, yy)) return false;
      }
    }
    return true;
  }

  private plantAt(x: number, y: number, kind: TreeKind): boolean {
    if (!this.canPlant(x, y)) return false;
    let chosen = kind;
    if (chosen === 'round') {
      if (!this.canPlant(x + 1, y) || nearRoad(this.map, x + 1, y, 1)) chosen = hash2(x, y) % 2 === 0 ? 'oak' : 'pine';
    }
    const tree: ForestTree = {
      kind: chosen,
      tileX: x,
      tileY: y,
      x: chosen === 'round' ? tileCenter(x) + TILE / 2 : tileCenter(x),
      y: (y + 1) * TILE,
      hp: TREE_HP,
      alive: true,
      sprite: null,
      respawnAt: 0,
    };
    this.trees.push(tree);
    this.trunks.add(`${x},${y}`);
    if (chosen === 'round') this.trunks.add(`${x + 1},${y}`);
    return true;
  }

  private nearTrunk(x: number, y: number, radius: number): boolean {
    for (let yy = y - radius; yy <= y + radius; yy += 1) {
      for (let xx = x - radius; xx <= x + radius; xx += 1) {
        if (this.trunks.has(`${xx},${yy}`)) return true;
      }
    }
    return false;
  }

  private growGrove(sx: number, sy: number, count: number): void {
    const queue: { x: number; y: number }[] = [{ x: sx, y: sy }];
    const seen = new Set<string>([`${sx},${sy}`]);
    let planted = 0;
    while (queue.length > 0 && planted < count) {
      const current = queue.shift();
      if (!current) break;
      const kind: TreeKind = hash2(current.x, current.y) % 3 === 0 ? 'oak' : hash2(current.x, current.y) % 3 === 1 ? 'pine' : 'round';
      if (this.plantAt(current.x, current.y, kind)) planted += 1;
      const dirs = [
        { x: 1, y: 0 },
        { x: -1, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: -1 },
        { x: 1, y: 1 },
        { x: -1, y: 1 },
        { x: 1, y: -1 },
        { x: -1, y: -1 },
      ];
      const start = hash2(current.x, current.y) % dirs.length;
      for (let i = 0; i < dirs.length; i += 1) {
        const dir = dirs[(start + i) % dirs.length];
        const nx = current.x + dir.x;
        const ny = current.y + dir.y;
        const key = `${nx},${ny}`;
        if (seen.has(key)) continue;
        seen.add(key);
        queue.push({ x: nx, y: ny });
      }
    }
  }

  private plantTrees(): void {
    for (let y = 8; y < this.map.height - 8; y += 15) {
      for (let x = 8; x < this.map.width - 8; x += 15) {
        const n = hash2(x + 3, y + 5);
        if (n % 7 === 0) continue;
        const sx = x + (n % 7) - 3;
        const sy = y + (Math.floor(n / 7) % 7) - 3;
        if (!this.canPlant(sx, sy) || this.nearTrunk(sx, sy, 4)) continue;
        this.growGrove(sx, sy, 8 + (n % 6));
      }
    }

    for (let y = 6; y < this.map.height - 6; y += 9) {
      for (let x = 6; x < this.map.width - 6; x += 9) {
        const n = hash2(x + 11, y + 17);
        if (n % 3 !== 0) continue;
        const sx = x + (n % 5) - 2;
        const sy = y + (Math.floor(n / 5) % 5) - 2;
        if (!this.canPlant(sx, sy) || this.nearTrunk(sx, sy, 3)) continue;
        const count = 2 + (n % 2);
        this.plantAt(sx, sy, n % 2 === 0 ? 'oak' : 'pine');
        if (count > 1) this.plantAt(sx + 1, sy, 'pine');
        if (count > 2) this.plantAt(sx, sy + 1, 'oak');
      }
    }

    for (let y = 5; y < this.map.height - 5; y += 6) {
      for (let x = 5; x < this.map.width - 5; x += 6) {
        const n = hash2(x + 29, y + 13);
        if (n % 2 !== 0) continue;
        const sx = x + (n % 3) - 1;
        const sy = y + (Math.floor(n / 3) % 3) - 1;
        if (!this.canPlant(sx, sy) || this.nearTrunk(sx, sy, 2)) continue;
        this.plantAt(sx, sy, n % 3 === 0 ? 'round' : n % 3 === 1 ? 'oak' : 'pine');
      }
    }
  }

  private placeVeins(): void {
    for (let y = 10; y < this.map.height - 10; y += 18) {
      for (let x = 10; x < this.map.width - 10; x += 18) {
        const n = hash2(x + 71, y + 43);
        if (n % 5 !== 0) continue;
        const sx = x + (n % 7) - 3;
        const sy = y + (Math.floor(n / 7) % 7) - 3;
        if (!this.canPlaceVein(sx, sy)) continue;
        this.veins.push({
          id: `vein-${sx}-${sy}`,
          tileX: sx,
          tileY: sy,
          x: tileCenter(sx) + TILE / 2,
          y: (sy + 2) * TILE,
          hp: IRON_HP,
          alive: true,
          sprite: null,
          respawnAt: 0,
        });
        this.trunks.add(`${sx},${sy}`);
        this.trunks.add(`${sx + 1},${sy}`);
        this.trunks.add(`${sx},${sy + 1}`);
        this.trunks.add(`${sx + 1},${sy + 1}`);
      }
    }
  }

  private canPlaceVein(x: number, y: number): boolean {
    for (let yy = y; yy <= y + 1; yy += 1) {
      for (let xx = x; xx <= x + 1; xx += 1) {
        if (!this.canPlant(xx, yy) || nearRoad(this.map, xx, yy, 1) || this.nearTrunk(xx, yy, 2)) return false;
        if (xx >= 10 && xx <= 86 && yy >= 158 && yy <= 242) return false;
      }
    }
    return true;
  }

  private flowerKey(n: number): string {
    const keys = ['forest_flower', 'forest_flower_white', 'forest_flower_yellow', 'forest_flower_blue'];
    return keys[n % keys.length];
  }

  private canDecorate(x: number, y: number): boolean {
    const tile = this.map.tiles[y]?.[x];
    if (!tile || tile === '#' || tile === 'v' || tile === '=') return false;
    return !this.trunks.has(`${x},${y}`);
  }

  private addDecor(x: number, y: number, key: string, n: number, occupied: Set<string>): void {
    if (!this.canDecorate(x, y)) return;
    const id = `${x},${y}`;
    if (occupied.has(id)) return;
    occupied.add(id);
    this.decor.push({
      x: tileCenter(x) + (n % 5) - 2,
      y: tileCenter(y) + ((n >>> 3) % 5) - 2,
      key,
      sprite: null,
    });
  }

  private placeDecor(): void {
    const occupied = new Set<string>();
    for (let y = 4; y < this.map.height - 4; y += 4) {
      for (let x = 4; x < this.map.width - 4; x += 4) {
        const n = tileHash(x + 41, y + 23);
        const cx = x + (n % 4);
        const cy = y + ((n >>> 3) % 4);
        if (!this.canDecorate(cx, cy) || nearRoad(this.map, cx, cy, 0)) continue;
        if (mineStrength(cx, cy) >= 0.45) continue;
        const clearing = this.inClearing(cx, cy);
        if (!clearing && n % 5 !== 0) continue;
        if (clearing && n % 2 !== 0) continue;
        const count = clearing ? 3 + (n % 3) : 2 + (n % 3);
        for (let i = 0; i < count; i += 1) {
          const m = tileHash(cx + i * 3, cy + i * 5);
          this.addDecor(cx + (m % 3) - 1, cy + ((m >>> 4) % 3) - 1, this.flowerKey(m), m, occupied);
        }
      }
    }

    for (let y = 3; y < this.map.height - 3; y += 1) {
      for (let x = 3; x < this.map.width - 3; x += 1) {
        const tile = this.map.tiles[y][x];
        if (tile === '#' || tile === 'v') continue;
        if (this.trunks.has(`${x},${y}`)) continue;
        const n = tileHash(x + 19, y + 37);
        let key: string | null = null;
        if (tile === '=') {
          if (n % 23 === 0) key = 'forest_rock';
        } else if (this.inClearing(x, y)) {
          if (n % 13 === 0) key = 'forest_tuft';
          else if (n % 29 === 0) key = 'forest_rock';
        } else if (!nearRoad(this.map, x, y, 0)) {
          if (n % 18 === 0) key = 'forest_bush';
          else if (n % 27 === 0) key = 'forest_mushroom';
          else if (n % 14 === 0) key = 'forest_tuft';
          else if (n % 53 === 0) key = 'forest_rock';
        }
        if (mineStrength(x, y) >= 0.5) {
          if (n % 9 === 0) key = 'forest_rock';
          else if (n % 21 === 0) key = 'forest_tuft';
          else key = null;
        }
        if (!key) continue;
        this.addDecor(x, y, key, n, occupied);
      }
    }
  }
}
