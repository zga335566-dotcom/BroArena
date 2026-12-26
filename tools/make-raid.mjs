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

// Hand-pixelled layers, from the centre seam outwards.
const palette = {
  k:'160f20', a:'282034', b:'473c55', c:'746683', d:'b7adc1', w:'fff4c5',
  g:'325039', h:'57813e', i:'99bc50', j:'d6dc76', r:'702036', s:'ba3332',
  t:'f75622', o:'ffab24', y:'ffeb6d', u:'774128', v:'bc7528', z:'ffd15a'
};
function draw(rage,pose){
 const pixels=Array.from({length:56},()=>Array(64).fill([0,0,0,0]));
 function layer(x,y,rows){
  rows.split('/').forEach((line,row)=>[...line].forEach((ch,col)=>{
   if(ch==='.')return;
   const color=palette[ch]; if(!color)throw Error(ch);
   for(const sign of [-1,1])pixels[y+row][sign<0?31-x-col:32+x+col]=[...Buffer.from(color,'hex'),255];
  }));
 }
 layer(0,29,'kkkkkkkkkkkkkkkkkk/krrrrrrrrrrrrssssrk/krrrssssssrrrrrrrsrk/kssrrrrrrrrrssrrrrrk/krrrraarrrrsrrrsrrsrk/krrraaarrrsrrrrrsrrrk/krrraaarrrsrrrrrsrrsrk/krrraaarrsrrrarrsrrsrk/krrraaarrsrrrarrsrrsrk/krrraaarrsrrrarrsrrsrk/krrraaarrsrrrarrsrrsrk/krrraaarrsrrrarrsrrsrk/krrraaarrsrrrarrsrrsrk/kkraaarrsrrrarrsrrsrkk/.kkakkkkrrrakkkrrkk/...k....kkk....kk');
 layer(3,39,'kkkkkkkkkkkk/kbbbbbbbbbbk/kaccccbccbak/kabbbbbbbbak/kakkkkkkkkkk/kavvvvvvvvvk/kauuuuuuuauk/kabcccccbbbak/kabbbaaaabbcbk/kabbbaaabbbcbak/kaaaaaaaaaaaaak/kkkkkkkkkkkkkkk');
 const y=pose?1:0;
 layer(0,24+y,'kkkkkkkkkkkkkkkkkk/cccccccccccccccbak/bddddccbbbbbbbbbbak/abbbbbbcccccccccbak/kaaaaaaabbbbbbbbak/cbkkkkkkaaaaaaaak/bccbbbbbbcccccbak/abccddddccbbbbak/kaabbbbbbbbaaak/cckaaaaaaaabbck/bccckkkkkkcbak/abbbccccbbbaak/kaaabbbbaaaak/kkkkkkkkkkkkk/vvvvuuuuuuuvk/zzvzuuuuvuuvk/uvvuuuuuuuuuk/kkkkkkkkkkkkk');
 layer(0,32+y,'kkkk/vvvvk/zzvvvk/uyzwvk/urrzvk/syrzvk/uvvvk/kkk');
 for(let offset of [0,1]){
  if(offset)layer(15,31-y,'...kkkkkkkk/..kggghhhhgk/.kgghhiihhgk/.kggghhhgggk/.kkkkkkkkkkk/kcccccccccbak/kbbbbbbbbbbak/kavvzzvvvvuak/kauuuuuuuuuaak/kccccccccccbak/kbbabbbabbbbak/kbbabbbabbbbak/kaaakaaakaaaak/.kkkkkkkkkkkk');
 }
 layer(11,14-y,'..........k.......k/.........kwk.....kd/.........kwk....kdk/........kdwk...kdck/....kkkkkddk.kkdck/...kzvvvvvvvkvvuk/..kzvddccccccccbuk/.kzvccbbbbbbccccbuk/kzvccbaaaaabbbcccbuk/kvccbaakvvkabbccbbuuk/kvcbbakvzzvkabbbbbuuk/kvbbbaakvvkaaaaabauuk/kvaaaaaaaaaaaaaaaauk/kuvvvvvvvvvvvvvvvuk/.kuuuuuuuuuuuuuuuk/..kkkkkkkkkkkkkkk');
 layer(7,12+y,'.............kkkk/..........kkkiiik/.......kkkiiihhk/....kkkiiihhhgk/.kkkiiihhggggk/khhhggggrrrgk/kggggrrrgggk/kggggggggk/kkkkkkkkk');
 layer(0,10+y,'kkkkkkkkk/ggggghhhhk/hhhhhhhhihk/iiiiiiiihhk/iiiiihhhhhk/hhhhiijjjik/ghiiijjhhgk/ggghhhggggk/hgkkkkkkgk/hgkyyywkgk/ihgkookghk/ijhhggghhk/hhggggghgk/kggkkggggk/gggggggggk/kkkrrkkkgk/rrrrrrrkgk/kkkkkkkkgk/ghhhhhhggk/ghiiihhgk/gggggggk/kkkkkkk');
 layer(4,22+y,'...k/..kwk/..kwk/.kwwk/kwwdk/kddk/kkk');
 layer(0,2+y,'k.......k/zk.....kzk/vk.....kzk/vzk...kzvk/rvk..kzvvk/rvvkkzvvuk/svvvvvvvuk/uvvvvvvvvvk/zzzzzzzzzzk/uvvuvvvuvuk/kkkkkkkkkkk');
 if(rage){
  layer(0,y,'....k......k/...ktk....ktk/...ktk....ktk/..ktotk..ktotk/k.ktotk.ktotk/tktoyykktotk/ottowyotoytk/ytoowyoyyotk/oyywyywootk/ttotttottk/kkkkkkkkkk');
  layer(0,18+y,'..kkkkkk/..ktowyyk/..kywytk/..kttk');
  layer(0,30+y,'...........ot/.........ot/..t....tot/...ot.ot/...toot/..toyyot/.toywwyot/.toywyot/..oyyot/...yot/...ot/..ot');
  layer(15,21-y,'....o/.....t/....ot/...ot/..otot/.ot..to/t.....ot');
 }
 return pixels;
}
const phases=[draw(false,0),draw(true,0)];
for(let p=0;p<2;p++)for(let frame=0;frame<2;frame++)writePng('thunderfang_'+(p+1)+'_'+frame+'.png',draw(p,frame));
const preview=phases[0].map((row,i)=>[...row,...phases[1][i]].flatMap(c=>Array(5).fill(c[3]?c:[35,27,45,255]))).flatMap(row=>Array(5).fill(row));
writePng('../../../tools/thunderfang-preview.png',preview);
