import type { IRCommand, ToolpathOperation } from '../ir';

export interface FacingParams {
  toolNumber: number;
  toolDiameter: number;
  startX: number;         // Bottom-left stock corner X
  startY: number;         // Bottom-left stock corner Y
  lengthX: number;        // Stock length along X
  widthY: number;         // Stock width along Y
  zTop: number;
  zBottom: number;
  stepDown: number;
  stepOverPercent: number; // e.g., 70%
  overtravel: number;      // Extra clearance past stock edge
  mode: 'zigzag' | 'oneway';
  safeZ: number;
  rPlane: number;
  rpm: number;
  feedXY: number;
  feedPlunge: number;
  coolant: 'flood' | 'mist' | 'off';
}

export function generateFacing(p: FacingParams): ToolpathOperation {
  if (p.lengthX <= 0 || p.widthY <= 0) throw new Error('Stock X and Y dimensions must be > 0.');
  if (p.zBottom >= p.zTop) throw new Error('Z Bottom must be below Z Top.');
  if (p.stepDown <= 0) throw new Error('Stepdown must be > 0.');

  const stepOver = Math.max(0.01, p.toolDiameter * (p.stepOverPercent / 100));
  const passCount = Math.max(1, Math.ceil(p.widthY / stepOver));
  const dy = p.widthY / passCount;

  const xLeft = p.startX - p.toolDiameter / 2 - p.overtravel;
  const xRight = p.startX + p.lengthX + p.toolDiameter / 2 + p.overtravel;

  const zLevels: number[] = [];
  let z = p.zTop;
  while (z > p.zBottom + 1e-6) {
    z = Math.max(p.zBottom, z - p.stepDown);
    zLevels.push(z);
  }

  const commands: IRCommand[] = [
    {
      type: 'toolChange',
      toolNumber: p.toolNumber,
      hOffset: p.toolNumber,
      dOffset: p.toolNumber,
      description: `${p.toolDiameter} FACE MILL`,
    },
    { type: 'spindle', rpm: p.rpm, dir: 'cw' },
    { type: 'coolant', mode: p.coolant },
    { type: 'comment', text: `FACE ${p.lengthX} X ${p.widthY} (${p.mode.toUpperCase()})` },
  ];

  for (const levelZ of zLevels) {
    commands.push({ type: 'comment', text: `FACE LEVEL Z=${levelZ.toFixed(4)}` });

    let goingRight = true;
    for (let i = 0; i < passCount; i++) {
      const y = p.startY + dy * (i + 0.5);

      if (i === 0 || p.mode === 'oneway') {
        commands.push({ type: 'rapid', x: xLeft, y });
        commands.push({ type: 'rapid', z: p.rPlane });
        commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });
        commands.push({ type: 'linear', x: xRight, y, feed: p.feedXY });
        if (p.mode === 'oneway') {
          commands.push({ type: 'rapid', z: p.rPlane });
        }
        goingRight = false;
      } else {
        // Zig-zag: feed across Y while clear of part, then cut back
        commands.push({ type: 'linear', y, feed: p.feedXY });
        commands.push({ type: 'linear', x: goingRight ? xRight : xLeft, y, feed: p.feedXY });
        goingRight = !goingRight;
      }
    }

    commands.push({ type: 'rapid', z: p.safeZ });
  }

  return {
    name: `FACE ${p.lengthX}X${p.widthY}`,
    datumX: p.startX,
    datumY: p.startY,
    safeZ: p.safeZ,
    commands,
  };
}