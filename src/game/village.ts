import Phaser from 'phaser';
import { resolveArcadeBodyAgainstTiles, syncArcadeBody } from './arcadeBody';
import { TILE, tileCenter } from './props';

export interface VillageHouse {
  id: string;
  shape: 'square' | 'round';
  x: number;
  y: number;
  w: number;
  h: number;
}

interface HouseTile {
  kind: 'floor' | 'wall' | 'window' | 'door' | 'roof';
  houseId: string;
}

export const VILLAGE_SAFE = {
  minX: 10,
  minY: 158,
  maxX: 86,
  maxY: 242,
};

const HOUSES: VillageHouse[] = [
  { id: 'hall-square', shape: 'square', x: 13, y: 160, w: 10, h: 10 },
  { id: 'hall-round', shape: 'round', x: 64, y: 208, w: 10, h: 10 },
  { id: 'north-long', shape: 'square', x: 26, y: 162, w: 8, h: 6 },
  { id: 'north-round', shape: 'round', x: 38, y: 164, w: 7, h: 7 },
  { id: 'north-small', shape: 'square', x: 50, y: 163, w: 5, h: 4 },
  { id: 'north-hut', shape: 'round', x: 76, y: 162, w: 6, h: 6 },
  { id: 'south-wide', shape: 'square', x: 14, y: 214, w: 7, h: 5 },
  { id: 'south-round', shape: 'round', x: 26, y: 212, w: 6, h: 6 },
  { id: 'south-tall', shape: 'square', x: 36, y: 210, w: 4, h: 7 },
  { id: 'south-mid', shape: 'round', x: 44, y: 214, w: 5, h: 5 },
  { id: 'south-tiny', shape: 'square', x: 54, y: 216, w: 2, h: 3 },
  { id: 'south-box', shape: 'square', x: 76, y: 214, w: 4, h: 4 },
];

export class VillageWorld {
  readonly houses = HOUSES;
  private readonly tiles = new Map<string, HouseTile>();
  private readonly roofs: Phaser.GameObjects.Image[] = [];
  private readonly border: Phaser.GameObjects.Graphics;
  private readonly scene: Phaser.Scene;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    for (const house of HOUSES) this.buildHouse(house);
    this.border = scene.add.graphics().setDepth(3);
    this.drawSafeBorder();
  }

  contains(x: number, y: number): boolean {
    const tileX = Math.floor(x / TILE);
    const tileY = Math.floor(y / TILE);
    return tileX >= VILLAGE_SAFE.minX && tileX <= VILLAGE_SAFE.maxX && tileY >= VILLAGE_SAFE.minY && tileY <= VILLAGE_SAFE.maxY;
  }

  onSafeStrip(x: number, y: number): boolean {
    const left = VILLAGE_SAFE.minX * TILE;
    const right = (VILLAGE_SAFE.maxX + 1) * TILE;
    const top = VILLAGE_SAFE.minY * TILE;
    const bottom = (VILLAGE_SAFE.maxY + 1) * TILE;
    const inside = x >= left && x <= right && y >= top && y <= bottom;
    const nearEdge = x >= left - 20 && x <= right + 20 && y >= top - 20 && y <= bottom + 20;
    return nearEdge && (!inside || x <= left + 18 || x >= right - 18 || y <= top + 18 || y >= bottom - 18);
  }

  blocks(x: number, y: number): boolean {
    const tile = this.tiles.get(`${Math.floor(x / TILE)},${Math.floor(y / TILE)}`);
    return tile?.kind === 'wall' || tile?.kind === 'window';
  }

  inside(x: number, y: number): VillageHouse | null {
    const tileX = Math.floor(x / TILE);
    const tileY = Math.floor(y / TILE);
    const tile = this.tiles.get(`${tileX},${tileY}`);
    if (!tile || tile.kind === 'wall' || tile.kind === 'window') return null;
    return HOUSES.find((house) => house.id === tile.houseId) ?? null;
  }

  updateRoofs(playerX: number, playerY: number): void {
    const inside = this.inside(playerX, playerY);
    for (const roof of this.roofs) {
      const houseId = String(roof.getData('houseId') ?? '');
      roof.setAlpha(inside?.id === houseId ? 0.22 : 1);
    }
  }

  resolveEnemy(sprite: Phaser.Physics.Arcade.Sprite): void {
    this.resolve(sprite);
    if (!this.contains(sprite.x, sprite.y)) return;
    const left = VILLAGE_SAFE.minX * TILE;
    const right = (VILLAGE_SAFE.maxX + 1) * TILE;
    const top = VILLAGE_SAFE.minY * TILE;
    const bottom = (VILLAGE_SAFE.maxY + 1) * TILE;
    const pushLeft = sprite.x - left;
    const pushRight = right - sprite.x;
    const pushUp = sprite.y - top;
    const pushDown = bottom - sprite.y;
    const min = Math.min(pushLeft, pushRight, pushUp, pushDown);
    if (min === pushLeft) sprite.x = left - 8;
    else if (min === pushRight) sprite.x = right + 8;
    else if (min === pushUp) sprite.y = top - 8;
    else sprite.y = bottom + 8;
    syncArcadeBody(sprite);
  }

  resolve(sprite: Phaser.Physics.Arcade.Sprite): void {
    resolveArcadeBodyAgainstTiles(sprite, (x, y) => this.blocks(x, y));
  }

  destroy(): void {
    for (const roof of this.roofs) roof.destroy();
    this.roofs.length = 0;
    this.tiles.clear();
    this.border.destroy();
  }

  private drawSafeBorder(): void {
    const left = VILLAGE_SAFE.minX * TILE;
    const top = VILLAGE_SAFE.minY * TILE;
    const width = (VILLAGE_SAFE.maxX - VILLAGE_SAFE.minX + 1) * TILE;
    const height = (VILLAGE_SAFE.maxY - VILLAGE_SAFE.minY + 1) * TILE;
    this.border.lineStyle(4, 0x3dff6a, 0.95);
    this.border.strokeRect(left, top, width, height);
    this.border.lineStyle(10, 0x3dff6a, 0.22);
    this.border.strokeRect(left - 3, top - 3, width + 6, height + 6);
  }

  private buildHouse(house: VillageHouse): void {
    const cells = this.cells(house);
    const door = this.doorCell(house, cells);
    for (const cell of cells) {
      const edge = this.isEdge(cell.x, cell.y, cells);
      let kind: HouseTile['kind'] = 'floor';
      if (edge) {
        if (cell.x === door.x && cell.y === door.y) kind = 'door';
        else if ((cell.x + cell.y) % 3 === 0) kind = 'window';
        else kind = 'wall';
      }
      this.tiles.set(`${cell.x},${cell.y}`, { kind, houseId: house.id });
      const key = kind === 'floor' ? 'house_floor' : kind === 'door' ? 'house_door' : kind === 'window' ? 'house_window' : 'house_wall';
      const image = this.scene.add.image(tileCenter(cell.x), tileCenter(cell.y), key);
      image.setDepth(kind === 'floor' ? 1 : kind === 'door' || kind === 'window' ? 4200 + cell.y : cell.y * TILE);
      if (kind === 'door' || kind === 'window') continue;
      const roofKey = kind === 'wall' && cell.y === house.y + house.h - 1 ? 'house_roof_edge' : 'house_roof';
      const roof = this.scene.add.image(tileCenter(cell.x), tileCenter(cell.y), roofKey);
      roof.setDepth(4000 + cell.y);
      roof.setData('houseId', house.id);
      this.roofs.push(roof);
    }
  }

  private cells(house: VillageHouse): Array<{ x: number; y: number }> {
    const cells: Array<{ x: number; y: number }> = [];
    const cx = house.x + (house.w - 1) / 2;
    const cy = house.y + (house.h - 1) / 2;
    const rx = house.w / 2;
    const ry = house.h / 2;
    for (let y = house.y; y < house.y + house.h; y += 1) {
      for (let x = house.x; x < house.x + house.w; x += 1) {
        if (house.shape === 'round') {
          const dx = (x - cx) / rx;
          const dy = (y - cy) / ry;
          if (dx * dx + dy * dy > 1.05) continue;
        }
        cells.push({ x, y });
      }
    }
    return cells;
  }

  private isEdge(x: number, y: number, cells: Array<{ x: number; y: number }>): boolean {
    const set = new Set(cells.map((cell) => `${cell.x},${cell.y}`));
    return !set.has(`${x - 1},${y}`) || !set.has(`${x + 1},${y}`) || !set.has(`${x},${y - 1}`) || !set.has(`${x},${y + 1}`);
  }

  private doorCell(house: VillageHouse, cells: Array<{ x: number; y: number }>): { x: number; y: number } {
    const mid = house.x + Math.floor(house.w / 2);
    const south = cells.filter((cell) => cell.x === mid).sort((a, b) => b.y - a.y)[0];
    return south ?? cells[cells.length - 1] ?? { x: house.x, y: house.y };
  }
}
