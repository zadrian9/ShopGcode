import type { IRCommand, ToolpathOperation } from '../ir';

export interface RectPocketParams {
  toolNumber: number;
  toolDiameter: number;
  centerX: number;
  centerY: number;
  lengthX: number;
  widthY: number;
  cornerRadius: number;
  zTop: number;
  zBottom: number;
  stepDown: number;
  stepOverPercent: number;
  finishAllowance: number;
  safeZ: number;
  rPlane: number;
  rpm: number;
  feedXY: number;
  feedPlunge: number;
  climb: boolean;
  coolant: 'flood' | 'mist' | 'off';
}

function emitRoundedRectLoop(
  commands: IRCommand[],
  cx: number,
  cy: number,
  hx: number,
  hy: number,
  cr: number,
  cw: boolean,
  feed: number
) {
  // Handle degenerate center slot (hx === 0 or hy === 0)
  if (hy <= 1e-5) {
    commands.push({ type: 'linear', x: cx - hx, y: cy, feed });
    commands.push({ type: 'linear', x: cx + hx, y: cy, feed });
    commands.push({ type: 'linear', x: cx, y: cy, feed });
    return;
  }
  if (hx <= 1e-5) {
    commands.push({ type: 'linear', x: cx, y: cy - hy, feed });
    commands.push({ type: 'linear', x: cx, y: cy + hy, feed });
    commands.push({ type: 'linear', x: cx, y: cy, feed });
    return;
  }

  const r = Math.min(Math.max(0, cr), hx, hy);
  // Start at bottom-center (cx, cy - hy)
  commands.push({ type: 'linear', x: cx, y: cy - hy, feed });

  if (!cw) {
    // CCW (Climb inside pocket)
    commands.push({ type: 'linear', x: cx + hx - r, y: cy - hy, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: false, x: cx + hx, y: cy - hy + r, cx: cx + hx - r, cy: cy - hy + r, feed });
    commands.push({ type: 'linear', x: cx + hx, y: cy + hy - r, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: false, x: cx + hx - r, y: cy + hy, cx: cx + hx - r, cy: cy + hy - r, feed });
    commands.push({ type: 'linear', x: cx - hx + r, y: cy + hy, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: false, x: cx - hx, y: cy + hy - r, cx: cx - hx + r, cy: cy + hy - r, feed });
    commands.push({ type: 'linear', x: cx - hx, y: cy - hy + r, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: false, x: cx - hx + r, y: cy - hy, cx: cx - hx + r, cy: cy - hy + r, feed });
    commands.push({ type: 'linear', x: cx, y: cy - hy, feed });
  } else {
    // CW (Conventional inside pocket)
    commands.push({ type: 'linear', x: cx - hx + r, y: cy - hy, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: true, x: cx - hx, y: cy - hy + r, cx: cx - hx + r, cy: cy - hy + r, feed });
    commands.push({ type: 'linear', x: cx - hx, y: cy + hy - r, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: true, x: cx - hx + r, y: cy + hy, cx: cx - hx + r, cy: cy + hy - r, feed });
    commands.push({ type: 'linear', x: cx + hx - r, y: cy + hy, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: true, x: cx + hx, y: cy + hy - r, cx: cx + hx - r, cy: cy + hy - r, feed });
    commands.push({ type: 'linear', x: cx + hx, y: cy - hy + r, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: true, x: cx + hx - r, y: cy - hy, cx: cx + hx - r, cy: cy - hy + r, feed });
    commands.push({ type: 'linear', x: cx, y: cy - hy, feed });
  }
}

export function generateRectPocket(p: RectPocketParams): ToolpathOperation {
  if (p.lengthX <= p.toolDiameter || p.widthY <= p.toolDiameter) {
    throw new Error('Pocket Length and Width must both be larger than tool diameter.');
  }
  if (p.zBottom >= p.zTop) throw new Error('Z Bottom must be below Z Top.');
  if (p.stepDown <= 0) throw new Error('Stepdown must be > 0.');

  const cw = !p.climb;
  const toolR = p.toolDiameter / 2;
  const finishHX = (p.lengthX - p.toolDiameter) / 2;
  const finishHY = (p.widthY - p.toolDiameter) / 2;
  const finishCR = Math.max(0, p.cornerRadius - toolR);

  const roughHX = Math.max(0, finishHX - p.finishAllowance);
  const roughHY = Math.max(0, finishHY - p.finishAllowance);
  const stepOver = Math.max(0.01, p.toolDiameter * (p.stepOverPercent / 100));

  // Build concentric inset loops from outside in, then reverse to cut inside-out
  const loops: Array<{ hx: number; hy: number; cr: number }> = [];
  let curHX = roughHX;
  let curHY = roughHY;
  let offset = 0;

  while (true) {
    loops.push({ hx: curHX, hy: curHY, cr: Math.max(0, finishCR - offset) });
    if (curHX === 0 || curHY === 0) break;
    curHX = Math.max(0, curHX - stepOver);
    curHY = Math.max(0, curHY - stepOver);
    offset += stepOver;
  }
  loops.reverse();

  const helixR = Math.min(roughHX, roughHY, p.toolDiameter * 0.35);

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
      description: `${p.toolDiameter} ENDMILL`,
    },
    { type: 'spindle', rpm: p.rpm, dir: 'cw' },
    { type: 'coolant', mode: p.coolant },
    { type: 'comment', text: `RECT POCKET ${p.lengthX} X ${p.widthY} R${p.cornerRadius}` },
    { type: 'rapid', x: p.centerX, y: p.centerY },
    { type: 'rapid', z: p.rPlane },
  ];

  for (const levelZ of zLevels) {
    commands.push({ type: 'comment', text: `ROUGH Z=${levelZ.toFixed(4)}` });

    if (helixR > 0.005) {
      commands.push({ type: 'linear', x: p.centerX + helixR, y: p.centerY, feed: p.feedXY });
      commands.push({
        type: 'arc',
        cw,
        x: p.centerX + helixR,
        y: p.centerY,
        z: levelZ,
        cx: p.centerX,
        cy: p.centerY,
        feed: p.feedPlunge,
      });
      commands.push({
        type: 'arc',
        cw,
        x: p.centerX + helixR,
        y: p.centerY,
        cx: p.centerX,
        cy: p.centerY,
        feed: p.feedXY,
      });
    } else {
      commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });
    }

    for (const lp of loops) {
      emitRoundedRectLoop(commands, p.centerX, p.centerY, lp.hx, lp.hy, lp.cr, cw, p.feedXY);
    }

    commands.push({ type: 'linear', x: p.centerX, y: p.centerY, feed: p.feedXY });
  }

  if (p.finishAllowance > 0) {
    commands.push({ type: 'comment', text: 'FINISH WALL PASS' });
    emitRoundedRectLoop(commands, p.centerX, p.centerY, finishHX, finishHY, finishCR, cw, p.feedXY * 0.8);
    commands.push({ type: 'linear', x: p.centerX, y: p.centerY, feed: p.feedXY });
  }

  commands.push({ type: 'rapid', z: p.safeZ });

  return {
    name: `RECT POCKET ${p.lengthX}X${p.widthY}`,
    datumX: p.centerX,
    datumY: p.centerY,
    safeZ: p.safeZ,
    commands,
  };
}