import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'assets', 'dungeon');

const GRASS = {
  dark: [26, 78, 22, 255],
  shade: [30, 88, 24, 255],
  base: [34, 98, 26, 255],
  mid: [38, 106, 28, 255],
  light: [44, 116, 32, 255],
  blade: [52, 128, 36, 255],
  dry: [58, 96, 30, 255],
  soil: [72, 78, 32, 255],
  pebble: [92, 96, 78, 255],
  pebbleDark: [64, 68, 56, 255],
};

const MEADOW = {
  dark: [36, 108, 28, 255],
  shade: [42, 118, 32, 255],
  base: [48, 128, 36, 255],
  mid: [56, 138, 40, 255],
  light: [66, 150, 46, 255],
  blade: [78, 162, 52, 255],
  dry: [86, 132, 42, 255],
};

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function writePng(path, width, height, pixels) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    pixels.copy(raw, row + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(path, png);
}

function hash(n) {
  n = Math.imul(n ^ (n >>> 16), 2246822507);
  n = Math.imul(n ^ (n >>> 13), 3266489909);
  return (n ^ (n >>> 16)) >>> 0;
}

function rand(seed) {
  let state = seed >>> 0;
  return () => {
    state = hash(state + 0x9e3779b9);
    return state / 4294967296;
  };
}

function setPixel(pixels, x, y, color) {
  if (x < 0 || y < 0 || x > 15 || y > 15) return;
  const i = (y * 16 + x) * 4;
  pixels[i] = color[0];
  pixels[i + 1] = color[1];
  pixels[i + 2] = color[2];
  pixels[i + 3] = color[3];
}

function fillGrass(pixels, palette, next, edge) {
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const onEdge = x === 0 || y === 0 || x === 15 || y === 15;
      const roll = next();
      let color = palette.base;
      if (onEdge) color = edge[Math.floor(roll * edge.length)];
      else if (roll < 0.18) color = palette.dark;
      else if (roll < 0.38) color = palette.shade;
      else if (roll < 0.72) color = palette.base;
      else if (roll < 0.9) color = palette.mid;
      else color = palette.light;
      setPixel(pixels, x, y, color);
    }
  }
}

function blade(pixels, x, y, palette) {
  setPixel(pixels, x, y, palette.blade);
  setPixel(pixels, x, y + 1, palette.light);
  if (y + 2 < 15) setPixel(pixels, x, y + 2, palette.mid);
}

function makeGrass(index) {
  const pixels = Buffer.alloc(16 * 16 * 4);
  const next = rand(1000 + index * 97);
  const edge = [GRASS.shade, GRASS.base, GRASS.mid, GRASS.base];
  fillGrass(pixels, GRASS, next, edge);

  const blades = 2 + (index % 4);
  for (let i = 0; i < blades; i += 1) {
    blade(pixels, 2 + Math.floor(next() * 12), 2 + Math.floor(next() * 10), GRASS);
  }

  if (index % 5 === 0) {
    const x = 3 + Math.floor(next() * 9);
    const y = 4 + Math.floor(next() * 8);
    setPixel(pixels, x, y, GRASS.pebble);
    setPixel(pixels, x + 1, y, GRASS.pebbleDark);
    setPixel(pixels, x, y + 1, GRASS.pebbleDark);
  }

  if (index % 4 === 1) {
    setPixel(pixels, 4 + Math.floor(next() * 8), 5 + Math.floor(next() * 6), GRASS.dry);
    setPixel(pixels, 5 + Math.floor(next() * 7), 6 + Math.floor(next() * 6), GRASS.soil);
  }

  if (index === 15) {
    setPixel(pixels, 6, 7, [232, 92, 140, 255]);
    setPixel(pixels, 7, 7, [255, 214, 92, 255]);
    setPixel(pixels, 6, 8, [46, 110, 34, 255]);
  }
  if (index === 16) {
    setPixel(pixels, 9, 6, [236, 236, 220, 255]);
    setPixel(pixels, 10, 6, [255, 214, 92, 255]);
    setPixel(pixels, 9, 7, [46, 110, 34, 255]);
  }
  return pixels;
}

function makeMeadow(index) {
  const pixels = Buffer.alloc(16 * 16 * 4);
  const next = rand(4000 + index * 53);
  const edge = [MEADOW.shade, MEADOW.base, MEADOW.mid, MEADOW.base];
  fillGrass(pixels, MEADOW, next, edge);
  const blades = 3 + (index % 3);
  for (let i = 0; i < blades; i += 1) {
    blade(pixels, 2 + Math.floor(next() * 12), 2 + Math.floor(next() * 10), MEADOW);
  }
  if (index % 2 === 0) setPixel(pixels, 5 + (index % 6), 6, MEADOW.dry);
  return pixels;
}

function makeSprite(draw) {
  const pixels = Buffer.alloc(16 * 16 * 4);
  draw((x, y, color) => setPixel(pixels, x, y, color));
  return pixels;
}

mkdirSync(ROOT, { recursive: true });

for (let i = 1; i <= 16; i += 1) {
  writePng(join(ROOT, `forest_grass_${i}.png`), 16, 16, makeGrass(i));
}
for (let i = 1; i <= 8; i += 1) {
  writePng(join(ROOT, `forest_meadow_${i}.png`), 16, 16, makeMeadow(i));
}

writePng(join(ROOT, 'forest_flower.png'), 16, 16, makeSprite((set) => {
  set(7, 6, [255, 120, 164, 255]);
  set(8, 6, [255, 168, 196, 255]);
  set(7, 7, [232, 72, 128, 255]);
  set(8, 7, [255, 120, 164, 255]);
  set(7, 8, [255, 214, 92, 255]);
  set(7, 9, [46, 118, 36, 255]);
  set(7, 10, [38, 98, 30, 255]);
}));

writePng(join(ROOT, 'forest_flower_white.png'), 16, 16, makeSprite((set) => {
  set(6, 7, [236, 236, 228, 255]);
  set(7, 6, [248, 248, 240, 255]);
  set(8, 7, [236, 236, 228, 255]);
  set(7, 8, [220, 220, 210, 255]);
  set(7, 7, [255, 214, 92, 255]);
  set(7, 9, [46, 118, 36, 255]);
  set(7, 10, [38, 98, 30, 255]);
}));

writePng(join(ROOT, 'forest_flower_yellow.png'), 16, 16, makeSprite((set) => {
  set(8, 6, [255, 214, 92, 255]);
  set(7, 7, [255, 196, 64, 255]);
  set(8, 7, [255, 226, 120, 255]);
  set(9, 7, [255, 196, 64, 255]);
  set(8, 8, [232, 168, 48, 255]);
  set(8, 9, [46, 118, 36, 255]);
  set(8, 10, [38, 98, 30, 255]);
}));

writePng(join(ROOT, 'forest_flower_blue.png'), 16, 16, makeSprite((set) => {
  set(5, 7, [92, 148, 232, 255]);
  set(6, 6, [120, 176, 244, 255]);
  set(6, 8, [72, 124, 208, 255]);
  set(7, 7, [255, 214, 92, 255]);
  set(6, 9, [46, 118, 36, 255]);
  set(6, 10, [38, 98, 30, 255]);
  set(10, 9, [92, 148, 232, 255]);
  set(11, 8, [120, 176, 244, 255]);
  set(11, 10, [72, 124, 208, 255]);
  set(11, 9, [255, 214, 92, 255]);
  set(11, 11, [46, 118, 36, 255]);
}));

writePng(join(ROOT, 'forest_tuft.png'), 16, 16, makeSprite((set) => {
  set(5, 11, [38, 98, 30, 255]);
  set(6, 10, [44, 116, 32, 255]);
  set(6, 9, [52, 128, 36, 255]);
  set(7, 8, [66, 142, 40, 255]);
  set(7, 11, [34, 98, 26, 255]);
  set(8, 7, [78, 154, 46, 255]);
  set(8, 10, [44, 116, 32, 255]);
  set(9, 9, [52, 128, 36, 255]);
  set(9, 11, [38, 98, 30, 255]);
  set(10, 10, [44, 116, 32, 255]);
  set(4, 12, [30, 88, 24, 255]);
  set(11, 12, [30, 88, 24, 255]);
}));

console.log('wrote forest ground tiles');
