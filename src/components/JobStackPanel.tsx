import React from 'react';
import type { ToolpathOperation } from '../core/ir';

export interface StackedOpItem {
  id: string;
  toolNumber: number;
  op: ToolpathOperation;
  sourceTab?: string;
  sourceParams?: Record<string, unknown>;
}

interface JobStackPanelProps {
  stack: StackedOpItem[];
  editingId?: string | null;
  viewMode: 'single' | 'stack';
  onViewModeChange: (mode: 'single' | 'stack') => void;
  onAddCurrent: () => void;
  onEdit?: (item: StackedOpItem) => void;
  onMove: (index: number, dir: -1 | 1) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  canAddCurrent: boolean;
}

export const JobStackPanel: React.FC<JobStackPanelProps> = ({
  stack,
  editingId = null,
  viewMode,
  onViewModeChange,
  onAddCurrent,
  onEdit,
  onMove,
  onRemove,
  onClear,
  canAddCurrent,
}) => {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-cyan-400">
          Multi-Op Job Stack ({stack.length})
        </h2>
        {stack.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="text-[11px] text-slate-400 hover:text-red-400"
          >
            Clear All
          </button>
        )}
      </div>

      <button
        type="button"
        disabled={!canAddCurrent}
        onClick={onAddCurrent}
        className="mb-2.5 min-h-[38px] w-full rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-40"
      >
        + Add Active Operation to Stack
      </button>

      <div className="mb-2.5 grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-[11px] font-bold">
        <button
          type="button"
          onClick={() => onViewModeChange('single')}
          className={`py-1.5 ${viewMode === 'single' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400'}`}
        >
          Single Op (Live)
        </button>
        <button
          type="button"
          disabled={stack.length === 0}
          onClick={() => onViewModeChange('stack')}
          className={`py-1.5 disabled:opacity-40 ${
            viewMode === 'stack' ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-400'
          }`}
        >
          Combined ({stack.length})
        </button>
      </div>

      <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5 text-xs">
        {stack.length === 0 ? (
          <p className="rounded bg-slate-950/60 p-2 text-[11px] text-slate-500">
            Configure any cycle or DXF/SVG op and click <strong>+ Add Active Operation</strong> to build a multi-tool program.
          </p>
        ) : (
          stack.map((item, idx) => {
            const isEditing = editingId === item.id;
            return (
              <div
                key={item.id}
                className={`flex items-center justify-between gap-1 rounded-lg border px-2 py-1.5 ${
                  isEditing
                    ? 'border-amber-500 bg-amber-950/40 ring-1 ring-amber-400'
                    : 'border-slate-800 bg-slate-950'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-slate-200">
                    {idx + 1}. {item.op.name}
                  </div>
                  <div className="font-mono text-[10px] text-cyan-400">
                    T{item.toolNumber} {isEditing ? '· EDITING' : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {onEdit && item.sourceTab && (
                    <button
                      type="button"
                      onClick={() => onEdit(item)}
                      title="Edit Operation Parameters In-Place"
                      className="rounded bg-amber-700/80 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-amber-600"
                    >
                      ✎
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMove(idx, -1)}
                    title="Move Up"
                    className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700 disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={idx === stack.length - 1}
                    onClick={() => onMove(idx, 1)}
                    title="Move Down"
                    className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700 disabled:opacity-30"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(item.id)}
                    title="Remove"
                    className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-red-900 hover:text-red-200"
                  >
                    ✕
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};