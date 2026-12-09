import { useEffect, useRef } from 'react';
import { useBackHandler } from '../hooks';

interface ConfirmDialogProps {
  title: string;
  text?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Модальное окно с нативными кнопками под курсор и пульт; «Назад» = отмена. */
export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => cancelRef.current?.focus(), 0);
    return () => {
      window.clearTimeout(timer);
      if (previous && typeof previous.focus === 'function') {
        previous.focus();
      }
    };
  }, []);

  useBackHandler(() => {
    onCancel();
    return true;
  });

  return (
    <div
      className="tv-modal-backdrop"
      data-tv-modal="true"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="tv-modal">
        <h2 className="tv-modal__title">{title}</h2>
        {text && <p className="tv-modal__text">{text}</p>}
        <div className="tv-modal__actions">
          <button type="button" className="tv-btn" onClick={onConfirm}>
            {confirmLabel}
          </button>
          <button
            ref={cancelRef}
            type="button"
            className="tv-btn tv-btn--primary"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
