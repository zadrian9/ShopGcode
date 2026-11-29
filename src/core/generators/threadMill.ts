import type { IRCommand, ToolpathOperation } from '../ir';

export interface ThreadMillParams {
  toolNumber: number;
  cutterDiameter: number;
  centerX: number;
  centerY: number;
  threadType: 'ID' | 'OD';
  hand: 'RH' | 'LH';
  form: 'single' | 'multiform';
  majorDiameter: number;
  pitch: number;           // Thread pitch (e.g., 1/16 = 0.0625" or 1.5mm)
  zTop: number;
  threadDepth: number;     // Positive depth of threaded length (e.g., 0.500")
  radialPasses: number;    // 1 = full depth in 1 pass, 2+ = stepped radial depth
  springPass: boolean;
  safeZ: number;
  rPlane: number;
  rpm: number;
  feedPerimeter: number;   // Desired chip-load feed at the cutting edge
  coolant: 'flood' | 'mist' | 'off';
}

export function generateThreadMill(p: ThreadMillParams): ToolpathOperation {
  if (p.threadType === 'ID' && p.cutterDiameter >= p.majorDiameter) {
    throw new Error('Cutter diameter must be smaller than major thread diameter for ID threading.');
  }
  if (p.pitch <= 0 || p.threadDepth <= 0) {
    throw new Error('Pitch and thread depth must be greater than 0.');
  }

  // Standard 60-degree thread radial height (~0.6134 * pitch)
  const radialThreadHeight = 0.6134 * p.pitch;
  const minorDiameter = p.majorDiameter - 2 * radialThreadHeight;

  // Climb milling physics (with M03 CW spindle):
  // ID Climb = G03 (CCW): RH climbs Bottom-Up (+Z), LH climbs Top-Down (-Z)
  // OD Climb = G02 (CW):  RH climbs Top-Down (-Z),  LH climbs Bottom-Up (+Z)
  const cw = p.threadType === 'OD';
  const bottomUp =
    (p.threadType === 'ID' && p.hand === 'RH') ||
    (p.threadType === 'OD' && p.hand === 'LH');

  const finalOrbitR =
    p.threadType === 'ID'
      ? (p.majorDiameter - p.cutterDiameter) / 2
      : (minorDiameter + p.cutterDiameter) / 2;

  if (finalOrbitR <= 0.002) {
    throw new Error('Cutter is too large for this thread diameter.');
  }

  // Compensate centerline feedrate so cutting edge sees the true desired chip load
  const compFeed =
    p.threadType === 'ID'
      ? Math.max(0.5, p.feedPerimeter * ((p.majorDiameter - p.cutterDiameter) / p.majorDiameter))
      : p.feedPerimeter * ((minorDiameter + p.cutterDiameter) / minorDiameter);

  const zStart = bottomUp ? p.zTop - p.threadDepth : p.zTop;
  const zDir = bottomUp ? 1 : -1;
  const fullTurns = p.form === 'multiform' ? 1 : Math.max(1, Math.ceil(p.threadDepth / p.pitch));

  // Build radial pass fractions (e.g., 2 passes -> [0.65, 1.0], + optional spring pass [1.0])
  const passFractions: number[] = [];
  const count = Math.max(1, Math.round(p.radialPasses));
  for (let i = 1; i <= count; i++) {
    passFractions.push(i === count ? 1.0 : Math.sqrt(i / count));
  }
  if (p.springPass) passFractions.push(1.0);

  const commands: IRCommand[] = [
    {
      type: 'toolChange',
      toolNumber: p.toolNumber,
      hOffset: p.toolNumber,
      dOffset: p.toolNumber,
      description: `${p.cutterDiameter} THREAD MILL`,
    },
    { type: 'spindle', rpm: p.rpm, dir: 'cw' },
    { type: 'coolant', mode: p.coolant },
    {
      type: 'comment',
      text: `${p.threadType} ${p.hand} ${p.form.toUpperCase()} THREAD DIA ${p.majorDiameter} P${p.pitch}`,
    },
  ];

  const odClearR = p.majorDiameter / 2 + p.cutterDiameter / 2 + Math.max(0.1, p.pitch);

  passFractions.forEach((frac, idx) => {
    const isSpring = p.springPass && idx === passFractions.length - 1;
    const radialOffset = radialThreadHeight * (1 - frac);
    const orbitR =
      p.threadType === 'ID'
        ? finalOrbitR - radialOffset
        : finalOrbitR + radialOffset;

    commands.push({
      type: 'comment',
      text: isSpring ? 'SPRING PASS' : `RADIAL PASS ${idx + 1} OF ${count}`,
    });

    // Approach Z cleanly
    if (p.threadType === 'ID') {
      commands.push({ type: 'rapid', x: p.centerX, y: p.centerY });
      commands.push({ type: 'rapid', z: p.rPlane });
      commands.push({ type: 'linear', z: zStart, feed: compFeed * 2 });
    } else {
      commands.push({ type: 'rapid', x: p.centerX + odClearR, y: p.centerY });
      commands.push({ type: 'rapid', z: p.rPlane });
      commands.push({ type: 'linear', z: zStart, feed: compFeed * 2 });
    }

    let curZ = zStart;

    // 180-deg Arc Lead-In to thread engagement (advances Z by 1/4 pitch for smooth entry)
    const leadZ = curZ + zDir * (p.pitch * 0.25);
    if (p.threadType === 'ID') {
      commands.push({
        type: 'arc',
        cw,
        x: p.centerX + orbitR,
        y: p.centerY,
        z: leadZ,
        cx: p.centerX + orbitR / 2,
        cy: p.centerY,
        feed: compFeed,
      });
    } else {
      const midR = (odClearR + orbitR) / 2;
      commands.push({
        type: 'arc',
        cw,
        x: p.centerX + orbitR,
        y: p.centerY,
        z: leadZ,
        cx: p.centerX + midR,
        cy: p.centerY,
        feed: compFeed,
      });
    }
    curZ = leadZ;

    // Full 360-deg Helical Threading Passes
    for (let t = 0; t < fullTurns; t++) {
      curZ += zDir * p.pitch;
      commands.push({
        type: 'arc',
        cw,
        x: p.centerX + orbitR,
        y: p.centerY,
        z: curZ,
        cx: p.centerX,
        cy: p.centerY,
        feed: compFeed,
      });
    }

    // 180-deg Arc Lead-Out back to safe clearance
    const exitZ = curZ + zDir * (p.pitch * 0.25);
    if (p.threadType === 'ID') {
      commands.push({
        type: 'arc',
        cw,
        x: p.centerX,
        y: p.centerY,
        z: exitZ,
        cx: p.centerX + orbitR / 2,
        cy: p.centerY,
        feed: compFeed,
      });
    } else {
      const midR = (odClearR + orbitR) / 2;
      commands.push({
        type: 'arc',
        cw,
        x: p.centerX + odClearR,
        y: p.centerY,
        z: exitZ,
        cx: p.centerX + midR,
        cy: p.centerY,
        feed: compFeed,
      });
    }

    commands.push({ type: 'rapid', z: p.safeZ });
  });

  return {
    name: `THREAD ${p.threadType} ${p.hand} D${p.majorDiameter}`,
    datumX: p.centerX,
    datumY: p.centerY,
    safeZ: p.safeZ,
    commands,
  };
}