import React, { useId, useState } from 'react';
import type { ControllerType, MachineProfile, UnitSystem } from '../core/ir';
import { ModalDialog } from './ModalDialog';

interface MachineManagerModalProps {
  machines: MachineProfile[];
  selectedMachineId: string;
  onSaveMachine: (m: MachineProfile) => void;
  onDeleteMachine: (id: string) => void;
  onSelectMachine: (id: string) => void;
  onClose: () => void;
}

export const MachineManagerModal: React.FC<MachineManagerModalProps> = ({
  machines,
  selectedMachineId,
  onSaveMachine,
  onDeleteMachine,
  onSelectMachine,
  onClose,
}) => {
  const titleId = useId();
  const initial = machines.find((m) => m.id === selectedMachineId) ?? machines[0];
  const [form, setForm] = useState<MachineProfile>(initial);

  const createNew = () => {
    setForm({
      id: `custom-machine-${Date.now()}`,
      name: 'Custom Mill / Lathe',
      controller: 'fanuc',
      defaultUnits: 'inch',
      usePercentWrapper: true,
      programNumberPrefix: 'O',
      programNumberDigits: 4,
      commentStyle: 'paren',
      supportsCannedCycles: true,
      rigidTapRequiresM29: false,
      safeStartLine: 'G17 G40 G49 G80 G90',
      endRetractLine: 'G91 G28 Z0.\nG28 Y0.\nG90',
      fileExtension: '.nc',
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    onSaveMachine(form);
    onSelectMachine(form.id);
  };

  return (
    <ModalDialog titleId={titleId} dismissible onClose={onClose} maxWidthClass="max-w-2xl">
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h1 id={titleId} className="text-sm font-bold uppercase tracking-wider text-cyan-400">
            Machine &amp; Controller Profiles
          </h1>
          <button type="button" onClick={onClose} aria-label="Close machine manager dialog" className="text-slate-400 hover:text-white">✕</button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          {/* LEFT LIST */}
          <div className="space-y-2 md:col-span-4">
            <button
              type="button"
              onClick={createNew}
              className="w-full rounded-lg bg-cyan-600 px-3 py-2 text-xs font-bold text-white hover:bg-cyan-500"
            >
              + New Machine Profile
            </button>
            <div className="space-y-1">
              {machines.map((m) => (
                <div
                  key={m.id}
                  className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs ${
                    form.id === m.id
                      ? 'border-cyan-500 bg-slate-800 font-bold'
                      : 'border-slate-800 bg-slate-950 hover:border-slate-600'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setForm(m)}
                    className="truncate text-left"
                  >
                    {m.name}
                  </button>
                  {!m.id.endsWith('-default') && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteMachine(m.id);
                        if (form.id === m.id && machines[0]) setForm(machines[0]);
                      }}
                      className="ml-2 text-slate-400 hover:text-red-400"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* RIGHT EDITOR FORM */}
          <form onSubmit={handleSave} className="space-y-3 text-xs md:col-span-8">
            <div className="grid grid-cols-2 gap-2.5">
              <label className="col-span-2 flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">Machine Name</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">Base Dialect</span>
                <select
                  value={form.controller}
                  onChange={(e) => setForm({ ...form, controller: e.target.value as ControllerType })}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2"
                >
                  <option value="fanuc">Fanuc (Fadal/Okuma/Mazak ISO)</option>
                  <option value="haas">Haas NGC</option>
                  <option value="haas-classic">Haas Classic (Pre-NGC)</option>
                  <option value="linuxcnc">LinuxCNC / PathPilot</option>
                  <option value="grbl">GRBL / Hobby</option>
                  <option value="siemens">Siemens SINUMERIK (840D / ONE)</option>
                  <option value="heidenhain">Heidenhain (TNC7 / iTNC ISO)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">File Extension</span>
                <input
                  value={form.fileExtension}
                  onChange={(e) => setForm({ ...form, fileExtension: e.target.value || '.nc' })}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">Default Units</span>
                <select
                  value={form.defaultUnits}
                  onChange={(e) => setForm({ ...form, defaultUnits: e.target.value as UnitSystem })}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2"
                >
                  <option value="inch">Inch (G20)</option>
                  <option value="mm">Metric (G21)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">O# Prefix &amp; Digits</span>
                <select
                  value={`${form.programNumberPrefix}-${form.programNumberDigits}`}
                  onChange={(e) => {
                    const [pref, dig] = e.target.value.split('-');
                    setForm({
                      ...form,
                      programNumberPrefix: pref as 'O' | 'none',
                      programNumberDigits: Number(dig) as 4 | 5,
                    });
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2"
                >
                  <option value="O-4">O1000 (4-digit Fanuc)</option>
                  <option value="O-5">O01000 (5-digit Haas)</option>
                  <option value="none-4">No O-number</option>
                </select>
              </label>

              <label className="col-span-2 flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">Safe Start Block</span>
                <input
                  value={form.safeStartLine}
                  onChange={(e) => setForm({ ...form, safeStartLine: e.target.value.toUpperCase() })}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono"
                />
              </label>

              <label className="col-span-2 flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">End-of-Program Home Retract</span>
                <textarea
                  rows={2}
                  value={form.endRetractLine}
                  onChange={(e) => setForm({ ...form, endRetractLine: e.target.value.toUpperCase() })}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">Max Spindle RPM</span>
                <input
                  type="number"
                  min={0}
                  step={100}
                  placeholder="Unlimited"
                  value={form.maxRpm ?? ''}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    setForm({ ...form, maxRpm: v === '' ? undefined : Math.max(0, Number(v) || 0) });
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">
                  Max Feed ({form.defaultUnits}/min)
                </span>
                <input
                  type="number"
                  min={0}
                  step={10}
                  placeholder="Unlimited"
                  value={form.maxFeed ?? ''}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    setForm({ ...form, maxFeed: v === '' ? undefined : Math.max(0, Number(v) || 0) });
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">
                  Lathe Safe Index X (Ø {form.defaultUnits})
                </span>
                <input
                  type="number"
                  step={0.1}
                  placeholder="Use G28 U0."
                  value={form.turretSafeX ?? ''}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    setForm({ ...form, turretSafeX: v === '' ? undefined : Number(v) });
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold uppercase text-slate-400">
                  Lathe Safe Index Z ({form.defaultUnits})
                </span>
                <input
                  type="number"
                  step={0.1}
                  placeholder="Use G28 W0."
                  value={form.turretSafeZ ?? ''}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    setForm({ ...form, turretSafeZ: v === '' ? undefined : Number(v) });
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-slate-300">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={form.usePercentWrapper} onChange={(e) => setForm({ ...form, usePercentWrapper: e.target.checked })} />
                Wrap with %
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={form.supportsCannedCycles} onChange={(e) => setForm({ ...form, supportsCannedCycles: e.target.checked })} />
                Supports G81–G84
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={form.rigidTapRequiresM29} onChange={(e) => setForm({ ...form, rigidTapRequiresM29: e.target.checked })} />
                M29 Before G84
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={form.supportsSubprograms !== false}
                  onChange={(e) => setForm({ ...form, supportsSubprograms: e.target.checked })}
                />
                Supports Subprograms
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={form.supportsCoolant !== false}
                  onChange={(e) => setForm({ ...form, supportsCoolant: e.target.checked })}
                />
                Supports Coolant (M07/M08)
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
              <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 font-semibold">
                Close
              </button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 font-bold text-white hover:bg-emerald-500">
                Save &amp; Select Profile
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalDialog>
  );
};