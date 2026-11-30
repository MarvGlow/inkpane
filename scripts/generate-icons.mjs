// Erzeugt die App-Icons als PNG ohne externe Abhängigkeiten (nur node:zlib).
// Aufruf: npm run icons
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(outDir, { recursive: true });

const BG = [30, 41, 59]; // slate-800
const PAGE = [248, 250, 252];
const INK = [37, 99, 235]; // blue-600
const MARK = [250, 204, 21]; // yellow-400

const crcTable = new Uint32Array(256).map((_, n) => {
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
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
const encodePng = (size, rgba) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

// Signierte Abstandsfunktionen in Einheitskoordinaten (0..1)
const sdRoundRect = (x, y, cx, cy, hw, hh, r) => {
  const qx = Math.abs(x - cx) - hw + r;
  const qy = Math.abs(y - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const sdSegment = (x, y, ax, ay, bx, by) => {
  const px = x - ax, py = y - ay, dx = bx - ax, dy = by - ay;
  const h = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - dx * h, py - dy * h);
};
// Geschwungener Tintenstrich als Polylinie
const wave = Array.from({ length: 40 }, (_, i) => {
  const t = i / 39;
  return [0.3 + t * 0.4, 0.6 + Math.sin(t * Math.PI * 2) * 0.06];
});
const sdWave = (x, y) => {
  let d = Infinity;
  for (let i = 0; i < wave.length - 1; i++) {
    d = Math.min(d, sdSegment(x, y, ...wave[i], ...wave[i + 1]));
  }
  return d;
};

// Liefert die Farbe (RGBA) an einem Punkt; maskable = Hintergrund randlos
const shade = (x, y, maskable) => {
  const s = maskable ? 0.8 : 1; // Inhalt in der sicheren Zone halten
  const u = (x - 0.5) / s + 0.5;
  const v = (y - 0.5) / s + 0.5;
  const inBg = maskable || sdRoundRect(x, y, 0.5, 0.5, 0.5, 0.5, 0.2) <= 0;
  if (!inBg) return [0, 0, 0, 0];
  let c = BG;
  if (sdRoundRect(u, v, 0.5, 0.5, 0.25, 0.32, 0.03) <= 0) c = PAGE;
  if (sdRoundRect(u, v, 0.5, 0.36, 0.17, 0.035, 0.035) <= 0) c = MARK;
  if (sdWave(u, v) <= 0.03) c = INK;
  return [...c, 255];
};

const render = (size, maskable) => {
  const ss = 4; // Supersampling für glatte Kanten
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const acc = [0, 0, 0, 0];
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = shade((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size, maskable);
          acc[0] += c[0] * c[3];
          acc[1] += c[1] * c[3];
          acc[2] += c[2] * c[3];
          acc[3] += c[3];
        }
      }
      const o = (py * size + px) * 4;
      const a = acc[3];
      buf[o] = a ? Math.round(acc[0] / a) : 0;
      buf[o + 1] = a ? Math.round(acc[1] / a) : 0;
      buf[o + 2] = a ? Math.round(acc[2] / a) : 0;
      buf[o + 3] = Math.round(a / (ss * ss));
    }
  }
  return encodePng(size, buf);
};

const targets = [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-512.png', 512, true],
  ['apple-touch-icon.png', 180, true],
  ['favicon-32.png', 32, false],
];
for (const [name, size, maskable] of targets) {
  writeFileSync(join(outDir, name), render(size, maskable));
  console.log(`geschrieben: public/icons/${name}`);
}
