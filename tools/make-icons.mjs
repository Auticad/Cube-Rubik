// Genera le icone PNG della PWA, senza dipendenze: node tools/make-icons.mjs
// Il disegno e' il diagramma nella forma minima: tre cerchi e i loro sei incroci, uno per faccia del cubo.
import fs from 'node:fs';
import zlib from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4), cr = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type), data]); len.writeUInt32BE(data.length); cr.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cr]); };
function png(size, pixel) {
  const raw = Buffer.alloc((size * 3 + 1) * size), S = 4;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = [0, 0, 0];
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) pixel((x + (i + 0.5) / S) / size - 0.5, (y + (j + 0.5) / S) / size - 0.5).forEach((v, k) => { s[k] += v; });
    s.forEach((v, k) => { raw[y * (size * 3 + 1) + 1 + x * 3 + k] = Math.round(v / (S * S)); });
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const GROUND = rgb('#17181c'), LINE = rgb('#f9f7f3');
const H = Math.sqrt(3) / 2, C = [[0.5, H / 3], [0, (-2 * H) / 3], [-0.5, H / 3]], DOTS = [];
// incroci interni ed esterni: U R F e D L B
for (const [axis, inner, outer] of [[1, '#164a9e', '#1f6b43'], [0, '#ffffff', '#ffc72e'], [2, '#f47b20', '#d8232a']]) {
  const c = C[axis], l = Math.hypot(...c), u = [c[0] / l, c[1] / l];
  const mid = [-c[0] / 2, -c[1] / 2];
  DOTS.push([mid[0] + u[0] * H, mid[1] + u[1] * H, rgb(inner)], [mid[0] - u[0] * H, mid[1] - u[1] * H, rgb(outer)]);
}
const icon = (size, fill) => png(size, (px, py) => {
  const k = 3.2 / fill, x = px * k, y = py * k - 0.04;
  for (const [a, b, col] of DOTS) { const d = Math.hypot(x - a, y - b); if (d < 0.24) return col; if (d < 0.3) return LINE; }
  for (const [a, b] of C) if (Math.abs(Math.hypot(x - a, y - b) - 1) < 0.045) return LINE;
  return GROUND;
});
fs.mkdirSync('public/icons', { recursive: true });
fs.writeFileSync('public/icons/icon-192.png', icon(192, 0.94));
fs.writeFileSync('public/icons/icon-512.png', icon(512, 0.94));
fs.writeFileSync('public/icons/icon-maskable-512.png', icon(512, 0.74));
fs.writeFileSync('public/icons/apple-touch-icon.png', icon(180, 0.88));
console.log('icone create');
