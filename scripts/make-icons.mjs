import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}

function writePngIcon(size, outPath) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;

  for (let y = 0; y < size; y++) {
    const rowOff = y * (size * 4 + 1);
    raw[rowOff] = 0;
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const r = Math.hypot(dx, dy) / size;

      // Dark slate background (#0f172a)
      let R = 15, G = 23, B = 42, A = 255;

      // Outer cyan toolpath ring (#22d3ee)
      if (Math.abs(r - 0.33) < 0.028) { R = 34; G = 211; B = 238; }
      // Inner green arc ring (#4ade80)
      else if (Math.abs(r - 0.19) < 0.022 && (Math.atan2(dy, dx) > -2.3)) { R = 74; G = 222; B = 128; }
      // Crosshair axes (#38bdf8)
      if ((Math.abs(dx) < size * 0.015 || Math.abs(dy) < size * 0.015) && r < 0.42 && r > 0.07) {
        R = 56; G = 189; B = 248;
      }
      // Yellow spindle origin dot (#facc15)
      if (r < 0.055) { R = 250; G = 204; B = 21; }

      const p = rowOff + 1 + x * 4;
      raw[p] = R; raw[p + 1] = G; raw[p + 2] = B; raw[p + 3] = A;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(raw);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([sig, makeChunk('IHDR', ihdr), makeChunk('IDAT', idat), makeChunk('IEND', Buffer.alloc(0))]);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${outPath} (${size}x${size})`);
}

writePngIcon(192, 'public/pwa-192x192.png');
writePngIcon(512, 'public/pwa-512x512.png');