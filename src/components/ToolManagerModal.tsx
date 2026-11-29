import React, { useId, useState } from 'react';
import type { ToolCategory, ToolRecord } from '../storage/db';
import type { UnitSystem } from '../core/ir';
import { ModalDialog } from './ModalDialog';

interface ToolManagerModalProps {
  initialTool: ToolRecord | null;
  units: UnitSystem;
  defaultIsLathe?: boolean;
  onSave: (tool: ToolRecord) => void;
  onClose: () => void;
}

interface MaterialPreset {
  id: string;
  label: string;
  millSfm: number;       // SFM (carbide)
  chipLoadIn: number;    // inch/tooth
  drillIprIn: number;    // inch/rev
  latheSfm: number;      // SFM (carbide insert)
  latheRoughIpr: number; // inch/rev
  latheFinIpr: number;   // inch/rev
}

const MATERIAL_PRESETS: MaterialPreset[] = [
  { id: 'al6061', label: '6061 Aluminum (Carbide)', millSfm: 800, chipLoadIn: 0.003, drillIprIn: 0.006, latheSfm: 850, latheRoughIpr: 0.012, latheFinIpr: 0.005 },
  { id: 'steel1018', label: '1018 Mild Steel (Carbide)', millSfm: 350, chipLoadIn: 0.002, drillIprIn: 0.004, latheSfm: 500, latheRoughIpr: 0.010, latheFinIpr: 0.004 },
  { id: 'steel4140', label: '4140 Alloy Steel (Carbide)', millSfm: 220, chipLoadIn: 0.0015, drillIprIn: 0.003, latheSfm: 350, latheRoughIpr: 0.008, latheFinIpr: 0.0035 },
  { id: 'ss304', label: '304 Stainless (Carbide)', millSfm: 150, chipLoadIn: 0.0012, drillIprIn: 0.0025, latheSfm: 250, latheRoughIpr: 0.006, latheFinIpr: 0.003 },
  { id: 'brass360', label: '360 Brass / Bronze', millSfm: 600, chipLoadIn: 0.0025, drillIprIn: 0.005, latheSfm: 650, latheRoughIpr: 0.010, latheFinIpr: 0.004 },
  { id: 'delrin', label: 'Delrin / Acetal Plastic', millSfm: 900, chipLoadIn: 0.004, drillIprIn: 0.008, latheSfm: 900, latheRoughIpr: 0.012, latheFinIpr: 0.005 },
];

const isLatheCat = (cat: ToolCategory) => cat.startsWith('lathe-');

const DEFAULT_BY_CAT = (cat: ToolCategory, units: UnitSystem): Partial<ToolRecord> => {
  const isIn = units === 'inch';
  switch (cat) {
    case 'facemill':
      return { name: isIn ? '2.5" 45° Face Mill' : '63mm 45° Face Mill', diameter: isIn ? 2.5 : 63, flutes: 5, leadAngle: 45, defaultRpm: 1600, defaultFeedXY: isIn ? 30 : 750, defaultFeedPlunge: isIn ? 10 : 250 };
    case 'drill':
      return { name: isIn ? '5/16" 135° Drill' : '8mm 135° Drill', diameter: isIn ? 0.3125 : 8, flutes: 2, pointAngle: 135, defaultRpm: 2200, defaultFeedXY: 0, defaultFeedPlunge: isIn ? 9 : 220 };
    case 'tap':
      return { name: isIn ? '3/8-16 Spiral Tap' : 'M10x1.5 Spiral Tap', diameter: isIn ? 0.375 : 10, flutes: 3, tpiOrPitch: isIn ? 16 : 1.5, tapType: 'cut', defaultRpm: 500, defaultFeedXY: 0, defaultFeedPlunge: isIn ? 31.25 : 750 };
    case 'threadmill':
      return { name: isIn ? '0.290" Thread Mill' : '7.5mm Thread Mill', diameter: isIn ? 0.29 : 7.5, flutes: 3, threadMillForm: 'single', tpiOrPitch: isIn ? 0.0625 : 1.5, defaultRpm: 4500, defaultFeedXY: isIn ? 18 : 450, defaultFeedPlunge: isIn ? 10 : 250 };
    case 'chamfer':
      return { name: isIn ? '3/8" 90° Chamfer Mill' : '10mm 90° Chamfer Mill', diameter: isIn ? 0.375 : 10, flutes: 4, tipDiameter: 0, includedAngle: 90, defaultRpm: 5000, defaultFeedXY: isIn ? 25 : 600, defaultFeedPlunge: isIn ? 10 : 250 };
    case 'lathe-od':
      return { name: 'CNMG 432 OD Rough/Finish', diameter: isIn ? 0.0312 : 0.8, cornerRadius: isIn ? 0.0312 : 0.8, insertShape: 'CNMG 80°', hand: 'RH', maxRpmClamp: 2500, flutes: 1, defaultRpm: isIn ? 550 : 170, defaultFeedXY: isIn ? 0.01 : 0.25, defaultFeedPlunge: isIn ? 0.005 : 0.12 };
    case 'lathe-id':
      return { name: 'CCMT 32.51 ID Boring Bar', diameter: isIn ? 0.5 : 12, minBoreDia: isIn ? 0.625 : 16, maxReach: isIn ? 2.5 : 65, cornerRadius: isIn ? 0.0156 : 0.4, maxRpmClamp: 2200, flutes: 1, defaultRpm: isIn ? 450 : 140, defaultFeedXY: isIn ? 0.008 : 0.2, defaultFeedPlunge: isIn ? 0.004 : 0.1 };
    case 'lathe-groove':
      return { name: isIn ? '0.125" Cutoff / Groove' : '3mm Cutoff / Groove', diameter: isIn ? 0.125 : 3.0, maxReach: isIn ? 1.25 : 32, cornerRadius: 0, peckQ: isIn ? 0.08 : 2.0, maxRpmClamp: 2000, flutes: 1, defaultRpm: isIn ? 400 : 120, defaultFeedXY: isIn ? 0.004 : 0.1, defaultFeedPlunge: isIn ? 0.004 : 0.1 };
    case 'lathe-thread':
      return { name: '60° OD Laydown Thread Insert', diameter: isIn ? 0.0625 : 1.5, tpiOrPitch: isIn ? 0.0625 : 1.5, threadAngle: 60, threadSide: 'OD', flutes: 1, defaultRpm: 800, defaultFeedXY: isIn ? 0.012 : 0.3, defaultFeedPlunge: isIn ? 0.004 : 0.1 };
    default:
      return { name: isIn ? '3/8" 4FL Flat Endmill' : '10mm 4FL Flat Endmill', diameter: isIn ? 0.375 : 10, flutes: 4, cornerRadius: 0, fluteLength: isIn ? 1.0 : 25, defaultRpm: 4500, defaultFeedXY: isIn ? 25 : 600, defaultFeedPlunge: isIn ? 8 : 200 };
  }
};

export const ToolManagerModal: React.FC<ToolManagerModalProps> = ({
  initialTool,
  units,
  defaultIsLathe = false,
  onSave,
  onClose,
}) => {
  const titleId = useId();
  const isIn = units === 'inch';
  const startCat: ToolCategory = defaultIsLathe ? 'lathe-od' : 'endmill';
  const [form, setForm] = useState<ToolRecord>(
    () =>
      initialTool ??
      ({
        id: `tool-${Date.now()}`,
        toolNumber: defaultIsLathe ? 5 : 8,
        category: startCat,
        ...DEFAULT_BY_CAT(startCat, units),
      } as ToolRecord)
  );

  const [materialId, setMaterialId] = useState('steel1018');
  const [sfm, setSfm] = useState(isIn ? 350 : 105);
  const [chipLoad, setChipLoad] = useState(isIn ? 0.002 : 0.05);
  const [drillIpr, setDrillIpr] = useState(isIn ? 0.004 : 0.1);

  const handleCategoryChange = (cat: ToolCategory) => {
    if (initialTool) setForm((prev) => ({ ...prev, category: cat }));
    else setForm((prev) => ({ ...prev, category: cat, ...DEFAULT_BY_CAT(cat, units) }));
  };

  const calcTapFeed = (rpm: number, tpiOrPitch: number): number => {
    if (tpiOrPitch <= 0) return 0;
    return Math.round((isIn ? rpm / tpiOrPitch : rpm * tpiOrPitch) * 100) / 100;
  };

  const computeAndApply = (useSfm: number, useChip: number, useIpr: number, mat?: MaterialPreset) => {
    if (isLatheCat(form.category)) {
      if (!mat) return;
      const css = isIn ? mat.latheSfm : Math.round(mat.latheSfm * 0.3048);
      const rFeed = isIn ? mat.latheRoughIpr : Number((mat.latheRoughIpr * 25.4).toFixed(3));
      const fFeed = isIn ? mat.latheFinIpr : Number((mat.latheFinIpr * 25.4).toFixed(3));
      if (form.category === 'lathe-groove') {
        setForm((prev) => ({ ...prev, defaultRpm: Math.round(css * 0.75), defaultFeedXY: Number((rFeed * 0.45).toFixed(4)), defaultFeedPlunge: Number((rFeed * 0.45).toFixed(4)) }));
      } else if (form.category === 'lathe-thread') {
        setForm((prev) => ({ ...prev, defaultRpm: mat.id === 'ss304' ? 450 : mat.id === 'al6061' ? 1200 : 800 }));
      } else {
        setForm((prev) => ({ ...prev, defaultRpm: css, defaultFeedXY: rFeed, defaultFeedPlunge: fFeed }));
      }
      return;
    }

    if (form.diameter <= 0) return;
    const rpm = isIn
      ? Math.round((useSfm * 3.8197) / form.diameter)
      : Math.round((useSfm * 1000) / (Math.PI * form.diameter));

    if (form.category === 'drill') {
      const drillFeed = Math.round(rpm * useIpr * 10) / 10;
      setForm((prev) => ({ ...prev, defaultRpm: rpm, defaultFeedXY: 0, defaultFeedPlunge: drillFeed }));
    } else if (form.category === 'tap') {
      const pitchVal = form.tpiOrPitch ?? (isIn ? 16 : 1.5);
      setForm((prev) => ({ ...prev, defaultRpm: rpm, defaultFeedXY: 0, defaultFeedPlunge: calcTapFeed(rpm, pitchVal) }));
    } else {
      const feedXY = Math.round(rpm * Math.max(1, form.flutes) * useChip * 10) / 10;
      const feedPlunge = Math.round(feedXY * 0.35 * 10) / 10;
      setForm((prev) => ({ ...prev, defaultRpm: rpm, defaultFeedXY: feedXY, defaultFeedPlunge: feedPlunge }));
    }
  };

  const applyMaterialPreset = (id: string) => {
    setMaterialId(id);
    const mat = MATERIAL_PRESETS.find((m) => m.id === id);
    if (!mat) return;
    const nextSfm = isIn ? mat.millSfm : Math.round(mat.millSfm * 0.3048);
    const nextChip = isIn ? mat.chipLoadIn : Number((mat.chipLoadIn * 25.4).toFixed(3));
    const nextIpr = isIn ? mat.drillIprIn : Number((mat.drillIprIn * 25.4).toFixed(3));
    setSfm(nextSfm);
    setChipLoad(nextChip);
    setDrillIpr(nextIpr);
    computeAndApply(nextSfm, nextChip, nextIpr, mat);
  };

  const drillTipDepth =
    form.category === 'drill' && form.diameter > 0
      ? (form.diameter / 2) / Math.tan((((form.pointAngle ?? 118) / 2) * Math.PI) / 180)
      : 0;

  const tapPitch = form.tpiOrPitch && form.tpiOrPitch > 0 ? (isIn ? 1 / form.tpiOrPitch : form.tpiOrPitch) : 0;
  const tapDrillRec =
    form.category === 'tap' && tapPitch > 0
      ? form.diameter - (form.tapType === 'form' ? 0.5 * tapPitch : tapPitch)
      : 0;

  const numBox = (label: string, val: number, set: (v: number) => void, step = 0.005) => (
    <label className="flex flex-col gap-1">
      <span className="font-semibold uppercase text-slate-400">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        value={Number.isFinite(val) ? val : 0}
        onChange={(e) => set(parseFloat(e.target.value) || 0)}
        className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-sm text-slate-100"
      />
    </label>
  );

  const latheMode = isLatheCat(form.category);

  return (
    <ModalDialog titleId={titleId} dismissible onClose={onClose} maxWidthClass="max-w-md">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (form.name.trim()) onSave(form);
        }}
        className="max-h-[90vh] w-full overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h1 id={titleId} className="text-sm font-bold uppercase tracking-wider text-cyan-400">
            {initialTool ? `Edit T${initialTool.toolNumber}` : 'Add Custom Tool'}
          </h1>
          <button type="button" onClick={onClose} aria-label="Close tool dialog" className="text-slate-400 hover:text-white">✕</button>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          {numBox(latheMode ? 'Turret Station #' : 'Tool # (T)', form.toolNumber, (v) => setForm({ ...form, toolNumber: Math.max(1, Math.round(v)) }), 1)}

          <label className="flex flex-col gap-1">
            <span className="font-semibold uppercase text-slate-400">Tool Type</span>
            <select
              value={form.category}
              onChange={(e) => handleCategoryChange(e.target.value as ToolCategory)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm font-semibold text-cyan-300"
            >
              <optgroup label="Milling Tools">
                <option value="endmill">Endmill</option>
                <option value="facemill">Face Mill</option>
                <option value="drill">Drill</option>
                <option value="tap">Tap (Rigid)</option>
                <option value="threadmill">Thread Mill</option>
                <option value="chamfer">Chamfer / Engraver</option>
              </optgroup>
              <optgroup label="Lathe Turret Tools">
                <option value="lathe-od">Lathe OD Turning Insert</option>
                <option value="lathe-id">Lathe ID Boring Bar</option>
                <option value="lathe-groove">Lathe Groove / Cutoff Blade</option>
                <option value="lathe-thread">Lathe Threading Insert</option>
              </optgroup>
            </select>
          </label>

          <label className="col-span-2 flex flex-col gap-1">
            <span className="font-semibold uppercase text-slate-400">Tool Name / Description</span>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-slate-100"
            />
          </label>

          {/* MATERIAL SPEEDS & FEEDS PRESET SELECTOR (MILL & LATHE) */}
          {form.category !== 'tap' && (
            <div className="col-span-2 space-y-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                  Material Speeds &amp; Feeds Preset
                </span>
                {!latheMode && (
                  <button
                    type="button"
                    onClick={() => computeAndApply(sfm, chipLoad, drillIpr)}
                    className="rounded bg-emerald-700 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-emerald-600"
                  >
                    Recalc
                  </button>
                )}
              </div>
              <select
                value={materialId}
                onChange={(e) => applyMaterialPreset(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-semibold"
              >
                {MATERIAL_PRESETS.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
              {!latheMode && (
                <div className="grid grid-cols-2 gap-2">
                  {numBox(isIn ? 'SFM' : 'm/min', sfm, setSfm, 25)}
                  {form.category === 'drill'
                    ? numBox(isIn ? 'Feed/Rev (IPR)' : 'mm/rev', drillIpr, setDrillIpr, 0.001)
                    : numBox(`Chip Load (${units})`, chipLoad, setChipLoad, 0.0005)}
                </div>
              )}
            </div>
          )}

          {/* MILLING FIELDS */}
          {!latheMode && (
            <>
              {numBox(form.category === 'tap' ? `Nominal Tap Ø (${units})` : `Diameter (${units})`, form.diameter, (v) => setForm({ ...form, diameter: v }), 0.001)}

              {form.category === 'endmill' && (
                <>
                  {numBox('Flutes', form.flutes, (v) => setForm({ ...form, flutes: Math.max(1, Math.round(v)) }), 1)}
                  {numBox('Corner Radius (0=Flat)', form.cornerRadius ?? 0, (v) => setForm({ ...form, cornerRadius: Math.max(0, v) }), 0.005)}
                  {numBox('Flute Length (LOC)', form.fluteLength ?? 1, (v) => setForm({ ...form, fluteLength: Math.max(0, v) }), 0.05)}
                </>
              )}

              {form.category === 'facemill' && (
                <>
                  {numBox('# of Inserts', form.flutes, (v) => setForm({ ...form, flutes: Math.max(1, Math.round(v)) }), 1)}
                  <label className="col-span-2 flex flex-col gap-1">
                    <span className="font-semibold uppercase text-slate-400">Insert Lead Angle</span>
                    <select value={form.leadAngle ?? 45} onChange={(e) => setForm({ ...form, leadAngle: parseInt(e.target.value, 10) })} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm">
                      <option value={45}>45° Lead (General Facing)</option>
                      <option value={90}>90° Square Shoulder</option>
                    </select>
                  </label>
                </>
              )}

              {form.category === 'drill' && (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold uppercase text-slate-400">Point Angle</span>
                    <select value={form.pointAngle ?? 118} onChange={(e) => setForm({ ...form, pointAngle: parseInt(e.target.value, 10) })} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm">
                      <option value={118}>118° Standard HSS</option>
                      <option value={135}>135° Split Point</option>
                      <option value={140}>140° Carbide</option>
                      <option value={90}>90° Spot Drill</option>
                    </select>
                  </label>
                  <div className="col-span-2 rounded-lg bg-slate-950 px-3 py-2 font-mono text-[11px] text-amber-300">
                    Extra Z Tip Depth ({form.pointAngle ?? 118}°): +{drillTipDepth.toFixed(4)} {units}
                  </div>
                </>
              )}

              {form.category === 'tap' && (
                <>
                  {numBox(isIn ? 'Threads / Inch (TPI)' : 'Thread Pitch (mm)', form.tpiOrPitch ?? (isIn ? 16 : 1.5), (v) =>
                    setForm((prev) => ({ ...prev, tpiOrPitch: v, defaultFeedPlunge: calcTapFeed(prev.defaultRpm, v) })), isIn ? 1 : 0.1)}
                  <label className="col-span-2 flex flex-col gap-1">
                    <span className="font-semibold uppercase text-slate-400">Tap Style</span>
                    <select value={form.tapType ?? 'cut'} onChange={(e) => setForm({ ...form, tapType: e.target.value as 'cut' | 'form' })} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm">
                      <option value="cut">Cut Tap (Spiral Flute / Gun)</option>
                      <option value="form">Form / Roll Tap (Chipless)</option>
                    </select>
                  </label>
                  <div className="col-span-2 rounded-lg bg-slate-950 px-3 py-2 font-mono text-[11px] text-emerald-300">
                    Approx. Tap Drill (~75%): Ø{tapDrillRec.toFixed(4)} {units}
                  </div>
                </>
              )}

              {form.category === 'threadmill' && (
                <>
                  {numBox('Flutes', form.flutes, (v) => setForm({ ...form, flutes: Math.max(1, Math.round(v)) }), 1)}
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold uppercase text-slate-400">Form</span>
                    <select value={form.threadMillForm ?? 'single'} onChange={(e) => setForm({ ...form, threadMillForm: e.target.value as 'single' | 'multiform' })} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm">
                      <option value="single">Single-Point</option>
                      <option value="multiform">Multi-Form</option>
                    </select>
                  </label>
                  {numBox('Default Pitch', form.tpiOrPitch ?? (isIn ? 0.0625 : 1.5), (v) => setForm({ ...form, tpiOrPitch: v }), 0.005)}
                </>
              )}

              {form.category === 'chamfer' && (
                <>
                  {numBox('Flutes', form.flutes, (v) => setForm({ ...form, flutes: Math.max(1, Math.round(v)) }), 1)}
                  {numBox('Tip Flat Ø', form.tipDiameter ?? 0, (v) => setForm({ ...form, tipDiameter: Math.max(0, v) }), 0.005)}
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold uppercase text-slate-400">Included Angle</span>
                    <select value={form.includedAngle ?? 90} onChange={(e) => setForm({ ...form, includedAngle: parseInt(e.target.value, 10) })} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm">
                      <option value={90}>90° (45° Chamfer)</option>
                      <option value={82}>82° Countersink</option>
                      <option value={60}>60°</option>
                      <option value={120}>120°</option>
                    </select>
                  </label>
                </>
              )}

              {numBox('Spindle RPM', form.defaultRpm, (rpm) => setForm((prev) => ({
                ...prev, defaultRpm: rpm,
                defaultFeedPlunge: prev.category === 'tap' ? calcTapFeed(rpm, prev.tpiOrPitch ?? (isIn ? 16 : 1.5)) : prev.defaultFeedPlunge,
              })), 100)}
              {form.category !== 'drill' && form.category !== 'tap' && numBox(form.category === 'threadmill' ? 'Edge Feed' : 'Feed XY', form.defaultFeedXY, (v) => setForm({ ...form, defaultFeedXY: v }), 1)}
              <div className={form.category === 'drill' || form.category === 'tap' ? '' : 'col-span-2'}>
                {numBox(form.category === 'tap' ? 'Synced Tap Feed (Auto)' : form.category === 'drill' ? 'Drill Feed' : 'Plunge / Ramp Feed', form.defaultFeedPlunge, (v) => setForm({ ...form, defaultFeedPlunge: v }), 0.5)}
              </div>
            </>
          )}

          {/* LATHE FIELDS */}
          {form.category === 'lathe-od' && (
            <>
              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">Insert Shape</span>
                <select value={form.insertShape ?? 'CNMG 80°'} onChange={(e) => setForm({ ...form, insertShape: e.target.value })} className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm">
                  <option value="CNMG 80°">CNMG (80° Rough/Med)</option>
                  <option value="DNMG 55°">DNMG (55° Profile)</option>
                  <option value="VNMG 35°">VNMG (35° Finish)</option>
                  <option value="WNMG 80°">WNMG (Trigon Rough)</option>
                  <option value="CCMT 80°">CCMT (Positive 80°)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">Holder Hand</span>
                <select value={form.hand ?? 'RH'} onChange={(e) => setForm({ ...form, hand: e.target.value as 'RH' | 'LH' | 'neutral' })} className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm">
                  <option value="RH">Right-Hand (Toward Chuck)</option>
                  <option value="LH">Left-Hand (Back Turn)</option>
                  <option value="neutral">Neutral</option>
                </select>
              </label>
              {numBox(`Nose Radius (${units})`, form.cornerRadius ?? form.diameter, (v) => setForm({ ...form, cornerRadius: v, diameter: v }), 0.002)}
              {numBox(`G96 CSS (${isIn ? 'SFM' : 'm/min'})`, form.defaultRpm, (v) => setForm({ ...form, defaultRpm: v }), 50)}
              {numBox('G50 Max RPM Clamp', form.maxRpmClamp ?? 2500, (v) => setForm({ ...form, maxRpmClamp: v }), 100)}
              {numBox(`Rough Feed (${isIn ? 'IPR' : 'mm/r'})`, form.defaultFeedXY, (v) => setForm({ ...form, defaultFeedXY: v }), 0.001)}
              <div className="col-span-2">{numBox(`Finish Feed (${isIn ? 'IPR' : 'mm/r'})`, form.defaultFeedPlunge, (v) => setForm({ ...form, defaultFeedPlunge: v }), 0.001)}</div>
            </>
          )}

          {form.category === 'lathe-id' && (
            <>
              {numBox(`Min Bore Ø (${units})`, form.minBoreDia ?? 0.625, (v) => setForm({ ...form, minBoreDia: v }), 0.01)}
              {numBox(`Bar Shank Ø (${units})`, form.diameter, (v) => setForm({ ...form, diameter: v }), 0.0625)}
              {numBox(`Max Bar Reach (${units})`, form.maxReach ?? 2.5, (v) => setForm({ ...form, maxReach: v }), 0.1)}
              {numBox(`Nose Radius (${units})`, form.cornerRadius ?? 0.0156, (v) => setForm({ ...form, cornerRadius: v }), 0.002)}
              {numBox(`G96 CSS (${isIn ? 'SFM' : 'm/min'})`, form.defaultRpm, (v) => setForm({ ...form, defaultRpm: v }), 50)}
              {numBox('G50 Max RPM Clamp', form.maxRpmClamp ?? 2200, (v) => setForm({ ...form, maxRpmClamp: v }), 100)}
              {numBox(`Rough Feed (${isIn ? 'IPR' : 'mm/r'})`, form.defaultFeedXY, (v) => setForm({ ...form, defaultFeedXY: v }), 0.001)}
              {numBox(`Finish Feed (${isIn ? 'IPR' : 'mm/r'})`, form.defaultFeedPlunge, (v) => setForm({ ...form, defaultFeedPlunge: v }), 0.001)}
            </>
          )}

          {form.category === 'lathe-groove' && (
            <>
              {numBox(`Insert / Blade Width (${units})`, form.diameter, (v) => setForm({ ...form, diameter: v }), 0.005)}
              {numBox(`Max Groove Depth (${units})`, form.maxReach ?? 1.25, (v) => setForm({ ...form, maxReach: v }), 0.05)}
              {numBox(`Corner Radius (${units})`, form.cornerRadius ?? 0, (v) => setForm({ ...form, cornerRadius: v }), 0.002)}
              {numBox(`Default Peck Q (${units})`, form.peckQ ?? 0.08, (v) => setForm({ ...form, peckQ: v }), 0.01)}
              {numBox(`G96 CSS (${isIn ? 'SFM' : 'm/min'})`, form.defaultRpm, (v) => setForm({ ...form, defaultRpm: v }), 25)}
              {numBox('G50 Max RPM Clamp', form.maxRpmClamp ?? 2000, (v) => setForm({ ...form, maxRpmClamp: v }), 100)}
              <div className="col-span-2">{numBox(`Groove / Part Feed (${isIn ? 'IPR' : 'mm/r'})`, form.defaultFeedXY, (v) => setForm({ ...form, defaultFeedXY: v, defaultFeedPlunge: v }), 0.0005)}</div>
            </>
          )}

          {form.category === 'lathe-thread' && (
            <>
              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">Thread Form Angle</span>
                <select value={form.threadAngle ?? 60} onChange={(e) => setForm({ ...form, threadAngle: parseInt(e.target.value, 10) })} className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm">
                  <option value={60}>60° UN / Metric / NPT</option>
                  <option value={55}>55° Whitworth / BSP</option>
                  <option value={29}>29° ACME</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">Orientation</span>
                <select value={form.threadSide ?? 'OD'} onChange={(e) => setForm({ ...form, threadSide: e.target.value as 'OD' | 'ID' })} className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm">
                  <option value="OD">External (OD Thread)</option>
                  <option value="ID">Internal (ID Thread)</option>
                </select>
              </label>
              {numBox(`Default Pitch (${isIn ? '1/TPI' : 'mm'})`, form.tpiOrPitch ?? form.diameter, (v) => setForm({ ...form, tpiOrPitch: v, diameter: v }), 0.005)}
              {numBox('Fixed RPM (G97)', form.defaultRpm, (v) => setForm({ ...form, defaultRpm: v }), 50)}
              <div className="col-span-2">{numBox(`First Pass DOC (${units})`, form.defaultFeedXY, (v) => setForm({ ...form, defaultFeedXY: v }), 0.001)}</div>
            </>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700">Cancel</button>
          <button type="submit" className="rounded-lg bg-cyan-600 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-500">Save Tool</button>
        </div>
      </form>
    </ModalDialog>
  );
};