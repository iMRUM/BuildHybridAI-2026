// Generates web/public/icons/icon-{192,512}.png (flame inside a house, solid background).
// No dependencies: rasterises shapes with supersampling and encodes PNG via zlib.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const BG = [0xb2, 0x3a, 0x1e];
const HOUSE = [0xf6, 0xe7, 0xd3];
const FLAME = [0xb2, 0x3a, 0x1e];
const CORE = [0xf2, 0xa9, 0x3b];

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

// Unit-square coordinates. Content stays inside the maskable safe zone (centre 80%).
function inHouse(x, y) {
  const body = x >= 0.26 && x <= 0.74 && y >= 0.48 && y <= 0.8;
  const roof = y >= 0.2 && y <= 0.5 && Math.abs(x - 0.5) <= ((y - 0.2) / 0.3) * 0.32;
  return body || roof;
}
// Teardrop: round bulb below `cy`, tapering to a tip above it.
function inFlame(x, y, s = 1, cy = 0.64) {
  const dx = (x - 0.5) / s;
  const dy = (y - cy) / s;
  if (dy < -0.2 || dy > 0.14) return false;
  const halfW = dy > 0 ? Math.sqrt(Math.max(0, 0.14 ** 2 - dy ** 2)) : 0.14 * (1 - -dy / 0.2) ** 1.4;
  return Math.abs(dx) <= halfW;
}

function render(size) {
  const stride = size * 3 + 1;
  const raw = Buffer.alloc(stride * size);
  const SS = 3;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) / size;
          const y = (py + (sy + 0.5) / SS) / size;
          let c = BG;
          if (inHouse(x, y)) c = HOUSE;
          if (inFlame(x, y)) c = FLAME;
          if (inFlame(x, y, 0.5, 0.7)) c = CORE;
          r += c[0]; g += c[1]; b += c[2];
        }
      const n = SS * SS;
      const o = py * stride + 1 + px * 3;
      raw[o] = Math.round(r / n);
      raw[o + 1] = Math.round(g / n);
      raw[o + 2] = Math.round(b / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");
mkdirSync(out, { recursive: true });
for (const size of [192, 512]) writeFileSync(join(out, `icon-${size}.png`), render(size));
console.log("wrote icons to", out);
