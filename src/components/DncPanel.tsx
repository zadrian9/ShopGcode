import React, { useRef, useState } from 'react';
import type { MachineProfile } from '../core/ir';

interface SerialPortLike {
  open: (opts: {
    baudRate: number;
    dataBits?: 7 | 8;
    stopBits?: 1 | 2;
    parity?: 'none' | 'even' | 'odd';
    flowControl?: 'none' | 'hardware';
  }) => Promise<void>;
  close: () => Promise<void>;
  writable: WritableStream<Uint8Array> | null;
  readable: ReadableStream<Uint8Array> | null;
}

interface NavigatorWithSerial extends Navigator {
  serial?: { requestPort: () => Promise<SerialPortLike> };
}

interface DncPanelProps {
  gcode: string;
  machine?: MachineProfile;
  onClose: () => void;
}

export const DncPanel: React.FC<DncPanelProps> = ({ gcode, machine, onClose }) => {
  const isGrbl = machine?.controller === 'grbl';
  const supported = Boolean((navigator as NavigatorWithSerial).serial);
  const [port, setPort] = useState<SerialPortLike | null>(null);
  const [baudRate, setBaudRate] = useState(machine?.defaultBaudRate ?? (isGrbl ? 115200 : 9600));
  const [framing, setFraming] = useState<'7E1' | '8N1'>(isGrbl ? '8N1' : '7E1');
  const [flowMode, setFlowMode] = useState<'xonxoff' | 'hardware' | 'none'>(isGrbl ? 'none' : 'xonxoff');
  const [dripFeed, setDripFeed] = useState(isGrbl);
  const [dripDelayMs, setDripDelayMs] = useState(30);
  const [waitForOk, setWaitForOk] = useState(isGrbl);

  const [status, setStatus] = useState<'idle' | 'sending' | 'paused' | 'done' | 'error'>('idle');
  const [sentLines, setSentLines] = useState(0);
  const [rxLog, setRxLog] = useState<string[]>([]);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const abortRef = useRef(false);
  const pauseRef = useRef(false);
  const xoffRef = useRef(false);
  const okResolveRef = useRef<(() => void) | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);

  const lines = gcode.split(/\r?\n/).filter((l) => l.trim().length > 0);

  const startRxReader = async (p: SerialPortLike) => {
    if (!p.readable) return;
    const reader = p.readable.getReader();
    readerRef.current = reader;
    const decoder = new TextDecoder();
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;
        // XON (0x11) / XOFF (0x13) software flow control detection
        for (const byte of value) {
          if (byte === 0x13) xoffRef.current = true;
          if (byte === 0x11) xoffRef.current = false;
        }
        const txt = decoder.decode(value).trim();
        if (txt) {
          setRxLog((prev) => [...prev.slice(-14), txt]);
          if (txt.toLowerCase().includes('ok') && okResolveRef.current) {
            okResolveRef.current();
            okResolveRef.current = null;
          }
        }
      }
    } catch {
      // Closed
    } finally {
      reader.releaseLock();
    }
  };

  const connect = async () => {
    setErrMsg(null);
    try {
      const serial = (navigator as NavigatorWithSerial).serial;
      if (!serial) throw new Error('Web Serial API requires Chrome or Edge.');
      const selected = await serial.requestPort();
      await selected.open({
        baudRate,
        dataBits: framing === '7E1' ? 7 : 8,
        parity: framing === '7E1' ? 'even' : 'none',
        stopBits: 1,
        flowControl: flowMode === 'hardware' ? 'hardware' : 'none',
      });
      setPort(selected);
      startRxReader(selected);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Failed to open serial port.');
    }
  };

  const disconnect = async () => {
    abortRef.current = true;
    try {
      await readerRef.current?.cancel();
      await port?.close();
    } catch {
      // ignore
    }
    setPort(null);
    setStatus('idle');
  };

  const waitWhilePaused = async () => {
    while ((pauseRef.current || (flowMode === 'xonxoff' && xoffRef.current)) && !abortRef.current) {
      await new Promise((r) => setTimeout(r, 40));
    }
  };

  const startSend = async () => {
    if (!port?.writable) return;
    setErrMsg(null);
    abortRef.current = false;
    pauseRef.current = false;
    xoffRef.current = false;
    setSentLines(0);
    setStatus('sending');

    const writer = port.writable.getWriter();
    const encoder = new TextEncoder();

    try {
      for (let i = 0; i < lines.length; i++) {
        if (abortRef.current) break;
        await waitWhilePaused();
        if (abortRef.current) break;

        const payload = `${lines[i]}\r\n`;
        await writer.write(encoder.encode(payload));
        setSentLines(i + 1);

        if (dripFeed) {
          if (waitForOk) {
            await Promise.race([
              new Promise<void>((res) => { okResolveRef.current = res; }),
              new Promise<void>((res) => setTimeout(res, 5000)),
            ]);
          } else if (dripDelayMs > 0) {
            await new Promise((r) => setTimeout(r, dripDelayMs));
          }
        }
      }
      setStatus(abortRef.current ? 'idle' : 'done');
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Serial transmission error.');
      setStatus('error');
    } finally {
      writer.releaseLock();
    }
  };

  const pct = lines.length > 0 ? Math.round((sentLines / lines.length) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold uppercase tracking-wider text-cyan-400">
            Web Serial RS-232 / USB DNC Transfer
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">✕</button>
        </div>

        {!supported ? (
          <div className="rounded-lg border border-amber-700 bg-amber-950/50 p-3 text-xs text-amber-200">
            Web Serial API is supported in desktop <strong>Chrome</strong> and <strong>Edge</strong> over localhost or HTTPS.
          </div>
        ) : (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">Baud Rate</span>
                <select
                  disabled={Boolean(port)}
                  value={baudRate}
                  onChange={(e) => setBaudRate(Number(e.target.value))}
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono"
                >
                  {[4800, 9600, 19200, 38400, 57600, 115200].map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">Framing</span>
                <select
                  disabled={Boolean(port)}
                  value={framing}
                  onChange={(e) => setFraming(e.target.value as '7E1' | '8N1')}
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono"
                >
                  <option value="7E1">7E1 (Haas/Fanuc)</option>
                  <option value="8N1">8N1 (GRBL/USB)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">Flow Control</span>
                <select
                  disabled={Boolean(port)}
                  value={flowMode}
                  onChange={(e) => setFlowMode(e.target.value as 'xonxoff' | 'hardware' | 'none')}
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5"
                >
                  <option value="xonxoff">XON / XOFF</option>
                  <option value="hardware">RTS / CTS</option>
                  <option value="none">None</option>
                </select>
              </label>
            </div>

            {/* DRIP-FEED TOGGLE */}
            <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-200">Drip-Feed Mode (TAPE / DNC)</div>
                  <div className="text-[11px] text-slate-400">
                    Paces transmission line-by-line for older controls with limited memory.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDripFeed((v) => !v)}
                  className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                    dripFeed ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {dripFeed ? 'DRIP: ON' : 'DRIP: OFF'}
                </button>
              </div>

              {dripFeed && (
                <div className="mt-2.5 grid grid-cols-2 items-center gap-2 border-t border-slate-800 pt-2">
                  <label className="flex items-center gap-2">
                    <span className="text-slate-400">Line Delay (ms):</span>
                    <input
                      type="number"
                      min={0}
                      max={2000}
                      value={dripDelayMs}
                      onChange={(e) => setDripDelayMs(Math.max(0, Number(e.target.value) || 0))}
                      className="w-20 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-slate-300">
                    <input type="checkbox" checked={waitForOk} onChange={(e) => setWaitForOk(e.target.checked)} />
                    Wait for &quot;ok&quot; (GRBL)
                  </label>
                </div>
              )}
            </div>

            {/* CONNECTION & SEND CONTROLS */}
            <div className="flex flex-wrap gap-2">
              {!port ? (
                <button type="button" onClick={connect} className="rounded-lg bg-cyan-600 px-4 py-2 font-bold text-white hover:bg-cyan-500">
                  Connect Serial Port
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={status === 'sending'}
                    onClick={startSend}
                    className="rounded-lg bg-emerald-600 px-4 py-2 font-bold text-white hover:bg-emerald-500 disabled:opacity-40"
                  >
                    {dripFeed ? 'Start Drip-Feed' : 'Send to Machine'}
                  </button>
                  {status === 'sending' && (
                    <button
                      type="button"
                      onClick={() => {
                        pauseRef.current = !pauseRef.current;
                        setStatus(pauseRef.current ? 'paused' : 'sending');
                      }}
                      className="rounded-lg bg-amber-600 px-3 py-2 font-bold text-white"
                    >
                      Pause
                    </button>
                  )}
                  {status === 'paused' && (
                    <button
                      type="button"
                      onClick={() => { pauseRef.current = false; setStatus('sending'); }}
                      className="rounded-lg bg-emerald-600 px-3 py-2 font-bold text-white"
                    >
                      Resume
                    </button>
                  )}
                  {(status === 'sending' || status === 'paused') && (
                    <button
                      type="button"
                      onClick={() => { abortRef.current = true; setStatus('idle'); }}
                      className="rounded-lg bg-red-600 px-3 py-2 font-bold text-white"
                    >
                      ABORT
                    </button>
                  )}
                  <button type="button" onClick={disconnect} className="ml-auto rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-slate-300">
                    Disconnect
                  </button>
                </>
              )}
            </div>

            {/* PROGRESS BAR */}
            <div>
              <div className="mb-1 flex justify-between font-mono text-[11px] text-slate-400">
                <span>Status: <strong className="uppercase text-slate-200">{status}</strong></span>
                <span>Line {sentLines} / {lines.length} ({pct}%)</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div className="h-full bg-cyan-500 transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>

            {errMsg && <div className="rounded bg-red-950/70 p-2 text-red-200">{errMsg}</div>}

            {/* RX MONITOR */}
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-2 font-mono text-[11px] text-slate-400">
              <div className="mb-1 text-[10px] font-bold uppercase text-slate-500">Controller RX Monitor</div>
              <div className="h-20 overflow-y-auto">
                {rxLog.length === 0 ? 'Waiting for controller response...' : rxLog.map((r, i) => <div key={i}>{r}</div>)}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};