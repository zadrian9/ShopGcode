import type { BoundingBox, MachineProfile, PostResult, SubprogramMode, UnitSystem } from '../ir';
import type { CadDocument } from '../cad/types';

export type LatheOpType = 'od-rough' | 'profile-cad' | 'face' | 'groove-part' | 'thread' | 'drill';

export interface LatheParams {
  opType: LatheOpType;
  toolNumber: number;
  diameterMode: boolean;
  speedMode: 'G96' | 'G97';
  spindleSpeed: number;
  maxRpmClamp: number;
  feedMode: 'G99' | 'G98';
  roughFeed: number;
  finishFeed: number;
  stockDia: number;
  finishDia: number;
  zStart: number;
  zLength: number;
  depthOfCut: number;
  finishAllowX: number;
  finishAllowZ: number;
  chamfer: number;
  isID: boolean;
  cadScale: number;
  cadFlipZ: boolean;
  cadEnabledLayers: string[];
  grooveZ: number;
  grooveWidth: number;
  toolWidth: number;
  peckQ: number;
  threadPitch: number;
  threadFirstDoc: number;
  threadSpringPasses: number;
  drillDepth: number;
  drillPeck: number;
  useCannedCycles: boolean;
  coolant: 'flood' | 'off';
}

export interface LatheStackItem {
  id: string;
  label: string;
  params: LatheParams;
  cadDoc?: CadDocument | null;
}

export interface LatheSafetyOptions {
  chuckSafeZ?: number;
  turretSafeX?: number;
  turretSafeZ?: number;
  toolLibrary?: Array<{
    toolNumber: number;
    name: string;
    category: string;
    maxReach?: number;
    minBoreDia?: number;
  }>;
}

export interface LathePlotData {
  stockDia: number;
  stockLen: number;
  segments: Array<{ type: 'rapid' | 'cut' | 'thread'; x1: number; z1: number; x2: number; z2: number }>;
  cadProfile?: Array<{ z: number; xRad: number }>;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export const SAMPLE_LATHE_SHAFT_DXF = `0
SECTION
2
HEADER
9
$INSUNITS
70
1
0
ENDSEC
0
SECTION
2
ENTITIES
0
LWPOLYLINE
8
PROFILE
90
8
70
0
10
3.0
20
0.325
10
2.95
20
0.375
10
2.0
20
0.375
10
2.0
20
0.60
10
1.15
20
0.60
10
0.95
20
0.80
10
0.0
20
0.80
10
0.0
20
0.95
0
ENDSEC
0
EOF`;

function extractLatheProfile(
  doc: CadDocument,
  scale: number,
  flipZ: boolean,
  enabledLayers: string[]
): { pts: Array<{ z: number; xRad: number }>; maxDia: number; length: number } {
  const layerSet = new Set(enabledLayers);
  const chains = doc.chains.filter((c) => layerSet.has(c.layer) && c.points.length >= 2);
  if (chains.length === 0) {
    throw new Error('No geometry found on enabled layers in the Lathe DXF/SVG file.');
  }

  let best = chains[0];
  let bestLen = -1;
  for (const ch of chains) {
    let l = 0;
    for (let i = 1; i < ch.points.length; i++) {
      l += Math.hypot(ch.points[i].x - ch.points[i - 1].x, ch.points[i].y - ch.points[i - 1].y);
    }
    if (l > bestLen) { bestLen = l; best = ch; }
  }

  let raw = best.points.map((pt) => ({ z: (flipZ ? -pt.x : pt.x) * scale, xRad: pt.y * scale }));
  const hasPos = raw.some((p) => p.xRad > 1e-4);
  const hasNeg = raw.some((p) => p.xRad < -1e-4);
  if (hasPos && hasNeg) raw = raw.filter((p) => p.xRad >= -1e-4);
  else if (!hasPos && hasNeg) raw = raw.map((p) => ({ z: p.z, xRad: Math.abs(p.xRad) }));
  else raw = raw.map((p) => ({ z: p.z, xRad: Math.max(0, p.xRad) }));

  if (best.closed) {
    const filtered = raw.filter((p, idx) => {
      if (p.xRad > 1e-4) return true;
      const prev = raw[(idx - 1 + raw.length) % raw.length];
      const next = raw[(idx + 1) % raw.length];
      return prev.xRad > 1e-4 || next.xRad > 1e-4;
    });
    if (filtered.length >= 2) raw = filtered;
  }

  if (raw.length < 2) throw new Error('Could not extract a valid 2D turning profile.');

  const maxZ = Math.max(...raw.map((p) => p.z));
  const minZ = Math.min(...raw.map((p) => p.z));
  const maxRad = Math.max(...raw.map((p) => p.xRad));
  let shifted = raw.map((p) => ({ z: p.z - maxZ, xRad: p.xRad }));
  if (shifted[0].z < shifted[shifted.length - 1].z) shifted = shifted.reverse();

  return { pts: shifted, maxDia: maxRad * 2, length: Math.max(0.1, maxZ - minZ) };
}

function findStopZForRadius(pts: Array<{ z: number; xRad: number }>, rCut: number, isID: boolean): number {
  const stopZ = pts[pts.length - 1].z;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (isID ? a.xRad <= rCut : a.xRad >= rCut) return a.z;
    if (isID ? b.xRad <= rCut : b.xRad >= rCut) {
      const dr = b.xRad - a.xRad;
      const t = Math.abs(dr) > 1e-7 ? (rCut - a.xRad) / dr : 0;
      return a.z + Math.max(0, Math.min(1, t)) * (b.z - a.z);
    }
  }
  return stopZ;
}

export function generateLatheProgram(
  p: LatheParams,
  machine: MachineProfile,
  units: UnitSystem,
  programNumber: number,
  workOffset: string,
  cadDoc?: CadDocument | null,
  subprogramMode: SubprogramMode = 'none',
  subprogramNumber = 1001,
  safety?: LatheSafetyOptions
): { result: PostResult; plot: LathePlotData } {
  return postProcessLatheJob(
    [{ id: 'single', label: `LATHE ${p.opType.toUpperCase()}`, params: p, cadDoc }],
    machine,
    units,
    programNumber,
    workOffset,
    subprogramMode,
    subprogramNumber,
    safety
  );
}

export function postProcessLatheJob(
  items: LatheStackItem[],
  machine: MachineProfile,
  units: UnitSystem,
  programNumber: number,
  workOffset: string,
  subprogramMode: SubprogramMode = 'none',
  subprogramNumber = 1001,
  safety?: LatheSafetyOptions
): { result: PostResult; plot: LathePlotData } {
  if (items.length === 0) throw new Error('Add at least one lathe operation.');

  const prec = units === 'inch' ? 4 : 3;
  const fmt = (n: number) => {
    const r = Number(n.toFixed(prec));
    const s = (Object.is(r, -0) ? 0 : r).toFixed(prec).replace(/0+$/, '');
    return s.endsWith('.') ? `${s}0` : s;
  };
  const cmt = (t: string) => (machine.commentStyle === 'paren' ? `(${t.toUpperCase()})` : `; ${t.toUpperCase()}`);
  const isHaas = machine.controller === 'haas' || machine.controller === 'haas-classic';
  const padDigits = machine.programNumberDigits ?? (isHaas ? 5 : 4);
  const useSub = subprogramMode !== 'none';
  const clr = units === 'inch' ? 0.1 : 2.5;
  const warnings: string[] = [];
  const pushWarning = (msg: string) => {
    if (!warnings.includes(msg)) warnings.push(msg);
  };

  const toActiveUnits = (val: number) =>
    machine.defaultUnits === units ? val : machine.defaultUnits === 'inch' ? val * 25.4 : val / 25.4;

  const maxRpmLimit =
    machine.maxRpm !== undefined && machine.maxRpm > 0 ? Math.round(machine.maxRpm) : undefined;
  const clampRpm = (rpm: number): number => {
    const rounded = Math.round(rpm);
    if (maxRpmLimit !== undefined && rounded > maxRpmLimit) {
      pushWarning(
        `RPM CLAMP: Requested S${rounded} clamped to ${machine.name} max S${maxRpmLimit}.`
      );
      return maxRpmLimit;
    }
    return rounded;
  };

  const maxFeedPerMin =
    machine.maxFeed !== undefined && machine.maxFeed > 0
      ? Number(toActiveUnits(machine.maxFeed).toFixed(prec))
      : undefined;
  const clampFeed = (feed: number, feedMode: 'G98' | 'G99'): number => {
    if (feedMode === 'G98' && maxFeedPerMin !== undefined && feed > maxFeedPerMin + 1e-6) {
      pushWarning(
        `FEED CLAMP: Requested F${fmt(feed)} clamped to ${machine.name} max F${fmt(maxFeedPerMin)} ${units}/min.`
      );
      return maxFeedPerMin;
    }
    return feed;
  };

  const safeIdxX =
    safety?.turretSafeX !== undefined && Number.isFinite(safety.turretSafeX)
      ? safety.turretSafeX
      : machine.turretSafeX !== undefined && Number.isFinite(machine.turretSafeX)
      ? toActiveUnits(machine.turretSafeX)
      : undefined;
  const safeIdxZ =
    safety?.turretSafeZ !== undefined && Number.isFinite(safety.turretSafeZ)
      ? safety.turretSafeZ
      : machine.turretSafeZ !== undefined && Number.isFinite(machine.turretSafeZ)
      ? toActiveUnits(machine.turretSafeZ)
      : undefined;
  const hasSafeIndex = safeIdxX !== undefined && safeIdxZ !== undefined;
  const formatSafeRetract = (diameterMode: boolean) => {
    if (!hasSafeIndex) return 'G28 U0. W0.';
    const xOut = diameterMode ? safeIdxX! : safeIdxX! / 2;
    return `G00 X${fmt(xOut)} Z${fmt(safeIdxZ!)} ${cmt('SAFE TURRET INDEX')}`;
  };

  const mainLines: string[] = [];
  const allSubBlocks: string[][] = [];
  const segs: LathePlotData['segments'] = [];
  const bounds: BoundingBox = { minX: Infinity, maxX: -Infinity, minY: 0, maxY: 0, minZ: Infinity, maxZ: -Infinity };
  let cadProfileOut: Array<{ z: number; xRad: number }> | undefined;
  let maxStockDia = 0;
  let maxStockLen = 1;

  const firstP = items[0].params;
  const progTitle = items.length === 1 ? items[0].label : `MULTI-OP LATHE (${items.length} OPS)`;

  if (machine.usePercentWrapper) mainLines.push('%');
  if (machine.programNumberPrefix === 'O') {
    mainLines.push(`O${String(programNumber).padStart(padDigits, '0')} ${cmt(progTitle)}`);
  } else {
    mainLines.push(cmt(progTitle));
  }
  mainLines.push(cmt('NOTICE: DRY RUN AND VERIFY ALL CODE BEFORE CUTTING'));
  mainLines.push(cmt('USER ASSUMES ALL LIABILITY FOR CRASHES OR MACHINE DAMAGE'));
  mainLines.push(cmt(`${machine.name} | ${firstP.diameterMode ? 'DIAMETER' : 'RADIUS'} MODE`));

  const seenTools = new Set<number>();
  items.forEach((it) => {
    if (!seenTools.has(it.params.toolNumber)) {
      seenTools.add(it.params.toolNumber);
      const tPad = String(it.params.toolNumber).padStart(2, '0');
      mainLines.push(cmt(`T${tPad}${tPad}: ${it.label}`));
    }
  });

  mainLines.push(`G18 ${units === 'inch' ? 'G20' : 'G21'} G40 G80 ${firstP.feedMode}`);

  let activeTool: number | null = null;
  let curXRad = firstP.stockDia / 2 + clr;
  let curZ = firstP.zStart + clr;

  const addSeg = (type: 'rapid' | 'cut' | 'thread', xDia: number, z: number) => {
    const nx = xDia / 2;
    segs.push({ type, x1: curXRad, z1: curZ, x2: nx, z2: z });
    bounds.minX = Math.min(bounds.minX, curXRad, nx);
    bounds.maxX = Math.max(bounds.maxX, curXRad, nx);
    bounds.minZ = Math.min(bounds.minZ, curZ, z);
    bounds.maxZ = Math.max(bounds.maxZ, curZ, z);
    curXRad = nx;
    curZ = z;
  };

  items.forEach((item, opIdx) => {
    const p = item.params;
    const fmtX = (diaVal: number) => fmt(p.diameterMode ? diaVal : diaVal / 2);
    const canCanned = p.useCannedCycles && machine.supportsCannedCycles;
    const nStart = 100 + opIdx * 100;
    const nEnd = nStart + 50;
    const subNum = subprogramNumber + opIdx;
    const subLines: string[] = [];
    const body = useSub ? subLines : mainLines;

    maxStockDia = Math.max(maxStockDia, p.stockDia);
    maxStockLen = Math.max(maxStockLen, p.zLength, p.drillDepth);

    mainLines.push('');
    mainLines.push(cmt(`OP ${opIdx + 1}: ${item.label}`));

    const tPad = String(p.toolNumber).padStart(2, '0');
    const effRoughFeed = clampFeed(p.roughFeed, p.feedMode);
    const effFinishFeed = clampFeed(p.finishFeed, p.feedMode);
    if (activeTool !== p.toolNumber) {
      if (activeTool !== null) {
        mainLines.push('M09');
        mainLines.push(formatSafeRetract(p.diameterMode));
        mainLines.push('M01');
      }
      mainLines.push(`T${tPad}${tPad} ${cmt(`TOOL ${p.toolNumber}`)}`);
      mainLines.push(workOffset);
      mainLines.push(p.feedMode);
      activeTool = p.toolNumber;
    } else {
      mainLines.push(cmt(`CONTINUING WITH T${tPad}${tPad}`));
    }

    if (p.speedMode === 'G96' && p.opType !== 'thread') {
      mainLines.push(`G50 S${clampRpm(p.maxRpmClamp)} ${cmt('MAX RPM CLAMP')}`);
      mainLines.push(`G96 S${Math.round(p.spindleSpeed)} M03`);
    } else {
      mainLines.push(`G97 S${clampRpm(p.spindleSpeed)} M03`);
    }
    if (p.coolant === 'flood') mainLines.push('M08');

    if (useSub) {
      if (subprogramMode === 'm98') {
        mainLines.push(`M98 P${subNum}`);
        subLines.push(`O${String(subNum).padStart(padDigits, '0')} ${cmt(`SUB OP ${opIdx + 1}: ${item.label}`)}`);
      } else if (subprogramMode === 'm97') {
        mainLines.push(`M97 P${subNum}`);
        subLines.push(`N${subNum} ${cmt(`LOCAL SUB OP ${opIdx + 1}: ${item.label}`)}`);
      } else if (subprogramMode === 'linuxcnc') {
        mainLines.push(`O${subNum} call`);
        subLines.push(`O${subNum} sub ${cmt(`OP ${opIdx + 1}: ${item.label}`)}`);
      }
    }

    const zEnd = p.zStart - Math.abs(p.zLength);
    let opAxialLength = Math.abs(p.zLength);

    if (p.opType === 'profile-cad') {
      if (!item.cadDoc) throw new Error('Import a DXF or SVG lathe profile.');
      if (p.depthOfCut <= 0) throw new Error('Depth of cut must be > 0.');
      const extracted = extractLatheProfile(item.cadDoc, p.cadScale, p.cadFlipZ, p.cadEnabledLayers);
      cadProfileOut = extracted.pts;
      opAxialLength = extracted.length;
      maxStockLen = Math.max(maxStockLen, extracted.length);

      const minProfileDia = Math.min(...extracted.pts.map((pt) => pt.xRad * 2));
      const maxProfileDia = extracted.maxDia;
      const effStockDia = p.isID ? Math.min(p.stockDia, maxProfileDia - 0.05) : Math.max(p.stockDia, maxProfileDia);
      const startX = p.isID ? effStockDia - clr : effStockDia + clr;

      body.push(`G00 X${fmtX(startX)} Z${fmt(p.zStart + clr)}`);
      addSeg('rapid', startX, p.zStart + clr);

      if (canCanned) {
        const uSign = p.isID ? -p.finishAllowX : p.finishAllowX;
        if (isHaas) {
          body.push(`G71 P${nStart} Q${nEnd} U${fmt(uSign)} W${fmt(p.finishAllowZ)} D${fmt(p.depthOfCut)} F${fmt(effRoughFeed)}`);
        } else {
          body.push(`G71 U${fmt(p.depthOfCut)} R${fmt(clr * 0.5)}`);
          body.push(`G71 P${nStart} Q${nEnd} U${fmt(uSign)} W${fmt(p.finishAllowZ)} F${fmt(effRoughFeed)}`);
        }
        extracted.pts.forEach((pt, idx) => {
          const dia = pt.xRad * 2;
          const z = pt.z + p.zStart;
          if (idx === 0) {
            body.push(`N${nStart} G00 X${fmtX(dia)}`);
            body.push(`G01 Z${fmt(z)} F${fmt(effFinishFeed)}`);
          } else {
            body.push(`X${fmtX(dia)} Z${fmt(z)}`);
          }
        });
        body.push(`N${nEnd} X${fmtX(startX)}`);
        body.push(`G70 P${nStart} Q${nEnd} ${cmt('FINISH PROFILE PASS')}`);
      }

      const stepDia = p.depthOfCut * 2;
      let curDia = effStockDia;
      const limitDia = p.isID ? maxProfileDia - p.finishAllowX : minProfileDia + p.finishAllowX;
      while (p.isID ? curDia < limitDia - 1e-5 : curDia > limitDia + 1e-5) {
        curDia = p.isID ? Math.min(limitDia, curDia + stepDia) : Math.max(limitDia, curDia - stepDia);
        const stopZ = findStopZForRadius(extracted.pts, curDia / 2, p.isID) + p.zStart + p.finishAllowZ;
        if (stopZ < p.zStart) {
          if (!canCanned) {
            body.push(`G00 X${fmtX(curDia)}`);
            body.push(`G01 Z${fmt(stopZ)} F${fmt(effRoughFeed)}`);
            body.push(`G00 X${fmtX(startX)}`);
            body.push(`Z${fmt(p.zStart + clr)}`);
          }
          addSeg('rapid', curDia, p.zStart + clr);
          addSeg('cut', curDia, stopZ);
          addSeg('rapid', startX, stopZ);
          addSeg('rapid', startX, p.zStart + clr);
        }
      }

      extracted.pts.forEach((pt, idx) => {
        const dia = pt.xRad * 2;
        const z = pt.z + p.zStart;
        if (idx === 0) {
          if (!canCanned) {
            body.push(`G00 X${fmtX(dia)} Z${fmt(p.zStart + clr)}`);
            body.push(`G01 Z${fmt(z)} F${fmt(effFinishFeed)}`);
          }
          addSeg('rapid', dia, p.zStart + clr);
          addSeg('cut', dia, z);
        } else {
          if (!canCanned) body.push(`X${fmtX(dia)} Z${fmt(z)}`);
          addSeg('cut', dia, z);
        }
      });
      if (!canCanned) body.push(`G00 X${fmtX(startX)}`);
      addSeg('rapid', startX, curZ);
    } else if (p.opType === 'od-rough') {
      if (!p.isID && p.finishDia >= p.stockDia) throw new Error('OD Finish Diameter must be < Stock Diameter.');
      if (p.isID && p.finishDia <= p.stockDia) throw new Error('ID Finish Diameter must be > Starter Bore.');
      if (p.depthOfCut <= 0) throw new Error('Depth of cut must be > 0.');

      const startX = p.isID ? p.stockDia - clr : p.stockDia + clr;
      body.push(`G00 X${fmtX(startX)} Z${fmt(p.zStart + clr)}`);
      addSeg('rapid', startX, p.zStart + clr);

      if (canCanned) {
        const uSign = p.isID ? -p.finishAllowX : p.finishAllowX;
        if (isHaas) {
          body.push(`G71 P${nStart} Q${nEnd} U${fmt(uSign)} W${fmt(p.finishAllowZ)} D${fmt(p.depthOfCut)} F${fmt(effRoughFeed)}`);
        } else {
          body.push(`G71 U${fmt(p.depthOfCut)} R${fmt(clr * 0.5)}`);
          body.push(`G71 P${nStart} Q${nEnd} U${fmt(uSign)} W${fmt(p.finishAllowZ)} F${fmt(effRoughFeed)}`);
        }
        const chDia = p.isID ? p.finishDia + 2 * p.chamfer : p.finishDia - 2 * p.chamfer;
        body.push(`N${nStart} G00 X${fmtX(p.chamfer > 0 ? chDia : p.finishDia)}`);
        body.push(`G01 Z${fmt(p.zStart)} F${fmt(effFinishFeed)}`);
        if (p.chamfer > 0) body.push(`X${fmtX(p.finishDia)} Z${fmt(p.zStart - p.chamfer)}`);
        body.push(`Z${fmt(zEnd)}`);
        body.push(`N${nEnd} X${fmtX(startX)}`);
        body.push(`G70 P${nStart} Q${nEnd} ${cmt('FINISH PASS')}`);
      }

      const stepDia = p.depthOfCut * 2;
      let curDia = p.stockDia;
      const targetRoughDia = p.isID ? p.finishDia - p.finishAllowX : p.finishDia + p.finishAllowX;
      while (p.isID ? curDia < targetRoughDia - 1e-5 : curDia > targetRoughDia + 1e-5) {
        curDia = p.isID ? Math.min(targetRoughDia, curDia + stepDia) : Math.max(targetRoughDia, curDia - stepDia);
        if (!canCanned) {
          body.push(`G00 X${fmtX(curDia)}`);
          body.push(`G01 Z${fmt(zEnd + p.finishAllowZ)} F${fmt(effRoughFeed)}`);
          body.push(`G00 X${fmtX(startX)}`);
          body.push(`Z${fmt(p.zStart + clr)}`);
        }
        addSeg('rapid', curDia, p.zStart + clr);
        addSeg('cut', curDia, zEnd + p.finishAllowZ);
        addSeg('rapid', startX, zEnd + p.finishAllowZ);
        addSeg('rapid', startX, p.zStart + clr);
      }
      const chDia = p.isID ? p.finishDia + 2 * p.chamfer : p.finishDia - 2 * p.chamfer;
      if (!canCanned) {
        body.push(`G00 X${fmtX(p.chamfer > 0 ? chDia : p.finishDia)}`);
        body.push(`G01 Z${fmt(p.zStart)} F${fmt(effFinishFeed)}`);
        if (p.chamfer > 0) body.push(`X${fmtX(p.finishDia)} Z${fmt(p.zStart - p.chamfer)}`);
        body.push(`Z${fmt(zEnd)}`);
        body.push(`X${fmtX(startX)}`);
      }
      addSeg('rapid', p.chamfer > 0 ? chDia : p.finishDia, p.zStart + clr);
      addSeg('cut', p.chamfer > 0 ? chDia : p.finishDia, p.zStart);
      if (p.chamfer > 0) addSeg('cut', p.finishDia, p.zStart - p.chamfer);
      addSeg('cut', p.finishDia, zEnd);
      addSeg('rapid', startX, zEnd);
    } else if (p.opType === 'face') {
      if (p.depthOfCut <= 0) throw new Error('Face DOC must be > 0.');
      const startX = p.stockDia + clr;
      const endX = -(units === 'inch' ? 0.04 : 1.0);
      body.push(`G00 X${fmtX(startX)} Z${fmt(p.zStart + clr)}`);
      addSeg('rapid', startX, p.zStart + clr);

      let z = p.zStart;
      while (z > zEnd + 1e-6) {
        z = Math.max(zEnd, z - p.depthOfCut);
        body.push(`G00 Z${fmt(z)}`);
        body.push(`G01 X${fmtX(endX)} F${fmt(effRoughFeed)}`);
        body.push(`G00 Z${fmt(z + clr * 0.5)}`);
        body.push(`X${fmtX(startX)}`);
        addSeg('rapid', startX, z);
        addSeg('cut', 0, z);
        addSeg('rapid', 0, z + clr * 0.5);
        addSeg('rapid', startX, z + clr * 0.5);
      }
    } else if (p.opType === 'groove-part') {
      if (p.finishDia >= p.stockDia) throw new Error('Root Dia must be < Stock Dia.');
      const startX = p.stockDia + clr;
      const grooveEndZ = p.grooveZ - Math.max(0, p.grooveWidth - p.toolWidth);
      body.push(`G00 X${fmtX(startX)} Z${fmt(p.grooveZ)}`);
      addSeg('rapid', startX, p.grooveZ);

      if (canCanned) {
        const scaleInt = units === 'inch' ? 10000 : 1000;
        if (isHaas) {
          body.push(`G75 X${fmtX(p.finishDia)} Z${fmt(grooveEndZ)} I${fmt(p.peckQ)} K${fmt(p.toolWidth * 0.8)} F${fmt(effRoughFeed)}`);
        } else {
          body.push(`G75 R${fmt(clr * 0.3)}`);
          body.push(`G75 X${fmtX(p.finishDia)} Z${fmt(grooveEndZ)} P${Math.round(p.peckQ * scaleInt)} Q${Math.round(p.toolWidth * 0.8 * scaleInt)} F${fmt(effRoughFeed)}`);
        }
      } else {
        const stepZ = Math.max(0.01, p.toolWidth * 0.8);
        const passes = Math.max(1, Math.ceil(Math.max(0, p.grooveWidth - p.toolWidth) / stepZ) + 1);
        for (let i = 0; i < passes; i++) {
          const curG = p.grooveZ - Math.min(Math.max(0, p.grooveWidth - p.toolWidth), i * stepZ);
          body.push(`G00 Z${fmt(curG)}`);
          body.push(`G01 X${fmtX(p.finishDia)} F${fmt(effRoughFeed)}`);
          body.push(`G00 X${fmtX(startX)}`);
        }
      }
      addSeg('cut', p.finishDia, grooveEndZ);
      addSeg('rapid', startX, grooveEndZ);
    } else if (p.opType === 'thread') {
      if (p.threadPitch <= 0) throw new Error('Thread pitch must be > 0.');
      const height = (p.isID ? 0.5413 : 0.6134) * p.threadPitch;
      const targetX = p.isID ? p.stockDia : p.stockDia - 2 * height;
      const startX = p.isID ? p.stockDia - 2 * height - clr : p.stockDia + clr;
      body.push(`G00 X${fmtX(startX)} Z${fmt(p.zStart + p.threadPitch * 2)}`);
      addSeg('rapid', startX, p.zStart + p.threadPitch * 2);

      if (isHaas) {
        body.push(`G76 X${fmtX(targetX)} Z${fmt(zEnd)} K${fmt(height)} D${fmt(p.threadFirstDoc)} A60. F${fmt(p.threadPitch)}`);
      } else {
        const sp = String(Math.max(0, Math.min(99, p.threadSpringPasses))).padStart(2, '0');
        const scaleInt = units === 'inch' ? 10000 : 1000;
        body.push(`G76 P${sp}0060 Q${Math.round(p.threadFirstDoc * 0.3 * scaleInt)} R${fmt(units === 'inch' ? 0.002 : 0.05)}`);
        body.push(`G76 X${fmtX(targetX)} Z${fmt(zEnd)} P${Math.round(height * scaleInt)} Q${Math.round(p.threadFirstDoc * scaleInt)} F${fmt(p.threadPitch)}`);
      }
      for (let k = 1; k <= 3; k++) {
        const d = p.isID ? startX + ((targetX - startX) * k) / 3 : p.stockDia - (2 * height * k) / 3;
        addSeg('rapid', d, p.zStart + p.threadPitch * 2);
        addSeg('thread', d, zEnd);
        addSeg('rapid', startX, zEnd);
      }
    } else if (p.opType === 'drill') {
      const zDrill = p.zStart - Math.abs(p.drillDepth);
      opAxialLength = Math.abs(p.drillDepth);
      body.push(`G00 X0.0 Z${fmt(p.zStart + clr)}`);
      addSeg('rapid', 0, p.zStart + clr);
      if (canCanned) {
        body.push(`G83 Z${fmt(zDrill)} R${fmt(p.zStart + clr)} Q${fmt(p.drillPeck)} F${fmt(effRoughFeed)}`);
        body.push('G80');
      } else {
        let cur = p.zStart;
        while (cur > zDrill + 1e-6) {
          cur = Math.max(zDrill, cur - Math.max(0.01, p.drillPeck));
          body.push(`G01 Z${fmt(cur)} F${fmt(effRoughFeed)}`);
          body.push(`G00 Z${fmt(p.zStart + clr)}`);
        }
      }
      addSeg('cut', 0, zDrill);
      addSeg('rapid', 0, p.zStart + clr);
    }

    // Boring Bar Reach, Groove Reach, & Min Bore Diameter Checks
    const matchedTool = safety?.toolLibrary?.find(
      (t) => t.category.startsWith('lathe-') && t.toolNumber === p.toolNumber
    );
    if (matchedTool) {
      if (matchedTool.maxReach && matchedTool.maxReach > 0) {
        if (p.opType === 'groove-part') {
          const radDepth = (p.stockDia - p.finishDia) / 2;
          if (radDepth > matchedTool.maxReach + 1e-4) {
            pushWarning(
              `TOOL REACH WARNING (T${tPad} ${matchedTool.name}): Groove depth ${fmt(radDepth)} ${units} exceeds Max Reach ${fmt(matchedTool.maxReach)} ${units}.`
            );
          }
        } else if (
          (p.isID || p.opType === 'drill') &&
          opAxialLength > matchedTool.maxReach + 1e-4
        ) {
          pushWarning(
            `TOOL REACH WARNING (T${tPad} ${matchedTool.name}): Cut length ${fmt(opAxialLength)} ${units} exceeds Max Reach ${fmt(matchedTool.maxReach)} ${units}.`
          );
        }
      }
      if (
        p.isID &&
        matchedTool.minBoreDia &&
        matchedTool.minBoreDia > 0 &&
        p.stockDia < matchedTool.minBoreDia - 1e-4
      ) {
        pushWarning(
          `MIN BORE WARNING (T${tPad} ${matchedTool.name}): Starter bore Ø${fmt(p.stockDia)} ${units} is smaller than Min Bore Ø${fmt(matchedTool.minBoreDia)} ${units}.`
        );
      }
    }

    if (useSub && subLines.length > 0) {
      subLines.push(subprogramMode === 'linuxcnc' ? `O${subNum} endsub` : 'M99');
      allSubBlocks.push(subLines);
    }
  });

  if (
    safety?.chuckSafeZ !== undefined &&
    Number.isFinite(safety.chuckSafeZ) &&
    Number.isFinite(bounds.minZ) &&
    bounds.minZ < safety.chuckSafeZ - 1e-4
  ) {
    pushWarning(
      `CHUCK KEEP-OUT VIOLATION: Toolpath reaches Z${fmt(bounds.minZ)} ${units}, past Chuck Safe Z limit (${fmt(safety.chuckSafeZ)} ${units}) — risk of jaw collision!`
    );
    mainLines.splice(
      Math.min(4, mainLines.length),
      0,
      cmt(`WARNING: TOOLPATH Z${fmt(bounds.minZ)} EXCEEDS CHUCK SAFE Z ${fmt(safety.chuckSafeZ)}`)
    );
  }

  mainLines.push('');
  mainLines.push('M09');
  mainLines.push(formatSafeRetract(firstP.diameterMode));
  mainLines.push('M05');
  mainLines.push('M30');

  let combined: string[] = [];
  if (subprogramMode === 'linuxcnc' && allSubBlocks.length > 0) {
    for (const sb of allSubBlocks) combined.push(...sb, '');
    combined.push(...mainLines);
  } else if (useSub && allSubBlocks.length > 0) {
    combined.push(...mainLines);
    for (const sb of allSubBlocks) combined.push('', ...sb);
  } else {
    combined = mainLines;
  }

  if (machine.usePercentWrapper) combined.push('%');

  return {
    result: { gcode: combined.join('\n'), bounds, estimatedSeconds: items.length * 35, warnings },
    plot: { stockDia: maxStockDia, stockLen: maxStockLen, segments: segs, cadProfile: cadProfileOut, bounds },
  };
}