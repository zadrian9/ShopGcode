import React, { useState } from 'react';
import {
  CUBIKO_PRESETS,
  CUBIKO_SPECS,
  estimateLaserFeedMmMin,
  getCubikoCncOpValues,
  type CubikoCncPreset,
} from '../core/cubikoPresets';
import type { UnitSystem } from '../core/ir';

interface CubikoPresetsPanelProps {
  units: UnitSystem;
  isCubikoSelected: boolean;
  onApplyCncPreset: (preset: CubikoCncPreset) => void;
  onSelectCubikoMachine: () => void;
}

export const CubikoPresetsPanel: React.FC<CubikoPresetsPanelProps> = ({
  units,
  isCubikoSelected,
  onApplyCncPreset,
  onSelectCubikoMachine,
}) => {
  const [expanded, setExpanded] = useState(isCubikoSelected);
  const [prevCubikoSelected, setPrevCubikoSelected] = useState(isCubikoSelected);
  const [tab, setTab] = useState<'cnc' | 'laser'>('cnc');
  const [appliedId, setAppliedId] = useState<string | null>(null);

  if (isCubikoSelected !== prevCubikoSelected) {
    setPrevCubikoSelected(isCubikoSelected);
    if (isCubikoSelected) setExpanded(true);
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-1.5 text-left text-xs font-bold uppercase tracking-wider text-cyan-400 hover:text-cyan-300"
        >
          <span>{expanded ? '▾' : '▸'}</span>
          <span>Cubiko Material Presets</span>
        </button>
        {!isCubikoSelected && (
          <button
            type="button"
            onClick={onSelectCubikoMachine}
            className="rounded bg-cyan-900/60 px-2 py-0.5 text-[10px] font-bold text-cyan-300 hover:bg-cyan-800/80"
          >
            Use Cubiko Post
          </button>
        )}
      </div>

      {expanded && (
        <div className="mt-2.5 space-y-2 text-xs">
          <div className="flex items-center justify-between rounded-lg bg-slate-950/70 px-2 py-1 text-[10px] text-slate-400">
            <span>
              {CUBIKO_SPECS.workAreaMm.x}×{CUBIKO_SPECS.workAreaMm.y}×{CUBIKO_SPECS.workAreaMm.z}mm
            </span>
            <span>775 · {CUBIKO_SPECS.maxRpm} RPM max</span>
          </div>

          <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setTab('cnc')}
              className={`py-1 ${tab === 'cnc' ? 'bg-cyan-600 text-white' : 'bg-slate-950 text-slate-400'}`}
            >
              CNC ({CUBIKO_PRESETS.cnc.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('laser')}
              className={`py-1 ${tab === 'laser' ? 'bg-amber-600 text-white' : 'bg-slate-950 text-slate-400'}`}
            >
              Laser ({CUBIKO_PRESETS.laser.length})
            </button>
          </div>

          {tab === 'cnc' ? (
            <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
              {CUBIKO_PRESETS.cnc.map((p) => {
                const v = getCubikoCncOpValues(p, units);
                const isApplied = appliedId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`rounded-lg border px-2.5 py-2 ${
                      isApplied
                        ? 'border-cyan-500 bg-cyan-950/30'
                        : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-bold text-slate-200">{p.material}</span>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyCncPreset(p);
                          setAppliedId(p.id);
                        }}
                        className="shrink-0 rounded bg-cyan-700 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-cyan-600"
                      >
                        {isApplied ? 'Applied' : 'Apply'}
                      </button>
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-400">{p.tool}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-emerald-300">
                      DOC {v.stepDown} {units} · F{v.feedXY} · {v.rpm > 0 ? `S${v.rpm}` : 'Spindle Off'}
                    </div>
                    {p.remarks && (
                      <div className="mt-1 text-[10px] text-amber-300">{p.remarks}</div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="rounded bg-amber-950/40 px-2 py-1 text-[10px] text-amber-200">
                GRBL Laser Mode: enable <code className="font-mono">$32=1</code> and use{' '}
                <code className="font-mono">M4</code> dynamic power (set{' '}
                <code className="font-mono">$32=0</code> for milling).
              </div>
              <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                {CUBIKO_PRESETS.laser.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-bold text-slate-200">{p.material}</span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          p.operation === 'cut'
                            ? 'bg-red-900/60 text-red-200'
                            : 'bg-amber-900/60 text-amber-200'
                        }`}
                      >
                        {p.operation}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-amber-300">
                      Power {p.powerPercent}% · Speed {p.speedPercent}% (~
                      {estimateLaserFeedMmMin(p.speedPercent)} mm/min)
                    </div>
                    {p.note && <div className="mt-1 text-[10px] text-slate-300">{p.note}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
