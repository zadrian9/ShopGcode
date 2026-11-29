import type { IRCommand, ToolpathOperation } from '../ir';

export type SlotHexMode = 'slot' | 'hex';

export interface SlotHexParams {
  mode: SlotHexMode;
  toolNumber: number;
  toolDiameter: number;
  centerX: number;
  centerY: number;
  // Slot / Keyway
  slotLength: number;     // Total overall length (end-to-end)
  slotWidth: number;      // Total slot width (>= toolDiameter)
  angleDeg: number;
  // Hex / Polygon / Flats
  sides: number;          // 2 = Wrench Flats, 4 = Square, 6 = Hex, 8 = Octagon
  acrossFlats: number;    // Distance across opposite flats
  stockDiameter: number;  // Starting round bar OD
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

export function generateSlotHex(p: SlotHexParams): ToolpathOperation {
  if (p.zBottom >= p.zTop) throw new Error('Z Bottom must be below Z Top.');
  if (p.stepDown <= 0) throw new Error('Stepdown must be > 0.');
  if (p.toolDiameter <= 0) throw new Error('Tool diameter must be > 0.');

  const zLevels: number[] = [];
  let z = p.zTop;
  while (z > p.zBottom + 1e-6) {
    z = Math.max(p.zBottom, z - p.stepDown);
    zLevels.push(z);
  }

  const rad = (p.angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rotPt = (lx: number, ly: number) => ({
    x: p.centerX + lx * cos - ly * sin,
    y: p.centerY + lx * sin + ly * cos,
  });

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
  ];

  const cadPreview: Array<{ points: Array<{ x: number; y: number }>; closed: boolean }> = [];

  // --- MODE A: KEYWAY / OBROUND SLOT ---
  if (p.mode === 'slot') {
    if (p.slotWidth < p.toolDiameter - 1e-5) {
      throw new Error('Slot width must be greater than or equal to tool diameter.');
    }
    if (p.slotLength < p.slotWidth) {
      throw new Error('Slot overall length must be >= slot width.');
    }

    commands.push({ type: 'comment', text: `OBROUND SLOT ${p.slotLength} X ${p.slotWidth} @ ${p.angleDeg} DEG` });
    const halfStraight = Math.max(0, (p.slotLength - p.slotWidth) / 2);
    const finishR = Math.max(0, (p.slotWidth - p.toolDiameter) / 2);
    const roughR = Math.max(0, finishR - p.finishAllowance);
    const cw = !p.climb; // Internal climb = CCW (G03)

    // CAD Preview of finished slot outline
    const prevPts: Array<{ x: number; y: number }> = [];
    const halfW = p.slotWidth / 2;
    for (let i = 0; i <= 16; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / 16;
      prevPts.push(rotPt(halfStraight + halfW * Math.cos(a), halfW * Math.sin(a)));
    }
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI / 2 + (Math.PI * i) / 16;
      prevPts.push(rotPt(-halfStraight + halfW * Math.cos(a), halfW * Math.sin(a)));
    }
    cadPreview.push({ points: prevPts, closed: true });

    const leftC = rotPt(-halfStraight, 0);
    const rightC = rotPt(halfStraight, 0);

    commands.push({ type: 'rapid', x: leftC.x, y: leftC.y });
    commands.push({ type: 'rapid', z: p.rPlane });

    const emitObroundLoop = (rOff: number, feed: number) => {
      if (rOff < 1e-4) {
        commands.push({ type: 'linear', x: rightC.x, y: rightC.y, feed });
        commands.push({ type: 'linear', x: leftC.x, y: leftC.y, feed });
        return;
      }
      const p1 = rotPt(-halfStraight, cw ? rOff : -rOff);
      const p2 = rotPt(halfStraight, cw ? rOff : -rOff);
      const p3 = rotPt(halfStraight, cw ? -rOff : rOff);
      const p4 = rotPt(-halfStraight, cw ? -rOff : rOff);
      commands.push({ type: 'linear', x: p1.x, y: p1.y, feed });
      commands.push({ type: 'linear', x: p2.x, y: p2.y, feed });
      commands.push({ type: 'arc', cw, x: p3.x, y: p3.y, cx: rightC.x, cy: rightC.y, feed });
      commands.push({ type: 'linear', x: p4.x, y: p4.y, feed });
      commands.push({ type: 'arc', cw, x: p1.x, y: p1.y, cx: leftC.x, cy: leftC.y, feed });
    };

    const stepOver = Math.max(0.01, p.toolDiameter * (p.stepOverPercent / 100));

    for (const levelZ of zLevels) {
      commands.push({ type: 'comment', text: `SLOT LEVEL Z=${levelZ.toFixed(4)}` });
      // Ramp from left center to right center down to levelZ
      if (halfStraight > 0.01) {
        commands.push({ type: 'linear', x: rightC.x, y: rightC.y, z: levelZ, feed: p.feedPlunge });
        commands.push({ type: 'linear', x: leftC.x, y: leftC.y, feed: p.feedXY });
      } else {
        commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });
      }

      if (roughR > 1e-4) {
        let r = 0;
        while (r < roughR - 1e-6) {
          r = Math.min(roughR, r + stepOver);
          emitObroundLoop(r, p.feedXY);
        }
      }
      commands.push({ type: 'linear', x: leftC.x, y: leftC.y, feed: p.feedXY });
    }

    if (p.finishAllowance > 0 && finishR > 1e-4) {
      commands.push({ type: 'comment', text: 'FINISH SLOT WALL' });
      emitObroundLoop(finishR, p.feedXY * 0.8);
      commands.push({ type: 'linear', x: leftC.x, y: leftC.y, feed: p.feedXY });
    }

    commands.push({ type: 'rapid', z: p.safeZ });

    return {
      name: `SLOT ${p.slotLength}X${p.slotWidth}`,
      datumX: p.centerX,
      datumY: p.centerY,
      safeZ: p.safeZ,
      commands,
      cadPreview,
    };
  }

  // --- MODE B: HEX / SQUARE / WRENCH FLATS ON ROUND STOCK ---
  if (p.acrossFlats <= 0 || p.stockDiameter <= p.acrossFlats) {
    throw new Error('Stock Diameter must be larger than Across-Flats dimension.');
  }
  const sides = Math.max(2, Math.round(p.sides));
  const toolR = p.toolDiameter / 2;
  const stockR = p.stockDiameter / 2;
  const stepOver = Math.max(0.01, p.toolDiameter * (p.stepOverPercent / 100));
  const label = sides === 2 ? 'WRENCH FLATS' : sides === 4 ? 'SQUARE' : sides === 6 ? 'HEX' : `${sides}-SIDED POLY`;

  commands.push({ type: 'comment', text: `${label} AF=${p.acrossFlats} ON OD ${p.stockDiameter}` });

  // Stock circle preview
  const stockRing: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    stockRing.push({ x: p.centerX + stockR * Math.cos(a), y: p.centerY + stockR * Math.sin(a) });
  }
  cadPreview.push({ points: stockRing, closed: true });

  // Radial offsets from stock outer surface inward to final across-flats wall
  const halfAF = p.acrossFlats / 2;
  const radialToRemove = Math.max(0, stockR - halfAF);
  const radialSteps: number[] = [];
  let rem = radialToRemove;
  while (rem > p.finishAllowance + 1e-5) {
    rem = Math.max(p.finishAllowance, rem - stepOver);
    radialSteps.push(rem);
  }
  if (p.finishAllowance > 0 || radialSteps.length === 0) radialSteps.push(0);

  if (sides === 2) {
    // 2 Opposing Wrench Flats
    const flatSpan = Math.sqrt(Math.max(0, stockR * stockR - halfAF * halfAF)) + toolR + 0.1;
    cadPreview.push({
      points: [rotPt(-flatSpan * 0.7, halfAF), rotPt(flatSpan * 0.7, halfAF)],
      closed: false,
    });
    cadPreview.push({
      points: [rotPt(-flatSpan * 0.7, -halfAF), rotPt(flatSpan * 0.7, -halfAF)],
      closed: false,
    });

    for (const levelZ of zLevels) {
      commands.push({ type: 'comment', text: `FLATS LEVEL Z=${levelZ.toFixed(4)}` });
      for (const extra of radialSteps) {
        const yOff = halfAF + extra + toolR;
        const isFinish = extra === 0 && p.finishAllowance > 0;
        const feed = isFinish ? p.feedXY * 0.8 : p.feedXY;
        // Top flat (climb = L -> R)
        const t1 = rotPt(p.climb ? -flatSpan : flatSpan, yOff);
        const t2 = rotPt(p.climb ? flatSpan : -flatSpan, yOff);
        commands.push({ type: 'rapid', x: t1.x, y: t1.y });
        commands.push({ type: 'rapid', z: p.rPlane });
        commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });
        commands.push({ type: 'linear', x: t2.x, y: t2.y, feed });
        commands.push({ type: 'rapid', z: p.rPlane });
        // Bottom flat (climb = R -> L)
        const b1 = rotPt(p.climb ? flatSpan : -flatSpan, -yOff);
        const b2 = rotPt(p.climb ? -flatSpan : flatSpan, -yOff);
        commands.push({ type: 'rapid', x: b1.x, y: b1.y });
        commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });
        commands.push({ type: 'linear', x: b2.x, y: b2.y, feed });
        commands.push({ type: 'rapid', z: p.rPlane });
      }
    }
  } else {
    // Closed Regular Polygon (Square, Hex, Octagon)
    const polyPts = (apothem: number) => {
      const rVert = apothem / Math.cos(Math.PI / sides);
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < sides; i++) {
        // External climb = CW (angle decreases)
        const idx = p.climb ? (sides - i) % sides : i;
        const a = rad + ((2 * Math.PI) / sides) * idx + Math.PI / sides;
        pts.push({ x: p.centerX + rVert * Math.cos(a), y: p.centerY + rVert * Math.sin(a) });
      }
      return pts;
    };

    cadPreview.push({ points: polyPts(halfAF), closed: true });

    const safeStartR = stockR + toolR + 0.15;
    for (const levelZ of zLevels) {
      commands.push({ type: 'comment', text: `${label} LEVEL Z=${levelZ.toFixed(4)}` });
      for (const extra of radialSteps) {
        const apothem = halfAF + extra + toolR;
        const pts = polyPts(apothem);
        const isFinish = extra === 0 && p.finishAllowance > 0;
        const feed = isFinish ? p.feedXY * 0.8 : p.feedXY;

        // Lead in from outside stock
        const ang0 = Math.atan2(pts[0].y - p.centerY, pts[0].x - p.centerX);
        const leadX = p.centerX + Math.max(safeStartR, apothem + 0.1) * Math.cos(ang0);
        const leadY = p.centerY + Math.max(safeStartR, apothem + 0.1) * Math.sin(ang0);

        commands.push({ type: 'rapid', x: leadX, y: leadY });
        commands.push({ type: 'rapid', z: p.rPlane });
        commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });
        for (let i = 0; i <= pts.length; i++) {
          const pt = pts[i % pts.length];
          commands.push({ type: 'linear', x: pt.x, y: pt.y, feed });
        }
        commands.push({ type: 'linear', x: leadX, y: leadY, feed });
        commands.push({ type: 'rapid', z: p.rPlane });
      }
    }
  }

  commands.push({ type: 'rapid', z: p.safeZ });

  return {
    name: `${label} AF ${p.acrossFlats}`,
    datumX: p.centerX,
    datumY: p.centerY,
    safeZ: p.safeZ,
    commands,
    cadPreview,
  };
}