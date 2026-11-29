import { computeCadBounds, type CadChain, type CadCircle, type CadDocument, type Point2D } from './types';

type Mat2D = [number, number, number, number, number, number]; // [a, b, c, d, e, f]

const IDENTITY: Mat2D = [1, 0, 0, 1, 0, 0];

function mulMat(m1: Mat2D, m2: Mat2D): Mat2D {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMat(m: Mat2D, p: Point2D): Point2D {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

function parseTransform(attr: string | null): Mat2D {
  if (!attr) return IDENTITY;
  let mat: Mat2D = [...IDENTITY];
  const regex = /(translate|scale|rotate|matrix)\s*\(([^)]+)\)/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(attr)) !== null) {
    const fn = match[1].toLowerCase();
    const nums = match[2].split(/[\s,]+/).map(Number).filter((n) => !Number.isNaN(n));
    let next: Mat2D = IDENTITY;
    if (fn === 'translate') {
      next = [1, 0, 0, 1, nums[0] ?? 0, nums[1] ?? 0];
    } else if (fn === 'scale') {
      next = [nums[0] ?? 1, 0, 0, nums[1] ?? nums[0] ?? 1, 0, 0];
    } else if (fn === 'rotate') {
      const rad = ((nums[0] ?? 0) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      if (nums.length >= 3) {
        const cx = nums[1];
        const cy = nums[2];
        next = mulMat([1, 0, 0, 1, cx, cy], mulMat([cos, sin, -sin, cos, 0, 0], [1, 0, 0, 1, -cx, -cy]));
      } else {
        next = [cos, sin, -sin, cos, 0, 0];
      }
    } else if (fn === 'matrix' && nums.length >= 6) {
      next = [nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]];
    }
    mat = mulMat(mat, next);
  }
  return mat;
}

function sampleCubic(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, steps = 14): Point2D[] {
  const out: Point2D[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    });
  }
  return out;
}

function sampleQuad(p0: Point2D, p1: Point2D, p2: Point2D, steps = 10): Point2D[] {
  const out: Point2D[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({
      x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
      y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    });
  }
  return out;
}

function parseSvgPathData(d: string): Array<{ points: Point2D[]; closed: boolean }> {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const subpaths: Array<{ points: Point2D[]; closed: boolean }> = [];
  let cur: Point2D = { x: 0, y: 0 };
  let start: Point2D = { x: 0, y: 0 };
  let pts: Point2D[] = [];
  let cmd = '';
  let i = 0;
  const num = () => parseFloat(tokens[i++] ?? '0');

  const flush = (closed: boolean) => {
    if (pts.length >= 2) subpaths.push({ points: pts, closed });
    pts = [];
  };

  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) {
      cmd = tokens[i++];
    }
    const rel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    if (upper === 'M') {
      flush(false);
      const x = num() + (rel ? cur.x : 0);
      const y = num() + (rel ? cur.y : 0);
      cur = { x, y };
      start = { ...cur };
      pts = [{ ...cur }];
      cmd = rel ? 'l' : 'L';
    } else if (upper === 'L') {
      cur = { x: num() + (rel ? cur.x : 0), y: num() + (rel ? cur.y : 0) };
      pts.push({ ...cur });
    } else if (upper === 'H') {
      cur = { x: num() + (rel ? cur.x : 0), y: cur.y };
      pts.push({ ...cur });
    } else if (upper === 'V') {
      cur = { x: cur.x, y: num() + (rel ? cur.y : 0) };
      pts.push({ ...cur });
    } else if (upper === 'C') {
      const p1 = { x: num() + (rel ? cur.x : 0), y: num() + (rel ? cur.y : 0) };
      const p2 = { x: num() + (rel ? cur.x : 0), y: num() + (rel ? cur.y : 0) };
      const p3 = { x: num() + (rel ? cur.x : 0), y: num() + (rel ? cur.y : 0) };
      pts.push(...sampleCubic(cur, p1, p2, p3));
      cur = p3;
    } else if (upper === 'Q') {
      const p1 = { x: num() + (rel ? cur.x : 0), y: num() + (rel ? cur.y : 0) };
      const p2 = { x: num() + (rel ? cur.x : 0), y: num() + (rel ? cur.y : 0) };
      pts.push(...sampleQuad(cur, p1, p2));
      cur = p2;
    } else if (upper === 'A') {
      // Approximate SVG elliptical arc smoothly
      const rx = num();
      const ry = num();
      num(); num(); num(); // x-rot, large-arc, sweep
      const ex = num() + (rel ? cur.x : 0);
      const ey = num() + (rel ? cur.y : 0);
      const steps = Math.max(8, Math.ceil(Math.hypot(ex - cur.x, ey - cur.y) / Math.max(0.05, Math.min(rx, ry) * 0.25)));
      for (let s = 1; s <= steps; s++) {
        pts.push({ x: cur.x + ((ex - cur.x) * s) / steps, y: cur.y + ((ey - cur.y) * s) / steps });
      }
      cur = { x: ex, y: ey };
    } else if (upper === 'Z') {
      cur = { ...start };
      flush(true);
    } else {
      i++;
    }
  }
  flush(false);
  return subpaths;
}

export function parseSvg(text: string, fileName: string, dpi = 96): CadDocument {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (!svgEl) throw new Error('Invalid SVG file: missing <svg> root element.');

  // Detect unit scaling to inches (base user space -> inches or mm)
  const wAttr = svgEl.getAttribute('width') ?? '';
  let detectedUnits: CadDocument['detectedUnits'] = 'unknown';
  let scaleToTarget = 1 / dpi; // Default px -> inches

  if (wAttr.endsWith('mm')) {
    detectedUnits = 'mm';
    const mmVal = parseFloat(wAttr);
    const vb = svgEl.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
    scaleToTarget = vb && vb.length === 4 && vb[2] > 0 ? mmVal / vb[2] : 25.4 / dpi;
  } else if (wAttr.endsWith('in')) {
    detectedUnits = 'inch';
    const inVal = parseFloat(wAttr);
    const vb = svgEl.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
    scaleToTarget = vb && vb.length === 4 && vb[2] > 0 ? inVal / vb[2] : 1 / dpi;
  } else {
    detectedUnits = 'inch';
    scaleToTarget = 1 / dpi;
  }

  const chains: CadChain[] = [];
  const circles: CadCircle[] = [];
  const layerSet = new Set<string>();
  let idSeq = 0;

  const walk = (el: Element, parentMat: Mat2D, currentLayer: string) => {
    const tag = el.tagName.toLowerCase();
    const mat = mulMat(parentMat, parseTransform(el.getAttribute('transform')));
    const layer =
      tag === 'g'
        ? el.getAttribute('inkscape:label') || el.getAttribute('id') || currentLayer
        : currentLayer;

    const toCnc = (p: Point2D): Point2D => {
      const tp = applyMat(mat, p);
      // Flip SVG Y-down to CNC Y-up
      return { x: tp.x * scaleToTarget, y: -tp.y * scaleToTarget };
    };

    if (tag === 'line') {
      layerSet.add(layer);
      chains.push({
        id: `svg-line-${++idSeq}`,
        layer,
        points: [
          toCnc({ x: parseFloat(el.getAttribute('x1') ?? '0'), y: parseFloat(el.getAttribute('y1') ?? '0') }),
          toCnc({ x: parseFloat(el.getAttribute('x2') ?? '0'), y: parseFloat(el.getAttribute('y2') ?? '0') }),
        ],
        closed: false,
      });
    } else if (tag === 'rect') {
      layerSet.add(layer);
      const x = parseFloat(el.getAttribute('x') ?? '0');
      const y = parseFloat(el.getAttribute('y') ?? '0');
      const w = parseFloat(el.getAttribute('width') ?? '0');
      const h = parseFloat(el.getAttribute('height') ?? '0');
      if (w > 0 && h > 0) {
        chains.push({
          id: `svg-rect-${++idSeq}`,
          layer,
          points: [
            toCnc({ x, y }),
            toCnc({ x: x + w, y }),
            toCnc({ x: x + w, y: y + h }),
            toCnc({ x, y: y + h }),
          ],
          closed: true,
        });
      }
    } else if (tag === 'circle') {
      layerSet.add(layer);
      const cx = parseFloat(el.getAttribute('cx') ?? '0');
      const cy = parseFloat(el.getAttribute('cy') ?? '0');
      const r = parseFloat(el.getAttribute('r') ?? '0');
      if (r > 0) {
        const cPt = toCnc({ x: cx, y: cy });
        const edgePt = toCnc({ x: cx + r, y: cy });
        const scaledR = Math.hypot(edgePt.x - cPt.x, edgePt.y - cPt.y);
        circles.push({ id: `svg-cir-${++idSeq}`, layer, cx: cPt.x, cy: cPt.y, radius: scaledR });
        const pts: Point2D[] = [];
        for (let s = 0; s < 48; s++) {
          const a = (s / 48) * Math.PI * 2;
          pts.push(toCnc({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }));
        }
        chains.push({ id: `svg-cir-ch-${idSeq}`, layer, points: pts, closed: true });
      }
    } else if (tag === 'polyline' || tag === 'polygon') {
      layerSet.add(layer);
      const nums = (el.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number);
      const pts: Point2D[] = [];
      for (let k = 0; k + 1 < nums.length; k += 2) {
        pts.push(toCnc({ x: nums[k], y: nums[k + 1] }));
      }
      if (pts.length >= 2) {
        chains.push({ id: `svg-poly-${++idSeq}`, layer, points: pts, closed: tag === 'polygon' });
      }
    } else if (tag === 'path') {
      layerSet.add(layer);
      const d = el.getAttribute('d') ?? '';
      for (const sp of parseSvgPathData(d)) {
        chains.push({
          id: `svg-path-${++idSeq}`,
          layer,
          points: sp.points.map(toCnc),
          closed: sp.closed,
        });
      }
    }

    for (const child of Array.from(el.children)) {
      walk(child, mat, layer);
    }
  };

  walk(svgEl, IDENTITY, 'SVG');
  const layers = Array.from(layerSet).sort();

  return {
    fileName,
    fileType: 'svg',
    detectedUnits,
    chains,
    circles,
    layers: layers.length > 0 ? layers : ['SVG'],
    bounds: computeCadBounds(chains, circles),
  };
}