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

function hash(x, y, seed) {
  let n = (x * 374761393 + y * 668265263 + seed * 1274126177) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return Math.abs(n | 0);
}

function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
    255,
  ];
}

function paintFloor(seed, dirt) {
  const pixels = [];
  const base = dirt ? [92, 74, 52] : [78, 74, 70];
  const dark = dirt ? [62, 48, 34] : [48, 46, 44];
  const light = dirt ? [122, 98, 68] : [112, 106, 98];
  const crack = dirt ? [48, 36, 26] : [32, 30, 28];
  for (let y = 0; y < 16; y += 1) {
    const row = [];
    for (let x = 0; x < 16; x += 1) {
      const n = hash(x, y, seed);
      let color = mix(base, n % 5 === 0 ? light : dark, (n % 7) / 12);
      if (n % 17 === 0) color = [...crack, 255];
      if (!dirt && n % 23 === 0) color = mix(color, [96, 72, 48], 0.45);
      if (dirt && n % 19 === 0) color = mix(color, [70, 78, 52], 0.35);
      row.push(color);
    }
    pixels.push(row);
  }
  return pixels;
}

function paintWall() {
  const pixels = [];
  for (let y = 0; y < 16; y += 1) {
    const row = [];
    for (let x = 0; x < 16; x += 1) {
      const n = hash(x, y, 91);
      let color = mix([58, 54, 50], [36, 34, 32], (n % 6) / 8);
      if (y < 3) color = mix(color, [88, 82, 74], 0.4);
      if (n % 13 === 0) color = [28, 26, 24, 255];
      row.push(color);
    }
    pixels.push(row);
  }
  return pixels;
}

for (let i = 1; i <= 6; i += 1) writePng(`mine_floor_${i}.png`, paintFloor(i * 17, false));
for (let i = 1; i <= 4; i += 1) writePng(`mine_dirt_${i}.png`, paintFloor(40 + i * 11, true));
writePng('mine_wall.png', paintWall());
console.log('mine tiles written');
