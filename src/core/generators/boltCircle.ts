import type { DrillCycleType, ToolpathOperation } from '../ir';

export interface BoltCircleParams {
  toolNumber: number;
  toolDiameter: number;
  centerX: number;
  centerY: number;
  boltCircleDiameter: number;
  holeCount: number;
  startAngleDeg: number;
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

export function generateBoltCircle(p: BoltCircleParams): ToolpathOperation {
  if (p.holeCount < 1) throw new Error('Hole count must be at least 1.');
  if (p.zBottom >= p.rPlane) throw new Error('Z Bottom must be lower than R-Plane.');

  const radius = p.boltCircleDiameter / 2;
  const holes: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < p.holeCount; i++) {
    const deg = p.startAngleDeg + (360 / p.holeCount) * i;
    const rad = (deg * Math.PI) / 180;
    holes.push({
      x: p.centerX + radius * Math.cos(rad),
      y: p.centerY + radius * Math.sin(rad),
    });
  }

  return {
    name: `BOLT CIRCLE ${p.holeCount}X BCD ${p.boltCircleDiameter}`,
    datumX: p.centerX,
    datumY: p.centerY,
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
      { type: 'comment', text: `BHC CENTER X${p.centerX} Y${p.centerY} DIA ${p.boltCircleDiameter}` },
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