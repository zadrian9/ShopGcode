import type { DrillCycleType, ToolpathOperation } from '../ir';

export type HolePatternMode = 'grid' | 'line' | 'manual';

export interface HolePatternParams {
  patternMode: HolePatternMode;
  toolNumber: number;
  toolDiameter: number;
  // Grid & Line
  startX: number;
  startY: number;
  colsX: number;
  rowsY: number;
  spacingX: number;
  spacingY: number;
  holeCount: number;     // Line mode
  lineSpacing: number;   // Line mode
  angleDeg: number;      // Rotation for grid or angle for line
  // Manual XY list (one "X, Y" pair per line)
  manualCoordsText: string;
  // Canned Cycle params
  cycle: DrillCycleType;
  zTop: number;
  zBottom: number;
  rPlane: number;
  safeZ: number;
  peckQ: number;
  dwellP: number;
  rpm: number;
  feed: number;
  coolant: 'flood' | 'mist' | 'off';
}

export function generateHolePattern(p: HolePatternParams): ToolpathOperation {
  if (p.zBottom >= p.rPlane) throw new Error('Z Bottom must be lower than R-Plane.');

  const holes: Array<{ x: number; y: number }> = [];
  const rad = (p.angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  if (p.patternMode === 'grid') {
    if (p.colsX < 1 || p.rowsY < 1) throw new Error('Grid rows and columns must be at least 1.');
    for (let r = 0; r < p.rowsY; r++) {
      // Serpentine ordering saves rapid travel time
      const rev = r % 2 === 1;
      for (let cIdx = 0; cIdx < p.colsX; cIdx++) {
        const c = rev ? p.colsX - 1 - cIdx : cIdx;
        const lx = c * p.spacingX;
        const ly = r * p.spacingY;
        holes.push({
          x: p.startX + lx * cos - ly * sin,
          y: p.startY + lx * sin + ly * cos,
        });
      }
    }
  } else if (p.patternMode === 'line') {
    if (p.holeCount < 1) throw new Error('Hole count must be at least 1.');
    for (let i = 0; i < p.holeCount; i++) {
      holes.push({
        x: p.startX + i * p.lineSpacing * cos,
        y: p.startY + i * p.lineSpacing * sin,
      });
    }
  } else {
    // Manual XY list: supports "1.25, 2.5" or "1.25 2.5" or "X1.25 Y2.5"
    const lines = p.manualCoordsText.split(/\r?\n/);
    for (const raw of lines) {
      const cleaned = raw.replace(/[XYxy]/g, ' ').trim();
      if (!cleaned) continue;
      const parts = cleaned.split(/[\s,;]+/).map(Number).filter((n) => !Number.isNaN(n));
      if (parts.length >= 2) {
        holes.push({ x: parts[0], y: parts[1] });
      }
    }
    if (holes.length === 0) {
      throw new Error('Enter at least one valid X, Y coordinate pair (e.g., 1.0, 2.5).');
    }
  }

  const label =
    p.patternMode === 'grid'
      ? `GRID ${p.colsX}X${p.rowsY} HOLES`
      : p.patternMode === 'line'
      ? `LINE ${p.holeCount}X HOLES`
      : `XY TABLE (${holes.length} HOLES)`;

  return {
    name: label,
    datumX: p.patternMode === 'manual' ? holes[0].x : p.startX,
    datumY: p.patternMode === 'manual' ? holes[0].y : p.startY,
    safeZ: p.safeZ,
    commands: [
      {
        type: 'toolChange',
        toolNumber: p.toolNumber,
        hOffset: p.toolNumber,
        dOffset: p.toolNumber,
        description: `${p.toolDiameter} DRILL/TAP`,
      },
      { type: 'spindle', rpm: p.rpm, dir: 'cw' },
      { type: 'coolant', mode: p.coolant },
      { type: 'comment', text: `${label} (${p.cycle})` },
      {
        type: 'drillCycle',
        cycle: p.cycle,
        holes,
        zBottom: p.zBottom,
        rPlane: p.rPlane,
        retractZ: p.safeZ,
        peckQ: p.peckQ,
        dwellP: p.dwellP,
        feed: p.feed,
        rpm: p.rpm,
      },
      { type: 'rapid', z: p.safeZ },
    ],
  };
}