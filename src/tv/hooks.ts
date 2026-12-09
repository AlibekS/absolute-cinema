import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { pushBackHandler } from './platform/keys';

/**
 * Регистрирует обработчик кнопки «Назад» пульта (Tizen / LG webOS / Escape),
 * пока компонент смонтирован. Возврат `false` передаёт событие дальше.
 */
export function useBackHandler(handler: () => boolean | void, enabled = true): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!enabled) return undefined;
    return pushBackHandler(() => handlerRef.current());
  }, [enabled]);
}

/** Перейти назад по истории, а если истории нет — на главную. */
export function useGoBack(): () => void {
  const navigate = useNavigate();
  return () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) {
      navigate(-1);
    } else {
      navigate('/', { replace: true });
    }
  };
}
