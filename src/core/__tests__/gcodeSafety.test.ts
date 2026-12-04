import { describe, expect, it } from 'vitest';
import { DEFAULT_MACHINES, type PostOptions } from '../ir';
import { CUBIKO_PRESETS, getCubikoCncOpValues } from '../cubikoPresets';
import { postProcess, postProcessJob } from '../postProcessor';
import { parseGcodeToSim } from '../gcodeParser';
import { generateFacing } from '../generators/facing';
import { generateBoltCircle } from '../generators/boltCircle';
import { generateCircularPocket } from '../generators/circularPocket';
import { generateBossChamfer } from '../generators/bossChamfer';
import { generateEngraving } from '../generators/engraving';
import { generateLatheProgram, type LatheParams } from '../lathe/latheEngine';

function stripComments(line: string): string {
  return line.replace(/\([^)]*\)/g, '').split(';')[0].trim();
}

function getExecutableCode(gcode: string): string {
  return gcode
    .split('\n')
    .map(stripComments)
    .filter((l) => l.length > 0)
    .join('\n');
}

function makeOpts(overrides: Partial<PostOptions> = {}): PostOptions {
  return {
    machine: DEFAULT_MACHINES.fanuc,
    units: 'inch',
    coordMode: 'G90',
    subprogramMode: 'none',
    programNumber: 1000,
    subprogramNumber: 1001,
    workOffset: 'G54',
    expandCannedCycles: false,
    includeLineNumbers: false,
    optionalStopBeforeTool: true,
    subprogramStartsAtDatum: true,
    ...overrides,
  };
}

describe('CNC G-Code Safety & Post-Processor Invariants', () => {
  it('1. Enforces explicit decimal points on X/Y/Z/I/J/R/F for Fanuc & Haas (prevents 0.0001" interpretation)', () => {
    const op = generateFacing({
      toolNumber: 1, toolDiameter: 2, startX: 0, startY: 0, lengthX: 4, widthY: 2,
      zTop: 0, zBottom: -1, stepDown: 1, stepOverPercent: 50, overtravel: 0,
      mode: 'zigzag', safeZ: 1, rPlane: 0, rpm: 2000, feedXY: 20, feedPlunge: 10, coolant: 'flood',
    });

    for (const machine of [DEFAULT_MACHINES.fanuc, DEFAULT_MACHINES.haas, DEFAULT_MACHINES['haas-classic']]) {
      const { gcode } = postProcess(op, makeOpts({ machine }));
      for (const rawLine of gcode.split('\n')) {
        const code = stripComments(rawLine);
        if (!code || code.startsWith('O') || code === '%') continue;
        const bareInt = code.match(/\b([XYZIJRF])(-?\d+)(?![.\d])/g);
        expect(bareInt, `Bare integer found in "${rawLine}" for ${machine.name}`).toBeNull();
      }
    }
  });

  it('2. Embeds Dry-Run & Liability Safety Disclaimer comments in Mill and Lathe output', () => {
    const millOp = generateFacing({
      toolNumber: 1, toolDiameter: 2, startX: 0, startY: 0, lengthX: 4, widthY: 2,
      zTop: 0.05, zBottom: 0, stepDown: 0.05, stepOverPercent: 70, overtravel: 0.1,
      mode: 'zigzag', safeZ: 1, rPlane: 0.1, rpm: 1800, feedXY: 25, feedPlunge: 10, coolant: 'flood',
    });
    const millOut = postProcess(millOp, makeOpts());
    expect(millOut.gcode).toContain('DRY RUN');
    expect(millOut.gcode).toContain('LIABILITY');

    const latheParams: LatheParams = {
      opType: 'od-rough', toolNumber: 1, diameterMode: true, speedMode: 'G96', spindleSpeed: 500,
      maxRpmClamp: 2500, feedMode: 'G99', roughFeed: 0.01, finishFeed: 0.005, stockDia: 2.0,
      finishDia: 1.5, zStart: 0, zLength: 2.0, depthOfCut: 0.05, finishAllowX: 0.02, finishAllowZ: 0.005,
      chamfer: 0.03, isID: false, cadScale: 1, cadFlipZ: false, cadEnabledLayers: [],
      grooveZ: -1, grooveWidth: 0.2, toolWidth: 0.125, peckQ: 0.05, threadPitch: 0.0625,
      threadFirstDoc: 0.01, threadSpringPasses: 2, drillDepth: 1, drillPeck: 0.2,
      useCannedCycles: true, coolant: 'flood',
    };
    const latheOut = generateLatheProgram(latheParams, DEFAULT_MACHINES.haas, 'inch', 1000, 'G54');
    expect(latheOut.result.gcode).toContain('DRY RUN');
    expect(latheOut.result.gcode).toContain('LIABILITY');
  });

  it('3. G91 Incremental Mode switches to G91 and ALWAYS restores G90 before M30 / M99 (Main & Sub)', () => {
    const op = generateCircularPocket({
      toolNumber: 2, toolDiameter: 0.5, centerX: 2, centerY: 2, pocketDiameter: 2.0,
      zTop: 0, zBottom: -0.25, stepDown: 0.125, stepOverPercent: 50, finishAllowance: 0.01,
      safeZ: 1, rPlane: 0.1, rpm: 3800, feedXY: 30, feedPlunge: 8, climb: true, coolant: 'flood',
    });

    for (const subprogramMode of ['none', 'm98', 'm97'] as const) {
      const { gcode } = postProcess(op, makeOpts({ coordMode: 'G91', subprogramMode }));
      expect(gcode).toContain('G91');
      const idxG91 = gcode.indexOf('G91 (SWITCH TO INCREMENTAL MODE)');
      const idxRestore = gcode.indexOf('G90 (RESTORE ABSOLUTE MODE)');
      expect(idxG91).toBeGreaterThan(-1);
      expect(idxRestore).toBeGreaterThan(idxG91);
    }
  });

  it('4. Zero cumulative floating-point drift between G90 and G91 over multi-stroke engraving', () => {
    const op = generateEngraving({
      mode: 'circular', text: 'TEST 123456', bottomText: 'REV A', toolNumber: 7, toolDiameter: 0.125,
      charHeight: 0.2, widthScalePct: 100, charSpacingPct: 25, lineSpacingPct: 50,
      originX: 0, originY: 0, linearAlign: 'center', rotationDeg: 0, mirrorX: false, mirrorY: false,
      centerX: 1.5, centerY: 1.5, arcRadius: 1.2, arcPlacement: 'both', topAngleDeg: 90,
      bottomAngleDeg: 270, arcRadialAlign: 'center', zTop: 0, zDepth: -0.01, stepDown: 0.01,
      rPlane: 0.05, safeZ: 1.0, rpm: 6000, feedXY: 15, feedPlunge: 6, coolant: 'off',
    });

    const absOut = postProcess(op, makeOpts({ coordMode: 'G90' }));
    const incOut = postProcess(op, makeOpts({ coordMode: 'G91' }));
    const absSim = parseGcodeToSim(absOut.gcode, false);
    const incSim = parseGcodeToSim(incOut.gcode, false);

    expect(Math.abs(absSim.bounds.minX - incSim.bounds.minX)).toBeLessThan(0.001);
    expect(Math.abs(absSim.bounds.maxX - incSim.bounds.maxX)).toBeLessThan(0.001);
    expect(Math.abs(absSim.bounds.minY - incSim.bounds.minY)).toBeLessThan(0.001);
    expect(Math.abs(absSim.bounds.maxY - incSim.bounds.maxY)).toBeLessThan(0.001);
  });

  it('5. Multi-Vise G54-G56 emits every WCS cleanly and defines subprogram only once', () => {
    const op = generateBoltCircle({
      toolNumber: 4, toolDiameter: 0.25, centerX: 1, centerY: 1, boltCircleDiameter: 2,
      holeCount: 4, startAngleDeg: 0, cycle: 'G83', zTop: 0, zBottom: -0.5, rPlane: 0.1,
      safeZ: 1.0, peckQ: 0.15, dwellP: 0, rpm: 2400, feed: 10, coolant: 'flood',
    });

    const out = postProcess(
      op,
      makeOpts({
        machine: DEFAULT_MACHINES.haas,
        subprogramMode: 'm98',
        workOffsets: ['G54', 'G55', 'G56'],
      })
    );
    expect(out.gcode).toContain('G90 G54');
    expect(out.gcode).toContain('G90 G55');
    expect(out.gcode).toContain('G90 G56');
    expect(out.gcode.match(/M98 P1001/g)?.length).toBe(3);
    expect(out.gcode.match(/^O01001 /gm)?.length).toBe(1);
  });

  it('6. GRBL automatically expands canned drill cycles into safe G00/G01 moves', () => {
    const op = generateBoltCircle({
      toolNumber: 4, toolDiameter: 6, centerX: 50, centerY: 50, boltCircleDiameter: 40,
      holeCount: 4, startAngleDeg: 0, cycle: 'G83', zTop: 0, zBottom: -12, rPlane: 2,
      safeZ: 20, peckQ: 4, dwellP: 0, rpm: 2400, feed: 250, coolant: 'off',
    });
    const out = postProcess(op, makeOpts({ machine: DEFAULT_MACHINES.grbl, units: 'mm' }));
    const execCode = getExecutableCode(out.gcode);

    // No executable G81-G84 canned cycle codes (comments stripped)
    expect(execCode).not.toMatch(/\bG8[1234]\b/);
    // R=2.0, Q=4.0 -> steps Z-2.0, Z-6.0, Z-10.0, Z-12.0
    expect(execCode).toContain('G01 Z-2.0 F250.0');
    expect(execCode).toContain('G01 Z-6.0');
    expect(execCode).toContain('G01 Z-10.0');
    expect(execCode).toContain('G01 Z-12.0');
  });

  it('7. Multi-Op Stacking deduplicates consecutive identical tool changes', () => {
    const op1 = generateCircularPocket({
      toolNumber: 2, toolDiameter: 0.5, centerX: 1, centerY: 1, pocketDiameter: 1.5,
      zTop: 0, zBottom: -0.25, stepDown: 0.25, stepOverPercent: 50, finishAllowance: 0,
      safeZ: 1, rPlane: 0.1, rpm: 3800, feedXY: 30, feedPlunge: 8, climb: true, coolant: 'flood',
    });
    const op2 = generateCircularPocket({
      toolNumber: 2, toolDiameter: 0.5, centerX: 4, centerY: 1, pocketDiameter: 1.5,
      zTop: 0, zBottom: -0.25, stepDown: 0.25, stepOverPercent: 50, finishAllowance: 0,
      safeZ: 1, rPlane: 0.1, rpm: 3800, feedXY: 30, feedPlunge: 8, climb: true, coolant: 'flood',
    });
    const out = postProcessJob([op1, op2], makeOpts());
    expect(out.gcode.match(/T2 M06/g)?.length).toBe(1);
    expect(out.gcode).toContain('CONTINUING WITH T2');
  });

  it('8. Circular Boss & Rectangular Boss never gouge inside the finished boss boundary', () => {
    const circBoss = generateBossChamfer({
      mode: 'circular-boss', toolNumber: 2, toolDiameter: 0.5, centerX: 0, centerY: 0,
      stockDiameter: 3.0, bossDiameter: 1.5, stockLengthX: 3, stockWidthY: 3, bossLengthX: 1.5,
      bossWidthY: 1.5, bossCornerRadius: 0.125, chamferShape: 'circle', chamferSide: 'outside',
      chamferWidth: 0.03, chamferAngleDeg: 90, chamferTipDia: 0, chamferTipOffset: 0.05,
      zTop: 0, zBottom: -0.25, stepDown: 0.125, stepOverPercent: 50, finishAllowance: 0.01,
      safeZ: 1, rPlane: 0.1, rpm: 3800, feedXY: 25, feedPlunge: 8, climb: true, coolant: 'flood',
    });
    for (const cmd of circBoss.commands) {
      if ((cmd.type === 'linear' || cmd.type === 'arc') && cmd.x !== undefined && cmd.y !== undefined) {
        const dist = Math.hypot(cmd.x, cmd.y);
        expect(dist).toBeGreaterThanOrEqual(0.999);
      }
    }

    const rectBoss = generateBossChamfer({
      mode: 'rect-boss', toolNumber: 2, toolDiameter: 0.5, centerX: 0, centerY: 0,
      stockDiameter: 3.0, bossDiameter: 1.5, stockLengthX: 4.0, stockWidthY: 3.0, bossLengthX: 2.0,
      bossWidthY: 1.0, bossCornerRadius: 0.1, chamferShape: 'rectangle', chamferSide: 'outside',
      chamferWidth: 0.03, chamferAngleDeg: 90, chamferTipDia: 0, chamferTipOffset: 0.05,
      zTop: 0, zBottom: -0.25, stepDown: 0.25, stepOverPercent: 50, finishAllowance: 0.01,
      safeZ: 1, rPlane: 0.1, rpm: 3800, feedXY: 25, feedPlunge: 8, climb: true, coolant: 'flood',
    });
    const rectOut = postProcess(rectBoss, makeOpts());
    expect(rectOut.gcode).toContain('FINISH RECT BOSS WALL');
    expect(rectOut.bounds.minZ).toBe(-0.25);
  });

  it('9. Edge Chamfer validates tool size and calculates exact 90-deg Z depth', () => {
    const ch = generateBossChamfer({
      mode: 'chamfer', toolNumber: 7, toolDiameter: 0.375, centerX: 0, centerY: 0,
      stockDiameter: 3, bossDiameter: 2.0, stockLengthX: 4, stockWidthY: 3, bossLengthX: 2.0,
      bossWidthY: 1.5, bossCornerRadius: 0.125, chamferShape: 'circle', chamferSide: 'outside',
      chamferWidth: 0.03, chamferAngleDeg: 90, chamferTipDia: 0, chamferTipOffset: 0.05,
      zTop: 0, zBottom: -0.1, stepDown: 0.1, stepOverPercent: 50, finishAllowance: 0,
      safeZ: 1, rPlane: 0.1, rpm: 6000, feedXY: 20, feedPlunge: 8, climb: true, coolant: 'off',
    });
    const out = postProcess(ch, makeOpts());
    expect(out.bounds.minZ).toBeCloseTo(-0.08, 4);
  });

  it('10. Fanuc Rigid Tapping emits M29 before G84 while Haas does not', () => {
    const tapOp = generateBoltCircle({
      toolNumber: 6, toolDiameter: 0.375, centerX: 0, centerY: 0, boltCircleDiameter: 2,
      holeCount: 2, startAngleDeg: 0, cycle: 'G84', zTop: 0, zBottom: -0.5, rPlane: 0.1,
      safeZ: 1, peckQ: 0, dwellP: 0, rpm: 500, feed: 31.25, coolant: 'flood',
    });
    const fanucOut = postProcess(tapOp, makeOpts({ machine: DEFAULT_MACHINES.fanuc }));
    const haasOut = postProcess(tapOp, makeOpts({ machine: DEFAULT_MACHINES.haas }));
    expect(fanucOut.gcode).toContain('M29 S500');
    expect(haasOut.gcode).not.toContain('M29');
  });

  it('11. Lathe CSS emits G50 Max RPM clamp, Threading forces G97 fixed RPM, and Subprograms end with M99', () => {
    const threadParams: LatheParams = {
      opType: 'thread', toolNumber: 4, diameterMode: true, speedMode: 'G96', spindleSpeed: 800,
      maxRpmClamp: 2200, feedMode: 'G99', roughFeed: 0.01, finishFeed: 0.005, stockDia: 1.0,
      finishDia: 0.85, zStart: 0, zLength: 1.25, depthOfCut: 0.05, finishAllowX: 0.01, finishAllowZ: 0.002,
      chamfer: 0, isID: false, cadScale: 1, cadFlipZ: false, cadEnabledLayers: [],
      grooveZ: -1, grooveWidth: 0.2, toolWidth: 0.125, peckQ: 0.05, threadPitch: 0.0625,
      threadFirstDoc: 0.012, threadSpringPasses: 2, drillDepth: 1, drillPeck: 0.2,
      useCannedCycles: true, coolant: 'flood',
    };
    const out = generateLatheProgram(threadParams, DEFAULT_MACHINES['haas-classic'], 'inch', 1000, 'G54', null, 'm98', 1001);
    expect(out.result.gcode).toContain('G18');
    expect(out.result.gcode).toContain('G97 S800 M03');
    expect(out.result.gcode).toContain('M98 P1001');
    expect(out.result.gcode).toContain('M99');
  });

  it('12. Haas Classic (Pre-NGC) uses 5-digit O-numbers and G91 G28 home retract', () => {
    const op = generateFacing({
      toolNumber: 1, toolDiameter: 2, startX: 0, startY: 0, lengthX: 4, widthY: 2,
      zTop: 0.05, zBottom: 0, stepDown: 0.05, stepOverPercent: 70, overtravel: 0.1,
      mode: 'zigzag', safeZ: 1, rPlane: 0.1, rpm: 1800, feedXY: 25, feedPlunge: 10, coolant: 'flood',
    });
    const out = postProcess(op, makeOpts({ machine: DEFAULT_MACHINES['haas-classic'], programNumber: 42 }));
    expect(out.gcode).toContain('O00042');
    expect(out.gcode).toContain('G91 G28 Z0.');
  });

  it('13. Max Z Plane auto-clamps Safe Z / retracts with warning, and supports Global Safe Z + G99 drill retract', () => {
    const drillOp = generateBoltCircle({
      toolNumber: 4, toolDiameter: 0.25, centerX: 0, centerY: 0, boltCircleDiameter: 2,
      holeCount: 2, startAngleDeg: 0, cycle: 'G83', zTop: 0, zBottom: -0.5, rPlane: 0.1,
      safeZ: 1.5, peckQ: 0.15, dwellP: 0, rpm: 2400, feed: 10, coolant: 'flood',
    });
    const out = postProcess(
      drillOp,
      makeOpts({ maxZPlane: 0.35, globalSafeZ: 0.8, drillRetractMode: 'G99' })
    );
    expect(out.bounds.maxZ).toBeLessThanOrEqual(0.35);
    expect(out.gcode).toContain('G43 H4 Z0.35');
    expect(out.gcode).toContain('G99 G83');
    expect(out.warnings.some((w) => w.includes('MAX Z CLAMP'))).toBe(true);
  });

  it('14. Machine Max RPM & Max Feed clamp excessive speeds/feeds with unit conversion and warnings', () => {
    const op = generateFacing({
      toolNumber: 1, toolDiameter: 50, startX: 0, startY: 0, lengthX: 100, widthY: 50,
      zTop: 1, zBottom: 0, stepDown: 1, stepOverPercent: 70, overtravel: 2,
      mode: 'zigzag', safeZ: 25, rPlane: 2, rpm: 15000, feedXY: 20000, feedPlunge: 500, coolant: 'flood',
    });
    const out = postProcess(
      op,
      makeOpts({
        machine: { ...DEFAULT_MACHINES.haas, maxRpm: 6000, maxFeed: 400 },
        units: 'mm',
      })
    );
    expect(out.gcode).toContain('S6000 M03');
    expect(out.gcode).toContain('F10160.');
    expect(out.warnings.some((w) => w.includes('RPM CLAMP'))).toBe(true);
    expect(out.warnings.some((w) => w.includes('FEED CLAMP'))).toBe(true);
  });

  it('15. Mill tool Flute Length (LOC) check warns when cut depth exceeds fluteLength', () => {
    const op = generateCircularPocket({
      toolNumber: 3, toolDiameter: 0.25, centerX: 1, centerY: 1, pocketDiameter: 1.0,
      zTop: 0, zBottom: -1.1, stepDown: 0.25, stepOverPercent: 50, finishAllowance: 0.01,
      safeZ: 1, rPlane: 0.1, rpm: 5000, feedXY: 20, feedPlunge: 6, climb: true, coolant: 'flood',
    });
    const out = postProcess(
      op,
      makeOpts({
        toolLibrary: [
          { toolNumber: 3, name: '1/4" 3FL Stub Endmill', category: 'endmill', fluteLength: 0.75 },
        ],
      })
    );
    expect(out.warnings.some((w) => w.includes('TOOL LOC WARNING'))).toBe(true);
  });

  it('16. Lathe Chuck Safe Z triggers keep-out violation and Safe Turret Index replaces G28', () => {
    const latheParams: LatheParams = {
      opType: 'od-rough', toolNumber: 1, diameterMode: true, speedMode: 'G96', spindleSpeed: 500,
      maxRpmClamp: 9500, feedMode: 'G98', roughFeed: 600, finishFeed: 15, stockDia: 2.0,
      finishDia: 1.5, zStart: 0, zLength: 2.5, depthOfCut: 0.1, finishAllowX: 0.02, finishAllowZ: 0.005,
      chamfer: 0.03, isID: false, cadScale: 1, cadFlipZ: false, cadEnabledLayers: [],
      grooveZ: -1, grooveWidth: 0.2, toolWidth: 0.125, peckQ: 0.05, threadPitch: 0.0625,
      threadFirstDoc: 0.01, threadSpringPasses: 2, drillDepth: 1, drillPeck: 0.2,
      useCannedCycles: true, coolant: 'flood',
    };
    const out = generateLatheProgram(
      latheParams,
      { ...DEFAULT_MACHINES.haas, maxRpm: 4000, maxFeed: 400 },
      'inch',
      1000,
      'G54',
      null,
      'none',
      1001,
      { chuckSafeZ: -2.0, turretSafeX: 8.0, turretSafeZ: 4.0 }
    );
    expect(out.result.gcode).toContain('G00 X8.0 Z4.0 (SAFE TURRET INDEX)');
    expect(out.result.gcode).not.toContain('G28 U0. W0.');
    expect(out.result.gcode).toContain('G50 S4000');
    expect(out.result.gcode).toContain('F400.0');
    expect(out.result.warnings.some((w) => w.includes('CHUCK KEEP-OUT VIOLATION'))).toBe(true);
    expect(out.result.warnings.some((w) => w.includes('RPM CLAMP'))).toBe(true);
    expect(out.result.warnings.some((w) => w.includes('FEED CLAMP'))).toBe(true);
  });

  it('17. Lathe Boring Bar checks warn on Min Bore diameter and Max Reach exceedances', () => {
    const idParams: LatheParams = {
      opType: 'od-rough', toolNumber: 2, diameterMode: true, speedMode: 'G96', spindleSpeed: 400,
      maxRpmClamp: 2000, feedMode: 'G99', roughFeed: 0.008, finishFeed: 0.004, stockDia: 0.5,
      finishDia: 1.0, zStart: 0, zLength: 3.0, depthOfCut: 0.04, finishAllowX: 0.01, finishAllowZ: 0.005,
      chamfer: 0, isID: true, cadScale: 1, cadFlipZ: false, cadEnabledLayers: [],
      grooveZ: -1, grooveWidth: 0.2, toolWidth: 0.125, peckQ: 0.05, threadPitch: 0.0625,
      threadFirstDoc: 0.01, threadSpringPasses: 2, drillDepth: 1, drillPeck: 0.2,
      useCannedCycles: true, coolant: 'flood',
    };
    const out = generateLatheProgram(
      idParams,
      DEFAULT_MACHINES.haas,
      'inch',
      1000,
      'G54',
      null,
      'none',
      1001,
      {
        toolLibrary: [
          {
            toolNumber: 2,
            name: 'CCMT Boring Bar',
            category: 'lathe-id',
            maxReach: 2.5,
            minBoreDia: 0.625,
          },
        ],
      }
    );
    expect(out.result.warnings.some((w) => w.includes('TOOL REACH WARNING'))).toBe(true);
    expect(out.result.warnings.some((w) => w.includes('MIN BORE WARNING'))).toBe(true);
  });

  it('18. GRBL 1.1 inlines subprograms, skips M01/M07 mist, and emits M00 on multi-tool jobs', () => {
    const op1 = generateFacing({
      toolNumber: 1, toolDiameter: 3.175, startX: 0, startY: 0, lengthX: 40, widthY: 20,
      zTop: 0, zBottom: -0.5, stepDown: 0.5, stepOverPercent: 50, overtravel: 1,
      mode: 'zigzag', safeZ: 5, rPlane: 1, rpm: 6000, feedXY: 800, feedPlunge: 280, coolant: 'mist',
    });
    const op2 = generateCircularPocket({
      toolNumber: 2, toolDiameter: 3.175, centerX: 20, centerY: 10, pocketDiameter: 12,
      zTop: 0, zBottom: -1, stepDown: 0.5, stepOverPercent: 45, finishAllowance: 0.1,
      safeZ: 5, rPlane: 1, rpm: 6000, feedXY: 600, feedPlunge: 200, climb: true, coolant: 'off',
    });

    const out = postProcessJob(
      [op1, op2],
      makeOpts({
        machine: DEFAULT_MACHINES.grbl,
        units: 'mm',
        subprogramMode: 'm98',
        optionalStopBeforeTool: true,
      })
    );
    const execCode = getExecutableCode(out.gcode);

    expect(execCode).not.toMatch(/\bM9[89]\b/);
    expect(execCode).not.toMatch(/\bM0?1\b/);
    expect(execCode).not.toMatch(/\bM0?7\b/);
    expect(execCode).not.toMatch(/\bM0?6\b/);
    expect(execCode).toContain('M00');
    expect(out.warnings.some((w) => w.includes('subprograms'))).toBe(true);
    expect(out.warnings.some((w) => w.includes('M07 mist'))).toBe(true);
    expect(out.warnings.some((w) => w.includes('M00 pause'))).toBe(true);
  });

  it('19. Genmitsu Cubiko clamps RPM/feed, omits coolant, skips S0 for Pen, and checks 145x110x40mm travel', () => {
    const penOp = generateEngraving({
      mode: 'linear', text: 'HI', bottomText: '', toolNumber: 1, toolDiameter: 0.5,
      charHeight: 10, widthScalePct: 100, charSpacingPct: 25, lineSpacingPct: 50,
      originX: 0, originY: 0, linearAlign: 'center', rotationDeg: 0, mirrorX: false, mirrorY: false,
      centerX: 0, centerY: 0, arcRadius: 20, arcPlacement: 'top', topAngleDeg: 90,
      bottomAngleDeg: 270, arcRadialAlign: 'center', zTop: 0, zDepth: -0.1, stepDown: 0.1,
      rPlane: 2, safeZ: 5, rpm: 0, feedXY: 2000, feedPlunge: 700, coolant: 'flood',
    });
    const penOut = postProcess(penOp, makeOpts({ machine: DEFAULT_MACHINES.cubiko, units: 'mm' }));
    const penExec = getExecutableCode(penOut.gcode);
    expect(penExec).not.toMatch(/\bS0\b/);
    expect(penExec).not.toMatch(/\bM0?[789]\b/);

    const oversizeOp = generateFacing({
      toolNumber: 1, toolDiameter: 3.175, startX: 0, startY: 0, lengthX: 160, widthY: 120,
      zTop: 0, zBottom: -0.5, stepDown: 0.5, stepOverPercent: 50, overtravel: 1,
      mode: 'zigzag', safeZ: 5, rPlane: 1, rpm: 15000, feedXY: 3500, feedPlunge: 500, coolant: 'flood',
    });
    const overOut = postProcess(oversizeOp, makeOpts({ machine: DEFAULT_MACHINES.cubiko, units: 'mm' }));
    expect(overOut.gcode).toContain('S10000 M03');
    expect(overOut.gcode).toContain('F2000.0');
    expect(overOut.warnings.some((w) => w.includes('RPM CLAMP'))).toBe(true);
    expect(overOut.warnings.some((w) => w.includes('FEED CLAMP'))).toBe(true);
    expect(overOut.warnings.some((w) => w.includes('TRAVEL LIMIT WARNING'))).toBe(true);
  });

  it('20. Cubiko preset catalog contains 13 CNC & 12 Laser entries and converts units accurately', () => {
    expect(CUBIKO_PRESETS.cnc).toHaveLength(13);
    expect(CUBIKO_PRESETS.laser).toHaveLength(12);

    const alu = CUBIKO_PRESETS.cnc.find((p) => p.id === 'cnc-6061-aluminum')!;
    expect(alu.remarks).toBe('Guideline for light cutting');
    const mmVals = getCubikoCncOpValues(alu, 'mm');
    expect(mmVals).toEqual({
      stepDown: 0.1,
      feedXY: 100,
      feedPlunge: 35,
      rpm: 8000,
      toolDiameter: 3.175,
      coolant: 'off',
    });

    const inVals = getCubikoCncOpValues(alu, 'inch');
    expect(inVals.stepDown).toBeCloseTo(0.1 / 25.4, 4);
    expect(inVals.toolDiameter).toBeCloseTo(0.125, 4);
    expect(inVals.rpm).toBe(8000);
  });

  it('21. Fanuc expanded G82 formats G04 P as integer ms and warns on M97 / LinuxCNC subprograms', () => {
    const spotOp = generateBoltCircle({
      toolNumber: 4, toolDiameter: 0.25, centerX: 0, centerY: 0, boltCircleDiameter: 2,
      holeCount: 2, startAngleDeg: 0, cycle: 'G82', zTop: 0, zBottom: -0.1, rPlane: 0.1,
      safeZ: 1, peckQ: 0, dwellP: 0.5, rpm: 2400, feed: 10, coolant: 'flood',
    });

    const expOut = postProcess(
      spotOp,
      makeOpts({ machine: DEFAULT_MACHINES.fanuc, expandCannedCycles: true })
    );
    expect(expOut.gcode).toContain('G04 P500');
    expect(expOut.gcode).not.toContain('G04 P0.5');

    const m97Out = postProcess(spotOp, makeOpts({ machine: DEFAULT_MACHINES.fanuc, subprogramMode: 'm97' }));
    expect(m97Out.warnings.some((w) => w.includes('M97 is a Haas local subprogram'))).toBe(true);

    const lnxSubOut = postProcess(spotOp, makeOpts({ machine: DEFAULT_MACHINES.fanuc, subprogramMode: 'linuxcnc' }));
    expect(lnxSubOut.warnings.some((w) => w.includes('O-word subprograms'))).toBe(true);
  });

  it('22. LinuxCNC / PathPilot scales G64 tolerance for metric, warns on G84 (G33.1) and M97', () => {
    const tapOp = generateBoltCircle({
      toolNumber: 6, toolDiameter: 8, centerX: 0, centerY: 0, boltCircleDiameter: 40,
      holeCount: 2, startAngleDeg: 0, cycle: 'G84', zTop: 0, zBottom: -12, rPlane: 2,
      safeZ: 20, peckQ: 0, dwellP: 0, rpm: 500, feed: 625, coolant: 'flood',
    });

    const mmOut = postProcess(
      tapOp,
      makeOpts({ machine: DEFAULT_MACHINES.linuxcnc, units: 'mm', subprogramMode: 'm97' })
    );
    expect(mmOut.gcode).toContain('G64 P0.025 G21');
    expect(mmOut.warnings.some((w) => w.includes('G33.1'))).toBe(true);
    expect(mmOut.warnings.some((w) => w.includes('Haas M97'))).toBe(true);

    const inOut = postProcess(tapOp, makeOpts({ machine: DEFAULT_MACHINES.linuxcnc, units: 'inch' }));
    expect(inOut.gcode).toContain('G64 P0.001 G20');
  });

  it('23. Generic machines leave workAreaMm undefined, carry standard RPM/Feed limits, and Haas warns on LinuxCNC sub', () => {
    for (const key of ['fanuc', 'haas', 'haas-classic', 'linuxcnc', 'grbl'] as const) {
      expect(DEFAULT_MACHINES[key].workAreaMm).toBeUndefined();
    }
    expect(DEFAULT_MACHINES.fanuc.maxRpm).toBe(10000);
    expect(DEFAULT_MACHINES.fanuc.maxFeed).toBe(400);
    expect(DEFAULT_MACHINES.haas.maxRpm).toBe(8100);
    expect(DEFAULT_MACHINES.haas.maxFeed).toBe(650);
    expect(DEFAULT_MACHINES['haas-classic'].maxRpm).toBe(7500);
    expect(DEFAULT_MACHINES['haas-classic'].maxFeed).toBe(500);
    expect(DEFAULT_MACHINES.linuxcnc.maxRpm).toBe(10000);
    expect(DEFAULT_MACHINES.linuxcnc.maxFeed).toBe(200);

    const op = generateFacing({
      toolNumber: 1, toolDiameter: 2, startX: 0, startY: 0, lengthX: 4, widthY: 2,
      zTop: 0.05, zBottom: 0, stepDown: 0.05, stepOverPercent: 70, overtravel: 0.1,
      mode: 'zigzag', safeZ: 1, rPlane: 0.1, rpm: 1800, feedXY: 25, feedPlunge: 10, coolant: 'flood',
    });
    const haasOut = postProcess(op, makeOpts({ machine: DEFAULT_MACHINES.haas, subprogramMode: 'linuxcnc' }));
    const classicOut = postProcess(op, makeOpts({ machine: DEFAULT_MACHINES['haas-classic'], subprogramMode: 'linuxcnc' }));
    expect(haasOut.warnings.some((w) => w.includes('O-word subprograms'))).toBe(true);
    expect(classicOut.warnings.some((w) => w.includes('O-word subprograms'))).toBe(true);
  });

  it('24. Siemens SINUMERIK 840D uses .mpf, G71/G70, D1 offset (no G43), SUPA retract, G04 F, and warns on G84', () => {
    expect(DEFAULT_MACHINES.siemens.fileExtension).toBe('.mpf');
    expect(DEFAULT_MACHINES.siemens.workAreaMm).toBeUndefined();
    expect(DEFAULT_MACHINES.siemens.maxRpm).toBe(12000);
    expect(DEFAULT_MACHINES.siemens.maxFeed).toBe(10000);

    const spotOp = generateBoltCircle({
      toolNumber: 4, toolDiameter: 6, centerX: 50, centerY: 50, boltCircleDiameter: 40,
      holeCount: 2, startAngleDeg: 0, cycle: 'G82', zTop: 0, zBottom: -2, rPlane: 2,
      safeZ: 20, peckQ: 0, dwellP: 0.5, rpm: 3000, feed: 250, coolant: 'flood',
    });
    const spotOut = postProcess(spotOp, makeOpts({ machine: DEFAULT_MACHINES.siemens, units: 'mm' }));
    expect(spotOut.gcode).toContain('G17 G40 G90 G94 G71');
    expect(spotOut.gcode).toContain('\nD1\n');
    expect(spotOut.gcode).not.toContain('G43');
    expect(spotOut.gcode).toContain('G04 F0.5');
    expect(spotOut.gcode).toContain('SUPA G00 Z0 D0');

    const sim = parseGcodeToSim(spotOut.gcode, false);
    expect(sim.bounds.minZ).toBe(-2);
    expect(sim.bounds.maxZ).toBe(20);

    const tapOp = generateBoltCircle({
      toolNumber: 6, toolDiameter: 8, centerX: 0, centerY: 0, boltCircleDiameter: 40,
      holeCount: 2, startAngleDeg: 0, cycle: 'G84', zTop: 0, zBottom: -12, rPlane: 2,
      safeZ: 20, peckQ: 0, dwellP: 0, rpm: 500, feed: 625, coolant: 'flood',
    });
    const tapOut = postProcess(tapOp, makeOpts({ machine: DEFAULT_MACHINES.siemens, units: 'mm' }));
    expect(tapOut.warnings.some((w) => w.includes('CYCLE84'))).toBe(true);
  });

  it('25. Heidenhain TNC7 ISO uses .i, %O#### G71 header, M91 retract, no G43, G04 F, and warns on G84', () => {
    expect(DEFAULT_MACHINES.heidenhain.fileExtension).toBe('.i');
    expect(DEFAULT_MACHINES.heidenhain.workAreaMm).toBeUndefined();
    expect(DEFAULT_MACHINES.heidenhain.maxRpm).toBe(18000);
    expect(DEFAULT_MACHINES.heidenhain.maxFeed).toBe(10000);

    const spotOp = generateBoltCircle({
      toolNumber: 4, toolDiameter: 6, centerX: 50, centerY: 50, boltCircleDiameter: 40,
      holeCount: 2, startAngleDeg: 0, cycle: 'G82', zTop: 0, zBottom: -2, rPlane: 2,
      safeZ: 20, peckQ: 0, dwellP: 0.5, rpm: 3000, feed: 250, coolant: 'flood',
    });
    const spotOut = postProcess(spotOp, makeOpts({ machine: DEFAULT_MACHINES.heidenhain, units: 'mm', programNumber: 1000 }));
    expect(spotOut.gcode.startsWith('%O1000 G71')).toBe(true);
    expect(spotOut.gcode).toContain('G17 G40 G90 G94 G71');
    expect(spotOut.gcode).not.toContain('G43');
    expect(spotOut.gcode).toContain('G04 F0.5');
    expect(spotOut.gcode).toContain('G00 Z0 M91');

    const sim = parseGcodeToSim(spotOut.gcode, false);
    expect(sim.bounds.minZ).toBe(-2);
    expect(sim.bounds.maxZ).toBe(20);

    const tapOp = generateBoltCircle({
      toolNumber: 6, toolDiameter: 8, centerX: 0, centerY: 0, boltCircleDiameter: 40,
      holeCount: 2, startAngleDeg: 0, cycle: 'G84', zTop: 0, zBottom: -12, rPlane: 2,
      safeZ: 20, peckQ: 0, dwellP: 0, rpm: 500, feed: 625, coolant: 'flood',
    });
    const tapOut = postProcess(tapOp, makeOpts({ machine: DEFAULT_MACHINES.heidenhain, units: 'mm' }));
    expect(tapOut.warnings.some((w) => w.includes('CYCL DEF 207'))).toBe(true);
  });

  it('26. Arc & helical I/J output matches controller dialect (Heidenhain abs IJ, Siemens full-circle XY, Cubiko helical)', () => {
    const pocketOp = generateCircularPocket({
      toolNumber: 1, toolDiameter: 3.175, centerX: 50, centerY: 50, pocketDiameter: 20,
      zTop: 0, zBottom: -1, stepDown: 1, stepOverPercent: 50, finishAllowance: 0,
      safeZ: 5, rPlane: 1, rpm: 8000, feedXY: 600, feedPlunge: 200, climb: true, coolant: 'off',
    });

    // Heidenhain G90: absolute I50.0 J50.0 center and explicit X/Y on full 360° circle
    const heidAbs = postProcess(pocketOp, makeOpts({ machine: DEFAULT_MACHINES.heidenhain, units: 'mm', coordMode: 'G90' }));
    expect(heidAbs.gcode).toContain('I50.0 J50.0');
    const heidArcLines = getExecutableCode(heidAbs.gcode).split('\n').filter((l) => l.startsWith('G03'));
    expect(heidArcLines.length).toBeGreaterThan(0);
    expect(heidArcLines.every((l) => /\bX/.test(l) && /\bY/.test(l))).toBe(true);
    const heidSim = parseGcodeToSim(heidAbs.gcode, false);
    const heidArcs = heidSim.segments.filter((s) => s.kind === 'arc');
    expect(heidArcs.length).toBeGreaterThan(0);
    expect(heidArcs.every((s) => Math.abs((s.cx ?? 0) - 50) < 0.01 && Math.abs((s.cy ?? 0) - 50) < 0.01)).toBe(true);
    expect(Math.max(...heidArcs.map((s) => s.r ?? 0))).toBeCloseTo(8.4125, 2);
    expect(heidSim.bounds.maxX).toBeCloseTo(58.4125, 2);

    // Heidenhain G91: incremental I/J offsets
    const heidInc = postProcess(pocketOp, makeOpts({ machine: DEFAULT_MACHINES.heidenhain, units: 'mm', coordMode: 'G91' }));
    expect(heidInc.gcode).not.toContain('I50.0 J50.0');

    // Siemens 840D G90: incremental I/J and explicit X/Y on full 360° circle
    const siemAbs = postProcess(pocketOp, makeOpts({ machine: DEFAULT_MACHINES.siemens, units: 'mm', coordMode: 'G90' }));
    const siemArcLines = getExecutableCode(siemAbs.gcode).split('\n').filter((l) => l.startsWith('G03'));
    expect(siemArcLines.length).toBeGreaterThan(0);
    expect(siemArcLines.every((l) => /\bX/.test(l) && /\bY/.test(l))).toBe(true);
    const siemSim = parseGcodeToSim(siemAbs.gcode, false);
    const siemArcs = siemSim.segments.filter((s) => s.kind === 'arc');
    expect(siemArcs.every((s) => Math.abs((s.cx ?? 0) - 50) < 0.01 && Math.abs((s.cy ?? 0) - 50) < 0.01)).toBe(true);
    expect(Math.max(...siemArcs.map((s) => s.r ?? 0))).toBeCloseTo(8.4125, 2);
    expect(siemSim.bounds.maxX).toBeCloseTo(58.4125, 2);

    // Cubiko / GRBL: helical G03 with Z, incremental I/J, no R-format arcs
    const cubikoOut = postProcess(pocketOp, makeOpts({ machine: DEFAULT_MACHINES.cubiko, units: 'mm', coordMode: 'G90' }));
    const cubikoExec = getExecutableCode(cubikoOut.gcode);
    expect(cubikoExec).toMatch(/G03[^\n]*Z-1\.0[^\n]*I/);
    expect(cubikoExec).not.toMatch(/G0[23][^\n]*\bR/);
    const cubikoSim = parseGcodeToSim(cubikoOut.gcode, false);
    const cubikoArcs = cubikoSim.segments.filter((s) => s.kind === 'arc');
    expect(cubikoArcs.every((s) => Math.abs((s.cx ?? 0) - 50) < 0.01 && Math.abs((s.cy ?? 0) - 50) < 0.01)).toBe(true);
    expect(Math.max(...cubikoArcs.map((s) => s.r ?? 0))).toBeCloseTo(8.4125, 2);
    expect(cubikoSim.bounds.maxX).toBeCloseTo(58.4125, 2);
  });
});