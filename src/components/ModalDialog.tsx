import React, { useEffect, useRef } from 'react';

interface ModalDialogProps {
  titleId: string;
  dismissible?: boolean;
  maxWidthClass?: string;
  onClose?: () => void;
  children: React.ReactNode;
}

export const ModalDialog: React.FC<ModalDialogProps> = ({
  titleId,
  dismissible = true,
  maxWidthClass = 'max-w-md',
  onClose,
  children,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const unmountingRef = useRef(false);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    unmountingRef.current = false;
    if (!el.open) {
      el.showModal();
    }
    return () => {
      unmountingRef.current = true;
      if (el.open) {
        el.close();
      }
    };
  }, []);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el || !dismissible || 'closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        onClose?.();
      }
      pressedOutside = false;
    };

    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointerup', onPointerUp);
    return () => {
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointerup', onPointerUp);
    };
  }, [dismissible, onClose]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: dismissible ? 'any' : 'none' } as Record<string, string>)}
      onCancel={(e) => {
        e.preventDefault();
        if (dismissible) {
          onClose?.();
        }
      }}
      onClose={() => {
        if (!unmountingRef.current && dismissible) {
          onClose?.();
        }
      }}
      className={`m-auto w-[calc(100%-2rem)] ${maxWidthClass} overflow-visible border-0 bg-transparent p-0 text-inherit`}
    >
      {children}
    </dialog>
  );
};
