import React, { useId, useState } from 'react';
import type { MachineProfile, UnitSystem } from '../core/ir';
import type { StorageMode } from '../storage/localFolderSync';
import { ModalDialog } from './ModalDialog';

interface SettingsModalProps {
  machines: MachineProfile[];
  selectedMachineId: string;
  onSelectMachine: (id: string) => void;
  onOpenMachineManager: () => void;
  units: UnitSystem;
  onChangeUnits: (nextUnits: UnitSystem, convertNumbers: boolean) => void;
  theme: 'dark' | 'light';
  onChangeTheme: (t: 'dark' | 'light') => void;
  storageMode: StorageMode;
  folderName: string | null;
  folderNeedsReconnect: boolean;
  onOpenStorageSwitcher: () => void;
  onSyncFolderNow: () => void;
  canInstallPwa: boolean;
  isStandalonePwa: boolean;
  onInstallPwa: () => void;
  onExportFullBackup: () => void;
  onImportFullBackup: (file: File) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  machines,
  selectedMachineId,
  onSelectMachine,
  onOpenMachineManager,
  units,
  onChangeUnits,
  theme,
  onChangeTheme,
  storageMode,
  folderName,
  folderNeedsReconnect,
  onOpenStorageSwitcher,
  onSyncFolderNow,
  canInstallPwa,
  isStandalonePwa,
  onInstallPwa,
  onExportFullBackup,
  onImportFullBackup,
  onClose,
}) => {
  const titleId = useId();
  const [autoConvertUnits, setAutoConvertUnits] = useState(true);

  return (
    <ModalDialog titleId={titleId} dismissible onClose={onClose} maxWidthClass="max-w-md">
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h1 id={titleId} className="text-sm font-bold uppercase tracking-wider text-cyan-400">
            ⚙ Shop Settings &amp; System Options
          </h1>
          <button type="button" onClick={onClose} aria-label="Close settings dialog" className="text-slate-400 hover:text-white">✕</button>
        </div>

        <div className="space-y-3.5 text-xs">
          {/* 1. MACHINE / CONTROLLER SELECTION */}
          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase text-slate-300">CNC Control / Machine</span>
              <button
                type="button"
                onClick={onOpenMachineManager}
                className="rounded bg-slate-800 px-2 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-slate-700"
              >
                Edit / Add Machines
              </button>
            </div>
            <select
              value={selectedMachineId}
              onChange={(e) => onSelectMachine(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm font-semibold"
            >
              {machines.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>

          {/* 2. INCH / MM UNITS */}
          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <span className="font-bold uppercase text-slate-300">Unit System (G20 / G21)</span>
            <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-xs font-bold">
              <button
                type="button"
                onClick={() => units !== 'inch' && onChangeUnits('inch', autoConvertUnits)}
                className={`py-2 ${units === 'inch' ? 'bg-cyan-600 text-white' : 'bg-slate-900 text-slate-400'}`}
              >
                INCH (G20)
              </button>
              <button
                type="button"
                onClick={() => units !== 'mm' && onChangeUnits('mm', autoConvertUnits)}
                className={`py-2 ${units === 'mm' ? 'bg-cyan-600 text-white' : 'bg-slate-900 text-slate-400'}`}
              >
                METRIC MM (G21)
              </button>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-slate-300">
              <input
                type="checkbox"
                checked={autoConvertUnits}
                onChange={(e) => setAutoConvertUnits(e.target.checked)}
              />
              Auto-convert active operation numbers (×25.4 / ÷25.4)
            </label>
          </div>

          {/* 3. STORAGE BACKEND (BROWSER CACHE vs LOCAL FOLDER / ONEDRIVE / GOOGLE DRIVE) */}
          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase text-slate-300">Data Storage Backend</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                  storageMode === 'folder'
                    ? 'bg-emerald-900/70 text-emerald-300'
                    : 'bg-slate-800 text-cyan-300'
                }`}
              >
                {storageMode === 'folder' ? `Folder: /${folderName ?? '...'}` : 'Browser Cache'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Point Local Folder at a OneDrive or Google Drive synced folder to share your Tool Library &amp; Jobs across shop PCs (with automatic .bak corruption recovery).
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onOpenStorageSwitcher}
                className="flex-1 rounded-lg bg-slate-800 py-2 font-bold hover:bg-slate-700"
              >
                Switch Storage Mode
              </button>
              {storageMode === 'folder' && (
                <button
                  type="button"
                  onClick={onSyncFolderNow}
                  className="rounded-lg bg-emerald-700 px-3 py-2 font-bold text-white hover:bg-emerald-600"
                >
                  {folderNeedsReconnect ? 'Reconnect' : 'Sync Now'}
                </button>
              )}
            </div>
          </div>

          {/* 4. SHOP DISPLAY THEME */}
          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <span className="font-bold uppercase text-slate-300">Shop Display Theme</span>
            <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 text-xs font-bold">
              <button
                type="button"
                onClick={() => onChangeTheme('dark')}
                className={`py-2 ${theme === 'dark' ? 'bg-cyan-600 text-white' : 'bg-slate-900 text-slate-400'}`}
              >
                🌙 Dark Shop
              </button>
              <button
                type="button"
                onClick={() => onChangeTheme('light')}
                className={`py-2 ${theme === 'light' ? 'bg-amber-600 text-white' : 'bg-slate-900 text-slate-400'}`}
              >
                ☀ Daylight High-Contrast
              </button>
            </div>
          </div>

          {/* 5. PWA INSTALL APP BUTTON */}
          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase text-slate-300">Offline App (PWA)</span>
              {isStandalonePwa && (
                <span className="rounded bg-emerald-900/60 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  Installed
                </span>
              )}
            </div>
            {canInstallPwa ? (
              <button
                type="button"
                onClick={onInstallPwa}
                className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-500"
              >
                ⬇ Install Offline Shop App
              </button>
            ) : (
              <p className="text-[11px] text-slate-400">
                {isStandalonePwa
                  ? 'Running as an installed standalone PWA.'
                  : 'Open in Chrome/Edge (with icons generated via node scripts/make-icons.mjs) and click the Install icon in the address bar.'}
              </p>
            )}
          </div>

          {/* 6. FULL SHOP BACKUP / RESTORE */}
          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <span className="font-bold uppercase text-slate-300">Full Shop Backup &amp; Restore</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onExportFullBackup}
                className="rounded-lg bg-cyan-600 py-2 font-bold text-white hover:bg-cyan-500"
              >
                Export Full Shop
              </button>
              <label className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 py-2 text-center font-bold hover:bg-slate-700">
                Import Backup
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onImportFullBackup(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-800 px-4 py-2 text-xs font-bold hover:bg-slate-700"
          >
            Done
          </button>
        </div>
      </div>
    </ModalDialog>
  );
};