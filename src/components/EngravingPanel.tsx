import React from 'react';
import type {
  ArcPlacement,
  ArcRadialAlign,
  EngraveMode,
  EngravingParams,
  LinearAlign,
} from '../core/generators/engraving';

interface EngravingPanelProps {
  params: EngravingParams;
  onChange: (p: EngravingParams) => void;
}

export const EngravingPanel: React.FC<EngravingPanelProps> = ({ params, onChange }) => {
  const num = (label: string, value: number, set: (v: number) => void, step = 0.05) => (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
      <input
        type="number"
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => set(parseFloat(e.target.value) || 0)}
        className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
      />
    </label>
  );

  const setArcPlacement = (placement: ArcPlacement) => {
    onChange({
      ...params,
      arcPlacement: placement,
      topAngleDeg: placement === 'top' || placement === 'both' ? params.topAngleDeg : 90,
      bottomAngleDeg: placement === 'bottom' || placement === 'both' ? params.bottomAngleDeg : 270,
    });
  };

  return (
    <div className="space-y-3">
      {/* LINEAR VS CIRCULAR MODE TOGGLE */}
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-xs font-bold">
        {(['linear', 'circular'] as EngraveMode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onChange({ ...params, mode: m })}
            className={`py-2 uppercase ${
              params.mode === m ? 'bg-cyan-600 text-white' : 'bg-slate-950 text-slate-400 hover:bg-slate-800'
            }`}
          >
            {m === 'linear' ? 'Linear Text' : 'Circular / Arc Text'}
          </button>
        ))}
      </div>

      {/* CIRCULAR PLACEMENT SELECTOR (TOP / BOTTOM / BOTH) */}
      {params.mode === 'circular' && (
        <div className="space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Circle Placement (Reads Left → Right Upright)
          </span>
          <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-slate-700 text-xs font-bold">
            {(
              [
                ['top', 'Top Arc'],
                ['bottom', 'Bottom Arc'],
                ['both', 'Top & Bottom'],
              ] as Array<[ArcPlacement, string]>
            ).map(([pl, label]) => (
              <button
                key={pl}
                type="button"
                onClick={() => setArcPlacement(pl)}
                className={`py-1.5 ${
                  params.arcPlacement === pl
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-950 text-slate-400 hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* TEXT INPUT(S) */}
      <div className="space-y-2">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            {params.mode === 'linear'
              ? 'Text to Engrave (Enter for multi-line)'
              : params.arcPlacement === 'bottom'
              ? 'Bottom Arc Text'
              : 'Top Arc Text'}
          </span>
          {params.mode === 'linear' ? (
            <textarea
              rows={2}
              value={params.text}
              onChange={(e) => onChange({ ...params, text: e.target.value })}
              placeholder="PART NO. 1042"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-sm uppercase text-slate-100 focus:border-cyan-400 focus:outline-none"
            />
          ) : (
            <input
              type="text"
              value={params.text}
              onChange={(e) => onChange({ ...params, text: e.target.value })}
              placeholder="PART NO. 1042"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-sm uppercase text-slate-100 focus:border-cyan-400 focus:outline-none"
            />
          )}
        </label>

        {params.mode === 'circular' && params.arcPlacement === 'both' && (
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Bottom Arc Text
            </span>
            <input
              type="text"
              value={params.bottomText}
              onChange={(e) => onChange({ ...params, bottomText: e.target.value })}
              placeholder="REV B - USA"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-sm uppercase text-slate-100 focus:border-cyan-400 focus:outline-none"
            />
          </label>
        )}
      </div>

      {/* TYPOGRAPHY & PLACEMENT */}
      <div className="grid grid-cols-2 gap-2.5">
        {num('Char Height', params.charHeight, (v) => onChange({ ...params, charHeight: Math.max(0.01, v) }), 0.025)}
        {num('Width Scale %', params.widthScalePct, (v) => onChange({ ...params, widthScalePct: Math.max(25, v) }), 5)}
        {num('Char Spacing %', params.charSpacingPct, (v) => onChange({ ...params, charSpacingPct: v }), 5)}

        {params.mode === 'linear' ? (
          <>
            {num('Line Spacing %', params.lineSpacingPct, (v) => onChange({ ...params, lineSpacingPct: v }), 5)}
            {num('Origin X', params.originX, (v) => onChange({ ...params, originX: v }))}
            {num('Origin Y', params.originY, (v) => onChange({ ...params, originY: v }))}
            {num('Rotation Angle°', params.rotationDeg, (v) => onChange({ ...params, rotationDeg: v }), 15)}
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase text-slate-400">Alignment</span>
              <select
                value={params.linearAlign}
                onChange={(e) => onChange({ ...params, linearAlign: e.target.value as LinearAlign })}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </label>
            <div className="col-span-2 flex gap-4 text-xs text-slate-300">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={params.mirrorX}
                  onChange={(e) => onChange({ ...params, mirrorX: e.target.checked })}
                />
                Mirror X (Mold / Stamp)
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={params.mirrorY}
                  onChange={(e) => onChange({ ...params, mirrorY: e.target.checked })}
                />
                Mirror Y
              </label>
            </div>
          </>
        ) : (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase text-slate-400">Radial Align</span>
              <select
                value={params.arcRadialAlign}
                onChange={(e) => onChange({ ...params, arcRadialAlign: e.target.value as ArcRadialAlign })}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs"
              >
                <option value="center">Center of Text on Radius</option>
                <option value="baseline">Baseline on Radius</option>
                <option value="top">Top of Text on Radius</option>
              </select>
            </label>
            {num('Circle Center X', params.centerX, (v) => onChange({ ...params, centerX: v }))}
            {num('Circle Center Y', params.centerY, (v) => onChange({ ...params, centerY: v }))}
            {num('Pitch Radius R', params.arcRadius, (v) => onChange({ ...params, arcRadius: Math.max(0.05, v) }), 0.1)}
            {(params.arcPlacement === 'top' || params.arcPlacement === 'both') &&
              num('Top Center Ang°', params.topAngleDeg, (v) => onChange({ ...params, topAngleDeg: v }), 15)}
            {(params.arcPlacement === 'bottom' || params.arcPlacement === 'both') &&
              num('Bottom Center Ang°', params.bottomAngleDeg, (v) => onChange({ ...params, bottomAngleDeg: v }), 15)}
          </>
        )}
      </div>

      {/* MACHINING SPEEDS / FEEDS / DEPTHS */}
      <div className="grid grid-cols-2 gap-2.5 border-t border-slate-800 pt-2.5">
        {num('Tool #', params.toolNumber, (v) => onChange({ ...params, toolNumber: Math.max(1, Math.round(v)) }), 1)}
        {num('Tool Dia', params.toolDiameter, (v) => onChange({ ...params, toolDiameter: v }), 0.01)}
        {num('Z Top', params.zTop, (v) => onChange({ ...params, zTop: v }), 0.01)}
        {num('Engrave Z Depth', params.zDepth, (v) => onChange({ ...params, zDepth: v }), 0.002)}
        {num('Stepdown', params.stepDown, (v) => onChange({ ...params, stepDown: Math.max(0.001, v) }), 0.005)}
        {num('Stroke R-Plane', params.rPlane, (v) => onChange({ ...params, rPlane: v }), 0.01)}
        {num('Safe Z', params.safeZ, (v) => onChange({ ...params, safeZ: v }), 0.05)}
        {num('Spindle RPM', params.rpm, (v) => onChange({ ...params, rpm: v }), 250)}
        {num('Engrave Feed XY', params.feedXY, (v) => onChange({ ...params, feedXY: v }), 1)}
        {num('Plunge Feed', params.feedPlunge, (v) => onChange({ ...params, feedPlunge: v }), 1)}
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase text-slate-400">Coolant</span>
          <select
            value={params.coolant}
            onChange={(e) => onChange({ ...params, coolant: e.target.value as 'flood' | 'mist' | 'off' })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
          >
            <option value="off">Off (Air Blast / Dry)</option>
            <option value="mist">Mist (M07)</option>
            <option value="flood">Flood (M08)</option>
          </select>
        </label>
      </div>
    </div>
  );
};