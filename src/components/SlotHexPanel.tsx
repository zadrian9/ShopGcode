import React from 'react';
import type { SlotHexMode, SlotHexParams } from '../core/generators/slotHex';

interface SlotHexPanelProps {
  params: SlotHexParams;
  onChange: (p: SlotHexParams) => void;
}

export const SlotHexPanel: React.FC<SlotHexPanelProps> = ({ params, onChange }) => {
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
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-xs font-bold">
        {(
          [
            ['slot', 'Keyway / Obround Slot'],
            ['hex', 'Hex / Wrench Flats'],
          ] as Array<[SlotHexMode, string]>
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            onClick={() => onChange({ ...params, mode: m })}
            className={`py-2 ${params.mode === m ? 'bg-cyan-600 text-white' : 'bg-slate-950 text-slate-400'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {num('Tool #', params.toolNumber, (v) => onChange({ ...params, toolNumber: Math.max(1, Math.round(v)) }), 1)}
        {num('Tool Dia', params.toolDiameter, (v) => onChange({ ...params, toolDiameter: v }))}
        {num('Center X', params.centerX, (v) => onChange({ ...params, centerX: v }))}
        {num('Center Y', params.centerY, (v) => onChange({ ...params, centerY: v }))}

        {params.mode === 'slot' ? (
          <>
            {num('Slot Length', params.slotLength, (v) => onChange({ ...params, slotLength: v }))}
            {num('Slot Width', params.slotWidth, (v) => onChange({ ...params, slotWidth: v }))}
            {num('Slot Angle°', params.angleDeg, (v) => onChange({ ...params, angleDeg: v }), 15)}
          </>
        ) : (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase text-slate-400">Shape / Sides</span>
              <select
                value={params.sides}
                onChange={(e) => onChange({ ...params, sides: parseInt(e.target.value, 10) })}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
              >
                <option value={2}>2 — Wrench Flats</option>
                <option value={4}>4 — Square</option>
                <option value={6}>6 — Hexagon</option>
                <option value={8}>8 — Octagon</option>
              </select>
            </label>
            {num('Across Flats (AF)', params.acrossFlats, (v) => onChange({ ...params, acrossFlats: v }))}
            {num('Round Stock OD', params.stockDiameter, (v) => onChange({ ...params, stockDiameter: v }))}
            {num('Rotation°', params.angleDeg, (v) => onChange({ ...params, angleDeg: v }), 15)}
          </>
        )}

        {num('Z Top', params.zTop, (v) => onChange({ ...params, zTop: v }))}
        {num('Z Bottom', params.zBottom, (v) => onChange({ ...params, zBottom: v }))}
        {num('Stepdown', params.stepDown, (v) => onChange({ ...params, stepDown: v }))}
        {num('Stepover %', params.stepOverPercent, (v) => onChange({ ...params, stepOverPercent: v }), 5)}
        {num('Finish Stock', params.finishAllowance, (v) => onChange({ ...params, finishAllowance: v }), 0.005)}
        {num('R-Plane Z', params.rPlane, (v) => onChange({ ...params, rPlane: v }))}
        {num('Safe Z', params.safeZ, (v) => onChange({ ...params, safeZ: v }))}
        {num('Spindle RPM', params.rpm, (v) => onChange({ ...params, rpm: v }), 100)}
        {num('Feed XY', params.feedXY, (v) => onChange({ ...params, feedXY: v }), 1)}
        {num('Plunge / Ramp F', params.feedPlunge, (v) => onChange({ ...params, feedPlunge: v }), 1)}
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

      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-xs font-bold">
        <button
          type="button"
          onClick={() => onChange({ ...params, climb: true })}
          className={`py-1.5 ${params.climb ? 'bg-cyan-600 text-white' : 'bg-slate-950 text-slate-400'}`}
        >
          Climb Milling
        </button>
        <button
          type="button"
          onClick={() => onChange({ ...params, climb: false })}
          className={`py-1.5 ${!params.climb ? 'bg-amber-600 text-white' : 'bg-slate-950 text-slate-400'}`}
        >
          Conventional
        </button>
      </div>
    </div>
  );
};