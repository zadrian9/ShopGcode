import React, { useCallback, useEffect, useState } from 'react';

interface StorageStats {
  usage: number;
  quota: number;
  persisted: boolean;
  details?: Record<string, number>;
  supported: boolean;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, i);
  return `${val >= 100 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export const StorageMeter: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [persistMsg, setPersistMsg] = useState<string | null>(null);
  const [stats, setStats] = useState<StorageStats>({
    usage: 0,
    quota: 0,
    persisted: false,
    supported: true,
  });

  const refresh = useCallback(async () => {
    if (!navigator.storage || typeof navigator.storage.estimate !== 'function') {
      setStats((s) => ({ ...s, supported: false }));
      return;
    }
    try {
      const est = await navigator.storage.estimate();
      const persisted =
        typeof navigator.storage.persisted === 'function'
          ? await navigator.storage.persisted()
          : false;
      const details = (est as unknown as { usageDetails?: Record<string, number> }).usageDetails;

      setStats({
        usage: est.usage ?? 0,
        quota: est.quota ?? 0,
        persisted,
        details,
        supported: true,
      });
    } catch {
      setStats((s) => ({ ...s, supported: false }));
    }
  }, []);

  useEffect(() => {
    const init = window.setTimeout(() => {
      void refresh();
    }, 0);
    const timer = window.setInterval(() => {
      void refresh();
    }, 15000);
    const onUpdated = () => {
      void refresh();
    };
    window.addEventListener('storage-updated', onUpdated);
    return () => {
      window.clearTimeout(init);
      window.clearInterval(timer);
      window.removeEventListener('storage-updated', onUpdated);
    };
  }, [refresh]);

  const requestPersist = async () => {
    if (!navigator.storage?.persist) {
      setPersistMsg('Persistent Storage API is not supported in this browser.');
      return;
    }
    const granted = await navigator.storage.persist();
    setPersistMsg(
      granted
        ? 'Locked! Browser will protect your offline tools and jobs.'
        : 'Browser kept Best-Effort mode (normal on localhost). Bookmark this page or install it as a PWA to enable Persistent Storage.'
    );
    await refresh();
  };

  if (!stats.supported) {
    return (
      <span className="rounded bg-slate-800 px-2 py-1 text-xs text-slate-400">
        Storage API N/A
      </span>
    );
  }

  const remaining = Math.max(0, stats.quota - stats.usage);
  const usedPct = stats.quota > 0 ? Math.min(100, (stats.usage / stats.quota) * 100) : 0;
  const freePct = Math.max(0, 100 - usedPct);

  const radius = 13;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - freePct / 100);
  const ringColor = usedPct > 85 ? '#ef4444' : usedPct > 65 ? '#f59e0b' : '#22c55e';

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Browser Cache & Offline Storage Remaining"
        className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/90 px-2.5 py-1 text-left transition hover:border-slate-500"
      >
        <svg width="32" height="32" viewBox="0 0 32 32" className="-rotate-90">
          <circle cx="16" cy="16" r={radius} fill="none" stroke="#334155" strokeWidth="3.5" />
          <circle
            cx="16"
            cy="16"
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
          />
        </svg>
        <div className="leading-tight">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Cache Free
          </div>
          <div className="text-xs font-bold text-slate-100">{formatBytes(remaining)}</div>
        </div>
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-72 rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-2xl">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Browser Storage & Cache
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                stats.persisted
                  ? 'bg-emerald-900/60 text-emerald-300'
                  : 'bg-amber-900/60 text-amber-300'
              }`}
            >
              {stats.persisted ? 'Persistent' : 'Best-Effort'}
            </span>
          </div>

          <div className="mb-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${Math.max(2, usedPct)}%`, backgroundColor: ringColor }}
            />
          </div>

          <div className="space-y-1 text-xs text-slate-300">
            <div className="flex justify-between">
              <span className="text-slate-400">Used:</span>
              <span className="font-mono font-semibold">
                {formatBytes(stats.usage)} ({usedPct.toFixed(1)}%)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Remaining:</span>
              <span className="font-mono font-semibold text-emerald-400">{formatBytes(remaining)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Browser Quota:</span>
              <span className="font-mono">{formatBytes(stats.quota)}</span>
            </div>
          </div>

          {stats.details && Object.keys(stats.details).length > 0 && (
            <div className="mt-3 border-t border-slate-800 pt-2 text-[11px] text-slate-400">
              <div className="mb-1 font-semibold text-slate-300">Breakdown:</div>
              {Object.entries(stats.details).map(([k, v]) => (
                <div key={k} className="flex justify-between">
                  <span className="capitalize">{k}:</span>
                  <span className="font-mono">{formatBytes(v)}</span>
                </div>
              ))}
            </div>
          )}

          {persistMsg && (
            <div className="mt-2.5 rounded bg-slate-800 p-2 text-[11px] leading-snug text-cyan-200">
              {persistMsg}
            </div>
          )}

          <div className="mt-3 flex gap-2">
            {!stats.persisted && (
              <button
                type="button"
                onClick={requestPersist}
                className="flex-1 rounded bg-cyan-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
              >
                Lock Offline Storage
              </button>
            )}
            <button
              type="button"
              onClick={refresh}
              className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
            >
              Refresh
            </button>
          </div>
        </div>
      )}
    </div>
  );
};