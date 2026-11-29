import { computeCadBounds, type CadChain, type CadCircle, type CadDocument, type Point2D } from './types';

function bulgeToArcPoints(p1: Point2D, p2: Point2D, bulge: number, segsPerRad = 10): Point2D[] {
  if (Math.abs(bulge) < 1e-6) return [p2];
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-7) return [];

  const theta = 4 * Math.atan(bulge);
  const r = chord / (2 * Math.sin(Math.abs(theta) / 2));
  const halfChord = chord / 2;
  const sagittaSign = bulge > 0 ? 1 : -1;
  const distToCenter =
    Math.sqrt(Math.max(0, r * r - halfChord * halfChord)) *
    (Math.abs(theta) > Math.PI ? -1 : 1) *
    sagittaSign;

  const mx = (p1.x + p2.x) / 2;
  const my = (p1.y + p2.y) / 2;
  const nx = -dy / chord;
  const ny = dx / chord;

  const cx = mx + nx * distToCenter;
  const cy = my + ny * distToCenter;
  const startAng = Math.atan2(p1.y - cy, p1.x - cx);
  const steps = Math.max(4, Math.ceil(Math.abs(theta) * segsPerRad));

  const pts: Point2D[] = [];
  for (let i = 1; i <= steps; i++) {
    const a = startAng + (theta * i) / steps;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return pts;
}

function circleToPoints(cx: number, cy: number, r: number, segments = 48): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return pts;
}

function buildPolylinePoints(verts: Array<{ x: number; y: number; bulge: number }>, closed: boolean): Point2D[] {
  if (verts.length < 2) return [];
  const pts: Point2D[] = [{ x: verts[0].x, y: verts[0].y }];
  const segCount = closed ? verts.length : verts.length - 1;
  for (let v = 0; v < segCount; v++) {
    const cur = verts[v];
    const nxt = verts[(v + 1) % verts.length];
    pts.push(...bulgeToArcPoints(cur, nxt, cur.bulge));
  }
  if (closed && pts.length > 1) pts.pop();
  return pts;
}

function joinOpenSegments(rawChains: CadChain[], tol = 0.002): CadChain[] {
  const result: CadChain[] = [];
  const openByLayer = new Map<string, Point2D[][]>();

  for (const ch of rawChains) {
    if (ch.closed || ch.points.length < 2) {
      result.push(ch);
    } else {
      const list = openByLayer.get(ch.layer) ?? [];
      list.push([...ch.points]);
      openByLayer.set(ch.layer, list);
    }
  }

  const dist = (a: Point2D, b: Point2D) => Math.hypot(a.x - b.x, a.y - b.y);
  let idCounter = 0;

  for (const [layer, segs] of openByLayer.entries()) {
    const used = new Array(segs.length).fill(false);

    for (let i = 0; i < segs.length; i++) {
      if (used[i]) continue;
      used[i] = true;
      let chain = [...segs[i]];

      let extended = true;
      while (extended) {
        extended = false;
        const head = chain[0];
        const tail = chain[chain.length - 1];

        for (let j = 0; j < segs.length; j++) {
          if (used[j]) continue;
          const s = segs[j];
          const sHead = s[0];
          const sTail = s[s.length - 1];

          if (dist(tail, sHead) <= tol) {
            chain.push(...s.slice(1));
            used[j] = true;
            extended = true;
            break;
          } else if (dist(tail, sTail) <= tol) {
            chain.push(...s.toReversed().slice(1));
            used[j] = true;
            extended = true;
            break;
          } else if (dist(head, sTail) <= tol) {
            chain = [...s.slice(0, -1), ...chain];
            used[j] = true;
            extended = true;
            break;
          } else if (dist(head, sHead) <= tol) {
            chain = [...s.toReversed().slice(0, -1), ...chain];
            used[j] = true;
            extended = true;
            break;
          }
        }
      }

      const closed = chain.length >= 3 && dist(chain[0], chain[chain.length - 1]) <= tol;
      if (closed) chain.pop();

      result.push({ id: `dxf-joined-${++idCounter}`, layer, points: chain, closed });
    }
  }

  return result;
}

export function parseDxf(rawText: string, fileName: string): CadDocument {
  const text = rawText.replace(/^\uFEFF/, '');
  if (text.startsWith('AutoCAD Binary DXF')) {
    throw new Error('Binary DXF is not supported yet. Please export as ASCII DXF (R12–R2018).');
  }

  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const pairs: Array<{ code: number; value: string }> = [];

  // Blank-line-safe group code pairing
  let li = 0;
  while (li + 1 < lines.length) {
    const codeStr = lines[li].trim();
    if (codeStr === '') {
      li++;
      continue;
    }
    if (/^-?\d+$/.test(codeStr)) {
      pairs.push({ code: parseInt(codeStr, 10), value: lines[li + 1].trim() });
      li += 2;
    } else {
      li++;
    }
  }

  let detectedUnits: CadDocument['detectedUnits'] = 'unknown';
  let section = '';
  const rawChains: CadChain[] = [];
  const circles: CadCircle[] = [];
  const layerSet = new Set<string>();
  let idSeq = 0;

  let idx = 0;
  while (idx < pairs.length) {
    const p = pairs[idx];
    if (p.code === 0 && p.value.toUpperCase() === 'SECTION' && idx + 1 < pairs.length) {
      section = pairs[idx + 1].value.toUpperCase();
      idx += 2;
      continue;
    }
    if (p.code === 0 && p.value.toUpperCase() === 'ENDSEC') {
      section = '';
      idx++;
      continue;
    }

    if (section === 'HEADER' && p.code === 9 && p.value === '$INSUNITS') {
      if (idx + 1 < pairs.length) {
        const u = parseInt(pairs[idx + 1].value, 10);
        if (u === 1) detectedUnits = 'inch';
        else if (u === 4) detectedUnits = 'mm';
      }
      idx += 2;
      continue;
    }

    if (section === 'ENTITIES' && p.code === 0) {
      const entityType = p.value.toUpperCase();
      const entityPairs: Array<{ code: number; value: string }> = [];
      idx++;
      while (idx < pairs.length && pairs[idx].code !== 0) {
        entityPairs.push(pairs[idx]);
        idx++;
      }

      const getStr = (c: number, def = '0') => entityPairs.find((e) => e.code === c)?.value ?? def;
      const getNum = (c: number, def = 0) => {
        const v = parseFloat(entityPairs.find((e) => e.code === c)?.value ?? String(def));
        return Number.isNaN(v) ? def : v;
      };
      const layer = getStr(8, '0');

      if (entityType === 'LINE') {
        layerSet.add(layer);
        rawChains.push({
          id: `line-${++idSeq}`,
          layer,
          points: [
            { x: getNum(10), y: getNum(20) },
            { x: getNum(11), y: getNum(21) },
          ],
          closed: false,
        });
      } else if (entityType === 'CIRCLE') {
        layerSet.add(layer);
        const cx = getNum(10);
        const cy = getNum(20);
        const radius = getNum(40);
        if (radius > 0) {
          circles.push({ id: `cir-${++idSeq}`, layer, cx, cy, radius });
          rawChains.push({
            id: `cir-ch-${idSeq}`,
            layer,
            points: circleToPoints(cx, cy, radius),
            closed: true,
          });
        }
      } else if (entityType === 'ARC') {
        layerSet.add(layer);
        const cx = getNum(10);
        const cy = getNum(20);
        const radius = getNum(40);
        const a1 = (getNum(50) * Math.PI) / 180;
        let a2 = (getNum(51) * Math.PI) / 180;
        if (a2 <= a1) a2 += Math.PI * 2;
        const steps = Math.max(6, Math.ceil((a2 - a1) * 12));
        const pts: Point2D[] = [];
        for (let s = 0; s <= steps; s++) {
          const a = a1 + ((a2 - a1) * s) / steps;
          pts.push({ x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a) });
        }
        rawChains.push({ id: `arc-${++idSeq}`, layer, points: pts, closed: false });
      } else if (entityType === 'LWPOLYLINE') {
        layerSet.add(layer);
        const flags = parseInt(getStr(70, '0'), 10);
        const closed = (flags & 1) === 1;
        const verts: Array<{ x: number; y: number; bulge: number }> = [];
        for (const ep of entityPairs) {
          if (ep.code === 10) verts.push({ x: parseFloat(ep.value), y: 0, bulge: 0 });
          else if (ep.code === 20 && verts.length > 0) verts[verts.length - 1].y = parseFloat(ep.value);
          else if (ep.code === 42 && verts.length > 0) verts[verts.length - 1].bulge = parseFloat(ep.value);
        }
        const pts = buildPolylinePoints(verts, closed);
        if (pts.length >= 2) {
          rawChains.push({ id: `lwpoly-${++idSeq}`, layer, points: pts, closed });
        }
      } else if (entityType === 'POLYLINE') {
        // Legacy R12 POLYLINE + VERTEX + SEQEND support
        layerSet.add(layer);
        const flags = parseInt(getStr(70, '0'), 10);
        const closed = (flags & 1) === 1;
        const verts: Array<{ x: number; y: number; bulge: number }> = [];

        while (idx < pairs.length) {
          if (pairs[idx].code === 0 && pairs[idx].value.toUpperCase() === 'VERTEX') {
            idx++;
            let vx = 0, vy = 0, vb = 0;
            while (idx < pairs.length && pairs[idx].code !== 0) {
              if (pairs[idx].code === 10) vx = parseFloat(pairs[idx].value);
              else if (pairs[idx].code === 20) vy = parseFloat(pairs[idx].value);
              else if (pairs[idx].code === 42) vb = parseFloat(pairs[idx].value);
              idx++;
            }
            verts.push({ x: vx, y: vy, bulge: vb });
          } else if (pairs[idx].code === 0 && pairs[idx].value.toUpperCase() === 'SEQEND') {
            idx++;
            while (idx < pairs.length && pairs[idx].code !== 0) idx++;
            break;
          } else {
            break;
          }
        }

        const pts = buildPolylinePoints(verts, closed);
        if (pts.length >= 2) {
          rawChains.push({ id: `poly-${++idSeq}`, layer, points: pts, closed });
        }
      } else if (entityType === 'ELLIPSE') {
        layerSet.add(layer);
        const cx = getNum(10), cy = getNum(20);
        const mx = getNum(11), my = getNum(21);
        const ratio = getNum(40, 1);
        const startP = getNum(41, 0);
        const endP = getNum(42, Math.PI * 2);
        const aLen = Math.hypot(mx, my);
        const bLen = aLen * ratio;
        const rot = Math.atan2(my, mx);
        const span = endP > startP ? endP - startP : Math.PI * 2;
        const closed = Math.abs(span - Math.PI * 2) < 1e-3;
        const steps = 48;
        const pts: Point2D[] = [];
        for (let s = 0; s < (closed ? steps : steps + 1); s++) {
          const t = startP + (span * s) / steps;
          const lx = aLen * Math.cos(t);
          const ly = bLen * Math.sin(t);
          pts.push({
            x: cx + lx * Math.cos(rot) - ly * Math.sin(rot),
            y: cy + lx * Math.sin(rot) + ly * Math.cos(rot),
          });
        }
        rawChains.push({ id: `ellipse-${++idSeq}`, layer, points: pts, closed });
      } else if (entityType === 'SPLINE') {
        layerSet.add(layer);
        const pts: Point2D[] = [];
        for (const ep of entityPairs) {
          if (ep.code === 10 || ep.code === 11) pts.push({ x: parseFloat(ep.value), y: 0 });
          else if ((ep.code === 20 || ep.code === 21) && pts.length > 0) pts[pts.length - 1].y = parseFloat(ep.value);
        }
        if (pts.length >= 2) {
          const closed = Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 0.002;
          rawChains.push({ id: `spline-${++idSeq}`, layer, points: closed ? pts.slice(0, -1) : pts, closed });
        }
      }
      continue;
    }

    idx++;
  }

  const chains = joinOpenSegments(rawChains);
  if (chains.length === 0 && circles.length === 0) {
    throw new Error('No supported 2D entities found in DXF (if exported as BLOCKS/INSERT, try exploding blocks in CAD first).');
  }

  const layers = Array.from(layerSet).sort();
  return {
    fileName,
    fileType: 'dxf',
    detectedUnits,
    chains,
    circles,
    layers: layers.length > 0 ? layers : ['0'],
    bounds: computeCadBounds(chains, circles),
  };
}