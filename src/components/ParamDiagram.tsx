import React from 'react';

interface ParamDiagramProps {
  opKey: string;
}

export const ParamDiagram: React.FC<ParamDiagramProps> = ({ opKey }) => {
  return (
    <div className="mb-3 rounded-lg border border-slate-800 bg-slate-950/90 p-2">
      <svg viewBox="0 0 360 90" className="h-20 w-full">
        <rect width="360" height="90" rx="6" fill="#0f172a" />

        {opKey === 'facing' && (
          <>
            <rect x="40" y="18" width="150" height="52" fill="#1e293b" stroke="#64748b" />
            <path d="M22 30 H208 V44 H22 V58 H208" fill="none" stroke="#22d3ee" strokeWidth="2" />
            <circle cx="40" cy="70" r="3.5" fill="#facc15" />
            <text x="42" y="84" fill="#facc15" fontSize="9" fontFamily="monospace">Start X,Y</text>
            <text x="95" y="13" fill="#94a3b8" fontSize="9" fontFamily="monospace">Length X</text>
            <text x="220" y="34" fill="#38bdf8" fontSize="9" fontFamily="monospace">Stepover %</text>
            <text x="220" y="52" fill="#4ade80" fontSize="9" fontFamily="monospace">Edge Overtravel</text>
          </>
        )}

        {opKey === 'boltCircle' && (
          <>
            <circle cx="74" cy="45" r="30" fill="none" stroke="#a855f7" strokeDasharray="3 3" />
            <circle cx="74" cy="45" r="2.5" fill="#facc15" />
            {[0, 60, 120, 180, 240, 300].map((deg) => {
              const r = (deg * Math.PI) / 180;
              return <circle key={deg} cx={74 + 30 * Math.cos(r)} cy={45 - 30 * Math.sin(r)} r="4" fill="#0f172a" stroke="#facc15" strokeWidth="1.5" />;
            })}
            <text x="124" y="24" fill="#a855f7" fontSize="9" fontFamily="monospace">Bolt Circle Dia (BCD)</text>
            <text x="124" y="42" fill="#facc15" fontSize="9" fontFamily="monospace">Center X,Y &amp; Start Angle°</text>
            <text x="124" y="60" fill="#22d3ee" fontSize="9" fontFamily="monospace">R-Plane → Z Bottom (Peck Q)</text>
          </>
        )}

        {opKey === 'holePattern' && (
          <>
            {[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => (
              <circle key={`${r}-${c}`} cx={32 + c * 26} cy={22 + r * 22} r="4.5" fill="#0f172a" stroke="#facc15" strokeWidth="1.5" />
            )))}
            <path d="M32 22 H110 V44 H32 V66 H110" fill="none" stroke="#ef4444" strokeDasharray="3 2" strokeWidth="1" />
            <text x="135" y="24" fill="#facc15" fontSize="9" fontFamily="monospace">Grid Cols × Rows / Angled Line</text>
            <text x="135" y="44" fill="#22d3ee" fontSize="9" fontFamily="monospace">X &amp; Y Spacing / Manual XY List</text>
            <text x="135" y="64" fill="#4ade80" fontSize="9" fontFamily="monospace">G81 / G82 / G83 / G73 / G84</text>
          </>
        )}

        {opKey === 'circPocket' && (
          <>
            <circle cx="72" cy="45" r="32" fill="#1e293b" stroke="#a855f7" strokeWidth="1.5" />
            <circle cx="72" cy="45" r="22" fill="none" stroke="#22d3ee" strokeDasharray="3 2" strokeWidth="1.5" />
            <circle cx="72" cy="45" r="10" fill="none" stroke="#4ade80" strokeWidth="2" />
            <text x="122" y="24" fill="#a855f7" fontSize="9" fontFamily="monospace">Pocket Dia (Finish Wall)</text>
            <text x="122" y="44" fill="#22d3ee" fontSize="9" fontFamily="monospace">Concentric Rough (Stepover %)</text>
            <text x="122" y="64" fill="#4ade80" fontSize="9" fontFamily="monospace">Center Helical Ramp Entry</text>
          </>
        )}

        {opKey === 'rectPocket' && (
          <>
            <rect x="28" y="14" width="104" height="62" rx="12" fill="#1e293b" stroke="#a855f7" strokeWidth="1.5" />
            <rect x="42" y="26" width="76" height="38" rx="8" fill="none" stroke="#22d3ee" strokeDasharray="3 2" strokeWidth="1.5" />
            <circle cx="80" cy="45" r="7" fill="none" stroke="#4ade80" strokeWidth="2" />
            <text x="148" y="24" fill="#a855f7" fontSize="9" fontFamily="monospace">Length X × Width Y + Corner R</text>
            <text x="148" y="44" fill="#22d3ee" fontSize="9" fontFamily="monospace">Inset Rough Loops + Finish Stock</text>
            <text x="148" y="64" fill="#4ade80" fontSize="9" fontFamily="monospace">Helical Ramp (Climb G03 / G02)</text>
          </>
        )}

        {opKey === 'circular-boss' && (
          <>
            <circle cx="72" cy="45" r="34" fill="#1e293b" stroke="#64748b" strokeDasharray="4 3" />
            <circle cx="72" cy="45" r="24" fill="none" stroke="#22d3ee" strokeWidth="1.5" strokeDasharray="3 2" />
            <circle cx="72" cy="45" r="14" fill="#0f172a" stroke="#a855f7" strokeWidth="2" />
            <text x="120" y="24" fill="#94a3b8" fontSize="9" fontFamily="monospace">Stock OD → Steps Outside-In</text>
            <text x="120" y="44" fill="#a855f7" fontSize="9" fontFamily="monospace">Raised Circular Boss Ø (Island)</text>
            <text x="120" y="64" fill="#4ade80" fontSize="9" fontFamily="monospace">Climb CW Finish Wall Pass</text>
          </>
        )}

        {opKey === 'rect-boss' && (
          <>
            <rect x="24" y="12" width="110" height="66" fill="#1e293b" stroke="#64748b" strokeDasharray="4 3" />
            <rect x="34" y="20" width="90" height="50" rx="8" fill="none" stroke="#22d3ee" strokeDasharray="3 2" strokeWidth="1.5" />
            <rect x="48" y="30" width="62" height="30" rx="5" fill="#0f172a" stroke="#a855f7" strokeWidth="2" />
            <text x="146" y="24" fill="#94a3b8" fontSize="9" fontFamily="monospace">Stock X×Y → Steps Outside-In</text>
            <text x="146" y="44" fill="#a855f7" fontSize="9" fontFamily="monospace">Raised Rect Boss + Corner R</text>
            <text x="146" y="64" fill="#4ade80" fontSize="9" fontFamily="monospace">Full-Depth Finish Wall Pass</text>
          </>
        )}

        {opKey === 'chamfer' && (
          <>
            <path d="M26 70 V26 H86 L104 44 V70 Z" fill="#1e293b" stroke="#64748b" />
            <line x1="86" y1="26" x2="104" y2="44" stroke="#facc15" strokeWidth="2.5" />
            <polygon points="82,12 118,12 100,48" fill="none" stroke="#22d3ee" strokeWidth="1.8" />
            <text x="132" y="24" fill="#facc15" fontSize="9" fontFamily="monospace">Chamfer Leg Width (45° Edge)</text>
            <text x="132" y="44" fill="#22d3ee" fontSize="9" fontFamily="monospace">Tool Angle + Tip Flat + Offset</text>
            <text x="132" y="64" fill="#4ade80" fontSize="9" fontFamily="monospace">Auto-Calculates Exact Cut Z</text>
          </>
        )}

        {opKey === 'slot' && (
          <>
            <rect x="24" y="24" width="116" height="42" rx="21" fill="#1e293b" stroke="#a855f7" strokeWidth="1.5" />
            <rect x="34" y="32" width="96" height="26" rx="13" fill="none" stroke="#22d3ee" strokeWidth="1.8" />
            <line x1="45" y1="45" x2="119" y2="45" stroke="#4ade80" strokeDasharray="3 2" strokeWidth="1.5" />
            <text x="155" y="26" fill="#a855f7" fontSize="9" fontFamily="monospace">Overall Slot Length &amp; Width</text>
            <text x="155" y="46" fill="#22d3ee" fontSize="9" fontFamily="monospace">Obround Walls + 180° End Arcs</text>
            <text x="155" y="66" fill="#4ade80" fontSize="9" fontFamily="monospace">Centerline Z-Ramp + Angle°</text>
          </>
        )}

        {opKey === 'hex' && (
          <>
            <circle cx="74" cy="45" r="33" fill="#1e293b" stroke="#64748b" strokeDasharray="4 3" />
            <polygon points="94,45 84,62 64,62 54,45 64,28 84,28" fill="none" stroke="#a855f7" strokeWidth="1.8" />
            <polygon points="102,45 88,69 60,69 46,45 60,21 88,21" fill="none" stroke="#22d3ee" strokeWidth="1.5" />
            <text x="124" y="24" fill="#94a3b8" fontSize="9" fontFamily="monospace">Round Stock OD (Dashed)</text>
            <text x="124" y="44" fill="#a855f7" fontSize="9" fontFamily="monospace">Across-Flats (2=Flats, 4=Sq, 6=Hex)</text>
            <text x="124" y="64" fill="#22d3ee" fontSize="9" fontFamily="monospace">Radial Step-In Passes + Finish</text>
          </>
        )}

        {opKey === 'threadMill' && (
          <>
            <circle cx="72" cy="45" r="30" fill="#1e293b" stroke="#a855f7" strokeWidth="1.5" />
            <circle cx="72" cy="45" r="22" fill="none" stroke="#4ade80" strokeWidth="2" />
            <path d="M72 45 A11 11 0 0 1 94 45" fill="none" stroke="#22d3ee" strokeWidth="1.8" />
            <text x="120" y="26" fill="#a855f7" fontSize="9" fontFamily="monospace">Major Thread Ø (ID / OD)</text>
            <text x="120" y="45" fill="#4ade80" fontSize="9" fontFamily="monospace">Helical Pitch (1/TPI per Turn)</text>
            <text x="120" y="64" fill="#22d3ee" fontSize="9" fontFamily="monospace">180° Arc Lead-In + Spring Pass</text>
          </>
        )}

        {opKey === 'engrave' && (
          <>
            <circle cx="72" cy="56" r="34" fill="none" stroke="#a855f7" strokeDasharray="3 3" />
            <text x="51" y="34" fill="#22d3ee" fontSize="11" fontWeight="bold" fontFamily="monospace">TOP</text>
            <text x="45" y="78" fill="#4ade80" fontSize="10" fontWeight="bold" fontFamily="monospace">BOTTOM</text>
            <text x="126" y="26" fill="#a855f7" fontSize="9" fontFamily="monospace">Linear or Arc (90° Top / 270° Bot)</text>
            <text x="126" y="46" fill="#22d3ee" fontSize="9" fontFamily="monospace">Char Height, Width % &amp; Spacing</text>
            <text x="126" y="66" fill="#facc15" fontSize="9" fontFamily="monospace">Fast Stroke R-Plane Retract</text>
          </>
        )}

        {opKey === 'cad25d' && (
          <>
            <rect x="35" y="18" width="90" height="52" fill="#1e293b" stroke="#a855f7" strokeDasharray="3 2" />
            <rect x="27" y="10" width="106" height="68" rx="6" fill="none" stroke="#22d3ee" strokeWidth="2" />
            <circle cx="35" cy="70" r="3.5" fill="#facc15" />
            <text x="148" y="25" fill="#a855f7" fontSize="9" fontFamily="monospace">Purple: Imported DXF/SVG Part</text>
            <text x="148" y="45" fill="#22d3ee" fontSize="9" fontFamily="monospace">Cyan: Tool Centerline / G41-42</text>
            <text x="148" y="65" fill="#facc15" fontSize="9" fontFamily="monospace">Dot: WCS Origin (X0, Y0)</text>
          </>
        )}

        {/* 6 DEDICATED LATHE DIAGRAMS */}
        {opKey === 'lathe-od-rough' && (
          <>
            <line x1="15" y1="70" x2="185" y2="70" stroke="#64748b" strokeDasharray="8 3 2 3" />
            <rect x="30" y="18" width="120" height="52" fill="#1e293b" stroke="#64748b" />
            <path d="M162 20 H150 L140 32 H70 V18" fill="none" stroke="#4ade80" strokeWidth="2" />
            <line x1="72" y1="24" x2="155" y2="24" stroke="#22d3ee" strokeWidth="1.5" />
            <text x="195" y="24" fill="#64748b" fontSize="9" fontFamily="monospace">Stock OD → Finish OD</text>
            <text x="195" y="42" fill="#22d3ee" fontSize="9" fontFamily="monospace">G71 Roughing (Radial DOC)</text>
            <text x="195" y="60" fill="#4ade80" fontSize="9" fontFamily="monospace">G70 Finish + 45° Chamfer</text>
          </>
        )}

        {opKey === 'lathe-profile-cad' && (
          <>
            <line x1="15" y1="70" x2="185" y2="70" stroke="#64748b" strokeDasharray="8 3 2 3" />
            <path d="M32 20 H68 L84 36 H120 V50 H148 L154 56" fill="none" stroke="#c084fc" strokeWidth="2" strokeDasharray="4 2" />
            <path d="M74 26 H158 M124 40 H158" fill="none" stroke="#22d3ee" strokeWidth="1.5" />
            <text x="195" y="24" fill="#c084fc" fontSize="9" fontFamily="monospace">Imported DXF/SVG Contour</text>
            <text x="195" y="42" fill="#22d3ee" fontSize="9" fontFamily="monospace">Shoulder-Aware Roughing</text>
            <text x="195" y="60" fill="#facc15" fontSize="9" fontFamily="monospace">Front Face Auto-Aligned Z0</text>
          </>
        )}

        {opKey === 'lathe-face' && (
          <>
            <line x1="15" y1="70" x2="185" y2="70" stroke="#64748b" strokeDasharray="8 3 2 3" />
            <rect x="30" y="20" width="120" height="50" fill="#1e293b" stroke="#64748b" />
            <path d="M160 16 V74 M152 16 V74" fill="none" stroke="#22d3ee" strokeWidth="2" />
            <text x="195" y="26" fill="#22d3ee" fontSize="9" fontFamily="monospace">Vertical Face Passes (-X)</text>
            <text x="195" y="45" fill="#4ade80" fontSize="9" fontFamily="monospace">Cuts Past X0 (No Center Pip)</text>
            <text x="195" y="64" fill="#facc15" fontSize="9" fontFamily="monospace">Z Start → Z Final by DOC</text>
          </>
        )}

        {opKey === 'lathe-groove-part' && (
          <>
            <line x1="15" y1="70" x2="185" y2="70" stroke="#64748b" strokeDasharray="8 3 2 3" />
            <rect x="30" y="22" width="120" height="48" fill="#1e293b" stroke="#64748b" />
            <rect x="92" y="22" width="18" height="32" fill="#0f172a" stroke="#22d3ee" strokeWidth="1.8" />
            <line x1="101" y1="10" x2="101" y2="54" stroke="#facc15" strokeWidth="2" strokeDasharray="3 2" />
            <text x="195" y="24" fill="#22d3ee" fontSize="9" fontFamily="monospace">G75 Groove Z &amp; Width</text>
            <text x="195" y="44" fill="#facc15" fontSize="9" fontFamily="monospace">Peck Q Plunge to Root Ø</text>
            <text x="195" y="64" fill="#4ade80" fontSize="9" fontFamily="monospace">Set Root Ø = 0 to Part-Off</text>
          </>
        )}

        {opKey === 'lathe-thread' && (
          <>
            <line x1="15" y1="70" x2="185" y2="70" stroke="#64748b" strokeDasharray="8 3 2 3" />
            <rect x="30" y="24" width="120" height="46" fill="#1e293b" stroke="#64748b" />
            <path d="M85 24 L91 31 L97 24 L103 31 L109 24 L115 31 L121 24 L127 31 L133 24 L139 31 L145 24" fill="none" stroke="#facc15" strokeWidth="2" />
            <text x="195" y="24" fill="#facc15" fontSize="9" fontFamily="monospace">G76 60° Single-Point Thread</text>
            <text x="195" y="44" fill="#22d3ee" fontSize="9" fontFamily="monospace">Pitch (1/TPI) &amp; First Pass DOC</text>
            <text x="195" y="64" fill="#4ade80" fontSize="9" fontFamily="monospace">Fixed G97 RPM + Spring Passes</text>
          </>
        )}

        {opKey === 'lathe-drill' && (
          <>
            <line x1="15" y1="48" x2="185" y2="48" stroke="#64748b" strokeDasharray="8 3 2 3" />
            <rect x="30" y="20" width="120" height="56" fill="#1e293b" stroke="#64748b" />
            <path d="M168 48 H80" fill="none" stroke="#22d3ee" strokeWidth="3" />
            <polygon points="80,48 92,41 92,55" fill="#facc15" />
            <text x="195" y="26" fill="#22d3ee" fontSize="9" fontFamily="monospace">G83 Centerline Drill (X0.)</text>
            <text x="195" y="46" fill="#facc15" fontSize="9" fontFamily="monospace">Drill Depth -Z &amp; Peck Q</text>
            <text x="195" y="66" fill="#4ade80" fontSize="9" fontFamily="monospace">Retracts Clear of Face Z0</text>
          </>
        )}
      </svg>
    </div>
  );
};