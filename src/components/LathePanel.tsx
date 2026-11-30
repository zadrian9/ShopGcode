import React, { useState } from 'react';
import { SAMPLE_LATHE_SHAFT_DXF, type LatheParams } from '../core/lathe/latheEngine';
import type { CadDocument } from '../core/cad/types';
import { parseDxf } from '../core/cad/dxfParser';
import { parseSvg } from '../core/cad/svgParser';

interface LathePanelProps {
  params: LatheParams;
  onChange: (p: LatheParams) => void;
  latheCadDoc: CadDocument | null;
  onLoadLatheCad: (doc: CadDocument) => void;
}

export const LathePanel: React.FC<LathePanelProps> = ({
  params,
  onChange,
  latheCadDoc,
  onLoadLatheCad,
}) => {
  const [importErr, setImportErr] = useState<string | null>(null);
  const [svgDpi, setSvgDpi] = useState(96);
  const [lastSvg, setLastSvg] = useState<{ text: string; name: string } | null>(null);

  const handleFile = async (file: File) => {
    setImportErr(null);
    try {
      const text = await file.text();
      const ext = file.name.toLowerCase().split('.').pop();
      let doc: CadDocument;
      if (ext === 'svg') {
        setLastSvg({ text, name: file.name });
        doc = parseSvg(text, file.name, svgDpi);
      } else {
        setLastSvg(null);
        doc = parseDxf(text, file.name);
      }
      onLoadLatheCad(doc);
      const maxDia = Math.max(Math.abs(doc.bounds.maxY), Math.abs(doc.bounds.minY)) * 2 * params.cadScale;
      onChange({
        ...params,
        opType: 'profile-cad',
        cadEnabledLayers: doc.layers,
        stockDia: maxDia > 0 ? Number((maxDia + 0.1).toFixed(3)) : params.stockDia,
      });
    } catch (err) {
      setImportErr(err instanceof Error ? err.message : 'Failed to parse Lathe CAD file.');
    }
  };

  const loadSampleShaft = () => {
    setImportErr(null);
    setLastSvg(null);
    const doc = parseDxf(SAMPLE_LATHE_SHAFT_DXF, 'sample-stepped-shaft.dxf');
    onLoadLatheCad(doc);
    onChange({
      ...params,
      opType: 'profile-cad',
      cadEnabledLayers: doc.layers,
      stockDia: 2.0,
      isID: false,
    });
  };

  const toggleLayer = (layer: string) => {
    const has = params.cadEnabledLayers.includes(layer);
    const next = has
      ? params.cadEnabledLayers.filter((l) => l !== layer)
      : [...params.cadEnabledLayers, layer];
    onChange({ ...params, cadEnabledLayers: next });
  };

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

  const cadLen = latheCadDoc ? (latheCadDoc.bounds.maxX - latheCadDoc.bounds.minX) * params.cadScale : 0;
  const cadMaxDia = latheCadDoc
    ? Math.max(Math.abs(latheCadDoc.bounds.maxY), Math.abs(latheCadDoc.bounds.minY)) * 2 * params.cadScale
    : 0;

  return (
    <div className="space-y-3">
      {/* LATHE MODE BAR */}
      <div className="grid grid-cols-3 gap-1.5 text-[11px] font-bold">
        <button
          type="button"
          onClick={() => onChange({ ...params, diameterMode: !params.diameterMode })}
          className="rounded border border-slate-700 bg-slate-950 py-1.5 text-cyan-300"
        >
          {params.diameterMode ? 'X: Diameter' : 'X: Radius'}
        </button>
        <button
          type="button"
          onClick={() => onChange({ ...params, speedMode: params.speedMode === 'G96' ? 'G97' : 'G96' })}
          className="rounded border border-slate-700 bg-slate-950 py-1.5 text-emerald-300"
        >
          {params.speedMode === 'G96' ? 'G96 CSS' : 'G97 RPM'}
        </button>
        <button
          type="button"
          onClick={() => onChange({ ...params, feedMode: params.feedMode === 'G99' ? 'G98' : 'G99' })}
          className="rounded border border-slate-700 bg-slate-950 py-1.5 text-amber-300"
        >
          {params.feedMode === 'G99' ? 'G99 IPR' : 'G98 IPM'}
        </button>
      </div>

      {/* LATHE DXF / SVG IMPORTER */}
      {params.opType === 'profile-cad' && (
        <div className="space-y-2">
          <div className="rounded-lg border border-cyan-800/60 bg-cyan-950/30 px-2.5 py-2 text-[11px] leading-snug text-cyan-200">
            <strong>💡 Lathe CAD Layer Tip:</strong> Put your OD contour, ID bore, stock outline, and dimensions on separate layers (e.g.,{' '}
            <code className="font-mono">OD_PROFILE</code>, <code className="font-mono">ID_BORE</code>,{' '}
            <code className="font-mono">DIMS</code>) so you can toggle off non-cutting geometry cleanly.
          </div>

          <div className="space-y-2 rounded-lg border border-dashed border-slate-700 bg-slate-950/70 p-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="cursor-pointer rounded-lg bg-cyan-600 px-3 py-1.5 font-bold text-white hover:bg-cyan-500">
                Import Lathe DXF / SVG
                <input
                  type="file"
                  accept=".dxf,.svg"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={loadSampleShaft}
                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-200 hover:bg-slate-700"
              >
                Sample Shaft DXF
              </button>
            </div>

            {importErr && (
              <div className="rounded border border-red-700 bg-red-950/70 p-2 text-red-200">{importErr}</div>
            )}

            {latheCadDoc && (
              <div className="space-y-1.5 border-t border-slate-800 pt-2">
                <div className="flex justify-between font-mono text-[11px] text-amber-300">
                  <span className="truncate font-bold text-cyan-300">{latheCadDoc.fileName}</span>
                  <span>Max Ø{cadMaxDia.toFixed(3)} × L{cadLen.toFixed(3)}</span>
                </div>
                <div className="text-[10px] text-slate-400">
                  CAD X maps to Lathe Z (front auto-aligned to Z0); CAD Y maps to Radius.
                </div>
                {latheCadDoc.fileType === 'svg' && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">SVG DPI:</span>
                    <div className="flex gap-1">
                      {[96, 72].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => {
                            setSvgDpi(d);
                            if (lastSvg) onLoadLatheCad(parseSvg(lastSvg.text, lastSvg.name, d));
                          }}
                          className={`rounded px-2 py-0.5 font-mono ${svgDpi === d ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400'}`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-1">
                  {latheCadDoc.layers.map((l) => {
                    const on = params.cadEnabledLayers.includes(l);
                    return (
                      <button
                        key={l}
                        type="button"
                        onClick={() => toggleLayer(l)}
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${on ? 'bg-emerald-700 text-white' : 'bg-slate-800 text-slate-400'}`}
                      >
                        {on ? '✓ ' : ''}{l}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        {num('Turret Tool #', params.toolNumber, (v) => onChange({ ...params, toolNumber: Math.max(1, Math.round(v)) }), 1)}
        {num(
          params.speedMode === 'G96' && params.opType !== 'thread' ? 'CSS (SFM / m/m)' : 'Fixed RPM (G97)',
          params.spindleSpeed,
          (v) => onChange({ ...params, spindleSpeed: v }),
          50
        )}
        {params.speedMode === 'G96' && params.opType !== 'thread' &&
          num('G50 Max RPM', params.maxRpmClamp, (v) => onChange({ ...params, maxRpmClamp: v }), 100)}
        {params.opType !== 'thread' &&
          num(`Rough Feed (${params.feedMode})`, params.roughFeed, (v) => onChange({ ...params, roughFeed: v }), 0.002)}

        {params.opType === 'profile-cad' && (
          <>
            {num('Finish Feed', params.finishFeed, (v) => onChange({ ...params, finishFeed: v }), 0.001)}
            {num(params.isID ? 'Starter Bore Ø' : 'Stock Bar OD Ø', params.stockDia, (v) => onChange({ ...params, stockDia: v }))}
            {num('Z Start', params.zStart, (v) => onChange({ ...params, zStart: v }), 0.01)}
            {num('Radial DOC', params.depthOfCut, (v) => onChange({ ...params, depthOfCut: v }), 0.01)}
            {num('CAD Scale', params.cadScale, (v) => onChange({ ...params, cadScale: Math.max(0.001, v) }), 0.1)}
            {num('Finish Stock X', params.finishAllowX, (v) => onChange({ ...params, finishAllowX: v }), 0.005)}
            {num('Finish Stock Z', params.finishAllowZ, (v) => onChange({ ...params, finishAllowZ: v }), 0.002)}
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={params.cadFlipZ} onChange={(e) => onChange({ ...params, cadFlipZ: e.target.checked })} />
              Flip Z Direction
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={params.isID} onChange={(e) => onChange({ ...params, isID: e.target.checked })} />
              ID Boring Profile
            </label>
          </>
        )}

        {params.opType === 'od-rough' && (
          <>
            {num('Finish Feed', params.finishFeed, (v) => onChange({ ...params, finishFeed: v }), 0.001)}
            {num(params.isID ? 'Starter Bore Ø' : 'Stock OD Ø', params.stockDia, (v) => onChange({ ...params, stockDia: v }))}
            {num(params.isID ? 'Finish Bore Ø' : 'Finish OD Ø', params.finishDia, (v) => onChange({ ...params, finishDia: v }))}
            {num('Z Start', params.zStart, (v) => onChange({ ...params, zStart: v }), 0.01)}
            {num('Cut Length (Z)', params.zLength, (v) => onChange({ ...params, zLength: v }))}
            {num('Radial DOC', params.depthOfCut, (v) => onChange({ ...params, depthOfCut: v }), 0.01)}
            {num('45° Chamfer', params.chamfer, (v) => onChange({ ...params, chamfer: Math.max(0, v) }), 0.01)}
            {num('Finish Stock X', params.finishAllowX, (v) => onChange({ ...params, finishAllowX: v }), 0.005)}
            {num('Finish Stock Z', params.finishAllowZ, (v) => onChange({ ...params, finishAllowZ: v }), 0.002)}
            <label className="col-span-2 flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={params.isID} onChange={(e) => onChange({ ...params, isID: e.target.checked })} />
              Internal Boring (ID Mode)
            </label>
          </>
        )}

        {params.opType === 'face' && (
          <>
            {num('Stock OD Ø', params.stockDia, (v) => onChange({ ...params, stockDia: v }))}
            {num('Z Start', params.zStart, (v) => onChange({ ...params, zStart: v }), 0.01)}
            {num('Material to Remove', params.zLength, (v) => onChange({ ...params, zLength: v }), 0.01)}
            {num('Face DOC', params.depthOfCut, (v) => onChange({ ...params, depthOfCut: v }), 0.01)}
          </>
        )}

        {params.opType === 'groove-part' && (
          <>
            {num('Stock OD Ø', params.stockDia, (v) => onChange({ ...params, stockDia: v }))}
            {num('Root Dia (0=Part)', params.finishDia, (v) => onChange({ ...params, finishDia: Math.max(0, v) }))}
            {num('Groove Z Pos', params.grooveZ, (v) => onChange({ ...params, grooveZ: v }))}
            {num('Groove Width', params.grooveWidth, (v) => onChange({ ...params, grooveWidth: v }), 0.01)}
            {num('Insert Width', params.toolWidth, (v) => onChange({ ...params, toolWidth: v }), 0.01)}
            {num('Peck Q', params.peckQ, (v) => onChange({ ...params, peckQ: v }), 0.01)}
          </>
        )}

        {params.opType === 'thread' && (
          <>
            {num('Major Dia Ø', params.stockDia, (v) => onChange({ ...params, stockDia: v }))}
            {num('Pitch (1/TPI)', params.threadPitch, (v) => onChange({ ...params, threadPitch: v }), 0.005)}
            {num('Z Start', params.zStart, (v) => onChange({ ...params, zStart: v }), 0.01)}
            {num('Thread Length Z', params.zLength, (v) => onChange({ ...params, zLength: v }))}
            {num('First Pass DOC', params.threadFirstDoc, (v) => onChange({ ...params, threadFirstDoc: v }), 0.002)}
            {num('Spring Passes', params.threadSpringPasses, (v) => onChange({ ...params, threadSpringPasses: Math.max(0, Math.round(v)) }), 1)}
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={params.isID} onChange={(e) => onChange({ ...params, isID: e.target.checked })} />
              Internal (ID) Thread
            </label>
          </>
        )}

        {params.opType === 'drill' && (
          <>
            {num('Stock OD Ø', params.stockDia, (v) => onChange({ ...params, stockDia: v }))}
            {num('Z Start', params.zStart, (v) => onChange({ ...params, zStart: v }), 0.01)}
            {num('Drill Depth Z', params.drillDepth, (v) => onChange({ ...params, drillDepth: v }))}
            {num('Peck Q', params.drillPeck, (v) => onChange({ ...params, drillPeck: v }), 0.05)}
          </>
        )}

        <label className="col-span-2 flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Coolant</span>
          <select
            value={params.coolant}
            onChange={(e) => onChange({ ...params, coolant: e.target.value as 'flood' | 'off' })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
          >
            <option value="flood">Flood (M08)</option>
            <option value="off">Off (M09)</option>
          </select>
        </label>
      </div>

      <label className="flex items-center gap-2 text-xs text-slate-300">
        <input
          type="checkbox"
          checked={params.useCannedCycles}
          onChange={(e) => onChange({ ...params, useCannedCycles: e.target.checked })}
        />
        Use Native Canned Cycles (G71 / G75 / G76 / G83)
      </label>
    </div>
  );
};