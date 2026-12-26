import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve('public/assets/dungeon');

function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crc]);
}

function writePng(file, pixels) {
  const height = pixels.length;
  const width = pixels[0].length;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = pixels[y][x];
      const i = y * (width * 4 + 1) + 1 + x * 4;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(path.join(outDir, file), png);
}

const T = [0, 0, 0, 0];
function C(hex, a = 255) {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255, a];
}

function blank(w = 16, h = 16) {
  return Array.from({ length: h }, () => Array.from({ length: w }, () => T));
}

function set(px, x, y, color) {
  if (y < 0 || x < 0 || y >= px.length || x >= px[0].length) return;
  px[y][x] = color;
}

function line(px, x0, y0, x1, y1, color) {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  while (true) {
    set(px, x, y, color);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
}

function fill(px, x, y, w, h, color) {
  for (let yy = y; yy < y + h; yy += 1) for (let xx = x; xx < x + w; xx += 1) set(px, xx, yy, color);
}

const sprites = {
  weapon_bone_dagger: () => {
    const px = blank();
    line(px, 3, 13, 12, 3, C(0xe8dcc0));
    line(px, 4, 13, 13, 3, C(0xc8b898));
    fill(px, 2, 12, 3, 2, C(0x6b4a2a));
    set(px, 12, 2, C(0xfff6e0));
    return px;
  },
  weapon_imp_claw: () => {
    const px = blank();
    line(px, 4, 13, 8, 4, C(0xc45b45));
    line(px, 7, 13, 11, 5, C(0xe07a5a));
    line(px, 10, 13, 13, 7, C(0x8a2f28));
    fill(px, 3, 12, 4, 2, C(0x4a2a18));
    return px;
  },
  weapon_horn_cleaver: () => {
    const px = blank();
    fill(px, 3, 3, 8, 6, C(0xb8b0a4));
    fill(px, 4, 4, 6, 4, C(0xd8d0c4));
    line(px, 4, 9, 4, 14, C(0x6b4a2a));
    set(px, 11, 2, C(0xc9a15a));
    set(px, 12, 3, C(0xc9a15a));
    return px;
  },
  weapon_ogre_fang: () => {
    const px = blank();
    line(px, 5, 14, 11, 2, C(0xf0e6c8));
    line(px, 6, 14, 12, 3, C(0xd8c8a0));
    fill(px, 4, 12, 3, 3, C(0x5a3a22));
    set(px, 11, 2, C(0xfff8e8));
    return px;
  },
  weapon_masked_blade: () => {
    const px = blank();
    line(px, 4, 13, 12, 3, C(0xc0c8d4));
    line(px, 5, 13, 13, 4, C(0x8a93a0));
    fill(px, 3, 12, 3, 2, C(0x3a2a22));
    fill(px, 10, 2, 3, 3, C(0xc45b45));
    set(px, 11, 3, C(0x1a120e));
    return px;
  },
  weapon_scale_sickle: () => {
    const px = blank();
    line(px, 4, 13, 4, 6, C(0x6b4a2a));
    line(px, 4, 6, 12, 4, C(0x3f8a4a));
    line(px, 12, 4, 13, 8, C(0x2f6a38));
    set(px, 8, 5, C(0x8dff7a));
    set(px, 10, 6, C(0x8dff7a));
    return px;
  },
  weapon_mud_mace: () => {
    const px = blank();
    line(px, 5, 14, 8, 6, C(0x6b4a2a));
    fill(px, 6, 2, 6, 5, C(0x6a5340));
    fill(px, 7, 3, 4, 3, C(0x8a6a48));
    set(px, 8, 4, C(0x3f6a38));
    return px;
  },
  weapon_ice_hammer: () => {
    const px = blank();
    line(px, 5, 14, 8, 7, C(0x6b4a2a));
    fill(px, 4, 2, 9, 5, C(0x8ec8e8));
    fill(px, 5, 3, 7, 3, C(0xd8f4ff));
    set(px, 7, 4, C(0xffffff));
    return px;
  },
  weapon_spear: () => {
    const px = blank(16, 16);
    line(px, 2, 14, 13, 2, C(0x8a6a3a));
    line(px, 12, 3, 14, 1, C(0xd8d0c4));
    set(px, 14, 1, C(0xfff6e0));
    return px;
  },
  weapon_funeral_scythe: () => {
    const px = blank();
    line(px, 4, 14, 6, 3, C(0x4a3a2a));
    line(px, 6, 3, 13, 5, C(0xb8b0a4));
    line(px, 13, 5, 12, 9, C(0x8a8478));
    set(px, 7, 4, C(0x6a5a88));
    return px;
  },
  weapon_crossbow: () => {
    const px = blank();
    fill(px, 2, 7, 12, 2, C(0x6b4a2a));
    line(px, 3, 4, 3, 11, C(0xc9a15a));
    line(px, 12, 4, 12, 11, C(0xc9a15a));
    line(px, 3, 4, 12, 4, C(0xd8d0c4));
    fill(px, 7, 8, 3, 4, C(0x4a3220));
    return px;
  },
  weapon_sling: () => {
    const px = blank();
    line(px, 4, 3, 8, 10, C(0x8a6a3a));
    line(px, 12, 3, 8, 10, C(0x8a6a3a));
    fill(px, 7, 10, 3, 3, C(0x6a5340));
    set(px, 8, 11, C(0x9a9a9a));
    return px;
  },
  weapon_throwing_knife: () => {
    const px = blank();
    line(px, 3, 12, 12, 4, C(0xc0c8d4));
    line(px, 4, 13, 13, 5, C(0x8a93a0));
    fill(px, 2, 12, 3, 2, C(0x6b4a2a));
    return px;
  },
  weapon_blowgun: () => {
    const px = blank();
    line(px, 2, 9, 14, 6, C(0x3f8a4a));
    line(px, 2, 10, 14, 7, C(0x2f6a38));
    set(px, 14, 6, C(0xc8e8a0));
    return px;
  },
  weapon_ice_staff: () => {
    const px = blank();
    line(px, 7, 15, 8, 4, C(0x6b4a2a));
    fill(px, 5, 1, 6, 4, C(0x8ec8e8));
    set(px, 7, 2, C(0xffffff));
    set(px, 8, 3, C(0xd8f4ff));
    return px;
  },
  weapon_wogol_staff: () => {
    const px = blank();
    line(px, 7, 15, 8, 4, C(0x4a3a5a));
    fill(px, 5, 1, 6, 4, C(0x6a5cff));
    set(px, 7, 2, C(0xd8d0ff));
    set(px, 8, 3, C(0xfff6a0));
    return px;
  },
  weapon_ash_staff: () => {
    const px = blank();
    line(px, 7, 15, 8, 4, C(0x3a322c));
    fill(px, 5, 1, 6, 4, C(0x6a5a52));
    set(px, 7, 2, C(0xc4b8a8));
    set(px, 8, 3, C(0x8a7a70));
    return px;
  },
  weapon_mud_staff: () => {
    const px = blank();
    line(px, 7, 15, 8, 4, C(0x5a4030));
    fill(px, 5, 1, 6, 4, C(0x6a5340));
    set(px, 7, 2, C(0x3f6a38));
    set(px, 8, 3, C(0x8a6a48));
    return px;
  },
  weapon_bone_staff: () => {
    const px = blank();
    line(px, 7, 15, 8, 4, C(0xc8b898));
    fill(px, 5, 1, 6, 4, C(0xe8dcc0));
    set(px, 6, 2, C(0x3a322c));
    set(px, 9, 2, C(0x3a322c));
    return px;
  },
  weapon_summon_horn: () => {
    const px = blank();
    line(px, 3, 10, 8, 6, C(0xc9a15a));
    line(px, 8, 6, 13, 4, C(0xe0c080));
    fill(px, 12, 3, 3, 4, C(0xf0d8a0));
    fill(px, 2, 10, 3, 3, C(0x6b4a2a));
    return px;
  },
  weapon_bolt: () => {
    const px = blank(8, 8);
    line(px, 1, 4, 6, 4, C(0xc8b898));
    set(px, 6, 4, C(0xd8d0c4));
    set(px, 1, 3, C(0x8a6a3a));
    set(px, 1, 5, C(0x8a6a3a));
    return px;
  },
  weapon_stone: () => {
    const px = blank(8, 8);
    fill(px, 2, 2, 4, 4, C(0x8a8478));
    set(px, 3, 3, C(0xb8b0a4));
    return px;
  },
  weapon_knife_shot: () => {
    const px = blank(8, 8);
    line(px, 1, 6, 6, 1, C(0xc0c8d4));
    set(px, 1, 6, C(0x6b4a2a));
    return px;
  },
  weapon_dart: () => {
    const px = blank(8, 8);
    line(px, 1, 4, 6, 4, C(0x3f8a4a));
    set(px, 6, 4, C(0xc8e8a0));
    return px;
  },
  ice_shot: () => {
    const px = blank(8, 8);
    fill(px, 2, 2, 4, 4, C(0x8ec8e8));
    set(px, 3, 3, C(0xffffff));
    return px;
  },
  lightning_shot: () => {
    const px = blank(8, 8);
    line(px, 4, 1, 3, 4, C(0xfff6a0));
    line(px, 3, 4, 5, 4, C(0xd8d0ff));
    line(px, 5, 4, 3, 7, C(0x6a5cff));
    return px;
  },
  ash_shot: () => {
    const px = blank(8, 8);
    fill(px, 2, 2, 4, 4, C(0x6a5a52));
    set(px, 3, 3, C(0xc4b8a8));
    return px;
  },
};

for (const [name, draw] of Object.entries(sprites)) {
  writePng(`${name}.png`, draw());
}
console.log(`wrote ${Object.keys(sprites).length} sprites`);
