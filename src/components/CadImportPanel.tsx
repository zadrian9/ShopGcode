import React, { useState } from 'react';
import { SAMPLE_BRACKET_DXF, type CadDocument } from '../core/cad/types';
import { parseDxf } from '../core/cad/dxfParser';
import { parseSvg } from '../core/cad/svgParser';
import type { Cam25dOpType, Cam25dParams, CompMode, OriginPreset } from '../core/cad/cam25d';
import type { DrillCycleType } from '../core/ir';

interface CadImportPanelProps {
  cadDoc: CadDocument | null;
  onLoadDoc: (doc: CadDocument) => void;
  svgDpi: number;
  onSvgDpiChange: (dpi: number) => void;
  params: Cam25dParams;
  onChange: (p: Cam25dParams) => void;
}

export const CadImportPanel: React.FC<CadImportPanelProps> = ({
  cadDoc,
  onLoadDoc,
  svgDpi,
  onSvgDpiChange,
  params,
  onChange,
}) => {
  const [importError, setImportError] = useState<string | null>(null);
  const [lastSvgRaw, setLastSvgRaw] = useState<{ text: string; name: string } | null>(null);

  const handleFile = async (file: File) => {
    setImportError(null);
    try {
      const text = await file.text();
      const ext = file.name.toLowerCase().split('.').pop();
      let doc: CadDocument;
      if (ext === 'svg') {
        setLastSvgRaw({ text, name: file.name });
        doc = parseSvg(text, file.name, svgDpi);
      } else {
        setLastSvgRaw(null);
        doc = parseDxf(text, file.name);
      }
      onLoadDoc(doc);
      onChange({ ...params, enabledLayers: doc.layers });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to parse CAD file.');
    }
  };

  const loadSample = () => {
    setImportError(null);
    setLastSvgRaw(null);
    const doc = parseDxf(SAMPLE_BRACKET_DXF, 'sample-bracket.dxf');
    onLoadDoc(doc);
    onChange({ ...params, enabledLayers: ['OUTLINE'] });
  };

  const toggleLayer = (layer: string) => {
    const exists = params.enabledLayers.includes(layer);
    const next = exists
      ? params.enabledLayers.filter((l) => l !== layer)
      : [...params.enabledLayers, layer];
    onChange({ ...params, enabledLayers: next });
  };

  const numInput = (label: string, value: number, set: (v: number) => void, step = 0.05) => (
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

  const partW = cadDoc ? (cadDoc.bounds.maxX - cadDoc.bounds.minX) * params.scale : 0;
  const partH = cadDoc ? (cadDoc.bounds.maxY - cadDoc.bounds.minY) * params.scale : 0;

  return (
    <div className="space-y-3">
      {/* CAD LAYER SEPARATION TIP */}
      <div className="rounded-lg border border-cyan-800/60 bg-cyan-950/30 px-2.5 py-2 text-[11px] leading-snug text-cyan-200">
        <strong>💡 DXF / SVG Tip:</strong> Put different features on separate CAD layers (or SVG{' '}
        <code className="font-mono">&lt;g&gt;</code> groups) before exporting—such as{' '}
        <code className="font-mono">OUTLINE</code>, <code className="font-mono">POCKET</code>,{' '}
        <code className="font-mono">HOLES</code>, and <code className="font-mono">ENGRAVE</code>. That lets you toggle layers cleanly and stack separate tools &amp; depths for each feature.
      </div>

      {/* UPLOAD / SAMPLE BAR */}
      <div className="rounded-lg border border-dashed border-slate-700 bg-slate-950/70 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="cursor-pointer rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-cyan-500">
            Import DXF / SVG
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
            onClick={loadSample}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            Load Sample Bracket DXF
          </button>
        </div>

        {importError && (
          <div className="mt-2 rounded border border-red-700 bg-red-950/70 p-2 text-xs text-red-200">
            {importError}
          </div>
        )}

        {cadDoc && (
          <div className="mt-2.5 space-y-1.5 border-t border-slate-800 pt-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-cyan-300">{cadDoc.fileName}</span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-300">
                {cadDoc.chains.length} paths · {cadDoc.circles.length} circles
              </span>
            </div>
            <div className="flex items-center justify-between rounded bg-slate-900 px-2 py-1 font-mono text-[11px] text-amber-300">
              <span>Part Size: {partW.toFixed(3)} × {partH.toFixed(3)}</span>
              <span className="text-slate-400">File: {cadDoc.detectedUnits}</span>
            </div>
          </div>
        )}
      </div>

      {/* SCALE & ORIGIN PICKER */}
      <div className="grid grid-cols-2 gap-2">
        {numInput('Scale Factor', params.scale, (v) => onChange({ ...params, scale: Math.max(0.001, v) }), 0.1)}
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase text-slate-400">WCS Zero (X0 Y0)</span>
          <select
            value={params.originPreset}
            onChange={(e) => onChange({ ...params, originPreset: e.target.value as OriginPreset })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs"
          >
            <option value="bottom-left">Bottom-Left Corner</option>
            <option value="top-left">Top-Left (Vise Jaw)</option>
            <option value="center">Part Center</option>
            <option value="file-origin">Keep CAD 0,0</option>
          </select>
        </label>
      </div>

      {cadDoc?.fileType === 'svg' && (
        <div className="flex items-center justify-between rounded bg-slate-950 px-2.5 py-1.5 text-xs">
          <span className="text-slate-400">SVG Import DPI:</span>
          <div className="flex gap-1">
            {[96, 72].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  onSvgDpiChange(d);
                  if (lastSvgRaw) {
                    try {
                      const doc = parseSvg(lastSvgRaw.text, lastSvgRaw.name, d);
                      onLoadDoc(doc);
                    } catch (err) {
                      setImportError(err instanceof Error ? err.message : 'Failed to re-parse SVG.');
                    }
                  }
                }}
                className={`rounded px-2 py-0.5 font-mono ${svgDpi === d ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400'}`}
              >
                {d} DPI
              </button>
            ))}
          </div>
        </div>
      )}

      {/* LAYERS */}
      {cadDoc && cadDoc.layers.length > 0 && (
        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2">
          <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Active Layers (Click to Toggle)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {cadDoc.layers.map((l) => {
              const on = params.enabledLayers.includes(l);
              return (
                <button
                  key={l}
                  type="button"
                  onClick={() => toggleLayer(l)}
                  className={`rounded px-2 py-1 text-xs font-semibold ${
                    on ? 'bg-emerald-700 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {on ? '✓ ' : ''}{l}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 2.5D OPERATION TYPE */}
      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-semibold uppercase text-slate-400">2.5D Operation</span>
        <select
          value={params.opType}
          onChange={(e) => onChange({ ...params, opType: e.target.value as Cam25dOpType })}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm font-semibold text-cyan-300"
        >
          <option value="profile-outside">Outside Profile (Contour)</option>
          <option value="profile-inside">Inside Profile (Bore / Cutout)</option>
          <option value="pocket">2.5D Pocket (Island Aware)</option>
          <option value="engrave">On-Path Engraving / Scribe</option>
          <option value="drill-holes">Auto-Drill Circles</option>
        </select>
      </label>

      {/* CLIMB VS CONVENTIONAL */}
      {(params.opType === 'profile-outside' || params.opType === 'profile-inside' || params.opType === 'pocket') && (
        <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-xs font-bold">
          <button
            type="button"
            onClick={() => onChange({ ...params, climb: true })}
            className={`py-1.5 ${params.climb ? 'bg-cyan-600 text-white' : 'bg-slate-900 text-slate-400'}`}
          >
            Climb Milling
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...params, climb: false })}
            className={`py-1.5 ${!params.climb ? 'bg-amber-600 text-white' : 'bg-slate-900 text-slate-400'}`}
          >
            Conventional
          </button>
        </div>
      )}

      {/* CORE CUTTING PARAMS */}
      <div className="grid grid-cols-2 gap-2.5">
        {numInput('Tool #', params.toolNumber, (v) => onChange({ ...params, toolNumber: v }), 1)}
        {numInput('Tool Dia', params.toolDiameter, (v) => onChange({ ...params, toolDiameter: v }))}
        {numInput('Z Top', params.zTop, (v) => onChange({ ...params, zTop: v }))}
        {numInput('Z Bottom', params.zBottom, (v) => onChange({ ...params, zBottom: v }))}
        {numInput('Stepdown', params.stepDown, (v) => onChange({ ...params, stepDown: v }))}
        {numInput('R-Plane Z', params.rPlane, (v) => onChange({ ...params, rPlane: v }))}
        {numInput('Safe Z', params.safeZ, (v) => onChange({ ...params, safeZ: v }))}
        {numInput('RPM', params.rpm, (v) => onChange({ ...params, rpm: v }), 100)}
        {numInput('Feed XY', params.feedXY, (v) => onChange({ ...params, feedXY: v }), 1)}
        {numInput('Plunge Feed', params.feedPlunge, (v) => onChange({ ...params, feedPlunge: v }), 1)}
        <label className="col-span-2 flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Coolant</span>
          <select
            value={params.coolant}
            onChange={(e) => onChange({ ...params, coolant: e.target.value as 'flood' | 'mist' | 'off' })}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
          >
            <option value="flood">Flood (M08)</option>
            <option value="mist">Mist (M07)</option>
            <option value="off">Off (M09)</option>
          </select>
        </label>
      </div>

      {/* PROFILE-SPECIFIC OPTIONS */}
      {(params.opType === 'profile-outside' || params.opType === 'profile-inside') && (
        <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase text-slate-400">Cutter Comp</span>
              <select
                value={params.compMode}
                onChange={(e) => onChange({ ...params, compMode: e.target.value as CompMode })}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs"
              >
                <option value="computer">Computer (No G41/42)</option>
                <option value="wear">G41/G42 Wear Comp</option>
                <option value="control">G41/G42 Control Comp</option>
              </select>
            </label>
            {numInput('Lead-In Len', params.leadInLength, (v) => onChange({ ...params, leadInLength: v }))}
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={params.tabsEnabled}
              onChange={(e) => onChange({ ...params, tabsEnabled: e.target.checked })}
            />
            Add Holding Tabs (Bridges)
          </label>
          {params.tabsEnabled && (
            <div className="grid grid-cols-3 gap-2">
              {numInput('Qty', params.tabCount, (v) => onChange({ ...params, tabCount: Math.max(1, Math.round(v)) }), 1)}
              {numInput('Width', params.tabWidth, (v) => onChange({ ...params, tabWidth: v }))}
              {numInput('Height', params.tabHeight, (v) => onChange({ ...params, tabHeight: v }))}
            </div>
          )}
        </div>
      )}

      {/* POCKET OPTIONS */}
      {params.opType === 'pocket' && (
        <div className="grid grid-cols-2 gap-2">
          {numInput('Stepover %', params.stepOverPercent, (v) => onChange({ ...params, stepOverPercent: v }), 5)}
          {numInput('Finish Stock', params.finishAllowance, (v) => onChange({ ...params, finishAllowance: v }), 0.005)}
        </div>
      )}

      {/* AUTO-DRILL OPTIONS */}
      {params.opType === 'drill-holes' && (
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
          {numInput('Min Hole Ø', params.drillMinDia, (v) => onChange({ ...params, drillMinDia: v }), 0.01)}
          {numInput('Max Hole Ø', params.drillMaxDia, (v) => onChange({ ...params, drillMaxDia: v }), 0.01)}
          {numInput('Peck Q', params.peckQ, (v) => onChange({ ...params, peckQ: v }))}
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase text-slate-400">Cycle</span>
            <select
              value={params.drillCycle}
              onChange={(e) => onChange({ ...params, drillCycle: e.target.value as DrillCycleType })}
              className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs"
            >
              <option value="G81">G81 Drill</option>
              <option value="G82">G82 Spot</option>
              <option value="G83">G83 Deep Peck</option>
              <option value="G73">G73 Chip Break</option>
              <option value="G84">G84 Rigid Tap</option>
            </select>
          </label>
        </div>
      )}
    </div>
  );
};