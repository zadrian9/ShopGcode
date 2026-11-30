import React from 'react';
import type {
  BossChamferMode,
  BossChamferParams,
  ChamferShape,
  ChamferSide,
} from '../core/generators/bossChamfer';

interface BossChamferPanelProps {
  params: BossChamferParams;
  onChange: (p: BossChamferParams) => void;
}

export const BossChamferPanel: React.FC<BossChamferPanelProps> = ({ params, onChange }) => {
  const num = (label: string, val: number, set: (v: number) => void, step = 0.05) => (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        value={Number.isFinite(val) ? val : 0}
        onChange={(e) => set(parseFloat(e.target.value) || 0)}
        className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
      />
    </label>
  );

  // Live chamfer depth preview
  const halfRad = ((params.chamferAngleDeg / 2) * Math.PI) / 180;
  const previewZ = params.zTop - (params.chamferWidth + params.chamferTipOffset) / Math.tan(halfRad);
  const previewRadial = params.chamferTipDia / 2 + params.chamferTipOffset;

  return (
    <div className="space-y-3">
      {/* MODE SWITCHER */}
      <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-slate-700 text-[11px] font-bold">
        {(
          [
            ['circular-boss', 'Circ Boss'],
            ['rect-boss', 'Rect Boss'],
            ['chamfer', 'Edge Chamfer'],
          ] as Array<[BossChamferMode, string]>
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            onClick={() => onChange({ ...params, mode: m })}
            className={`min-h-[38px] px-1 ${params.mode === m ? 'bg-cyan-600 text-white' : 'bg-slate-950 text-slate-400'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* EDGE CHAMFER SHAPE & SIDE */}
      {params.mode === 'chamfer' && (
        <div className="grid grid-cols-2 gap-2">
          <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-[11px] font-bold">
            {(['rectangle', 'circle'] as ChamferShape[]).map((sh) => (
              <button
                key={sh}
                type="button"
                onClick={() => onChange({ ...params, chamferShape: sh })}
                className={`py-1.5 capitalize ${params.chamferShape === sh ? 'bg-emerald-600 text-white' : 'bg-slate-950 text-slate-400'}`}
              >
                {sh === 'rectangle' ? 'Rect' : 'Circle'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-[11px] font-bold">
            {(['outside', 'inside'] as ChamferSide[]).map((sd) => (
              <button
                key={sd}
                type="button"
                onClick={() => onChange({ ...params, chamferSide: sd })}
                className={`py-1.5 capitalize ${params.chamferSide === sd ? 'bg-amber-600 text-white' : 'bg-slate-950 text-slate-400'}`}
              >
                {sd}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        {num('Tool #', params.toolNumber, (v) => onChange({ ...params, toolNumber: Math.max(1, Math.round(v)) }), 1)}
        {num('Tool Dia', params.toolDiameter, (v) => onChange({ ...params, toolDiameter: v }))}
        {num('Center X', params.centerX, (v) => onChange({ ...params, centerX: v }))}
        {num('Center Y', params.centerY, (v) => onChange({ ...params, centerY: v }))}

        {/* CIRCULAR BOSS FIELDS */}
        {params.mode === 'circular-boss' && (
          <>
            {num('Stock OD Ø', params.stockDiameter, (v) => onChange({ ...params, stockDiameter: v }))}
            {num('Finished Boss Ø', params.bossDiameter, (v) => onChange({ ...params, bossDiameter: v }))}
          </>
        )}

        {/* RECTANGULAR BOSS FIELDS */}
        {params.mode === 'rect-boss' && (
          <>
            {num('Stock Length X', params.stockLengthX, (v) => onChange({ ...params, stockLengthX: v }))}
            {num('Stock Width Y', params.stockWidthY, (v) => onChange({ ...params, stockWidthY: v }))}
            {num('Boss Length X', params.bossLengthX, (v) => onChange({ ...params, bossLengthX: v }))}
            {num('Boss Width Y', params.bossWidthY, (v) => onChange({ ...params, bossWidthY: v }))}
            {num('Boss Corner R', params.bossCornerRadius, (v) => onChange({ ...params, bossCornerRadius: Math.max(0, v) }), 0.025)}
          </>
        )}

        {/* EDGE CHAMFER FIELDS */}
        {params.mode === 'chamfer' && (
          <>
            {params.chamferShape === 'circle' ? (
              num(params.chamferSide === 'outside' ? 'Part OD Ø' : 'Hole / Bore Ø', params.bossDiameter, (v) => onChange({ ...params, bossDiameter: v }))
            ) : (
              <>
                {num('Part Length X', params.bossLengthX, (v) => onChange({ ...params, bossLengthX: v }))}
                {num('Part Width Y', params.bossWidthY, (v) => onChange({ ...params, bossWidthY: v }))}
                {num('Corner Radius', params.bossCornerRadius, (v) => onChange({ ...params, bossCornerRadius: Math.max(0, v) }), 0.025)}
              </>
            )}
            {num('Chamfer Width', params.chamferWidth, (v) => onChange({ ...params, chamferWidth: Math.max(0.001, v) }), 0.005)}
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase text-slate-400">Tool Angle</span>
              <select
                value={params.chamferAngleDeg}
                onChange={(e) => onChange({ ...params, chamferAngleDeg: parseInt(e.target.value, 10) })}
                className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
              >
                <option value={90}>90° (45° Edge)</option>
                <option value={82}>82° Countersink</option>
                <option value={60}>60°</option>
                <option value={120}>120°</option>
              </select>
            </label>
            {num('Tip Flat Ø', params.chamferTipDia, (v) => onChange({ ...params, chamferTipDia: Math.max(0, v) }), 0.005)}
            {num('Tip Offset', params.chamferTipOffset, (v) => onChange({ ...params, chamferTipOffset: Math.max(0, v) }), 0.01)}
            <div className="col-span-2 rounded-lg bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-emerald-300">
              Computed Cut Z: {previewZ.toFixed(4)} | Radial Offset: {previewRadial.toFixed(4)}
            </div>
          </>
        )}

        {/* DEPTHS, STEPDOWNS & SPEEDS/FEEDS */}
        {num('Z Top', params.zTop, (v) => onChange({ ...params, zTop: v }))}
        {params.mode !== 'chamfer' && (
          <>
            {num('Z Bottom', params.zBottom, (v) => onChange({ ...params, zBottom: v }))}
            {num('Stepdown', params.stepDown, (v) => onChange({ ...params, stepDown: v }))}
            {num('Stepover %', params.stepOverPercent, (v) => onChange({ ...params, stepOverPercent: v }), 5)}
            {num('Finish Stock', params.finishAllowance, (v) => onChange({ ...params, finishAllowance: v }), 0.005)}
          </>
        )}
        {num('R-Plane Z', params.rPlane, (v) => onChange({ ...params, rPlane: v }))}
        {num('Safe Z', params.safeZ, (v) => onChange({ ...params, safeZ: v }))}
        {num('Spindle RPM', params.rpm, (v) => onChange({ ...params, rpm: v }), 100)}
        {num('Feed XY', params.feedXY, (v) => onChange({ ...params, feedXY: v }), 1)}
        {num('Plunge Feed', params.feedPlunge, (v) => onChange({ ...params, feedPlunge: v }), 1)}
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Coolant</span>
          <select
            value={params.coolant}
            onChange={(e) => onChange({ ...params, coolant: e.target.value as 'flood' | 'mist' | 'off' })}
            className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
          >
            <option value="flood">Flood (M08)</option>
            <option value="mist">Mist (M07)</option>
            <option value="off">Off (M09)</option>
          </select>
        </label>
      </div>

      {/* CLIMB VS CONVENTIONAL */}
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-xs font-bold">
        <button
          type="button"
          onClick={() => onChange({ ...params, climb: true })}
          className={`min-h-[36px] ${params.climb ? 'bg-cyan-600 text-white' : 'bg-slate-950 text-slate-400'}`}
        >
          Climb Milling
        </button>
        <button
          type="button"
          onClick={() => onChange({ ...params, climb: false })}
          className={`min-h-[36px] ${!params.climb ? 'bg-amber-600 text-white' : 'bg-slate-950 text-slate-400'}`}
        >
          Conventional
        </button>
      </div>
    </div>
  );
};