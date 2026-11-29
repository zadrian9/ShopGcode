import type { DrillCycleType, IRCommand, ToolpathOperation } from '../ir';
import type { CadChain, CadDocument, Point2D } from './types';

export type Cam25dOpType = 'profile-outside' | 'profile-inside' | 'pocket' | 'engrave' | 'drill-holes';
export type OriginPreset = 'bottom-left' | 'top-left' | 'center' | 'file-origin';
export type CompMode = 'computer' | 'wear' | 'control';

export interface Cam25dParams {
  opType: Cam25dOpType;
  originPreset: OriginPreset;
  scale: number;
  enabledLayers: string[];
  toolNumber: number;
  toolDiameter: number;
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
  compMode: CompMode;
  leadInLength: number;
  // Holding tabs (for profiles)
  tabsEnabled: boolean;
  tabCount: number;
  tabWidth: number;
  tabHeight: number;
  // Auto-drill circles
  drillCycle: DrillCycleType;
  drillMinDia: number;
  drillMaxDia: number;
  peckQ: number;
  coolant: 'flood' | 'mist' | 'off';
}

function signedArea(pts: Point2D[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    a += p1.x * p2.y - p2.x * p1.y;
  }
  return a / 2;
}

function ensureWinding(pts: Point2D[], ccw: boolean): Point2D[] {
  const isCcw = signedArea(pts) > 0;
  return isCcw === ccw ? [...pts] : pts.toReversed();
}

function pointInPoly(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    if ((yi > pt.y) !== (yj > pt.y) && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// Offsets a closed CCW polygon (+delta = outward, -delta = inward) with rounded outer corners
function offsetClosedPolygon(rawPts: Point2D[], delta: number): Point2D[] {
  if (Math.abs(delta) < 1e-6 || rawPts.length < 3) return [...rawPts];
  const pts = ensureWinding(rawPts, true);
  const n = pts.length;
  const out: Point2D[] = [];

  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const e1x = curr.x - prev.x, e1y = curr.y - prev.y;
    const l1 = Math.hypot(e1x, e1y);
    const e2x = next.x - curr.x, e2y = next.y - curr.y;
    const l2 = Math.hypot(e2x, e2y);
    if (l1 < 1e-6 || l2 < 1e-6) continue;

    const t1x = e1x / l1, t1y = e1y / l1;
    const t2x = e2x / l2, t2y = e2y / l2;

    // Outward normals for CCW polygon
    const n1x = t1y, n1y = -t1x;
    const n2x = t2y, n2y = -t2x;
    const cross = t1x * t2y - t1y * t2x;

    // Corner opens up -> insert smooth arc roll-around
    if ((delta > 0 && cross > 0.05) || (delta < 0 && cross < -0.05)) {
      const a1 = Math.atan2(n1y * Math.sign(delta), n1x * Math.sign(delta));
      let a2 = Math.atan2(n2y * Math.sign(delta), n2x * Math.sign(delta));
      let diff = a2 - a1;
      if (delta > 0 && diff < 0) diff += Math.PI * 2;
      if (delta < 0 && diff > 0) diff -= Math.PI * 2;
      const steps = Math.max(3, Math.ceil(Math.abs(diff) * 6));
      for (let s = 0; s <= steps; s++) {
        const a = a1 + (diff * s) / steps;
        out.push({ x: curr.x + Math.cos(a) * Math.abs(delta), y: curr.y + Math.sin(a) * Math.abs(delta) });
      }
    } else {
      // Miter corner (clamped to prevent spikes)
      const bx = n1x + n2x;
      const by = n1y + n2y;
      const bl = Math.hypot(bx, by);
      if (bl < 1e-5) {
        out.push({ x: curr.x + n1x * delta, y: curr.y + n1y * delta });
      } else {
        const dot = Math.max(0.35, (n1x * bx + n1y * by) / bl);
        const miter = delta / dot;
        out.push({ x: curr.x + (bx / bl) * miter, y: curr.y + (by / bl) * miter });
      }
    }
  }
  return out;
}

// Emits a closed loop with optional holding tabs on the bottom passes
function emitLoopWithTabs(
  commands: IRCommand[],
  pts: Point2D[],
  levelZ: number,
  p: Cam25dParams
) {
  const tabZ = Math.min(p.zTop, p.zBottom + p.tabHeight);
  const useTabs = p.tabsEnabled && p.tabCount > 0 && levelZ < tabZ - 1e-5;

  if (!useTabs) {
    for (let i = 1; i <= pts.length; i++) {
      const pt = pts[i % pts.length];
      commands.push({ type: 'linear', x: pt.x, y: pt.y, feed: p.feedXY });
    }
    return;
  }

  // Compute total perimeter length and evenly place tab centers
  let perim = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    perim += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const tabCenters = Array.from({ length: p.tabCount }, (_, k) => ((k + 0.5) * perim) / p.tabCount);
  const halfTab = p.tabWidth / 2;
  const inTab = (dist: number) => tabCenters.some((c) => Math.abs(dist - c) <= halfTab);

  let traveled = 0;
  let lifted = false;

  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(segLen / Math.max(0.05, p.tabWidth * 0.4)));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const d = traveled + segLen * t;
      const px = a.x + (b.x - a.x) * t;
      const py = a.y + (b.y - a.y) * t;
      const wantLift = inTab(d);
      if (wantLift && !lifted) {
        commands.push({ type: 'linear', z: tabZ, feed: p.feedPlunge });
        lifted = true;
      } else if (!wantLift && lifted) {
        commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });
        lifted = false;
      }
      commands.push({ type: 'linear', x: px, y: py, feed: p.feedXY });
    }
    traveled += segLen;
  }
  if (lifted) commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });
}

export function generate25dFromCad(doc: CadDocument, p: Cam25dParams): ToolpathOperation {
  if (p.zBottom >= p.zTop && p.opType !== 'drill-holes') {
    throw new Error('Z Bottom must be below Z Top.');
  }
  if (p.stepDown <= 0) throw new Error('Stepdown must be > 0.');

  // 1. Filter by layer & apply scale + WCS Origin shift
  const layerSet = new Set(p.enabledLayers);
  const rawW = (doc.bounds.maxX - doc.bounds.minX) * p.scale;
  const rawH = (doc.bounds.maxY - doc.bounds.minY) * p.scale;

  let shiftX = 0;
  let shiftY = 0;
  if (p.originPreset === 'bottom-left') {
    shiftX = -doc.bounds.minX * p.scale;
    shiftY = -doc.bounds.minY * p.scale;
  } else if (p.originPreset === 'top-left') {
    shiftX = -doc.bounds.minX * p.scale;
    shiftY = -doc.bounds.maxY * p.scale;
  } else if (p.originPreset === 'center') {
    shiftX = -doc.bounds.minX * p.scale - rawW / 2;
    shiftY = -doc.bounds.minY * p.scale - rawH / 2;
  }

  const xform = (pt: Point2D): Point2D => ({
    x: pt.x * p.scale + shiftX,
    y: pt.y * p.scale + shiftY,
  });

  const activeChains: CadChain[] = doc.chains
    .filter((c) => layerSet.has(c.layer))
    .map((c) => ({ ...c, points: c.points.map(xform) }));

  const activeCircles = doc.circles
    .filter((c) => layerSet.has(c.layer))
    .map((c) => ({ ...c, ...xform({ x: c.cx, y: c.cy }), radius: c.radius * p.scale }));

  const cadPreview = activeChains.map((c) => ({ points: c.points, closed: c.closed }));

  const commands: IRCommand[] = [
    {
      type: 'toolChange',
      toolNumber: p.toolNumber,
      hOffset: p.toolNumber,
      dOffset: p.toolNumber,
      description: `${p.toolDiameter} ${p.opType.toUpperCase()}`,
    },
    { type: 'spindle', rpm: p.rpm, dir: 'cw' },
    { type: 'coolant', mode: p.coolant },
    { type: 'comment', text: `2.5D ${p.opType.toUpperCase()} FROM ${doc.fileName}` },
  ];

  // --- AUTO-HOLE DRILLING ---
  if (p.opType === 'drill-holes') {
    const matched = activeCircles.filter((c) => {
      const d = c.radius * 2;
      return d >= p.drillMinDia - 1e-4 && d <= p.drillMaxDia + 1e-4;
    });
    if (matched.length === 0) {
      throw new Error(`No circles found between Ø${p.drillMinDia} and Ø${p.drillMaxDia} on enabled layers.`);
    }

    // Nearest-neighbor hole sorting
    const remaining = [...matched];
    const sorted: Array<{ x: number; y: number }> = [];
    let cur = { x: 0, y: 0 };
    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestD = Infinity;
      remaining.forEach((h, i) => {
        const d = Math.hypot(h.x - cur.x, h.y - cur.y);
        if (d < bestD) { bestD = d; bestIdx = i; }
      });
      const picked = remaining.splice(bestIdx, 1)[0];
      sorted.push({ x: picked.x, y: picked.y });
      cur = picked;
    }

    commands.push({
      type: 'drillCycle',
      cycle: p.drillCycle,
      holes: sorted,
      zBottom: p.zBottom,
      rPlane: p.rPlane,
      retractZ: p.safeZ,
      peckQ: p.peckQ,
      feed: p.feedPlunge,
      rpm: p.rpm,
    });
    commands.push({ type: 'rapid', z: p.safeZ });

    return { name: `AUTO DRILL (${sorted.length} HOLES)`, datumX: 0, datumY: 0, safeZ: p.safeZ, commands, cadPreview };
  }

  // Z Pass Levels
  const zLevels: number[] = [];
  let z = p.zTop;
  while (z > p.zBottom + 1e-6) {
    z = Math.max(p.zBottom, z - p.stepDown);
    zLevels.push(z);
  }

  // --- ON-PATH ENGRAVING ---
  if (p.opType === 'engrave') {
    if (activeChains.length === 0) throw new Error('No geometry on enabled layers.');
    for (const ch of activeChains) {
      if (ch.points.length < 2) continue;
      for (const levelZ of zLevels) {
        commands.push({ type: 'rapid', x: ch.points[0].x, y: ch.points[0].y });
        commands.push({ type: 'rapid', z: p.rPlane });
        commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });
        for (let i = 1; i < ch.points.length; i++) {
          commands.push({ type: 'linear', x: ch.points[i].x, y: ch.points[i].y, feed: p.feedXY });
        }
        if (ch.closed) {
          commands.push({ type: 'linear', x: ch.points[0].x, y: ch.points[0].y, feed: p.feedXY });
        }
        commands.push({ type: 'rapid', z: p.safeZ });
      }
    }
    return { name: `ENGRAVE ${doc.fileName}`, datumX: 0, datumY: 0, safeZ: p.safeZ, commands, cadPreview };
  }

  const closedChains = activeChains.filter((c) => c.closed && c.points.length >= 3);
  if (closedChains.length === 0) {
    throw new Error('No closed contours found on enabled layers for Profile/Pocket.');
  }

  // --- OUTSIDE / INSIDE PROFILE ---
  if (p.opType === 'profile-outside' || p.opType === 'profile-inside') {
    const isOutside = p.opType === 'profile-outside';
    const toolR = p.toolDiameter / 2;
    const offsetDist = p.compMode === 'control' ? 0 : (isOutside ? toolR : -toolR);
    // Outside Climb = CW (false), Inside Climb = CCW (true)
    const wantCcw = isOutside ? !p.climb : p.climb;
    const compCode = p.climb ? 'G41' : 'G42';

    for (const ch of closedChains) {
      const offsetPoly = offsetClosedPolygon(ch.points, offsetDist);
      if (offsetPoly.length < 3) continue;
      const pathPts = ensureWinding(offsetPoly, wantCcw);

      // Compute perpendicular lead-in point off first segment
      const p0 = pathPts[0];
      const p1 = pathPts[1];
      const dx = p1.x - p0.x, dy = p1.y - p0.y;
      const len = Math.hypot(dx, dy) || 1;
      // Left normal for G41 (climb), right normal for G42 (conventional)
      const sign = p.climb ? 1 : -1;
      const nx = (-dy / len) * sign;
      const ny = (dx / len) * sign;
      const leadDist = Math.max(p.leadInLength, p.compMode !== 'computer' ? toolR * 1.2 : 0);
      const leadPt = { x: p0.x + nx * leadDist, y: p0.y + ny * leadDist };

      for (const levelZ of zLevels) {
        commands.push({ type: 'comment', text: `PROFILE Z=${levelZ.toFixed(4)}` });
        commands.push({ type: 'rapid', x: leadPt.x, y: leadPt.y });
        commands.push({ type: 'rapid', z: p.rPlane });
        commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });

        if (p.compMode !== 'computer') {
          commands.push({ type: 'cutterComp', mode: compCode, dOffset: p.toolNumber });
        }
        if (leadDist > 1e-5) {
          commands.push({ type: 'linear', x: p0.x, y: p0.y, feed: p.feedXY });
        }

        emitLoopWithTabs(commands, pathPts, levelZ, p);

        if (p.compMode !== 'computer') {
          commands.push({ type: 'cutterComp', mode: 'G40' });
        }
        if (leadDist > 1e-5) {
          commands.push({ type: 'linear', x: leadPt.x, y: leadPt.y, feed: p.feedXY });
        }
        commands.push({ type: 'rapid', z: p.safeZ });
      }
    }

    return {
      name: `${isOutside ? 'OUTSIDE' : 'INSIDE'} PROFILE`,
      datumX: 0,
      datumY: 0,
      safeZ: p.safeZ,
      commands,
      cadPreview,
    };
  }

  // --- 2.5D POCKET CLEARING (WITH AUTOMATIC ISLAND AVOIDANCE) ---
  // Classify outer contours vs islands via nesting depth
  const polys = closedChains.map((c) => ensureWinding(c.points, true));
  const toolR = p.toolDiameter / 2;
  const roughOffset = toolR + p.finishAllowance;
  const stepOver = Math.max(0.01, p.toolDiameter * (p.stepOverPercent / 100));

  const offsetLoops: Array<{ pts: Point2D[]; isIsland: boolean }> = [];
  for (let i = 0; i < polys.length; i++) {
    let depth = 0;
    for (let j = 0; j < polys.length; j++) {
      if (i !== j && pointInPoly(polys[i][0], polys[j])) depth++;
    }
    const isIsland = depth % 2 === 1;
    // Outer pocket walls offset INWARD (-), islands offset OUTWARD (+)
    const off = offsetClosedPolygon(polys[i], isIsland ? roughOffset : -roughOffset);
    if (off.length >= 3) offsetLoops.push({ pts: off, isIsland });
  }

  if (offsetLoops.length === 0) {
    throw new Error('Tool is too large to fit inside the selected pocket geometry.');
  }

  // Compute Y bounds of pocket clearing region
  let minY = Infinity, maxY = -Infinity;
  for (const l of offsetLoops) {
    for (const pt of l.pts) {
      minY = Math.min(minY, pt.y);
      maxY = Math.max(maxY, pt.y);
    }
  }

  for (const levelZ of zLevels) {
    commands.push({ type: 'comment', text: `POCKET CLEAR Z=${levelZ.toFixed(4)}` });

    // Horizontal scanlines using even-odd rule (automatically skips islands!)
    let flip = false;
    for (let y = minY + stepOver * 0.5; y < maxY; y += stepOver) {
      const xs: number[] = [];
      for (const l of offsetLoops) {
        for (let i = 0; i < l.pts.length; i++) {
          const a = l.pts[i], b = l.pts[(i + 1) % l.pts.length];
          if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
            const t = (y - a.y) / (b.y - a.y);
            xs.push(a.x + t * (b.x - a.x));
          }
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const x1 = flip ? xs[k + 1] : xs[k];
        const x2 = flip ? xs[k] : xs[k + 1];
        if (Math.abs(x2 - x1) < 1e-4) continue;
        commands.push({ type: 'rapid', x: x1, y });
        commands.push({ type: 'rapid', z: p.rPlane });
        commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });
        commands.push({ type: 'linear', x: x2, y, feed: p.feedXY });
        commands.push({ type: 'rapid', z: p.rPlane });
      }
      flip = !flip;
    }

    // Perimeter cleanup pass on every outer wall & island
    for (const l of offsetLoops) {
      const cleanPts = ensureWinding(l.pts, l.isIsland ? !p.climb : p.climb);
      commands.push({ type: 'rapid', x: cleanPts[0].x, y: cleanPts[0].y });
      commands.push({ type: 'rapid', z: p.rPlane });
      commands.push({ type: 'linear', z: levelZ, feed: p.feedPlunge });
      for (let i = 1; i <= cleanPts.length; i++) {
        const pt = cleanPts[i % cleanPts.length];
        commands.push({ type: 'linear', x: pt.x, y: pt.y, feed: p.feedXY * 0.85 });
      }
      commands.push({ type: 'rapid', z: p.safeZ });
    }
  }

  return { name: `POCKET ${doc.fileName}`, datumX: 0, datumY: 0, safeZ: p.safeZ, commands, cadPreview };
}