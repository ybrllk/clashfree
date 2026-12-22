import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex="0"]';

interface ModalShellProps {
  id: string;
  /** Accessible name of the dialog */
  label: string;
  title: ReactNode;
  widthClass?: string;
  onClose: () => void;
  children: ReactNode;
}

/** Shared dialog frame: Escape closes, Tab stays inside, focus returns to where it was. */
export function ModalShell({ id, label, title, widthClass = 'max-w-2xl', onClose, children }: ModalShellProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const pressedScrimRef = useRef(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    const previous = document.activeElement as HTMLElement | null;
    (dialog?.querySelector<HTMLElement>('[data-autofocus]') ?? dialog)?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === dialog)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previous?.focus?.();
    };
  }, []);

  return (
    <div
      className="modal-scrim fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
      // Only a click that also started on the backdrop closes: selecting text and letting go outside must not
      onPointerDown={(e) => {
        pressedScrimRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pressedScrimRef.current && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={`glass-modal w-full ${widthClass} rounded-[30px] p-4 sm:p-5 space-y-4 max-h-[90dvh] overflow-y-auto`}
      >
        <div className="flex items-center justify-between gap-2">
          {typeof title === 'string' ? <h2 className="text-base font-bold tracking-tight">{title}</h2> : title}
          <button
            type="button"
            aria-label={`Close ${label}`}
            onClick={onClose}
            className="glass-pill w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
