import type { IRCommand, ToolpathOperation } from '../ir';

export interface CircularPocketParams {
  toolNumber: number;
  toolDiameter: number;
  centerX: number;
  centerY: number;
  pocketDiameter: number;
  zTop: number;
  zBottom: number;
  stepDown: number;
  stepOverPercent: number; // e.g., 45%
  finishAllowance: number; // Radial stock left for finish pass
  safeZ: number;
  rPlane: number;
  rpm: number;
  feedXY: number;
  feedPlunge: number;
  climb: boolean;          // true = CCW (G03) inside pocket
  coolant: 'flood' | 'mist' | 'off';
}

export function generateCircularPocket(p: CircularPocketParams): ToolpathOperation {
  if (p.pocketDiameter <= p.toolDiameter) {
    throw new Error('Pocket diameter must be larger than tool diameter.');
  }
  if (p.zBottom >= p.zTop) {
    throw new Error('Z Bottom must be below Z Top.');
  }
  if (p.stepDown <= 0) {
    throw new Error('Stepdown must be greater than 0.');
  }

  const cw = !p.climb; // Climb milling an internal pocket is CCW (G03)
  const maxRadius = (p.pocketDiameter - p.toolDiameter) / 2;
  const roughRadius = Math.max(0, maxRadius - p.finishAllowance);
  const stepOver = Math.max(0.005, p.toolDiameter * (p.stepOverPercent / 100));
  const helixRadius = Math.min(roughRadius, p.toolDiameter * 0.35);

  const commands: IRCommand[] = [
    {
      type: 'toolChange',
      toolNumber: p.toolNumber,
      hOffset: p.toolNumber,
      dOffset: p.toolNumber,
      description: `${p.toolDiameter} ENDMILL`,
    },
    { type: 'spindle', rpm: p.rpm, dir: 'cw' },
    { type: 'coolant', mode: p.coolant },
    { type: 'comment', text: `CIRCULAR POCKET DIA ${p.pocketDiameter} DEPTH ${p.zBottom}` },
    { type: 'rapid', x: p.centerX, y: p.centerY },
    { type: 'rapid', z: p.rPlane },
  ];

  // Calculate Z levels
  const zLevels: number[] = [];
  let z = p.zTop;
  while (z > p.zBottom + 1e-6) {
    z = Math.max(p.zBottom, z - p.stepDown);
    zLevels.push(z);
  }

  let currentZ = p.rPlane;

  for (const levelZ of zLevels) {
    commands.push({ type: 'comment', text: `ROUGH PASS Z=${levelZ.toFixed(4)}` });

    // 1. Helical entry down to current Z level (or straight plunge if pocket is very tight)
    if (helixRadius > 0.005) {
      commands.push({ type: 'linear', x: p.centerX + helixRadius, y: p.centerY, feed: p.feedXY });
      commands.push({
        type: 'arc',
        cw,
        x: p.centerX + helixRadius,
        y: p.centerY,
        z: levelZ,
        cx: p.centerX,
        cy: p.centerY,
        feed: p.feedPlunge,
      });
      // Flat cleanup circle at bottom of helix
      commands.push({
        type: 'arc',
        cw,
        x: p.centerX + helixRadius,
        y: p.centerY,
        cx: p.centerX,
        cy: p.centerY,
        feed: p.feedXY,
      });
    } else {
      commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });
    }
    currentZ = levelZ;

    // 2. Concentric outward roughing rings
    let r = helixRadius;
    while (r < roughRadius - 1e-6) {
      r = Math.min(roughRadius, r + stepOver);
      commands.push({ type: 'linear', x: p.centerX + r, y: p.centerY, feed: p.feedXY });
      commands.push({
        type: 'arc',
        cw,
        x: p.centerX + r,
        y: p.centerY,
        cx: p.centerX,
        cy: p.centerY,
        feed: p.feedXY,
      });
    }

    // Return to center before next Z ramp
    commands.push({ type: 'linear', x: p.centerX, y: p.centerY, feed: p.feedXY });
  }

  // 3. Full-depth finish pass (with lead-in/lead-out)
  if (p.finishAllowance > 0 && currentZ === p.zBottom) {
    commands.push({ type: 'comment', text: 'FINISH WALL PASS' });
    const leadStart = Math.max(0, maxRadius - p.toolDiameter * 0.25);
    commands.push({ type: 'linear', x: p.centerX + leadStart, y: p.centerY, feed: p.feedXY });
    commands.push({ type: 'linear', x: p.centerX + maxRadius, y: p.centerY, feed: p.feedXY * 0.8 });
    commands.push({
      type: 'arc',
      cw,
      x: p.centerX + maxRadius,
      y: p.centerY,
      cx: p.centerX,
      cy: p.centerY,
      feed: p.feedXY * 0.8,
    });
    commands.push({ type: 'linear', x: p.centerX, y: p.centerY, feed: p.feedXY });
  }

  commands.push({ type: 'rapid', z: p.safeZ });

  return {
    name: `CIRC POCKET DIA ${p.pocketDiameter}`,
    datumX: p.centerX,
    datumY: p.centerY,
    safeZ: p.safeZ,
    commands,
  };
}