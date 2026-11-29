import type { IRCommand, ToolpathOperation } from '../ir';

export type BossChamferMode = 'circular-boss' | 'rect-boss' | 'chamfer';
export type ChamferShape = 'rectangle' | 'circle';
export type ChamferSide = 'outside' | 'inside';

export interface BossChamferParams {
  mode: BossChamferMode;
  toolNumber: number;
  toolDiameter: number;
  centerX: number;
  centerY: number;
  // Circular Boss
  stockDiameter: number;
  bossDiameter: number;
  // Rectangular Boss
  stockLengthX: number;
  stockWidthY: number;
  bossLengthX: number;
  bossWidthY: number;
  bossCornerRadius: number;
  // Edge Chamfering
  chamferShape: ChamferShape;
  chamferSide: ChamferSide;
  chamferWidth: number;       // Desired chamfer leg width (e.g., 0.030")
  chamferAngleDeg: number;    // Tool included angle (90°, 82°, 60°)
  chamferTipDia: number;      // Flat tip diameter of chamfer mill (0 = pointed)
  chamferTipOffset: number;   // Extra engagement past tip so flute cuts cleanly
  // Machining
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

function makeCirclePreview(cx: number, cy: number, r: number, segs = 48) {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return { points: pts, closed: true };
}

function makeRoundedRectPreview(cx: number, cy: number, lx: number, wy: number, cr: number) {
  const hx = lx / 2;
  const hy = wy / 2;
  const r = Math.min(Math.max(0, cr), hx, hy);
  const pts: Array<{ x: number; y: number }> = [];
  const corners = [
    { cx: cx + hx - r, cy: cy - hy + r, a0: -Math.PI / 2, a1: 0 },
    { cx: cx + hx - r, cy: cy + hy - r, a0: 0, a1: Math.PI / 2 },
    { cx: cx - hx + r, cy: cy + hy - r, a0: Math.PI / 2, a1: Math.PI },
    { cx: cx - hx + r, cy: cy - hy + r, a0: Math.PI, a1: Math.PI * 1.5 },
  ];
  for (const c of corners) {
    if (r < 1e-4) {
      pts.push({ x: c.cx, y: c.cy });
    } else {
      for (let s = 0; s <= 6; s++) {
        const a = c.a0 + ((c.a1 - c.a0) * s) / 6;
        pts.push({ x: c.cx + r * Math.cos(a), y: c.cy + r * Math.sin(a) });
      }
    }
  }
  return { points: pts, closed: true };
}

// Emits a rounded rectangle loop (CW = external climb, CCW = internal climb) with smooth lead-in/out
function emitRoundedRectContour(
  commands: IRCommand[],
  cx: number,
  cy: number,
  hx: number,
  hy: number,
  cr: number,
  cw: boolean,
  feed: number,
  leadOffset: number
) {
  const r = Math.min(Math.max(0, cr), hx, hy);
  const startX = cx;
  const startY = cy - hy;
  // Lead-in perpendicular to bottom edge (outside for CW/outside, inside for CCW/inside)
  const leadY = startY + (cw ? -leadOffset : leadOffset);

  if (leadOffset > 1e-4) {
    commands.push({ type: 'linear', x: startX, y: leadY, feed });
  }
  commands.push({ type: 'linear', x: startX, y: startY, feed });

  if (cw) {
    // CW: bottom-center -> bottom-left -> top-left -> top-right -> bottom-right -> bottom-center
    commands.push({ type: 'linear', x: cx - hx + r, y: cy - hy, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: true, x: cx - hx, y: cy - hy + r, cx: cx - hx + r, cy: cy - hy + r, feed });
    commands.push({ type: 'linear', x: cx - hx, y: cy + hy - r, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: true, x: cx - hx + r, y: cy + hy, cx: cx - hx + r, cy: cy + hy - r, feed });
    commands.push({ type: 'linear', x: cx + hx - r, y: cy + hy, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: true, x: cx + hx, y: cy + hy - r, cx: cx + hx - r, cy: cy + hy - r, feed });
    commands.push({ type: 'linear', x: cx + hx, y: cy - hy + r, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: true, x: cx + hx - r, y: cy - hy, cx: cx + hx - r, cy: cy - hy + r, feed });
    commands.push({ type: 'linear', x: startX, y: startY, feed });
  } else {
    // CCW: bottom-center -> bottom-right -> top-right -> top-left -> bottom-left -> bottom-center
    commands.push({ type: 'linear', x: cx + hx - r, y: cy - hy, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: false, x: cx + hx, y: cy - hy + r, cx: cx + hx - r, cy: cy - hy + r, feed });
    commands.push({ type: 'linear', x: cx + hx, y: cy + hy - r, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: false, x: cx + hx - r, y: cy + hy, cx: cx + hx - r, cy: cy + hy - r, feed });
    commands.push({ type: 'linear', x: cx - hx + r, y: cy + hy, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: false, x: cx - hx, y: cy + hy - r, cx: cx - hx + r, cy: cy + hy - r, feed });
    commands.push({ type: 'linear', x: cx - hx, y: cy - hy + r, feed });
    if (r > 1e-4) commands.push({ type: 'arc', cw: false, x: cx - hx + r, y: cy - hy, cx: cx - hx + r, cy: cy - hy + r, feed });
    commands.push({ type: 'linear', x: startX, y: startY, feed });
  }

  if (leadOffset > 1e-4) {
    commands.push({ type: 'linear', x: startX, y: leadY, feed });
  }
}

export function generateBossChamfer(p: BossChamferParams): ToolpathOperation {
  if (p.toolDiameter <= 0) throw new Error('Tool diameter must be > 0.');
  const toolR = p.toolDiameter / 2;

  const commands: IRCommand[] = [
    {
      type: 'toolChange',
      toolNumber: p.toolNumber,
      hOffset: p.toolNumber,
      dOffset: p.toolNumber,
      description: `${p.toolDiameter} ${p.mode === 'chamfer' ? 'CHAMFER MILL' : 'ENDMILL'}`,
    },
    { type: 'spindle', rpm: p.rpm, dir: 'cw' },
    { type: 'coolant', mode: p.coolant },
  ];

  // --- MODE 1: CIRCULAR BOSS (ISLAND FACING) ---
  if (p.mode === 'circular-boss') {
    if (p.stockDiameter <= p.bossDiameter) {
      throw new Error('Stock Diameter must be larger than Circular Boss Diameter.');
    }
    if (p.zBottom >= p.zTop) throw new Error('Z Bottom must be below Z Top.');
    if (p.stepDown <= 0) throw new Error('Stepdown must be > 0.');

    const cw = p.climb; // External boss climb = CW (G02)
    const finR = p.bossDiameter / 2 + toolR;
    const roughInnerR = finR + p.finishAllowance;
    const outerR = p.stockDiameter / 2 + toolR;
    const stepOver = Math.max(0.01, p.toolDiameter * (p.stepOverPercent / 100));
    const safeClearR = outerR + Math.min(0.15, toolR);

    const zLevels: number[] = [];
    let z = p.zTop;
    while (z > p.zBottom + 1e-6) {
      z = Math.max(p.zBottom, z - p.stepDown);
      zLevels.push(z);
    }

    // Build outside-in radial rings
    const rings: number[] = [];
    let r = outerR;
    while (r > roughInnerR + 1e-5) {
      r = Math.max(roughInnerR, r - stepOver);
      rings.push(r);
    }
    if (rings.length === 0) rings.push(roughInnerR);

    commands.push({ type: 'comment', text: `CIRCULAR BOSS DIA ${p.bossDiameter} FROM OD ${p.stockDiameter}` });

    for (const levelZ of zLevels) {
      commands.push({ type: 'comment', text: `BOSS LEVEL Z=${levelZ.toFixed(4)}` });
      commands.push({ type: 'rapid', x: p.centerX + safeClearR, y: p.centerY });
      commands.push({ type: 'rapid', z: p.rPlane });
      commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });

      for (const rad of rings) {
        commands.push({ type: 'linear', x: p.centerX + rad, y: p.centerY, feed: p.feedXY });
        commands.push({ type: 'arc', cw, x: p.centerX + rad, y: p.centerY, cx: p.centerX, cy: p.centerY, feed: p.feedXY });
      }
      commands.push({ type: 'linear', x: p.centerX + safeClearR, y: p.centerY, feed: p.feedXY });
      commands.push({ type: 'rapid', z: p.rPlane });
    }

    if (p.finishAllowance > 0) {
      commands.push({ type: 'comment', text: 'FINISH CIRCULAR BOSS WALL' });
      const leadR = finR + Math.min(0.15, toolR);
      commands.push({ type: 'rapid', x: p.centerX + leadR, y: p.centerY });
      commands.push({ type: 'linear', z: p.zBottom, feed: p.feedPlunge });
      commands.push({ type: 'linear', x: p.centerX + finR, y: p.centerY, feed: p.feedXY * 0.8 });
      commands.push({ type: 'arc', cw, x: p.centerX + finR, y: p.centerY, cx: p.centerX, cy: p.centerY, feed: p.feedXY * 0.8 });
      commands.push({ type: 'linear', x: p.centerX + leadR, y: p.centerY, feed: p.feedXY });
    }

    commands.push({ type: 'rapid', z: p.safeZ });
    return {
      name: `CIRC BOSS Ø${p.bossDiameter}`,
      datumX: p.centerX,
      datumY: p.centerY,
      safeZ: p.safeZ,
      commands,
      cadPreview: [
        makeCirclePreview(p.centerX, p.centerY, p.stockDiameter / 2),
        makeCirclePreview(p.centerX, p.centerY, p.bossDiameter / 2),
      ],
    };
  }

  // --- MODE 2: RECTANGULAR BOSS (ISLAND FACING) ---
  if (p.mode === 'rect-boss') {
    if (p.stockLengthX <= p.bossLengthX || p.stockWidthY <= p.bossWidthY) {
      throw new Error('Stock X & Y dimensions must be larger than Rectangular Boss X & Y.');
    }
    if (p.zBottom >= p.zTop) throw new Error('Z Bottom must be below Z Top.');
    if (p.stepDown <= 0) throw new Error('Stepdown must be > 0.');

    const cw = p.climb; // External boss climb = CW (G02)
    const finHX = p.bossLengthX / 2 + toolR;
    const finHY = p.bossWidthY / 2 + toolR;
    const finCR = Math.max(0, p.bossCornerRadius) + toolR;

    const roughHX = finHX + p.finishAllowance;
    const roughHY = finHY + p.finishAllowance;
    const roughCR = finCR + p.finishAllowance;

    const stockHX = p.stockLengthX / 2 + toolR;
    const stockHY = p.stockWidthY / 2 + toolR;
    const maxExcess = Math.max(stockHX - roughHX, stockHY - roughHY);
    const stepOver = Math.max(0.01, p.toolDiameter * (p.stepOverPercent / 100));

    const zLevels: number[] = [];
    let z = p.zTop;
    while (z > p.zBottom + 1e-6) {
      z = Math.max(p.zBottom, z - p.stepDown);
      zLevels.push(z);
    }

    // Outside-in radial offsets
    const offsets: number[] = [];
    let extra = maxExcess;
    while (extra > 1e-5) {
      extra = Math.max(0, extra - stepOver);
      offsets.push(extra);
    }
    if (offsets.length === 0) offsets.push(0);

    const safeApproachY = p.centerY - (stockHY + Math.min(0.15, toolR));
    commands.push({ type: 'comment', text: `RECT BOSS ${p.bossLengthX}X${p.bossWidthY} FROM ${p.stockLengthX}X${p.stockWidthY}` });

    for (const levelZ of zLevels) {
      commands.push({ type: 'comment', text: `RECT BOSS LEVEL Z=${levelZ.toFixed(4)}` });
      commands.push({ type: 'rapid', x: p.centerX, y: safeApproachY });
      commands.push({ type: 'rapid', z: p.rPlane });
      commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });

      for (const off of offsets) {
        emitRoundedRectContour(
          commands,
          p.centerX,
          p.centerY,
          roughHX + off,
          roughHY + off,
          roughCR + off,
          cw,
          p.feedXY,
          0
        );
      }
      commands.push({ type: 'linear', x: p.centerX, y: safeApproachY, feed: p.feedXY });
      commands.push({ type: 'rapid', z: p.rPlane });
    }

    if (p.finishAllowance > 0) {
      commands.push({ type: 'comment', text: 'FINISH RECT BOSS WALL' });
      const lead = Math.min(0.15, toolR);
      commands.push({ type: 'rapid', x: p.centerX, y: p.centerY - finHY - lead });
      commands.push({ type: 'linear', z: p.zBottom, feed: p.feedPlunge });
      emitRoundedRectContour(commands, p.centerX, p.centerY, finHX, finHY, finCR, cw, p.feedXY * 0.8, lead);
    }

    commands.push({ type: 'rapid', z: p.safeZ });
    return {
      name: `RECT BOSS ${p.bossLengthX}X${p.bossWidthY}`,
      datumX: p.centerX,
      datumY: p.centerY,
      safeZ: p.safeZ,
      commands,
      cadPreview: [
        makeRoundedRectPreview(p.centerX, p.centerY, p.stockLengthX, p.stockWidthY, 0),
        makeRoundedRectPreview(p.centerX, p.centerY, p.bossLengthX, p.bossWidthY, p.bossCornerRadius),
      ],
    };
  }

  // --- MODE 3: DEDICATED EDGE CHAMFERING (CIRCLE OR RECTANGLE, OUTSIDE OR INSIDE) ---
  if (p.chamferWidth <= 0) throw new Error('Chamfer width must be > 0.');
  const halfAngRad = ((p.chamferAngleDeg / 2) * Math.PI) / 180;
  const maxReachRadius = p.chamferTipDia / 2 + p.chamferWidth + p.chamferTipOffset;
  if (maxReachRadius > toolR + 1e-4) {
    throw new Error(
      `Chamfer mill Ø${p.toolDiameter} is too small for chamfer width + tip offset (needs Ø >= ${(maxReachRadius * 2).toFixed(3)}).`
    );
  }

  const zCut = p.zTop - (p.chamferWidth + p.chamferTipOffset) / Math.tan(halfAngRad);
  const radialOffset = p.chamferTipDia / 2 + p.chamferTipOffset;
  const isOutside = p.chamferSide === 'outside';
  // Outside climb = CW (true); Inside climb = CCW (false)
  const cw = isOutside ? p.climb : !p.climb;
  const leadDist = Math.min(0.12, Math.max(0.03, p.chamferWidth * 2));

  commands.push({
    type: 'comment',
    text: `${p.chamferSide.toUpperCase()} ${p.chamferShape.toUpperCase()} CHAMFER W=${p.chamferWidth} Z=${zCut.toFixed(4)}`,
  });

  if (p.chamferShape === 'circle') {
    const pathR = isOutside ? p.bossDiameter / 2 + radialOffset : p.bossDiameter / 2 - radialOffset;
    if (pathR <= 0.005) throw new Error('Hole diameter is too small for this chamfer tool + tip offset.');
    const leadR = isOutside ? pathR + leadDist : Math.max(0, pathR - leadDist);

    commands.push({ type: 'rapid', x: p.centerX + leadR, y: p.centerY });
    commands.push({ type: 'rapid', z: p.rPlane });
    commands.push({ type: 'linear', z: zCut, feed: p.feedPlunge });
    commands.push({ type: 'linear', x: p.centerX + pathR, y: p.centerY, feed: p.feedXY });
    commands.push({ type: 'arc', cw, x: p.centerX + pathR, y: p.centerY, cx: p.centerX, cy: p.centerY, feed: p.feedXY });
    commands.push({ type: 'linear', x: p.centerX + leadR, y: p.centerY, feed: p.feedXY });
    commands.push({ type: 'rapid', z: p.safeZ });

    return {
      name: `CHAMFER Ø${p.bossDiameter} (${p.chamferWidth})`,
      datumX: p.centerX,
      datumY: p.centerY,
      safeZ: p.safeZ,
      commands,
      cadPreview: [makeCirclePreview(p.centerX, p.centerY, p.bossDiameter / 2)],
    };
  } else {
    const hx = isOutside ? p.bossLengthX / 2 + radialOffset : p.bossLengthX / 2 - radialOffset;
    const hy = isOutside ? p.bossWidthY / 2 + radialOffset : p.bossWidthY / 2 - radialOffset;
    if (hx <= 0.005 || hy <= 0.005) throw new Error('Internal rectangle is too small for this chamfer tool + tip offset.');
    const cr = isOutside ? p.bossCornerRadius + radialOffset : Math.max(0, p.bossCornerRadius - radialOffset);
    const leadY = p.centerY - hy + (isOutside ? -leadDist : leadDist);

    commands.push({ type: 'rapid', x: p.centerX, y: leadY });
    commands.push({ type: 'rapid', z: p.rPlane });
    commands.push({ type: 'linear', z: zCut, feed: p.feedPlunge });
    emitRoundedRectContour(commands, p.centerX, p.centerY, hx, hy, cr, cw, p.feedXY, isOutside ? leadDist : -leadDist);
    commands.push({ type: 'rapid', z: p.safeZ });

    return {
      name: `CHAMFER ${p.bossLengthX}X${p.bossWidthY}`,
      datumX: p.centerX,
      datumY: p.centerY,
      safeZ: p.safeZ,
      commands,
      cadPreview: [makeRoundedRectPreview(p.centerX, p.centerY, p.bossLengthX, p.bossWidthY, p.bossCornerRadius)],
    };
  }
}