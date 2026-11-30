import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ToolpathOperation } from '../core/ir';
import type { LathePlotData } from '../core/lathe/latheEngine';
import { parseGcodeToSim, type ParsedSimSegment } from '../core/gcodeParser';

type MillViewMode = 'xy' | 'xz' | 'iso';

function computeCurrentSimState(sim: ReturnType<typeof parseGcodeToSim>, progress: number) {
  if (sim.segments.length === 0) {
    return { segIdx: 0, frac: 1, a: 0, b: 0, c: 0, kind: 'rapid' as ParsedSimSegment['kind'], lineIndex: null as number | null };
  }
  const targetDur = progress * sim.totalDur;
  let acc = 0;
  for (let i = 0; i < sim.segments.length; i++) {
    const s = sim.segments[i];
    if (acc + s.dur >= targetDur || i === sim.segments.length - 1) {
      const frac = s.dur > 0 ? Math.min(1, Math.max(0, (targetDur - acc) / s.dur)) : 1;
      let a = s.a1 + (s.a2 - s.a1) * frac;
      let b = s.b1 + (s.b2 - s.b1) * frac;
      const c = s.c1 + (s.c2 - s.c1) * frac;
      if (s.kind === 'arc' && s.cx !== undefined && s.cy !== undefined && s.r !== undefined && s.startAng !== undefined && s.sweepAng !== undefined) {
        const ang = s.startAng + s.sweepAng * frac;
        a = s.cx + s.r * Math.cos(ang);
        b = s.cy + s.r * Math.sin(ang);
      }
      return { segIdx: i, frac, a, b, c, kind: s.kind, lineIndex: s.lineIndex };
    }
    acc += s.dur;
  }
  const last = sim.segments[sim.segments.length - 1];
  return { segIdx: sim.segments.length - 1, frac: 1, a: last.a2, b: last.b2, c: last.c2, kind: last.kind, lineIndex: last.lineIndex };
}

interface BackplotterProps {
  gcode: string;
  isLathe?: boolean;
  operation?: ToolpathOperation | null;
  lathePlot?: LathePlotData | null;
  maxZPlane?: number;
  chuckSafeZ?: number;
  onActiveLineChange?: (lineIndex: number | null) => void;
  jumpToLine?: { line: number; nonce: number } | null;
  expanded?: boolean;
  onToggleExpand?: () => void;
}

export const Backplotter: React.FC<BackplotterProps> = ({
  gcode,
  isLathe = false,
  operation,
  lathePlot,
  maxZPlane,
  chuckSafeZ,
  onActiveLineChange,
  jumpToLine,
  expanded = false,
  onToggleExpand,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canvasSize, setCanvasSize] = useState({ w: 640, h: 460 });
  const [millView, setMillView] = useState<MillViewMode>('xy');
  const [view, setView] = useState({ zoom: 1, panX: 0, panY: 0 });

  const dragRef = useRef({ active: false, lastX: 0, lastY: 0 });
  const pinchRef = useRef({ active: false, lastDist: 0, lastMidX: 0, lastMidY: 0 });

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const [progress, setProgress] = useState(1);

  const sim = useMemo(() => parseGcodeToSim(gcode, isLathe), [gcode, isLathe]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(280, Math.floor(entry.contentRect.width));
        const h = Math.max(280, Math.floor(entry.contentRect.height));
        setCanvasSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [lastJump, setLastJump] = useState(jumpToLine);
  if (jumpToLine !== lastJump) {
    setLastJump(jumpToLine);
    if (jumpToLine && sim.segments.length > 0) {
      setPlaying(false);
      let idx = sim.segments.findIndex((s) => s.lineIndex >= jumpToLine.line);
      if (idx < 0) idx = sim.segments.length - 1;
      let acc = 0;
      for (let i = 0; i <= idx; i++) acc += sim.segments[i].dur;
      setProgress(Math.min(1, acc / sim.totalDur));
    }
  }

  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setProgress((prev) => {
        const next = prev + (dt * speed) / 6;
        if (next >= 1) { setPlaying(false); return 1; }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speed]);

  const currentState = computeCurrentSimState(sim, progress);

  const stepSegment = useCallback(
    (delta: -1 | 1) => {
      if (sim.segments.length === 0) return;
      setPlaying(false);
      const targetIdx = Math.max(0, Math.min(sim.segments.length - 1, currentState.segIdx + delta));
      let acc = 0;
      for (let i = 0; i <= targetIdx; i++) acc += sim.segments[i].dur;
      setProgress(Math.min(1, acc / sim.totalDur));
    },
    [sim, currentState.segIdx]
  );

  // Single-Block Keyboard Shortcuts (Space = Play/Pause, Left/Right = Step, R = Restart)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((prev) => {
          if (!prev && progress >= 0.999) setProgress(0);
          return !prev;
        });
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        stepSegment(1);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        stepSegment(-1);
      } else if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey) {
        setPlaying(false);
        setProgress(0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [progress, stepSegment]);

  useEffect(() => {
    if (!onActiveLineChange) return;
    const isSim = playing || progress < 0.999;
    onActiveLineChange(isSim ? currentState.lineIndex : null);
  }, [currentState.lineIndex, playing, progress, onActiveLineChange]);

  // Canvas Render
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { w, h } = canvasSize;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);

    const b = lathePlot ? lathePlot.bounds : sim.bounds;
    const midX = (b.minX + b.maxX) / 2;
    const midY = (sim.bounds.minY + sim.bounds.maxY) / 2;
    const midZ = (b.minZ + b.maxZ) / 2;

    const projectPoint = (a: number, bv: number, cv: number): { px: number; py: number } => {
      if (sim.isLathe) return { px: a - midZ, py: bv - (Math.min(0, b.minX) + b.maxX) / 2 };
      if (millView === 'xy') return { px: a - midX, py: bv - midY };
      if (millView === 'xz') return { px: a - midX, py: cv - midZ };
      const dx = a - midX, dy = bv - midY, dz = cv - midZ;
      return { px: (dx - dy) * 0.866, py: (dx + dy) * 0.42 + dz };
    };

    let spanPx = 1, spanPy = 1;
    if (sim.isLathe) {
      spanPx = Math.max(0.5, b.maxZ - b.minZ);
      spanPy = Math.max(0.5, (b.maxX - Math.min(0, b.minX)) * 1.15);
    } else if (millView === 'xy') {
      spanPx = Math.max(0.5, sim.bounds.maxX - sim.bounds.minX);
      spanPy = Math.max(0.5, sim.bounds.maxY - sim.bounds.minY);
    } else if (millView === 'xz') {
      spanPx = Math.max(0.5, sim.bounds.maxX - sim.bounds.minX);
      spanPy = Math.max(0.5, sim.bounds.maxZ - sim.bounds.minZ);
    } else {
      const rx = sim.bounds.maxX - sim.bounds.minX;
      const ry = sim.bounds.maxY - sim.bounds.minY;
      const rz = sim.bounds.maxZ - sim.bounds.minZ;
      spanPx = Math.max(0.5, (rx + ry) * 0.9);
      spanPy = Math.max(0.5, (rx + ry) * 0.45 + rz);
    }

    const pad = 48;
    const scale = Math.min((w - pad * 2) / spanPx, (h - pad * 2) / spanPy) * view.zoom;

    const toScr = (a: number, bv: number, cv = 0) => {
      const p = projectPoint(a, bv, cv);
      return { sx: w / 2 + p.px * scale + view.panX, sy: h / 2 - p.py * scale + view.panY };
    };

    const origin = toScr(0, 0, 0);
    if (sim.isLathe) {
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1; ctx.setLineDash([10, 4, 2, 4]);
      ctx.beginPath(); ctx.moveTo(0, origin.sy); ctx.lineTo(w, origin.sy); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#334155';
      ctx.beginPath(); ctx.moveTo(origin.sx, 0); ctx.lineTo(origin.sx, h); ctx.stroke();

      if (lathePlot && lathePlot.stockDia > 0 && lathePlot.stockLen > 0) {
        const pTL = toScr(-lathePlot.stockLen, lathePlot.stockDia / 2);
        const pBR = toScr(0, 0);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.10)'; ctx.strokeStyle = '#64748b';
        ctx.fillRect(pTL.sx, pTL.sy, pBR.sx - pTL.sx, pBR.sy - pTL.sy);
        ctx.strokeRect(pTL.sx, pTL.sy, pBR.sx - pTL.sx, pBR.sy - pTL.sy);

        ctx.save(); ctx.globalAlpha = 0.45;
        for (const s of lathePlot.segments) {
          const p1 = toScr(s.z1, s.x1), p2 = toScr(s.z2, s.x2);
          ctx.strokeStyle = s.type === 'rapid' ? '#ef4444' : s.type === 'thread' ? '#facc15' : '#22d3ee';
          ctx.lineWidth = s.type === 'rapid' ? 1 : 1.5;
          ctx.setLineDash(s.type === 'rapid' ? [4, 4] : []);
          ctx.beginPath(); ctx.moveTo(p1.sx, p1.sy); ctx.lineTo(p2.sx, p2.sy); ctx.stroke();
        }
        ctx.restore();
      }

      if (lathePlot?.cadProfile && lathePlot.cadProfile.length >= 2) {
        ctx.strokeStyle = '#c084fc'; ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
        ctx.beginPath();
        const f = toScr(lathePlot.cadProfile[0].z, lathePlot.cadProfile[0].xRad);
        ctx.moveTo(f.sx, f.sy);
        for (let i = 1; i < lathePlot.cadProfile.length; i++) {
          const pt = toScr(lathePlot.cadProfile[i].z, lathePlot.cadProfile[i].xRad);
          ctx.lineTo(pt.sx, pt.sy);
        }
        ctx.stroke(); ctx.setLineDash([]);
      }

      if (chuckSafeZ !== undefined && Number.isFinite(chuckSafeZ)) {
        const pChuck = toScr(chuckSafeZ, 0);
        ctx.save();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(pChuck.sx, 0);
        ctx.lineTo(pChuck.sx, h);
        ctx.stroke();
        ctx.fillStyle = '#fca5a5';
        ctx.font = 'bold 10px monospace';
        ctx.fillText(`CHUCK Z${chuckSafeZ}`, pChuck.sx + 4, 34);
        ctx.restore();
      }
    } else {
      if (millView === 'iso') {
        const axLen = Math.max(0.4, Math.min(spanPx, spanPy) * 0.25);
        const drawAxis = (tx: number, ty: number, tz: number, color: string, label: string) => {
          const p2 = toScr(tx, ty, tz);
          ctx.strokeStyle = color; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(origin.sx, origin.sy); ctx.lineTo(p2.sx, p2.sy); ctx.stroke();
          ctx.fillStyle = color; ctx.font = 'bold 10px monospace'; ctx.fillText(label, p2.sx + 3, p2.sy);
        };
        drawAxis(axLen, 0, 0, '#ef4444', '+X');
        drawAxis(0, axLen, 0, '#4ade80', '+Y');
        drawAxis(0, 0, axLen, '#38bdf8', '+Z');
      } else {
        ctx.strokeStyle = '#334155'; ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, origin.sy); ctx.lineTo(w, origin.sy);
        ctx.moveTo(origin.sx, 0); ctx.lineTo(origin.sx, h);
        ctx.stroke();
      }

      if (millView === 'xz' && maxZPlane !== undefined && Number.isFinite(maxZPlane)) {
        const pMaxZ = toScr(0, 0, maxZPlane);
        ctx.save();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(0, pMaxZ.sy);
        ctx.lineTo(w, pMaxZ.sy);
        ctx.stroke();
        ctx.fillStyle = '#fcd34d';
        ctx.font = 'bold 10px monospace';
        ctx.fillText(`MAX Z ${maxZPlane}`, 10, Math.max(32, pMaxZ.sy - 4));
        ctx.restore();
      }

      if (operation?.cadPreview) {
        ctx.strokeStyle = '#a855f7'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
        for (const ch of operation.cadPreview) {
          if (ch.points.length < 2) continue;
          ctx.beginPath();
          const first = toScr(ch.points[0].x, ch.points[0].y, 0);
          ctx.moveTo(first.sx, first.sy);
          for (let i = 1; i < ch.points.length; i++) {
            const pt = toScr(ch.points[i].x, ch.points[i].y, 0);
            ctx.lineTo(pt.sx, pt.sy);
          }
          if (ch.closed) ctx.closePath();
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }
    }

    const drawSeg = (s: ParsedSimSegment, frac: number, alpha: number) => {
      ctx.save(); ctx.globalAlpha = alpha;
      if (s.kind === 'rapid' || s.kind === 'linear' || s.kind === 'thread') {
        const p1 = toScr(s.a1, s.b1, s.c1);
        const p2 = toScr(s.a1 + (s.a2 - s.a1) * frac, s.b1 + (s.b2 - s.b1) * frac, s.c1 + (s.c2 - s.c1) * frac);
        ctx.strokeStyle = s.kind === 'rapid' ? '#ef4444' : s.kind === 'thread' ? '#facc15' : '#22d3ee';
        ctx.lineWidth = s.kind === 'rapid' ? 1.2 : 2;
        if (s.kind === 'rapid') ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(p1.sx, p1.sy); ctx.lineTo(p2.sx, p2.sy); ctx.stroke();
      } else if (s.kind === 'arc' && s.cx !== undefined && s.cy !== undefined && s.r !== undefined && s.startAng !== undefined && s.sweepAng !== undefined) {
        ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 2;
        if (!sim.isLathe && millView === 'xy') {
          const c = toScr(s.cx, s.cy, 0);
          ctx.beginPath();
          ctx.arc(c.sx, c.sy, s.r * scale, -s.startAng, -(s.startAng + s.sweepAng * frac), !s.cw);
          ctx.stroke();
        } else {
          const steps = Math.max(8, Math.ceil(Math.abs(s.sweepAng * frac) * 10));
          ctx.beginPath();
          for (let k = 0; k <= steps; k++) {
            const t = (k / steps) * frac;
            const ang = s.startAng + s.sweepAng * t;
            const pt = toScr(s.cx + s.r * Math.cos(ang), s.cy + s.r * Math.sin(ang), s.c1 + (s.c2 - s.c1) * t);
            if (k === 0) ctx.moveTo(pt.sx, pt.sy); else ctx.lineTo(pt.sx, pt.sy);
          }
          ctx.stroke();
        }
      } else if (s.kind === 'drill') {
        const pTop = toScr(s.a1, s.b1, s.c1);
        const pBot = toScr(s.a2, s.b2, s.c1 + (s.c2 - s.c1) * frac);
        ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2;
        if (millView === 'xy') {
          ctx.beginPath(); ctx.arc(pTop.sx, pTop.sy, 6, 0, Math.PI * 2); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.moveTo(pTop.sx, pTop.sy); ctx.lineTo(pBot.sx, pBot.sy); ctx.stroke();
        }
      }
      ctx.restore();
    };

    const isSim = playing || progress < 0.999;
    sim.segments.forEach((s, idx) => {
      if (!isSim || idx < currentState.segIdx) drawSeg(s, 1, 1);
      else if (idx === currentState.segIdx) { drawSeg(s, 1, 0.2); drawSeg(s, currentState.frac, 1); }
      else drawSeg(s, 1, 0.16);
    });

    if (sim.segments.length > 0 && isSim) {
      const tip = toScr(currentState.a, currentState.b, currentState.c);
      ctx.save();
      ctx.fillStyle = currentState.kind === 'rapid' ? 'rgba(239,68,68,0.3)' : 'rgba(34,211,238,0.35)';
      ctx.strokeStyle = currentState.kind === 'rapid' ? '#f87171' : '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(tip.sx, tip.sy, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(tip.sx - 12, tip.sy); ctx.lineTo(tip.sx + 12, tip.sy);
      ctx.moveTo(tip.sx, tip.sy - 12); ctx.lineTo(tip.sx, tip.sy + 12);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px monospace';
    ctx.fillText(
      sim.isLathe
        ? 'LATHE XZ (X+ UP, Z+ RIGHT)'
        : millView === 'xy' ? 'MILL XY (TOP)' : millView === 'xz' ? 'MILL XZ (FRONT)' : 'MILL 3D ISO',
      10,
      18
    );
  }, [sim, operation, lathePlot, millView, view, canvasSize, currentState, playing, progress, maxZPlane, chuckSafeZ]);

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * canvasSize.w;
    const my = ((e.clientY - rect.top) / rect.height) * canvasSize.h;
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    setView((prev) => {
      const nextZoom = Math.min(25, Math.max(0.2, prev.zoom * factor));
      const ratio = nextZoom / prev.zoom;
      return {
        zoom: nextZoom,
        panX: mx - canvasSize.w / 2 - (mx - canvasSize.w / 2 - prev.panX) * ratio,
        panY: my - canvasSize.h / 2 - (my - canvasSize.h / 2 - prev.panY) * ratio,
      };
    });
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 1) {
      pinchRef.current.active = false;
      dragRef.current = { active: true, lastX: e.touches[0].clientX, lastY: e.touches[0].clientY };
    } else if (e.touches.length === 2) {
      dragRef.current.active = false;
      const [t1, t2] = [e.touches[0], e.touches[1]];
      pinchRef.current = {
        active: true,
        lastDist: Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY),
        lastMidX: (t1.clientX + t2.clientX) / 2,
        lastMidY: (t1.clientY + t2.clientY) / 2,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (e.touches.length === 1 && dragRef.current.active) {
      const dx = e.touches[0].clientX - dragRef.current.lastX;
      const dy = e.touches[0].clientY - dragRef.current.lastY;
      dragRef.current.lastX = e.touches[0].clientX;
      dragRef.current.lastY = e.touches[0].clientY;
      setView((v) => ({ ...v, panX: v.panX + dx, panY: v.panY + dy }));
    } else if (e.touches.length === 2 && pinchRef.current.active) {
      const [t1, t2] = [e.touches[0], e.touches[1]];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const midX = (t1.clientX + t2.clientX) / 2;
      const midY = (t1.clientY + t2.clientY) / 2;
      const rect = canvas.getBoundingClientRect();
      const factor = pinchRef.current.lastDist > 0 ? dist / pinchRef.current.lastDist : 1;
      const panDx = midX - pinchRef.current.lastMidX;
      const panDy = midY - pinchRef.current.lastMidY;
      pinchRef.current.lastDist = dist;
      pinchRef.current.lastMidX = midX;
      pinchRef.current.lastMidY = midY;

      const mx = ((midX - rect.left) / rect.width) * canvasSize.w;
      const my = ((midY - rect.top) / rect.height) * canvasSize.h;
      setView((prev) => {
        const nextZoom = Math.min(25, Math.max(0.2, prev.zoom * factor));
        const ratio = nextZoom / prev.zoom;
        return {
          zoom: nextZoom,
          panX: mx - canvasSize.w / 2 - (mx - canvasSize.w / 2 - prev.panX) * ratio + panDx,
          panY: my - canvasSize.h / 2 - (my - canvasSize.h / 2 - prev.panY) * ratio + panDy,
        };
      });
    }
  };

  return (
    <div className="flex h-full flex-col gap-2">
      <div
        ref={containerRef}
        className="relative min-h-[340px] w-full flex-1 overflow-hidden rounded-xl border border-slate-700 bg-slate-900"
      >
        <canvas
          ref={canvasRef}
          width={canvasSize.w}
          height={canvasSize.h}
          onWheel={handleWheel}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={() => { dragRef.current.active = false; pinchRef.current.active = false; }}
          onMouseDown={(e) => { dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY }; }}
          onMouseMove={(e) => {
            if (!dragRef.current.active) return;
            const dx = e.clientX - dragRef.current.lastX;
            const dy = e.clientY - dragRef.current.lastY;
            dragRef.current.lastX = e.clientX;
            dragRef.current.lastY = e.clientY;
            setView((v) => ({ ...v, panX: v.panX + dx, panY: v.panY + dy }));
          }}
          onMouseUp={() => { dragRef.current.active = false; }}
          onMouseLeave={() => { dragRef.current.active = false; }}
          className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
        />

        <div className="absolute right-2 top-2 flex flex-wrap items-center gap-1">
          {!sim.isLathe && (
            <div className="flex overflow-hidden rounded border border-slate-700 text-[10px] font-bold">
              {([['xy', 'XY Top'], ['xz', 'XZ Front'], ['iso', '3D Iso']] as Array<[MillViewMode, string]>).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => { setMillView(m); setView({ zoom: 1, panX: 0, panY: 0 }); }}
                  className={`px-2 py-1 ${millView === m ? 'bg-cyan-600 text-white' : 'backplot-hud text-slate-300 hover:bg-slate-800'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <span className="backplot-hud rounded px-1.5 py-1 font-mono text-[10px] text-slate-200">{Math.round(view.zoom * 100)}%</span>
          <button type="button" onClick={() => setView({ zoom: 1, panX: 0, panY: 0 })} className="backplot-hud rounded border border-slate-700 px-2 py-1 text-[10px] font-bold text-cyan-300">Reset</button>
          {onToggleExpand && (
            <button type="button" onClick={onToggleExpand} className="backplot-hud rounded border border-slate-700 px-2 py-1 text-[10px] font-bold text-amber-300">
              {expanded ? '↙ Split' : '⛶ Expand'}
            </button>
          )}
        </div>

        <div className="backplot-hud pointer-events-none absolute bottom-2 left-2 rounded border border-slate-700/80 px-2.5 py-1 font-mono text-[11px] text-slate-100">
          {sim.isLathe ? (
            <>
              <span className="text-cyan-300">XØ {(currentState.b * 2).toFixed(4)}</span>{' '}
              <span className="text-amber-300">Z {currentState.a.toFixed(4)}</span>
            </>
          ) : (
            <>
              <span className="text-cyan-300">X {currentState.a.toFixed(4)}</span>{' '}
              <span className="text-emerald-300">Y {currentState.b.toFixed(4)}</span>{' '}
              <span className="text-amber-300">Z {currentState.c.toFixed(4)}</span>
            </>
          )}
          <span className="ml-1.5 rounded bg-slate-800 px-1 text-[10px] uppercase text-slate-200">{currentState.kind}</span>
        </div>
      </div>

      {/* SIMULATION PLAYBACK BAR + KEYBOARD HINT */}
      <div className="shop-card flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs">
        <button
          type="button"
          onClick={() => { if (!playing && progress >= 0.999) setProgress(0); setPlaying((p) => !p); }}
          className={`min-h-[36px] rounded-lg px-3.5 py-1.5 font-bold text-white ${playing ? 'bg-amber-600' : 'bg-emerald-600 hover:bg-emerald-500'}`}
        >
          {playing ? '⏸ Pause' : '▶ Simulate'}
        </button>
        <button type="button" onClick={() => { setPlaying(false); setProgress(0); }} title="Restart (R)" className="min-h-[36px] rounded-lg bg-slate-800 px-2.5 font-bold">↺</button>
        <button type="button" onClick={() => stepSegment(-1)} title="Step Back (←)" className="min-h-[36px] rounded-lg bg-slate-800 px-2.5">⏮</button>
        <button type="button" onClick={() => stepSegment(1)} title="Step Forward (→)" className="min-h-[36px] rounded-lg bg-slate-800 px-2.5">⏭</button>

        <input
          type="range"
          min={0}
          max={1}
          step={0.002}
          value={progress}
          onChange={(e) => { setPlaying(false); setProgress(parseFloat(e.target.value)); }}
          className="min-w-[90px] flex-1 accent-cyan-500"
        />

        <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="min-h-[36px] rounded-lg border border-slate-700 bg-slate-950 px-2 font-mono text-[11px]">
          {[0.5, 1, 2, 5, 10].map((s) => <option key={s} value={s}>{s}x</option>)}
        </select>

        <span className="hidden font-mono text-[10px] text-slate-500 xl:inline">
          Space: Play · ←/→: Step
        </span>
        <span className="font-mono text-[10px] text-slate-400">
          {sim.segments.length > 0 ? `${currentState.segIdx + 1}/${sim.segments.length}` : '0/0'}
        </span>
      </div>
    </div>
  );
};