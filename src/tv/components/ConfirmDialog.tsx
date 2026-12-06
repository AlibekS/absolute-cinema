import { useEffect, useRef } from 'react';
import { getCurrentFocusKey, setFocus } from '@noriginmedia/norigin-spatial-navigation';
import { useBackHandler } from '../hooks';
import { FocusGroup, TvButton } from './Focusables';

interface ConfirmDialogProps {
  title: string;
  text?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Модальное окно с двумя кнопками; фокус заперт внутри, «Назад» = отмена. */
export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const previousFocusRef = useRef<string>('');

  useEffect(() => {
    previousFocusRef.current = getCurrentFocusKey();
    const timer = window.setTimeout(() => setFocus('DIALOG-cancel'), 0);
    return () => {
      window.clearTimeout(timer);
      const previous = previousFocusRef.current;
      if (previous) window.setTimeout(() => setFocus(previous), 0);
    };
  }, []);

  useBackHandler(() => {
    onCancel();
    return true;
  });

  return (
    <div className="tv-dialog">
      <FocusGroup focusKey="DIALOG" isBoundary className="tv-dialog__box">
        <h2 className="tv-dialog__title">{title}</h2>
        {text && <p className="tv-dialog__text">{text}</p>}
        <div className="tv-dialog__actions">
          <TvButton focusKey="DIALOG-confirm" label={confirmLabel} onSelect={onConfirm} />
          <TvButton
            focusKey="DIALOG-cancel"
            label={cancelLabel}
            variant="primary"
            onSelect={onCancel}
          />
        </div>
      </FocusGroup>
    </div>
  );
}
