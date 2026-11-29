import type { IRCommand, ToolpathOperation } from '../ir';

export type EngraveMode = 'linear' | 'circular';
export type LinearAlign = 'left' | 'center' | 'right';
export type ArcPlacement = 'top' | 'bottom' | 'both';
export type ArcRadialAlign = 'center' | 'baseline' | 'top';

export interface EngravingParams {
  mode: EngraveMode;
  text: string;               // Linear text (supports multi-line) or Top/Primary circular text
  bottomText: string;         // Used when mode === 'circular' && arcPlacement === 'both'
  toolNumber: number;
  toolDiameter: number;
  // Shared Typography
  charHeight: number;
  widthScalePct: number;      // 100% = standard aspect ratio
  charSpacingPct: number;     // Extra gap between characters (% of charHeight)
  lineSpacingPct: number;     // Multi-line vertical spacing (% of charHeight, linear mode)
  // Linear Placement
  originX: number;
  originY: number;
  linearAlign: LinearAlign;
  rotationDeg: number;
  mirrorX: boolean;
  mirrorY: boolean;
  // Circular / Arc Placement
  centerX: number;
  centerY: number;
  arcRadius: number;
  arcPlacement: ArcPlacement; // 'top' | 'bottom' | 'both'
  topAngleDeg: number;        // Default 90° (12 o'clock)
  bottomAngleDeg: number;     // Default 270° (6 o'clock)
  arcRadialAlign: ArcRadialAlign;
  // Machining Parameters
  zTop: number;
  zDepth: number;             // Final engraving Z (e.g., -0.005)
  stepDown: number;           // Multi-pass depth increment
  rPlane: number;             // Fast retract clearance between strokes (e.g., 0.05)
  safeZ: number;
  rpm: number;
  feedXY: number;
  feedPlunge: number;
  coolant: 'flood' | 'mist' | 'off';
}

type Stroke = Array<[number, number]>; // Normalized u in [0..1], v in [0..1]

// Crisp single-line CNC vector stick font (A-Z, 0-9, shop symbols)
const STICK_FONT: Record<string, Stroke[]> = {
  ' ': [],
  A: [[[0, 0], [0.5, 1], [1, 0]], [[0.2, 0.35], [0.8, 0.35]]],
  B: [
    [[0, 0], [0, 1], [0.65, 1], [0.88, 0.92], [0.95, 0.76], [0.88, 0.6], [0.65, 0.52], [0, 0.52]],
    [[0.65, 0.52], [0.92, 0.44], [1, 0.26], [0.92, 0.08], [0.65, 0], [0, 0]],
  ],
  C: [[[1, 0.8], [0.8, 0.96], [0.5, 1], [0.2, 0.9], [0.04, 0.68], [0.04, 0.32], [0.2, 0.1], [0.5, 0], [0.8, 0.04], [1, 0.2]]],
  D: [[[0, 0], [0, 1], [0.55, 1], [0.85, 0.88], [0.98, 0.65], [0.98, 0.35], [0.85, 0.12], [0.55, 0], [0, 0]]],
  E: [[[1, 1], [0, 1], [0, 0], [1, 0]], [[0, 0.52], [0.78, 0.52]]],
  F: [[[1, 1], [0, 1], [0, 0]], [[0, 0.52], [0.75, 0.52]]],
  G: [
    [[1, 0.8], [0.8, 0.96], [0.5, 1], [0.2, 0.9], [0.04, 0.68], [0.04, 0.32], [0.2, 0.1], [0.5, 0], [0.82, 0.06], [1, 0.24], [1, 0.48], [0.58, 0.48]],
  ],
  H: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0.52], [1, 0.52]]],
  I: [[[0.2, 1], [0.8, 1]], [[0.5, 1], [0.5, 0]], [[0.2, 0], [0.8, 0]]],
  J: [[[0.25, 1], [0.95, 1]], [[0.75, 1], [0.75, 0.25], [0.65, 0.08], [0.42, 0], [0.18, 0.08], [0.05, 0.25]]],
  K: [[[0, 0], [0, 1]], [[0.98, 1], [0, 0.42]], [[0.32, 0.6], [1, 0]]],
  L: [[[0, 1], [0, 0], [1, 0]]],
  M: [[[0, 0], [0, 1], [0.5, 0.32], [1, 1], [1, 0]]],
  N: [[[0, 0], [0, 1], [1, 0], [1, 1]]],
  O: [
    [[0.5, 1], [0.22, 0.92], [0.05, 0.7], [0.05, 0.3], [0.22, 0.08], [0.5, 0], [0.78, 0.08], [0.95, 0.3], [0.95, 0.7], [0.78, 0.92], [0.5, 1]],
  ],
  P: [[[0, 0], [0, 1], [0.65, 1], [0.92, 0.9], [1, 0.72], [0.92, 0.54], [0.65, 0.46], [0, 0.46]]],
  Q: [
    [[0.5, 1], [0.22, 0.92], [0.05, 0.7], [0.05, 0.3], [0.22, 0.08], [0.5, 0], [0.78, 0.08], [0.95, 0.3], [0.95, 0.7], [0.78, 0.92], [0.5, 1]],
    [[0.62, 0.28], [1, 0]],
  ],
  R: [
    [[0, 0], [0, 1], [0.65, 1], [0.92, 0.9], [1, 0.72], [0.92, 0.54], [0.65, 0.46], [0, 0.46]],
    [[0.58, 0.46], [1, 0]],
  ],
  S: [
    [[0.95, 0.84], [0.75, 0.97], [0.46, 1], [0.18, 0.92], [0.06, 0.76], [0.14, 0.6], [0.45, 0.52], [0.82, 0.44], [0.96, 0.28], [0.86, 0.08], [0.54, 0], [0.22, 0.04], [0.04, 0.18]],
  ],
  T: [[[0, 1], [1, 1]], [[0.5, 1], [0.5, 0]]],
  U: [[[0, 1], [0, 0.28], [0.14, 0.08], [0.5, 0], [0.86, 0.08], [1, 0.28], [1, 1]]],
  V: [[[0, 1], [0.5, 0], [1, 1]]],
  W: [[[0, 1], [0.22, 0], [0.5, 0.62], [0.78, 0], [1, 1]]],
  X: [[[0, 1], [1, 0]], [[1, 1], [0, 0]]],
  Y: [[[0, 1], [0.5, 0.5], [1, 1]], [[0.5, 0.5], [0.5, 0]]],
  Z: [[[0, 1], [1, 1], [0, 0], [1, 0]]],
  '0': [
    [[0.5, 1], [0.2, 0.9], [0.06, 0.68], [0.06, 0.32], [0.2, 0.1], [0.5, 0], [0.8, 0.1], [0.94, 0.32], [0.94, 0.68], [0.8, 0.9], [0.5, 1]],
    [[0.2, 0.15], [0.8, 0.85]],
  ],
  '1': [[[0.22, 0.82], [0.55, 1], [0.55, 0]], [[0.2, 0], [0.88, 0]]],
  '2': [[[0.06, 0.78], [0.22, 0.95], [0.52, 1], [0.82, 0.92], [0.95, 0.74], [0.86, 0.54], [0.04, 0], [1, 0]]],
  '3': [
    [[0.08, 0.84], [0.28, 0.98], [0.6, 1], [0.88, 0.88], [0.95, 0.7], [0.82, 0.56], [0.46, 0.52]],
    [[0.46, 0.52], [0.84, 0.44], [0.98, 0.26], [0.86, 0.08], [0.54, 0], [0.22, 0.05], [0.05, 0.18]],
  ],
  '4': [[[0.74, 0], [0.74, 1], [0.04, 0.32], [1, 0.32]]],
  '5': [[[0.92, 1], [0.14, 1], [0.08, 0.56], [0.46, 0.64], [0.8, 0.56], [0.96, 0.36], [0.9, 0.14], [0.64, 0], [0.28, 0.02], [0.06, 0.16]]],
  '6': [
    [[0.88, 0.86], [0.66, 0.98], [0.36, 0.96], [0.12, 0.76], [0.05, 0.42], [0.12, 0.14], [0.42, 0], [0.76, 0.06], [0.95, 0.26], [0.9, 0.48], [0.66, 0.6], [0.32, 0.58], [0.08, 0.42]],
  ],
  '7': [[[0.04, 1], [1, 1], [0.32, 0]]],
  '8': [
    [[0.5, 0.54], [0.2, 0.62], [0.1, 0.78], [0.22, 0.94], [0.5, 1], [0.78, 0.94], [0.9, 0.78], [0.8, 0.62], [0.5, 0.54], [0.16, 0.44], [0.05, 0.24], [0.18, 0.06], [0.5, 0], [0.82, 0.06], [0.95, 0.24], [0.84, 0.44], [0.5, 0.54]],
  ],
  '9': [
    [[0.12, 0.14], [0.34, 0.02], [0.64, 0.04], [0.88, 0.24], [0.95, 0.58], [0.88, 0.86], [0.58, 1], [0.24, 0.94], [0.06, 0.74], [0.12, 0.52], [0.36, 0.42], [0.7, 0.44], [0.92, 0.58]],
  ],
  '-': [[[0.15, 0.5], [0.85, 0.5]]],
  '_': [[[0, 0], [1, 0]]],
  '.': [[[0.44, 0.08], [0.56, 0.08], [0.56, 0], [0.44, 0], [0.44, 0.08]]],
  ',': [[[0.55, 0.1], [0.4, -0.14]]],
  ':': [
    [[0.44, 0.72], [0.56, 0.72], [0.56, 0.62], [0.44, 0.62], [0.44, 0.72]],
    [[0.44, 0.14], [0.56, 0.14], [0.56, 0.04], [0.44, 0.04], [0.44, 0.14]],
  ],
  '/': [[[0.1, 0], [0.9, 1]]],
  '\\': [[[0.1, 1], [0.9, 0]]],
  '+': [[[0.1, 0.5], [0.9, 0.5]], [[0.5, 0.15], [0.5, 0.85]]],
  '=': [[[0.1, 0.64], [0.9, 0.64]], [[0.1, 0.36], [0.9, 0.36]]],
  '(': [[[0.72, 1], [0.42, 0.76], [0.34, 0.5], [0.42, 0.24], [0.72, 0]]],
  ')': [[[0.28, 1], [0.58, 0.76], [0.66, 0.5], [0.58, 0.24], [0.28, 0]]],
  '#': [[[0.3, 0], [0.42, 1]], [[0.62, 0], [0.74, 1]], [[0.08, 0.68], [0.94, 0.68]], [[0.04, 0.32], [0.9, 0.32]]],
  '*': [[[0.5, 0.2], [0.5, 0.8]], [[0.2, 0.35], [0.8, 0.65]], [[0.8, 0.35], [0.2, 0.65]]],
  '!': [[[0.5, 1], [0.5, 0.28]], [[0.45, 0.08], [0.55, 0.08], [0.55, 0], [0.45, 0], [0.45, 0.08]]],
  '°': [[[0.5, 1], [0.36, 0.92], [0.36, 0.78], [0.5, 0.7], [0.64, 0.78], [0.64, 0.92], [0.5, 1]]],
  "'": [[[0.5, 1], [0.5, 0.74]]],
  '"': [[[0.35, 1], [0.35, 0.74]], [[0.65, 1], [0.65, 0.74]]],
};

function getGlyph(ch: string): Stroke[] {
  const upper = ch.toUpperCase();
  return STICK_FONT[upper] ?? STICK_FONT[' '];
}

// Subdivide long horizontal/diagonal strokes so circular/arc text curves smoothly around small radii
function subdivideStroke(stroke: Stroke, maxSegU = 0.22): Stroke {
  if (stroke.length < 2) return stroke;
  const out: Stroke = [stroke[0]];
  for (let i = 1; i < stroke.length; i++) {
    const [u1, v1] = stroke[i - 1];
    const [u2, v2] = stroke[i];
    const dist = Math.hypot(u2 - u1, v2 - v1);
    const steps = Math.max(1, Math.ceil(dist / maxSegU));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      out.push([u1 + (u2 - u1) * t, v1 + (v2 - v1) * t]);
    }
  }
  return out;
}

export function generateEngraving(p: EngravingParams): ToolpathOperation {
  if (p.charHeight <= 0) throw new Error('Character height must be greater than 0.');
  if (p.zDepth >= p.zTop) throw new Error('Engraving Z Depth must be below Z Top.');
  if (p.stepDown <= 0) throw new Error('Stepdown must be greater than 0.');

  const primaryClean = p.text.trim();
  const bottomClean = p.bottomText.trim();
  if (p.mode === 'linear' && primaryClean.length === 0) {
    throw new Error('Enter text to engrave.');
  }
  if (p.mode === 'circular') {
    if (p.arcRadius <= p.charHeight * 0.6) {
      throw new Error('Arc Radius must be larger than 60% of Character Height.');
    }
    if (p.arcPlacement === 'top' && primaryClean.length === 0) throw new Error('Enter Top Arc text to engrave.');
    if (p.arcPlacement === 'bottom' && primaryClean.length === 0) throw new Error('Enter Bottom Arc text to engrave.');
    if (p.arcPlacement === 'both' && primaryClean.length === 0 && bottomClean.length === 0) {
      throw new Error('Enter Top and/or Bottom Arc text to engrave.');
    }
  }

  const charW = p.charHeight * 0.65 * (p.widthScalePct / 100);
  const charGap = p.charHeight * (p.charSpacingPct / 100);
  const charStep = charW + charGap;

  // World-space polylines to engrave
  const worldStrokes: Array<Array<{ x: number; y: number }>> = [];
  const cadPreview: Array<{ points: Array<{ x: number; y: number }>; closed: boolean }> = [];

  if (p.mode === 'linear') {
    const textLines = p.text.split(/\r?\n/);
    const lineStep = p.charHeight * (1 + p.lineSpacingPct / 100);
    const rotRad = (p.rotationDeg * Math.PI) / 180;
    const cosR = Math.cos(rotRad);
    const sinR = Math.sin(rotRad);
    const mx = p.mirrorX ? -1 : 1;
    const my = p.mirrorY ? -1 : 1;

    textLines.forEach((lineStr, lineIdx) => {
      if (lineStr.length === 0) return;
      const lineWidth = (lineStr.length - 1) * charStep + charW;
      const startXOffset =
        p.linearAlign === 'center' ? -lineWidth / 2 : p.linearAlign === 'right' ? -lineWidth : 0;
      const baseYOffset = -lineIdx * lineStep;

      for (let i = 0; i < lineStr.length; i++) {
        const glyph = getGlyph(lineStr[i]);
        const charBaseX = startXOffset + i * charStep;
        for (const stroke of glyph) {
          if (stroke.length < 2) continue;
          const pts = stroke.map(([u, v]) => {
            const lx = (charBaseX + u * charW) * mx;
            const ly = (baseYOffset + v * p.charHeight) * my;
            return {
              x: p.originX + lx * cosR - ly * sinR,
              y: p.originY + lx * sinR + ly * cosR,
            };
          });
          worldStrokes.push(pts);
        }
      }
    });
  } else {
    // Circular / Arc Engraving
    const vRef = p.arcRadialAlign === 'baseline' ? 0 : p.arcRadialAlign === 'top' ? 1 : 0.5;

    const addArcText = (str: string, isTop: boolean, centerAngleDeg: number) => {
      const trimmed = str.replace(/\r?\n/g, ' ');
      if (trimmed.length === 0) return;
      const totalArcLen = (trimmed.length - 1) * charStep + charW;
      const centerRad = (centerAngleDeg * Math.PI) / 180;

      for (let i = 0; i < trimmed.length; i++) {
        const glyph = getGlyph(trimmed[i]);
        const charCenterS = i * charStep + charW / 2 - totalArcLen / 2;

        for (const rawStroke of glyph) {
          if (rawStroke.length < 2) continue;
          const smooth = subdivideStroke(rawStroke);
          const pts = smooth.map(([u, v]) => {
            const s = charCenterS + (u - 0.5) * charW;
            const dy = (v - vRef) * p.charHeight;
            // Top of circle: reads L->R clockwise (theta decreases as s increases), upright points OUTWARD (+dy)
            // Bottom of circle: reads L->R counter-clockwise (theta increases as s increases), upright points INWARD (-dy)
            const theta = isTop ? centerRad - s / p.arcRadius : centerRad + s / p.arcRadius;
            const r = isTop ? p.arcRadius + dy : p.arcRadius - dy;
            return {
              x: p.centerX + r * Math.cos(theta),
              y: p.centerY + r * Math.sin(theta),
            };
          });
          worldStrokes.push(pts);
        }
      }
    };

    if (p.arcPlacement === 'top') {
      addArcText(p.text, true, p.topAngleDeg);
    } else if (p.arcPlacement === 'bottom') {
      addArcText(p.text, false, p.bottomAngleDeg);
    } else {
      addArcText(p.text, true, p.topAngleDeg);
      addArcText(p.bottomText, false, p.bottomAngleDeg);
    }

    // Add pitch-circle reference ring in Backplotter purple overlay
    const ringPts: Array<{ x: number; y: number }> = [];
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      ringPts.push({ x: p.centerX + p.arcRadius * Math.cos(a), y: p.centerY + p.arcRadius * Math.sin(a) });
    }
    cadPreview.push({ points: ringPts, closed: true });
  }

  if (worldStrokes.length === 0) {
    throw new Error('No engravable characters found in the entered text.');
  }

  // Build Z pass depths
  const zLevels: number[] = [];
  let z = p.zTop;
  while (z > p.zDepth + 1e-6) {
    z = Math.max(p.zDepth, z - p.stepDown);
    zLevels.push(z);
  }

  const labelText =
    p.mode === 'circular' && p.arcPlacement === 'both'
      ? `${p.text.trim()} / ${p.bottomText.trim()}`
      : p.text.trim().replace(/\r?\n/g, ' ');

  const commands: IRCommand[] = [
    {
      type: 'toolChange',
      toolNumber: p.toolNumber,
      hOffset: p.toolNumber,
      dOffset: p.toolNumber,
      description: `${p.toolDiameter} ENGRAVER`,
    },
    { type: 'spindle', rpm: p.rpm, dir: 'cw' },
    { type: 'coolant', mode: p.coolant },
    {
      type: 'comment',
      text: `${p.mode === 'circular' ? `ARC (${p.arcPlacement})` : 'LINEAR'} ENGRAVE: ${labelText.slice(0, 32)}`,
    },
  ];

  for (const levelZ of zLevels) {
    commands.push({ type: 'comment', text: `ENGRAVE PASS Z=${levelZ.toFixed(4)}` });
    for (const stroke of worldStrokes) {
      commands.push({ type: 'rapid', x: stroke[0].x, y: stroke[0].y });
      commands.push({ type: 'rapid', z: p.rPlane });
      commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });
      for (let i = 1; i < stroke.length; i++) {
        commands.push({ type: 'linear', x: stroke[i].x, y: stroke[i].y, feed: p.feedXY });
      }
      commands.push({ type: 'rapid', z: p.rPlane });
    }
  }
  commands.push({ type: 'rapid', z: p.safeZ });

  return {
    name: `ENGRAVE: ${labelText.slice(0, 18) || 'TEXT'}`,
    datumX: p.mode === 'circular' ? p.centerX : p.originX,
    datumY: p.mode === 'circular' ? p.centerY : p.originY,
    safeZ: p.safeZ,
    commands,
    cadPreview: cadPreview.length > 0 ? cadPreview : undefined,
  };
}