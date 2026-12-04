import type { BoundingBox } from './ir';

export interface ParsedSimSegment {
  lineIndex: number; // 0-based line number in the G-code text
  kind: 'rapid' | 'linear' | 'arc' | 'drill' | 'thread';
  // Mill: a=X, b=Y, c=Z | Lathe: a=Z, b=Xrad, c=0
  a1: number; b1: number; c1: number;
  a2: number; b2: number; c2: number;
  cx?: number; cy?: number; r?: number;
  startAng?: number; sweepAng?: number; cw?: boolean;
  dur: number;
}

export interface ParsedGcodeSim {
  segments: ParsedSimSegment[];
  totalDur: number;
  bounds: BoundingBox;
  isLathe: boolean;
}

function stripComments(line: string): string {
  let s = line.replace(/\([^)]*\)/g, '');
  const semi = s.indexOf(';');
  if (semi >= 0) s = s.slice(0, semi);
  return s.trim().toUpperCase();
}

function parseWords(code: string): Array<{ letter: string; val: number }> {
  const words: Array<{ letter: string; val: number }> = [];
  const regex = /([A-Z])([-+]?(?:\d+\.?\d*|\.\d+))/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(code)) !== null) {
    words.push({ letter: m[1], val: parseFloat(m[2]) });
  }
  return words;
}

export function parseGcodeToSim(gcode: string, forceLathe?: boolean): ParsedGcodeSim {
  const rawLines = gcode.split(/\r?\n/);
  const upperAll = gcode.toUpperCase();
  const isLathe = forceLathe ?? (/\bG18\b/.test(upperAll) && !/\bG17\b/.test(upperAll));
  const isRadiusMode = isLathe && upperAll.includes('RADIUS MODE');
  const isHeidenhainIso = /^%O\d+\s+G7[01]/m.test(upperAll) || upperAll.includes('HEIDENHAIN');

  const segments: ParsedSimSegment[] = [];
  const bounds: BoundingBox = {
    minX: Infinity, maxX: -Infinity,
    minY: Infinity, maxY: -Infinity,
    minZ: Infinity, maxZ: -Infinity,
  };

  const track = (x: number, y: number, z: number) => {
    bounds.minX = Math.min(bounds.minX, x);
    bounds.maxX = Math.max(bounds.maxX, x);
    bounds.minY = Math.min(bounds.minY, y);
    bounds.maxY = Math.max(bounds.maxY, y);
    bounds.minZ = Math.min(bounds.minZ, z);
    bounds.maxZ = Math.max(bounds.maxZ, z);
  };

  // Modal state
  let absMode = true; // G90 = true, G91 = false
  let motion: 'G00' | 'G01' | 'G02' | 'G03' = 'G00';
  let activeCycle: number | null = null;
  let cycleZ = 0;
  let cycleR = 0.1;
  let retractZ = 1.0;

  let curX = 0;
  let curY = 0;
  let curZ = isLathe ? 0.1 : 1.0;

  for (let lineIdx = 0; lineIdx < rawLines.length; lineIdx++) {
    const clean = stripComments(rawLines[lineIdx]);
    if (!clean || clean.startsWith('%') || clean.startsWith('O')) continue;

    // Skip Siemens SUPA and Heidenhain M91 machine-datum retract lines
    if (/\bSUPA\b/.test(clean) || /\bM91\b/.test(clean)) continue;

    const words = parseWords(clean);
    if (words.length === 0) continue;

    // Skip machine-home G53 / G28 lines so bounds stay tightly focused on the part
    let skipMove = false;
    let isThreadLine = false;
    let hasAxisWord = false;

    const vals: Record<string, number> = {};
    for (const w of words) {
      if (w.letter === 'G') {
        const g = Math.round(w.val);
        if (g === 90) absMode = true;
        else if (g === 91) absMode = false;
        else if (g === 0) { motion = 'G00'; activeCycle = null; }
        else if (g === 1) { motion = 'G01'; activeCycle = null; }
        else if (g === 2) { motion = 'G02'; activeCycle = null; }
        else if (g === 3) { motion = 'G03'; activeCycle = null; }
        else if (g === 80) { activeCycle = null; }
        else if (g === 81 || g === 82 || g === 83 || g === 73 || g === 84 || g === 85) {
          activeCycle = g;
        } else if (g === 76) {
          isThreadLine = true;
        } else if (g === 53 || g === 28 || g === 43 || g === 50 || g === 4) {
          if (g === 53 || g === 28 || g === 50 || g === 4) skipMove = true;
          if (g === 43 && words.some((x) => x.letter === 'Z')) {
            const zW = words.find((x) => x.letter === 'Z');
            if (zW) { curZ = zW.val; retractZ = zW.val; }
            skipMove = true;
          }
        }
      } else {
        vals[w.letter] = w.val;
        if (['X', 'Y', 'Z', 'U', 'W', 'I', 'J'].includes(w.letter)) hasAxisWord = true;
      }
    }

    if (skipMove || !hasAxisWord) continue;

    // --- LATHE XZ PARSING ---
    if (isLathe) {
      let nx = curX; // Stored as X radius internally
      let nz = curZ;
      const xDiv = isRadiusMode ? 1 : 2;

      if (vals.X !== undefined) nx = absMode ? vals.X / xDiv : curX + vals.X / xDiv;
      if (vals.U !== undefined) nx = curX + vals.U / xDiv;
      if (vals.Z !== undefined) nz = absMode ? vals.Z : curZ + vals.Z;
      if (vals.W !== undefined) nz = curZ + vals.W;

      if (isThreadLine && vals.Z !== undefined) {
        const len = Math.max(0.05, Math.hypot(nz - curZ, nx - curX));
        segments.push({
          lineIndex: lineIdx,
          kind: 'thread',
          a1: curZ, b1: curX, c1: 0,
          a2: nz, b2: nx, c2: 0,
          dur: len,
        });
        track(curX, 0, curZ);
        track(nx, 0, nz);
        curX = nx;
        curZ = nz;
        continue;
      }

      if (Math.hypot(nz - curZ, nx - curX) > 1e-6) {
        const len = Math.max(0.05, Math.hypot(nz - curZ, nx - curX));
        const isRapid = motion === 'G00';
        segments.push({
          lineIndex: lineIdx,
          kind: isRapid ? 'rapid' : 'linear',
          a1: curZ, b1: curX, c1: 0,
          a2: nz, b2: nx, c2: 0,
          dur: isRapid ? len * 0.35 : len,
        });
        track(curX, 0, curZ);
        track(nx, 0, nz);
        curX = nx;
        curZ = nz;
      }
      continue;
    }

    // --- MILL XY / Z PARSING ---
    const nx = vals.X !== undefined ? (absMode ? vals.X : curX + vals.X) : curX;
    const ny = vals.Y !== undefined ? (absMode ? vals.Y : curY + vals.Y) : curY;
    const nz = vals.Z !== undefined ? (absMode ? vals.Z : curZ + vals.Z) : curZ;

    // Active Drilling / Tapping Canned Cycle
    if (activeCycle !== null) {
      if (vals.R !== undefined) {
        cycleR = absMode ? vals.R : curZ + vals.R;
      }
      if (vals.Z !== undefined) {
        cycleZ = absMode ? vals.Z : cycleR + vals.Z;
      }
      if (vals.X !== undefined || vals.Y !== undefined) {
        const rLen = Math.max(0.05, Math.hypot(nx - curX, ny - curY));
        segments.push({
          lineIndex: lineIdx,
          kind: 'rapid',
          a1: curX, b1: curY, c1: retractZ,
          a2: nx, b2: ny, c2: retractZ,
          dur: rLen * 0.35,
        });
        const dLen = Math.max(0.2, Math.abs(cycleR - cycleZ));
        segments.push({
          lineIndex: lineIdx,
          kind: 'drill',
          a1: nx, b1: ny, c1: cycleR,
          a2: nx, b2: ny, c2: cycleZ,
          dur: dLen,
        });
        track(nx, ny, retractZ);
        track(nx, ny, cycleZ);
        curX = nx;
        curY = ny;
        curZ = retractZ;
      }
      continue;
    }

    // Arc Moves (G02 / G03)
    if (motion === 'G02' || motion === 'G03') {
      const cw = motion === 'G02';
      let cx = isHeidenhainIso && absMode ? (vals.I !== undefined ? vals.I : curX) : curX + (vals.I ?? 0);
      let cy = isHeidenhainIso && absMode ? (vals.J !== undefined ? vals.J : curY) : curY + (vals.J ?? 0);
      let r = Math.hypot(curX - cx, curY - cy);

      // Handle R-format arcs if I/J omitted
      if (vals.I === undefined && vals.J === undefined && vals.R !== undefined) {
        const chord = Math.hypot(nx - curX, ny - curY);
        const absR = Math.abs(vals.R);
        if (chord > 1e-6 && absR >= chord / 2) {
          const h = Math.sqrt(Math.max(0, absR * absR - (chord / 2) * (chord / 2)));
          const mx = (curX + nx) / 2;
          const my = (curY + ny) / 2;
          const sign = (cw ? -1 : 1) * (vals.R > 0 ? 1 : -1);
          cx = mx - ((ny - curY) / chord) * h * sign;
          cy = my + ((nx - curX) / chord) * h * sign;
          r = absR;
        }
      }

      if (r > 1e-6) {
        const isFull = Math.abs(nx - curX) < 1e-5 && Math.abs(ny - curY) < 1e-5;
        const startAng = Math.atan2(curY - cy, curX - cx);
        let sweep = 0;
        if (isFull) {
          sweep = cw ? -Math.PI * 2 : Math.PI * 2;
        } else {
          const endAng = Math.atan2(ny - cy, nx - cx);
          sweep = endAng - startAng;
          if (cw && sweep >= 0) sweep -= Math.PI * 2;
          if (!cw && sweep <= 0) sweep += Math.PI * 2;
        }
        const arcLen = Math.max(0.05, Math.abs(sweep) * r);
        segments.push({
          lineIndex: lineIdx,
          kind: 'arc',
          a1: curX, b1: curY, c1: curZ,
          a2: nx, b2: ny, c2: nz,
          cx, cy, r, startAng, sweepAng: sweep, cw,
          dur: arcLen,
        });
        track(curX, curY, curZ);
        track(nx, ny, nz);
        if (isFull) {
          track(cx - r, cy - r, nz);
          track(cx + r, cy + r, nz);
        }
        curX = nx; curY = ny; curZ = nz;
        continue;
      }
    }

    // Rapid / Linear Moves
    const dist = Math.hypot(nx - curX, ny - curY, nz - curZ);
    if (dist > 1e-6) {
      const isRapid = motion === 'G00';
      segments.push({
        lineIndex: lineIdx,
        kind: isRapid ? 'rapid' : 'linear',
        a1: curX, b1: curY, c1: curZ,
        a2: nx, b2: ny, c2: nz,
        dur: isRapid ? Math.max(0.05, dist) * 0.35 : Math.max(0.05, dist),
      });
      track(curX, curY, curZ);
      track(nx, ny, nz);
      curX = nx; curY = ny; curZ = nz;
      if (isRapid) retractZ = curZ;
    }
  }

  if (!Number.isFinite(bounds.minX)) {
    bounds.minX = 0; bounds.maxX = 1;
    bounds.minY = 0; bounds.maxY = 1;
    bounds.minZ = -0.5; bounds.maxZ = 0.5;
  }

  const totalDur = segments.reduce((acc, s) => acc + s.dur, 0) || 1;
  return { segments, totalDur, bounds, isLathe };
}