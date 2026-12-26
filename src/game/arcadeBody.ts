import Phaser from 'phaser';
import { TILE } from './props';

export function syncArcadeBody(sprite: Phaser.Physics.Arcade.Sprite): void {
  const body = sprite.body as Phaser.Physics.Arcade.Body | null;
  if (!body) return;
  body.updateFromGameObject();
  body.prev.copy(body.position);
  body.prevFrame.copy(body.position);
}

export function resolveArcadeBodyAgainstTiles(
  sprite: Phaser.Physics.Arcade.Sprite,
  blocks: (x: number, y: number) => boolean,
): void {
  const body = sprite.body as Phaser.Physics.Arcade.Body | null;
  if (!body) return;

  for (let pass = 0; pass < 4; pass += 1) {
    const minTileX = Math.floor(body.left / TILE);
    const maxTileX = Math.floor((body.right - 0.001) / TILE);
    const minTileY = Math.floor(body.top / TILE);
    const maxTileY = Math.floor((body.bottom - 0.001) / TILE);
    let pushed = false;

    for (let tileY = minTileY; tileY <= maxTileY; tileY += 1) {
      for (let tileX = minTileX; tileX <= maxTileX; tileX += 1) {
        const left = tileX * TILE;
        const top = tileY * TILE;
        if (!blocks(left + TILE / 2, top + TILE / 2)) continue;

        const right = left + TILE;
        const bottom = top + TILE;
        const pushLeft = body.right - left;
        const pushRight = right - body.left;
        const pushUp = body.bottom - top;
        const pushDown = bottom - body.top;
        const min = Math.min(pushLeft, pushRight, pushUp, pushDown);
        if (min === pushLeft) sprite.x -= pushLeft;
        else if (min === pushRight) sprite.x += pushRight;
        else if (min === pushUp) sprite.y -= pushUp;
        else sprite.y += pushDown;
        syncArcadeBody(sprite);
        pushed = true;
        break;
      }
      if (pushed) break;
    }

    if (!pushed) return;
  }
}
