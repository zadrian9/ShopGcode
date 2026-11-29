import React, { useId, useState } from 'react';
import { ModalDialog } from './ModalDialog';

interface DisclaimerModalProps {
  actionLabel: string;
  onConfirm: (skipForSession: boolean) => void;
  onCancel: () => void;
}

export const DisclaimerModal: React.FC<DisclaimerModalProps> = ({
  actionLabel,
  onConfirm,
  onCancel,
}) => {
  const titleId = useId();
  const [dontAskAgain, setDontAskAgain] = useState(false);

  return (
    <ModalDialog titleId={titleId} dismissible onClose={onCancel} maxWidthClass="max-w-md">
      <div className="w-full rounded-xl border border-amber-600/80 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-3 flex items-center gap-2 text-amber-400">
          <span className="text-xl" aria-hidden="true">⚠</span>
          <h1 id={titleId} className="text-sm font-extrabold uppercase tracking-wider">
            Machining Safety &amp; Liability Disclaimer
          </h1>
        </div>

        <div className="space-y-2.5 rounded-lg border border-amber-800/60 bg-amber-950/30 p-3 text-xs leading-relaxed text-slate-200">
          <p>
            <strong>Always dry-run and verify all generated G-code before cutting.</strong> Run
            single-block, graphics prove-out, or above-part dry runs with reduced rapid override to
            confirm tool clearances, work offsets, tool length offsets, spindle speeds, and feedrates.
          </p>
          <p className="text-amber-200">
            By using or posting code from this application, you acknowledge that{' '}
            <strong>
              you are solely responsible for all liabilities, machine crashes, tool breakage,
              scrapped parts, property damage, or personal injury
            </strong>{' '}
            resulting from running this G-code on any machine.
          </p>
        </div>

        <label className="mt-3 flex items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={dontAskAgain}
            onChange={(e) => setDontAskAgain(e.target.checked)}
          />
          I accept responsibility — don&apos;t prompt again this session
        </label>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            autoFocus
            className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(dontAskAgain)}
            className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-500"
          >
            Accept &amp; {actionLabel}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
};