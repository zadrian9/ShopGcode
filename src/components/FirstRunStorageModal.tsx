import React, { useId, useState } from 'react';
import { isLocalFolderSupported } from '../storage/localFolderSync';
import { ModalDialog } from './ModalDialog';

interface FirstRunStorageModalProps {
  isFirstRun: boolean;
  currentMode: 'browser' | 'folder';
  currentFolderName: string | null;
  onChooseBrowser: () => void;
  onChooseLocalFolder: () => Promise<void>;
  onClose?: () => void;
}

export const FirstRunStorageModal: React.FC<FirstRunStorageModalProps> = ({
  isFirstRun,
  currentMode,
  currentFolderName,
  onChooseBrowser,
  onChooseLocalFolder,
  onClose,
}) => {
  const titleId = useId();
  const folderSupported = isLocalFolderSupported();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handlePickFolder = async () => {
    setErr(null);
    setBusy(true);
    try {
      await onChooseLocalFolder();
    } catch (e) {
      if (e instanceof Error && e.name !== 'AbortError') {
        setErr(e.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalDialog titleId={titleId} dismissible={!isFirstRun} onClose={onClose} maxWidthClass="max-w-xl">
      <div className="w-full rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h1 id={titleId} className="text-base font-extrabold uppercase tracking-wider text-cyan-400">
              {isFirstRun ? 'Welcome to ShopGCode — Choose Storage' : 'Switch Shop Data Storage'}
            </h1>
            <p className="mt-0.5 text-xs text-slate-400">
              Choose where your Tool Library, Custom Machines, Saved Jobs, and Setup Logo live. You can switch anytime in Settings.
            </p>
          </div>
          {!isFirstRun && onClose && (
            <button type="button" onClick={onClose} aria-label="Close storage dialog" className="text-slate-400 hover:text-white">✕</button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* OPTION 1: BROWSER CACHE (INDEXEDDB) */}
          <button
            type="button"
            disabled={busy}
            onClick={onChooseBrowser}
            className={`flex flex-col justify-between rounded-xl border p-4 text-left transition hover:border-cyan-400 ${
              !isFirstRun && currentMode === 'browser'
                ? 'border-cyan-500 bg-cyan-950/30'
                : 'border-slate-700 bg-slate-950/80'
            }`}
          >
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-sm font-extrabold text-slate-100">Browser Cache</span>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  Instant
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">
                Stores all shop data offline inside this browser&apos;s IndexedDB. Works on every desktop, iPad, Android tablet, and phone with zero folder prompts.
              </p>
            </div>
            <div className="mt-3 rounded bg-slate-800 px-2.5 py-1.5 text-center text-xs font-bold text-cyan-300">
              Use Browser Cache
            </div>
          </button>

          {/* OPTION 2: DIRECT LOCAL FOLDER (ONEDRIVE / GOOGLE DRIVE / USB) */}
          <button
            type="button"
            disabled={busy || !folderSupported}
            onClick={handlePickFolder}
            className={`flex flex-col justify-between rounded-xl border p-4 text-left transition hover:border-emerald-400 disabled:cursor-not-allowed disabled:opacity-50 ${
              !isFirstRun && currentMode === 'folder'
                ? 'border-emerald-500 bg-emerald-950/30'
                : 'border-slate-700 bg-slate-950/80'
            }`}
          >
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-sm font-extrabold text-slate-100">Direct Local Folder</span>
                <span className="rounded bg-emerald-900/70 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  Cloud Syncable
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">
                Saves real JSON files (+ automatic <code className="text-slate-200">.bak</code> corruption recovery) into any local folder. Pick a{' '}
                <strong className="text-slate-200">OneDrive</strong>, <strong className="text-slate-200">Google Drive</strong>, or{' '}
                <strong className="text-slate-200">USB</strong> folder to sync across shop PCs!
              </p>
              {currentFolderName && (
                <div className="mt-1.5 font-mono text-[10px] text-emerald-300">
                  Current: /{currentFolderName}
                </div>
              )}
              {!folderSupported && (
                <div className="mt-1.5 text-[10px] text-amber-300">
                  Requires desktop Chrome or Edge (File System Access API).
                </div>
              )}
            </div>
            <div className="mt-3 rounded bg-emerald-700 px-2.5 py-1.5 text-center text-xs font-bold text-white">
              {busy ? 'Opening Folder Picker...' : 'Choose Local Folder'}
            </div>
          </button>
        </div>

        {err && (
          <div className="mt-3 rounded-lg border border-red-700 bg-red-950/60 p-2.5 text-xs text-red-200">
            {err}
          </div>
        )}

        <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-[11px] text-slate-400">
          <strong className="text-slate-200">Corrupted File Protection:</strong> Even in Local Folder mode, a mirrored backup stays in IndexedDB and every write creates a{' '}
          <code className="text-cyan-300">.bak</code> file. If a cloud sync conflict ever corrupts a file, ShopGCode quarantines it and auto-recovers cleanly.
        </div>
      </div>
    </ModalDialog>
  );
};