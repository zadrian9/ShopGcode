import React, { useId, useMemo, useState } from 'react';
import type { BoundingBox, MachineProfile, UnitSystem } from '../core/ir';
import type { ShopSetupMeta } from '../storage/db';
import { ModalDialog } from './ModalDialog';

interface SetupSheetModalProps {
  programNumber: number;
  programName: string;
  machine: MachineProfile;
  units: UnitSystem;
  workOffset: string;
  modeLabel: string;
  gcode: string;
  bounds: BoundingBox;
  estimatedSeconds: number;
  setupMeta: ShopSetupMeta;
  onSaveMeta: (meta: ShopSetupMeta) => void;
  onClose: () => void;
}

interface ExtractedToolRow {
  tool: string;
  desc: string;
  minZ: number | null;
}

const SAFE_LOGO_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

function isSafeLogoDataUrl(url: string): boolean {
  return SAFE_LOGO_DATA_URL_RE.test(url.trim());
}

function createEl<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  opts?: { className?: string; text?: string }
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (opts?.className) node.className = opts.className;
  if (opts?.text !== undefined) node.textContent = opts.text;
  return node;
}

function appendLabeledLine(doc: Document, parent: HTMLElement, label: string, value: string): void {
  const strong = createEl(doc, 'strong', { text: label });
  parent.append(strong, doc.createTextNode(` ${value}`));
}

const PRINT_STYLES = `
  body { font-family: Arial, sans-serif; color: #111; margin: 28px; font-size: 12px; }
  .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 16px; }
  .logo { max-height: 58px; max-width: 180px; object-fit: contain; }
  h1 { margin: 0; font-size: 20px; }
  .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 20px; margin-bottom: 16px; }
  .meta-box { border: 1px solid #cbd5e1; padding: 8px 10px; border-radius: 4px; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; margin-bottom: 16px; }
  th, td { border: 1px solid #94a3b8; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; text-transform: uppercase; font-size: 11px; }
  .signoff { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-top: 22px; border: 1.5px solid #111; padding: 14px; }
  .line { border-bottom: 1px solid #111; height: 22px; margin-top: 4px; }
  .warn { margin-top: 16px; border: 1px solid #b45309; background: #fffbeb; padding: 8px 10px; font-size: 11px; }
`;

function extractToolTable(gcode: string): ExtractedToolRow[] {
  const lines = gcode.split(/\r?\n/);
  const map = new Map<string, ExtractedToolRow>();
  let currentTool: string | null = null;

  for (const raw of lines) {
    const line = raw.trim();
    const commentMatch = line.match(/\((T\d+):\s*([^)]+)\)/i);
    if (commentMatch) {
      const tKey = commentMatch[1].toUpperCase();
      if (!map.has(tKey)) map.set(tKey, { tool: tKey, desc: commentMatch[2].trim(), minZ: null });
    }
    const tcMatch = line.match(/\b(T\d+)\b/i);
    if (tcMatch && (/\bM0?6\b/i.test(line) || tcMatch[1].length >= 5)) {
      currentTool = tcMatch[1].toUpperCase();
      if (!map.has(currentTool)) map.set(currentTool, { tool: currentTool, desc: 'Active Tool', minZ: null });
    }
    if (currentTool) {
      const zMatch = line.replace(/\([^)]*\)/g, '').match(/\bZ([-+]?\d*\.?\d+)/i);
      if (zMatch && !/\b(G53|G28|G43)\b/i.test(line)) {
        const zVal = parseFloat(zMatch[1]);
        const row = map.get(currentTool)!;
        if (row.minZ === null || zVal < row.minZ) row.minZ = zVal;
      }
    }
  }
  return Array.from(map.values());
}

export const SetupSheetModal: React.FC<SetupSheetModalProps> = ({
  programNumber,
  programName,
  machine,
  units,
  workOffset,
  modeLabel,
  gcode,
  bounds,
  estimatedSeconds,
  setupMeta,
  onSaveMeta,
  onClose,
}) => {
  const titleId = useId();
  const [companyName, setCompanyName] = useState(setupMeta.companyName);
  const [programmerName, setProgrammerName] = useState(setupMeta.programmerName);
  const [logoDataUrl, setLogoDataUrl] = useState(() =>
    isSafeLogoDataUrl(setupMeta.logoDataUrl) ? setupMeta.logoDataUrl : ''
  );
  const [exportDate, setExportDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [popupError, setPopupError] = useState<string | null>(null);

  const toolRows = useMemo(() => extractToolTable(gcode), [gcode]);

  const handleLogoUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && isSafeLogoDataUrl(reader.result)) {
        setPopupError(null);
        setLogoDataUrl(reader.result);
        onSaveMeta({ id: 'setup-meta', companyName, programmerName, logoDataUrl: reader.result });
      } else {
        setPopupError('Logo must be a valid PNG, JPEG, WebP, or GIF image.');
      }
    };
    reader.readAsDataURL(file);
  };

  const persistHeader = (nextCompany: string, nextProg: string, nextLogo = logoDataUrl) => {
    onSaveMeta({
      id: 'setup-meta',
      companyName: nextCompany,
      programmerName: nextProg,
      logoDataUrl: isSafeLogoDataUrl(nextLogo) ? nextLogo : '',
    });
  };

  const handlePrint = () => {
    setPopupError(null);
    persistHeader(companyName, programmerName, logoDataUrl);
    const win = window.open('', '_blank', 'width=850,height=950');
    if (!win) {
      setPopupError('Popup blocked by browser. Allow popups for this site to print or save the PDF setup sheet.');
      return;
    }

    const doc = win.document;
    doc.title = `Setup Sheet - O${programNumber}`;

    const styleEl = createEl(doc, 'style', { text: PRINT_STYLES });
    doc.head.replaceChildren(styleEl);

    // Header
    const header = createEl(doc, 'div', { className: 'header' });
    const headerLeft = createEl(doc, 'div');
    if (isSafeLogoDataUrl(logoDataUrl)) {
      const img = createEl(doc, 'img', { className: 'logo' });
      img.src = logoDataUrl;
      img.alt = 'Logo';
      headerLeft.appendChild(img);
    }
    headerLeft.appendChild(createEl(doc, 'h1', { text: companyName || 'CNC MACHINING SETUP SHEET' }));

    const headerRight = createEl(doc, 'div');
    headerRight.style.textAlign = 'right';
    const progNumEl = createEl(doc, 'div', {
      text: `O${String(programNumber).padStart(machine.programNumberDigits ?? 4, '0')}`,
    });
    progNumEl.style.fontSize = '18px';
    progNumEl.style.fontWeight = 'bold';
    headerRight.append(progNumEl, createEl(doc, 'div', { text: programName }));
    header.append(headerLeft, headerRight);

    // Meta Grid
    const metaGrid = createEl(doc, 'div', { className: 'meta-grid' });
    const metaLeft = createEl(doc, 'div', { className: 'meta-box' });
    appendLabeledLine(doc, metaLeft, 'Machine / Control:', machine.name);
    metaLeft.appendChild(createEl(doc, 'br'));
    appendLabeledLine(doc, metaLeft, 'Mode / Units:', `${modeLabel} (${units.toUpperCase()})`);
    metaLeft.appendChild(createEl(doc, 'br'));
    appendLabeledLine(doc, metaLeft, 'Work Offset (WCS):', workOffset);

    const metaRight = createEl(doc, 'div', { className: 'meta-box' });
    appendLabeledLine(doc, metaRight, 'Programmer Name:', programmerName || '______________________');
    metaRight.appendChild(createEl(doc, 'br'));
    appendLabeledLine(doc, metaRight, 'Program Export Date:', exportDate);
    metaRight.appendChild(createEl(doc, 'br'));
    appendLabeledLine(doc, metaRight, 'Est. Cycle Time:', `~${estimatedSeconds}s`);
    metaGrid.append(metaLeft, metaRight);

    // Axis Bounds Table
    const boundsTable = createEl(doc, 'table');
    const boundsHead = createEl(doc, 'thead');
    const boundsHeadRow = createEl(doc, 'tr');
    for (const h of ['Axis', 'Min Travel', 'Max Travel', 'Total Span']) {
      boundsHeadRow.appendChild(createEl(doc, 'th', { text: h }));
    }
    boundsHead.appendChild(boundsHeadRow);

    const boundsBody = createEl(doc, 'tbody');
    const axes: Array<[string, number, number]> = [
      ['X', bounds.minX, bounds.maxX],
      ['Y', bounds.minY, bounds.maxY],
      ['Z', bounds.minZ, bounds.maxZ],
    ];
    for (const [axis, minV, maxV] of axes) {
      const tr = createEl(doc, 'tr');
      const axisTd = createEl(doc, 'td');
      axisTd.appendChild(createEl(doc, 'strong', { text: axis }));
      tr.append(
        axisTd,
        createEl(doc, 'td', { text: minV.toFixed(4) }),
        createEl(doc, 'td', { text: maxV.toFixed(4) }),
        createEl(doc, 'td', { text: `${(maxV - minV).toFixed(4)} ${units}` })
      );
      boundsBody.appendChild(tr);
    }
    boundsTable.append(boundsHead, boundsBody);

    // Tool Table
    const toolHeading = createEl(doc, 'h3', { text: 'Tool List & Minimum Z Depth (Stick-Out Check)' });
    const toolTable = createEl(doc, 'table');
    const toolHead = createEl(doc, 'thead');
    const toolHeadRow = createEl(doc, 'tr');
    for (const h of ['Tool #', 'Description', 'Deepest Z Cut', 'Operator Offset / Stick-Out Notes']) {
      toolHeadRow.appendChild(createEl(doc, 'th', { text: h }));
    }
    toolHead.appendChild(toolHeadRow);

    const toolBody = createEl(doc, 'tbody');
    if (toolRows.length > 0) {
      for (const r of toolRows) {
        const tr = createEl(doc, 'tr');
        const toolTd = createEl(doc, 'td');
        toolTd.appendChild(createEl(doc, 'strong', { text: r.tool }));
        tr.append(
          toolTd,
          createEl(doc, 'td', { text: r.desc }),
          createEl(doc, 'td', { text: `${r.minZ !== null ? r.minZ.toFixed(4) : '—'} ${units}` }),
          createEl(doc, 'td')
        );
        toolBody.appendChild(tr);
      }
    } else {
      const tr = createEl(doc, 'tr');
      const td = createEl(doc, 'td', { text: 'See G-code comments for tool list.' });
      td.colSpan = 4;
      tr.appendChild(td);
      toolBody.appendChild(tr);
    }
    toolTable.append(toolHead, toolBody);

    const bodyNodes: HTMLElement[] = [header, metaGrid, boundsTable, toolHeading, toolTable];

    if (notes.trim()) {
      const notesBox = createEl(doc, 'div', { className: 'meta-box' });
      notesBox.appendChild(createEl(doc, 'strong', { text: 'Setup Notes:' }));
      const lines = notes.split(/\r?\n/);
      for (const line of lines) {
        notesBox.appendChild(createEl(doc, 'br'));
        notesBox.appendChild(doc.createTextNode(line));
      }
      bodyNodes.push(notesBox);
    }

    // Signoff
    const signoff = createEl(doc, 'div', { className: 'signoff' });
    const verifiedOn = createEl(doc, 'div');
    verifiedOn.append(
      createEl(doc, 'strong', { text: 'Verified On (Date / Shift):' }),
      createEl(doc, 'div', { className: 'line' })
    );
    const verifiedBy = createEl(doc, 'div');
    verifiedBy.append(
      createEl(doc, 'strong', { text: 'Verified By (Operator Initials / Sign):' }),
      createEl(doc, 'div', { className: 'line' })
    );
    signoff.append(verifiedOn, verifiedBy);
    bodyNodes.push(signoff);

    // Safety Notice
    const warn = createEl(doc, 'div', { className: 'warn' });
    warn.append(
      createEl(doc, 'strong', { text: 'SAFETY NOTICE:' }),
      doc.createTextNode(
        ' Dry-run and prove-out all G-code before cutting. Operator assumes full responsibility and liability for verifying tool clearances, offsets, speeds, feeds, and preventing machine crashes.'
      )
    );
    bodyNodes.push(warn);

    doc.body.replaceChildren(...bodyNodes);
    win.focus();
    setTimeout(() => win.print(), 250);
  };

  const safeLogoPreview = isSafeLogoDataUrl(logoDataUrl) ? logoDataUrl : '';

  return (
    <ModalDialog titleId={titleId} dismissible onClose={onClose} maxWidthClass="max-w-lg">
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h1 id={titleId} className="text-sm font-bold uppercase tracking-wider text-cyan-400">
            Printable Shop Setup Sheet
          </h1>
          <button type="button" onClick={onClose} aria-label="Close setup sheet dialog" className="text-slate-400 hover:text-white">✕</button>
        </div>

        <div className="space-y-3 text-xs">
          {/* LOGO UPLOAD */}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
            <div className="flex items-center gap-3">
              {safeLogoPreview ? (
                <img src={safeLogoPreview} alt="Company Logo" className="h-10 max-w-[110px] rounded bg-white p-1 object-contain" />
              ) : (
                <div className="flex h-10 w-24 items-center justify-center rounded border border-dashed border-slate-700 text-[10px] text-slate-500">
                  No Logo
                </div>
              )}
              <div className="flex gap-1.5">
                <label className="cursor-pointer rounded bg-cyan-600 px-2.5 py-1.5 font-bold text-white hover:bg-cyan-500">
                  Upload Logo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleLogoUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                {safeLogoPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogoDataUrl('');
                      persistHeader(companyName, programmerName, '');
                    }}
                    className="rounded bg-slate-800 px-2 py-1.5 text-slate-300 hover:bg-red-900"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="font-semibold uppercase text-slate-400">Company Name</span>
              <input
                value={companyName}
                onChange={(e) => {
                  setCompanyName(e.target.value);
                  persistHeader(e.target.value, programmerName);
                }}
                placeholder="Precision Machine Co."
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold uppercase text-slate-400">Programmer Name</span>
              <input
                value={programmerName}
                onChange={(e) => {
                  setProgrammerName(e.target.value);
                  persistHeader(companyName, e.target.value);
                }}
                placeholder="Your Name"
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm"
              />
            </label>
            <label className="col-span-2 flex flex-col gap-1">
              <span className="font-semibold uppercase text-slate-400">Program Export Date</span>
              <input
                type="date"
                value={exportDate}
                onChange={(e) => setExportDate(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-sm"
              />
            </label>
            <label className="col-span-2 flex flex-col gap-1">
              <span className="font-semibold uppercase text-slate-400">Workholding / Setup Notes (Optional)</span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., 6 inch Kurt vise, 1.500 parallels, X0Y0 back-left jaw..."
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm"
              />
            </label>
          </div>

          {/* PREVIEW OF SIGN-OFF FIELDS */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-[11px] text-slate-400">
            Printout automatically includes blank pen sign-off boxes for{' '}
            <strong className="text-slate-200">Verified On</strong> and{' '}
            <strong className="text-slate-200">Verified By</strong>, travel extents, and{' '}
            <strong className="text-cyan-300">{toolRows.length} detected tool(s)</strong> with deepest Z cut.
          </div>

          {popupError && (
            <div role="alert" className="rounded-lg border border-red-700 bg-red-950/60 p-2.5 text-xs text-red-200">
              {popupError}
            </div>
          )}
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold">
            Close
          </button>
          <button type="button" onClick={handlePrint} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500">
            🖨 Print / Save PDF Setup Sheet
          </button>
        </div>
      </div>
    </ModalDialog>
  );
};
