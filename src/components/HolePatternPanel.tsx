import React from 'react';
import type { HolePatternMode, HolePatternParams } from '../core/generators/holePatterns';
import type { DrillCycleType } from '../core/ir';

interface HolePatternPanelProps {
  params: HolePatternParams;
  onChange: (p: HolePatternParams) => void;
}

export const HolePatternPanel: React.FC<HolePatternPanelProps> = ({ params, onChange }) => {
  const num = (label: string, val: number, set: (v: number) => void, step = 0.05) => (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
      <input
        type="number"
        step={step}
        value={Number.isFinite(val) ? val : 0}
        onChange={(e) => set(parseFloat(e.target.value) || 0)}
        className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
      />
    </label>
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-slate-700 text-xs font-bold">
        {(
          [
            ['grid', 'Grid Matrix'],
            ['line', 'Angled Line'],
            ['manual', 'Manual XY'],
          ] as Array<[HolePatternMode, string]>
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            onClick={() => onChange({ ...params, patternMode: m })}
            className={`py-1.5 ${params.patternMode === m ? 'bg-cyan-600 text-white' : 'bg-slate-950 text-slate-400'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {params.patternMode === 'grid' && (
        <div className="grid grid-cols-2 gap-2.5">
          {num('Start X', params.startX, (v) => onChange({ ...params, startX: v }))}
          {num('Start Y', params.startY, (v) => onChange({ ...params, startY: v }))}
          {num('Columns (X)', params.colsX, (v) => onChange({ ...params, colsX: Math.max(1, Math.round(v)) }), 1)}
          {num('Rows (Y)', params.rowsY, (v) => onChange({ ...params, rowsY: Math.max(1, Math.round(v)) }), 1)}
          {num('X Spacing', params.spacingX, (v) => onChange({ ...params, spacingX: v }))}
          {num('Y Spacing', params.spacingY, (v) => onChange({ ...params, spacingY: v }))}
          {num('Grid Angle°', params.angleDeg, (v) => onChange({ ...params, angleDeg: v }), 15)}
        </div>
      )}

      {params.patternMode === 'line' && (
        <div className="grid grid-cols-2 gap-2.5">
          {num('Start X', params.startX, (v) => onChange({ ...params, startX: v }))}
          {num('Start Y', params.startY, (v) => onChange({ ...params, startY: v }))}
          {num('# of Holes', params.holeCount, (v) => onChange({ ...params, holeCount: Math.max(1, Math.round(v)) }), 1)}
          {num('Hole Spacing', params.lineSpacing, (v) => onChange({ ...params, lineSpacing: v }))}
          {num('Line Angle°', params.angleDeg, (v) => onChange({ ...params, angleDeg: v }), 15)}
        </div>
      )}

      {params.patternMode === 'manual' && (
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase text-slate-400">
            XY Coordinates (One &quot;X, Y&quot; Pair Per Line)
          </span>
          <textarea
            rows={4}
            value={params.manualCoordsText}
            onChange={(e) => onChange({ ...params, manualCoordsText: e.target.value })}
            placeholder={'0.5, 0.5\n3.5, 0.5\n2.0, 2.5'}
            className="rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-xs text-slate-100"
          />
        </label>
      )}

      <div className="grid grid-cols-2 gap-2.5 border-t border-slate-800 pt-2.5">
        {num('Tool #', params.toolNumber, (v) => onChange({ ...params, toolNumber: Math.max(1, Math.round(v)) }), 1)}
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase text-slate-400">Canned Cycle</span>
          <select
            value={params.cycle}
            onChange={(e) => onChange({ ...params, cycle: e.target.value as DrillCycleType })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
          >
            <option value="G81">G81 Drill</option>
            <option value="G82">G82 Spot / Dwell</option>
            <option value="G83">G83 Deep Peck</option>
            <option value="G73">G73 Chip Break</option>
            <option value="G84">G84 Rigid Tap</option>
          </select>
        </label>
        {num('R-Plane Z', params.rPlane, (v) => onChange({ ...params, rPlane: v }))}
        {num('Safe Z', params.safeZ, (v) => onChange({ ...params, safeZ: v }))}
        {num('Z Bottom', params.zBottom, (v) => onChange({ ...params, zBottom: v }))}
        {num('Peck Q', params.peckQ, (v) => onChange({ ...params, peckQ: v }))}
        {num('Dwell P (s)', params.dwellP, (v) => onChange({ ...params, dwellP: Math.max(0, v) }), 0.1)}
        {num('Spindle RPM', params.rpm, (v) => onChange({ ...params, rpm: v }), 100)}
        {num('Feed Rate', params.feed, (v) => onChange({ ...params, feed: v }), 1)}
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Coolant</span>
          <select
            value={params.coolant}
            onChange={(e) => onChange({ ...params, coolant: e.target.value as 'flood' | 'mist' | 'off' })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
          >
            <option value="flood">Flood (M08)</option>
            <option value="mist">Mist (M07)</option>
            <option value="off">Off (M09)</option>
          </select>
        </label>
      </div>
    </div>
  );
};