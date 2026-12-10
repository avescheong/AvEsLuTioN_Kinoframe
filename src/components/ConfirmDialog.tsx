import { useEffect, useId, useRef } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  isBusy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Accessible modal confirmation dialog built on the native HTML <dialog> element
 * with showModal(), ::backdrop, Esc handling, and focus restoration per Modern Web Guidance.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  isBusy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descId}
      className="studio-dialog"
      onCancel={(e) => {
        e.preventDefault();
        if (!isBusy) onCancel();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current && !isBusy) {
          onCancel();
        }
      }}
    >
      <div className="rounded-xl bg-[#14141A] border border-[#2B2B37] p-5 shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-9 h-9 rounded-lg shrink-0 flex items-center justify-center border ${
              destructive
                ? 'bg-red-500/12 border-red-500/35 text-red-400'
                : 'bg-[#F2B705]/12 border-[#F2B705]/35 text-[#F2B705]'
            }`}
          >
            {destructive ? (
              <ShieldAlert className="w-4 h-4" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h1 id={titleId} className="text-base font-semibold text-[#F4F4F6]">
              {title}
            </h1>
            <p id={descId} className="text-xs text-[#A1A1AF] mt-1.5 leading-relaxed">
              {description}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#22222B]">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="px-3.5 py-2 rounded-md bg-[#1B1B24] hover:bg-[#252531] border border-[#2E2E3B] text-xs font-medium text-[#D4D4DC] transition-colors cursor-pointer disabled:opacity-45"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onConfirm}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 ${
              destructive
                ? 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-[#F2B705] hover:bg-[#F7C734] text-[#0A0A0C]'
            }`}
          >
            {isBusy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
