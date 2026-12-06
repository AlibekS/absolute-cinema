import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  doesFocusableExist,
  getCurrentFocusKey,
  setFocus,
} from '@noriginmedia/norigin-spatial-navigation';
import { pushBackHandler } from './platform/keys';

/**
 * Регистрирует обработчик кнопки «Назад» пульта, пока компонент смонтирован.
 * Обработчик должен вернуть `false`, если нажатие нужно передать дальше.
 */
export function useBackHandler(handler: () => boolean | void, enabled = true): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!enabled) return undefined;
    return pushBackHandler(() => handlerRef.current());
  }, [enabled]);
}

/**
 * Следующий открытый экран не должен забирать фокус из меню
 * («Назад» из раздела ведёт на главную, но фокус остаётся в меню).
 */
let keepSidebarFocusOnce = false;

export function keepSidebarFocusOnNextScreen(): void {
  keepSidebarFocusOnce = true;
}

/** Последний сфокусированный элемент для каждого экрана — чтобы «Назад» возвращал туда же. */
const lastFocusByScreen = new Map<string, string>();

export function rememberFocus(screenKey: string, focusKey: string): void {
  lastFocusByScreen.set(screenKey, focusKey);
}

/**
 * Ставит фокус при открытии экрана: сначала на запомненный элемент,
 * иначе на `fallbackKey`. Ждёт, пока элементы смонтируются (`ready`).
 */
export function useInitialFocus(screenKey: string, fallbackKey: string, ready: boolean): void {
  const doneRef = useRef(false);

  useEffect(() => {
    doneRef.current = false;
  }, [screenKey]);

  useEffect(() => {
    if (!ready || doneRef.current) return undefined;
    // Даём React дорисовать ряды, чтобы norigin успел их зарегистрировать
    const timer = window.setTimeout(() => {
      doneRef.current = true;
      if (keepSidebarFocusOnce) {
        keepSidebarFocusOnce = false;
        return;
      }
      const remembered = lastFocusByScreen.get(screenKey);
      if (remembered && doesFocusableExist(remembered)) {
        setFocus(remembered);
      } else if (doesFocusableExist(fallbackKey)) {
        setFocus(fallbackKey);
      } else if (doesFocusableExist('SIDEBAR')) {
        // На экране нечего выбрать (пустой список) — оставляем пользователя в меню
        setFocus('SIDEBAR');
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [screenKey, fallbackKey, ready]);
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

export function isFocusInSidebar(): boolean {
  return getCurrentFocusKey().indexOf('SIDEBAR') === 0;
}

/** Вызывает callback с задержкой, сбрасывая таймер при каждом новом значении. */
export function useDebouncedEffect(callback: () => void, deps: unknown[], delayMs: number): void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    const timer = window.setTimeout(() => callbackRef.current(), delayMs);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
