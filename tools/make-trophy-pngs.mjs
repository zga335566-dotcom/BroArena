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
  const width = 16;
  const height = 16;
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

function blank() {
  return Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => [0, 0, 0, 0]));
}

function paint(pixels, points, color) {
  for (const [x, y] of points) {
    if (x >= 0 && y >= 0 && x < 16 && y < 16) pixels[y][x] = color;
  }
}

function fill(pixels, x0, y0, x1, y1, color) {
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) pixels[y][x] = color;
  }
}

const C = {
  bone: [232, 220, 190, 255],
  boneDark: [168, 148, 112, 255],
  claw: [196, 72, 48, 255],
  clawDark: [92, 28, 24, 255],
  horn: [214, 86, 62, 255],
  hornDark: [96, 32, 28, 255],
  fang: [236, 228, 206, 255],
  fangDark: [150, 132, 98, 255],
  eye: [232, 64, 72, 255],
  eyeWhite: [248, 236, 220, 255],
  pupil: [28, 16, 18, 255],
  mask: [86, 92, 78, 255],
  maskDark: [42, 46, 40, 255],
  mud: [112, 78, 48, 255],
  mudDark: [68, 46, 30, 255],
  ice: [142, 214, 232, 255],
  iceDark: [62, 128, 164, 255],
  ash: [168, 156, 176, 255],
  ashDark: [78, 68, 92, 255],
  scale: [86, 168, 72, 255],
  scaleDark: [36, 92, 40, 255],
  spit: [118, 196, 64, 255],
};

{
  const p = blank();
  paint(p, [[4, 3], [5, 2], [6, 2], [7, 3], [8, 2], [9, 2], [10, 3], [3, 4], [11, 4], [3, 5], [11, 5], [4, 6], [10, 6], [5, 7], [9, 7], [6, 8], [8, 8], [7, 9]], C.claw);
  paint(p, [[5, 4], [9, 4], [6, 5], [8, 5]], C.clawDark);
  writePng('trophy_imp_claw.png', p);
}
{
  const p = blank();
  paint(p, [[7, 2], [8, 2], [6, 3], [9, 3], [6, 4], [9, 4], [5, 5], [10, 5], [5, 6], [10, 6], [6, 7], [9, 7], [6, 8], [9, 8], [7, 9], [8, 9], [7, 10], [8, 10], [7, 11], [8, 12]], C.horn);
  paint(p, [[7, 4], [8, 5], [7, 7], [8, 9]], C.hornDark);
  writePng('trophy_chort_horn.png', p);
}
{
  const p = blank();
  paint(p, [[6, 2], [7, 2], [8, 2], [5, 3], [9, 3], [5, 4], [9, 4], [6, 5], [8, 5], [6, 6], [8, 6], [7, 7], [7, 8], [7, 9], [6, 10], [8, 10], [6, 11], [8, 11]], C.fang);
  paint(p, [[7, 3], [7, 4], [7, 6]], C.fangDark);
  writePng('trophy_ogre_fang.png', p);
}
{
  const p = blank();
  fill(p, 4, 5, 11, 10, C.eyeWhite);
  fill(p, 6, 6, 9, 9, C.eye);
  fill(p, 7, 7, 8, 8, C.pupil);
  writePng('trophy_wogol_eye.png', p);
}
{
  const p = blank();
  fill(p, 3, 4, 12, 11, C.mask);
  fill(p, 5, 6, 6, 8, C.maskDark);
  fill(p, 9, 6, 10, 8, C.maskDark);
  fill(p, 7, 9, 8, 10, C.maskDark);
  writePng('trophy_orc_mask.png', p);
}
{
  const p = blank();
  fill(p, 4, 6, 11, 12, C.mud);
  fill(p, 5, 5, 10, 6, C.mud);
  fill(p, 6, 8, 9, 10, C.mudDark);
  writePng('trophy_mud.png', p);
}
{
  const p = blank();
  fill(p, 5, 4, 10, 11, C.ice);
  fill(p, 6, 3, 9, 4, C.ice);
  fill(p, 7, 6, 8, 9, C.iceDark);
  writePng('trophy_ice_heart.png', p);
}
{
  const p = blank();
  fill(p, 4, 8, 11, 12, C.ash);
  fill(p, 5, 6, 10, 8, C.ash);
  fill(p, 6, 5, 9, 6, C.ashDark);
  writePng('trophy_necro_ash.png', p);
}
{
  const p = blank();
  fill(p, 4, 4, 11, 11, C.scale);
  fill(p, 6, 6, 9, 9, C.scaleDark);
  paint(p, [[5, 5], [10, 5], [5, 10], [10, 10]], C.scaleDark);
  writePng('trophy_lizard_scale.png', p);
}
{
  const p = blank();
  paint(p, [[3, 7], [4, 7], [5, 7], [6, 7], [7, 7], [8, 7], [9, 7], [10, 7], [11, 7], [12, 7], [2, 6], [2, 8], [13, 6], [13, 8]], C.bone);
  paint(p, [[4, 8], [11, 8]], C.boneDark);
  writePng('bone_shot.png', p);
}
{
  const p = blank();
  fill(p, 5, 5, 10, 10, C.spit);
  fill(p, 6, 6, 9, 9, [168, 220, 88, 255]);
  writePng('poison_spit.png', p);
}

fs.copyFileSync(path.join(outDir, 'skull.png'), path.join(outDir, 'trophy_skull.png'));
console.log('wrote trophy sprites');
