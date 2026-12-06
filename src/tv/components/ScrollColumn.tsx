import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

type RevealFn = (node: HTMLElement | null) => void;

const RevealContext = createContext<RevealFn>(() => undefined);

/** Сообщить ближайшей вертикальной колонке, что этот блок должен быть на экране. */
export function useRevealInColumn(): RevealFn {
  return useContext(RevealContext);
}

interface ScrollColumnProps {
  children: ReactNode;
  className?: string;
  /** Отступ сверху (px), на котором держим активный блок. */
  anchorTop?: number;
  /** Блоки выше этого порога (px) не скроллим — видна «шапка» экрана. */
  keepTopUntil?: number;
  /**
   * Не прокручивать дальше конца содержимого. Для рядов на главной выключено:
   * активный ряд всегда стоит на одном и том же месте под описанием.
   */
  clampToEnd?: boolean;
}

/**
 * Вертикальная прокрутка для пульта: вместо нативного скролла сдвигаем колонку
 * через transform — на слабых процессорах телевизоров это заметно плавнее.
 */
export function ScrollColumn({
  children,
  className = '',
  anchorTop = 0,
  keepTopUntil = 0,
  clampToEnd = true,
}: ScrollColumnProps) {
  const innerRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);

  const reveal = useCallback<RevealFn>(
    (node) => {
      const inner = innerRef.current;
      if (!node || !inner) return;

      // Обе точки сдвинуты одним и тем же transform, поэтому разница — позиция внутри колонки
      const top = node.getBoundingClientRect().top - inner.getBoundingClientRect().top;

      const viewport = inner.parentElement?.clientHeight ?? window.innerHeight;
      const maxOffset = clampToEnd ? Math.max(0, inner.scrollHeight - viewport) : Infinity;
      const next = top <= keepTopUntil ? 0 : Math.min(maxOffset, Math.max(0, top - anchorTop));
      setOffset(next);
    },
    [anchorTop, keepTopUntil, clampToEnd]
  );

  return (
    <RevealContext.Provider value={reveal}>
      <div className={`tv-scroll-viewport ${className}`}>
        <div
          ref={innerRef}
          className="tv-scroll-inner"
          style={{ transform: `translate3d(0, ${-offset}px, 0)` }}
        >
          {children}
        </div>
      </div>
    </RevealContext.Provider>
  );
}
