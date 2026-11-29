import React, { useEffect, useRef } from 'react';

interface SyncedGcodeViewerProps {
  title: string;
  gcode: string;
  activeLineIndex: number | null;
  onLineClick: (lineIndex: number) => void;
  fileExtension: string;
  copied: boolean;
  onSetupSheet: () => void;
  onDnc: () => void;
  onCopy: () => void;
  onSaveUsb: () => void;
  onDownload: () => void;
}

export const SyncedGcodeViewer: React.FC<SyncedGcodeViewerProps> = ({
  title,
  gcode,
  activeLineIndex,
  onLineClick,
  fileExtension,
  copied,
  onSetupSheet,
  onDnc,
  onCopy,
  onSaveUsb,
  onDownload,
}) => {
  const lines = gcode.split('\n');
  const activeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeLineIndex !== null && activeRef.current) {
      activeRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [activeLineIndex]);

  return (
    <div className="shop-card flex h-full min-h-[340px] flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-800 px-3 py-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
          {title}{' '}
          <span className="font-mono text-[10px] opacity-75">({lines.length} lines)</span>
        </span>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={onSetupSheet}
            className="min-h-[32px] rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-500"
          >
            Setup Sheet
          </button>
          <button
            type="button"
            onClick={onDnc}
            className="min-h-[32px] rounded bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-500"
          >
            DNC
          </button>
          <button
            type="button"
            onClick={onCopy}
            className="min-h-[32px] rounded bg-slate-800 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-700"
          >
            {copied ? 'Copied!' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={onSaveUsb}
            title="Save directly to a USB stick or folder (Chrome/Edge)"
            className="min-h-[32px] rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-600"
          >
            USB
          </button>
          <button
            type="button"
            onClick={onDownload}
            className="min-h-[32px] rounded bg-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500"
          >
            {fileExtension}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto bg-slate-950 p-2 font-mono text-xs leading-relaxed">
        {lines.map((line, idx) => {
          const isActive = activeLineIndex === idx;
          const isComment = line.trim().startsWith('(') || line.trim().startsWith(';');
          return (
            <div
              key={idx}
              ref={isActive ? activeRef : undefined}
              onClick={() => onLineClick(idx)}
              className={`flex cursor-pointer gap-2 rounded px-1.5 py-0.5 transition ${
                isActive
                  ? 'bg-cyan-600/35 font-bold text-white ring-1 ring-cyan-400'
                  : 'hover:bg-slate-800/70'
              }`}
            >
              <span className="w-8 shrink-0 select-none text-right text-[10px] text-slate-500">
                {idx + 1}
              </span>
              <span className={isComment ? 'text-slate-400' : 'text-emerald-300'}>
                {line || ' '}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};