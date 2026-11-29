import React, { useState } from 'react';
import type { UnitSystem } from '../core/ir';

interface ShopUtilitiesPanelProps {
  activeGcode: string;
  units: UnitSystem;
  onSimulateExternalGcode: (gcode: string) => void;
}

function splitComment(line: string): [string, string] {
  const semi = line.indexOf(';');
  const paren = line.indexOf('(');
  const idx = semi >= 0 && paren >= 0 ? Math.min(semi, paren) : Math.max(semi, paren);
  return idx >= 0 ? [line.slice(0, idx), line.slice(idx)] : [line, ''];
}

export const ShopUtilitiesPanel: React.FC<ShopUtilitiesPanelProps> = ({
  activeGcode,
  units,
  onSimulateExternalGcode,
}) => {
  const [code, setCode] = useState(activeGcode);
  const [note, setNote] = useState<string | null>(null);
  const [shiftX, setShiftX] = useState(0);
  const [shiftY, setShiftY] = useState(0);
  const [shiftZ, setShiftZ] = useState(0);
  const [nStep] = useState(10);

  const [chamfWidth, setChamfWidth] = useState(units === 'inch' ? 0.03 : 1.0);
  const [chamfAngle, setChamfAngle] = useState(90);
  const [chamfTipDia, setChamfTipDia] = useState(0);
  const [chamfClearance, setChamfClearance] = useState(units === 'inch' ? 0.05 : 1.0);

  const [drillDia, setDrillDia] = useState(units === 'inch' ? 0.5 : 12);
  const [drillAng, setDrillAng] = useState(118);

  const [tapNomDia, setTapNomDia] = useState(units === 'inch' ? 0.375 : 10);
  const [tapTpiOrPitch, setTapTpiOrPitch] = useState(units === 'inch' ? 16 : 1.5);
  const [tapRpm, setTapRpm] = useState(500);

  const prec = units === 'inch' ? 4 : 3;
  const fmt = (n: number) => {
    const s = Number(n.toFixed(prec)).toFixed(prec).replace(/0+$/, '');
    return s.endsWith('.') ? `${s}0` : s;
  };

  const handleUploadNc = async (file: File) => {
    const txt = await file.text();
    setCode(txt);
    onSimulateExternalGcode(txt);
    setNote(`Loaded & plotting ${file.name} in Backplotter!`);
  };

  const fixMissingDecimals = () => {
    let fixedCount = 0;
    const out = code
      .split('\n')
      .map((line) => {
        const [body, cmt] = splitComment(line);
        const fixed = body.replace(/\b([XYZUWIKJRF])(-?\d+)(?![.\d])/gi, (_, axis, num) => {
          fixedCount++;
          return `${axis.toUpperCase()}${num}.0`;
        });
        return fixed + cmt;
      })
      .join('\n');
    setCode(out);
    setNote(fixedCount > 0 ? `Fixed ${fixedCount} missing decimal point(s)!` : 'Clean! Zero missing decimals found.');
  };

  const renumberBlocks = (strip = false) => {
    let n = nStep;
    const out = code
      .split('\n')
      .map((line) => {
        const stripped = line.replace(/^\s*N\d+\s*/i, '');
        if (strip || !stripped.trim() || stripped.startsWith('%') || stripped.startsWith('O')) return stripped;
        const res = `N${n} ${stripped}`;
        n += nStep;
        return res;
      })
      .join('\n');
    setCode(out);
    setNote(strip ? 'Stripped N-line numbers.' : `Renumbered N blocks by ${nStep}.`);
  };

  const applyShift = () => {
    const out = code
      .split('\n')
      .map((line) => {
        const [body, cmt] = splitComment(line);
        const shifted = body.replace(/\b([XYZ])(-?\d*\.?\d+)/gi, (_, ax: string, num: string) => {
          const a = ax.toUpperCase();
          const delta = a === 'X' ? shiftX : a === 'Y' ? shiftY : shiftZ;
          return `${a}${fmt(parseFloat(num) + delta)}`;
        });
        return shifted + cmt;
      })
      .join('\n');
    setCode(out);
    setNote(`Shifted coordinates by X${shiftX} Y${shiftY} Z${shiftZ}.`);
  };

  const applyMirror = (axis: 'X' | 'Y') => {
    const ij = axis === 'X' ? 'I' : 'J';
    const out = code
      .split('\n')
      .map((line) => {
        const [body, cmt] = splitComment(line);
        let next = body.replace(new RegExp(`\\b(${axis}|${ij})(-?\\d*\\.?\\d+)`, 'gi'), (_, a: string, num: string) => {
          const val = -parseFloat(num);
          return `${a.toUpperCase()}${fmt(Object.is(val, -0) ? 0 : val)}`;
        });
        next = next.replace(/\bG0?([23])\b/gi, (_, d: string) => (d === '2' ? 'G03' : 'G02'));
        return next + cmt;
      })
      .join('\n');
    setCode(out);
    setNote(`Mirrored across ${axis}-axis (G02 ↔ G03 flipped).`);
  };

  const halfAngRad = ((chamfAngle / 2) * Math.PI) / 180;
  const chamferZDepth = (chamfWidth + chamfClearance) / Math.tan(halfAngRad);
  const chamferRadialOffset = chamfTipDia / 2 + chamfClearance;
  const drillTipDepth = (drillDia / 2) / Math.tan(((drillAng / 2) * Math.PI) / 180);
  const tapPitch = units === 'inch' ? (tapTpiOrPitch > 0 ? 1 / tapTpiOrPitch : 0) : tapTpiOrPitch;
  const cutTapDrill = Math.max(0, tapNomDia - tapPitch);
  const formTapDrill = Math.max(0, tapNomDia - 0.5 * tapPitch);
  const tapFeed = tapPitch > 0 ? tapRpm * tapPitch : 0;

  return (
    <div className="space-y-4 text-xs">
      <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="font-bold uppercase tracking-wider text-cyan-400">
            External G-Code Backplotter &amp; Editor
          </span>
          <div className="flex gap-1">
            <label className="cursor-pointer rounded bg-cyan-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-cyan-500">
              Load .NC File
              <input
                type="file"
                accept=".nc,.tap,.ngc,.txt,.gcode,.mpf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadNc(f);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => { setCode(activeGcode); setNote('Pulled active program into editor.'); }}
              className="rounded bg-slate-800 px-2 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-slate-700"
            >
              Pull Active
            </button>
          </div>
        </div>

        <textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Paste or load ANY shop G-code file here to fix, shift, mirror, or simulate in 3D..."
          className="h-36 w-full rounded border border-slate-800 bg-slate-900 p-2 font-mono text-[11px] text-emerald-300"
        />

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => { onSimulateExternalGcode(code); setNote('Plotted G-code in Backplotter & Synced Viewer!'); }}
            className="rounded bg-emerald-600 px-2.5 py-1.5 font-bold text-white hover:bg-emerald-500"
          >
            ▶ Simulate in Backplotter
          </button>
          <button type="button" onClick={fixMissingDecimals} className="rounded bg-amber-700 px-2.5 py-1.5 font-bold text-white hover:bg-amber-600">
            Fix Decimals
          </button>
          <button type="button" onClick={() => renumberBlocks(false)} className="rounded bg-slate-800 px-2 py-1.5 font-semibold hover:bg-slate-700">
            N{nStep}
          </button>
          <button type="button" onClick={() => renumberBlocks(true)} className="rounded bg-slate-800 px-2 py-1.5 font-semibold hover:bg-slate-700">
            Strip N#
          </button>
          <button type="button" onClick={() => applyMirror('X')} className="rounded bg-slate-800 px-2 py-1.5 font-semibold hover:bg-slate-700">
            Mirror X
          </button>
          <button type="button" onClick={() => applyMirror('Y')} className="rounded bg-slate-800 px-2 py-1.5 font-semibold hover:bg-slate-700">
            Mirror Y
          </button>
        </div>

        <div className="grid grid-cols-4 items-end gap-1.5 pt-1">
          <label className="flex flex-col gap-0.5"><span className="text-[10px] text-slate-400">Shift X</span><input type="number" step="0.1" value={shiftX} onChange={(e) => setShiftX(parseFloat(e.target.value) || 0)} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono" /></label>
          <label className="flex flex-col gap-0.5"><span className="text-[10px] text-slate-400">Shift Y</span><input type="number" step="0.1" value={shiftY} onChange={(e) => setShiftY(parseFloat(e.target.value) || 0)} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono" /></label>
          <label className="flex flex-col gap-0.5"><span className="text-[10px] text-slate-400">Shift Z</span><input type="number" step="0.05" value={shiftZ} onChange={(e) => setShiftZ(parseFloat(e.target.value) || 0)} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono" /></label>
          <button type="button" onClick={applyShift} className="rounded bg-cyan-700 py-1.5 font-bold text-white hover:bg-cyan-600">Shift XYZ</button>
        </div>

        {note && <div className="rounded bg-slate-900 px-2 py-1 text-[11px] text-cyan-300">{note}</div>}
      </div>

      {/* SHOP CALCULATORS */}
      <div className="grid grid-cols-1 gap-2.5">
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
          <div className="mb-1.5 font-bold uppercase text-amber-300">Chamfer Z-Depth Calculator</div>
          <div className="grid grid-cols-4 gap-1.5">
            <label className="flex flex-col"><span className="text-[10px] text-slate-400">Width</span><input type="number" step="0.005" value={chamfWidth} onChange={(e) => setChamfWidth(parseFloat(e.target.value) || 0)} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono" /></label>
            <label className="flex flex-col"><span className="text-[10px] text-slate-400">Angle°</span><input type="number" value={chamfAngle} onChange={(e) => setChamfAngle(parseFloat(e.target.value) || 90)} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono" /></label>
            <label className="flex flex-col"><span className="text-[10px] text-slate-400">Tip Ø</span><input type="number" step="0.005" value={chamfTipDia} onChange={(e) => setChamfTipDia(parseFloat(e.target.value) || 0)} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono" /></label>
            <label className="flex flex-col"><span className="text-[10px] text-slate-400">Tip Offset</span><input type="number" step="0.01" value={chamfClearance} onChange={(e) => setChamfClearance(parseFloat(e.target.value) || 0)} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono" /></label>
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-emerald-300">
            Z Depth: -{chamferZDepth.toFixed(4)} | Radial Offset: {chamferRadialOffset.toFixed(4)}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
            <div className="mb-1.5 font-bold uppercase text-cyan-300">Drill Tip Depth</div>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="flex flex-col"><span className="text-[10px] text-slate-400">Drill Ø</span><input type="number" step="0.01" value={drillDia} onChange={(e) => setDrillDia(parseFloat(e.target.value) || 0)} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono" /></label>
              <label className="flex flex-col"><span className="text-[10px] text-slate-400">Point°</span><input type="number" value={drillAng} onChange={(e) => setDrillAng(parseFloat(e.target.value) || 118)} className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono" /></label>
            </div>
            <div className="mt-1.5 font-mono text-[11px] text-amber-300">Add Z: +{drillTipDepth.toFixed(4)}</div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
            <div className="mb-1.5 font-bold uppercase text-emerald-300">Tap Drill &amp; Feed</div>
            <div className="grid grid-cols-3 gap-1">
              <label className="flex flex-col"><span className="text-[10px] text-slate-400">Dia</span><input type="number" step="0.01" value={tapNomDia} onChange={(e) => setTapNomDia(parseFloat(e.target.value) || 0)} className="rounded border border-slate-700 bg-slate-900 px-1 py-1 font-mono" /></label>
              <label className="flex flex-col"><span className="text-[10px] text-slate-400">{units === 'inch' ? 'TPI' : 'Pitch'}</span><input type="number" step="0.5" value={tapTpiOrPitch} onChange={(e) => setTapTpiOrPitch(parseFloat(e.target.value) || 1)} className="rounded border border-slate-700 bg-slate-900 px-1 py-1 font-mono" /></label>
              <label className="flex flex-col"><span className="text-[10px] text-slate-400">RPM</span><input type="number" step="50" value={tapRpm} onChange={(e) => setTapRpm(parseFloat(e.target.value) || 0)} className="rounded border border-slate-700 bg-slate-900 px-1 py-1 font-mono" /></label>
            </div>
            <div className="mt-1.5 font-mono text-[10px] text-emerald-300">
              Cut Ø{cutTapDrill.toFixed(3)} · Form Ø{formTapDrill.toFixed(3)} · F{tapFeed.toFixed(2)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};