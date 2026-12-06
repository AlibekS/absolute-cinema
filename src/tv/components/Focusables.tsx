import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { FocusContext, useFocusable } from '@noriginmedia/norigin-spatial-navigation';
import { rememberFocus } from '../hooks';
import type { RatingTone } from '../utils';
import { useRevealInColumn } from './ScrollColumn';

/** Ключ текущего экрана — элементы запоминают в нём последний фокус. */
export const ScreenKeyContext = createContext<string>('');

function useRememberFocus(focusKey: string) {
  const screenKey = useContext(ScreenKeyContext);
  return useCallback(() => {
    if (screenKey) rememberFocus(screenKey, focusKey);
  }, [screenKey, focusKey]);
}

/* ------------------------------------------------------------------ */
/* Кнопка                                                              */
/* ------------------------------------------------------------------ */

interface TvButtonProps {
  focusKey: string;
  label?: string;
  icon?: ReactNode;
  onSelect: () => void;
  variant?: 'primary' | 'secondary' | 'chip' | 'key' | 'ghost';
  active?: boolean;
  disabled?: boolean;
  className?: string;
  hint?: string;
  onFocused?: () => void;
  /** Блок, который нужно показать при фокусе (по умолчанию — сама кнопка). */
  revealTarget?: () => HTMLElement | null;
}

export function TvButton({
  focusKey,
  label,
  icon,
  onSelect,
  variant = 'secondary',
  active = false,
  disabled = false,
  className = '',
  hint,
  onFocused,
  revealTarget,
}: TvButtonProps) {
  const remember = useRememberFocus(focusKey);
  const revealColumn = useRevealInColumn();
  const row = useContext(RowContext);

  const { ref, focused } = useFocusable<object, HTMLDivElement>({
    focusKey,
    focusable: !disabled,
    onEnterPress: () => onSelect(),
    onFocus: () => {
      remember();
      if (row) {
        row.revealItem(ref.current);
      } else {
        revealColumn(revealTarget ? revealTarget() : ref.current);
      }
      onFocused?.();
    },
  });

  const classes = [
    'tv-btn',
    `tv-btn--${variant}`,
    focused ? 'is-focused' : '',
    active ? 'is-active' : '',
    disabled ? 'is-disabled' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={ref} className={classes} onClick={disabled ? undefined : onSelect}>
      {icon && <span className="tv-btn__icon">{icon}</span>}
      {label && <span className="tv-btn__label">{label}</span>}
      {hint && <span className="tv-btn__hint">{hint}</span>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Горизонтальный ряд                                                  */
/* ------------------------------------------------------------------ */

interface RowContextValue {
  revealItem: (node: HTMLElement | null) => void;
}

const RowContext = createContext<RowContextValue | null>(null);

interface TvRowProps {
  rowKey: string;
  title?: string;
  subtitle?: string;
  children: ReactNode;
  className?: string;
  /** Не прокручивать ряд (например, для коротких рядов кнопок). */
  fixed?: boolean;
  isEmpty?: boolean;
  /** Какой элемент получает фокус при первом входе в ряд. */
  preferredChildFocusKey?: string;
  /** Какой блок показывать в колонке при фокусе внутри ряда (по умолчанию — сам ряд). */
  revealTarget?: () => HTMLElement | null;
}

export function TvRow({
  rowKey,
  title,
  subtitle,
  children,
  className = '',
  fixed = false,
  isEmpty = false,
  preferredChildFocusKey,
  revealTarget,
}: TvRowProps) {
  const revealColumn = useRevealInColumn();
  const trackRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);

  const { ref, focusKey, hasFocusedChild } = useFocusable<object, HTMLDivElement>({
    focusKey: rowKey,
    saveLastFocusedChild: true,
    trackChildren: true,
    focusable: !isEmpty,
    preferredChildFocusKey,
  });

  const revealItem = useCallback(
    (node: HTMLElement | null) => {
      revealColumn(revealTarget ? revealTarget() : ref.current);
      const track = trackRef.current;
      if (fixed || !node || !track || !track.parentElement) return;

      // Активная карточка всегда остаётся у левого края ряда, как в онлайн-кинотеатрах на ТВ
      const viewport = track.parentElement.clientWidth;
      const maxOffset = Math.max(0, track.scrollWidth - viewport);
      setOffset(Math.max(0, Math.min(maxOffset, node.offsetLeft)));
    },
    [fixed, revealColumn, ref, revealTarget]
  );

  if (isEmpty) return null;

  return (
    <FocusContext.Provider value={focusKey}>
      <RowContext.Provider value={{ revealItem }}>
        <section
          ref={ref}
          className={`tv-row ${hasFocusedChild ? 'has-focus' : ''} ${className}`}
        >
          {title && (
            <h2 className="tv-row__title">
              {title}
              {subtitle && <span className="tv-row__subtitle">{subtitle}</span>}
            </h2>
          )}
          <div className="tv-row__viewport">
            <div
              ref={trackRef}
              className="tv-row__track"
              style={fixed ? undefined : { transform: `translate3d(${-offset}px, 0, 0)` }}
            >
              {children}
            </div>
          </div>
        </section>
      </RowContext.Provider>
    </FocusContext.Provider>
  );
}

/* ------------------------------------------------------------------ */
/* Карточка                                                            */
/* ------------------------------------------------------------------ */

interface TvCardProps {
  focusKey: string;
  title: string;
  imageUrl: string | null;
  variant?: 'poster' | 'wide' | 'episode';
  caption?: string;
  subcaption?: string;
  badge?: { text: string; tone: RatingTone } | null;
  label?: string;
  active?: boolean;
  progress?: number;
  onSelect: () => void;
  onFocused?: () => void;
}

export function TvCard({
  focusKey,
  title,
  imageUrl,
  variant = 'poster',
  caption,
  subcaption,
  badge,
  label,
  active = false,
  progress,
  onSelect,
  onFocused,
}: TvCardProps) {
  const remember = useRememberFocus(focusKey);
  const row = useContext(RowContext);
  const revealColumn = useRevealInColumn();
  const [imageFailed, setImageFailed] = useState(false);

  const { ref, focused } = useFocusable<object, HTMLDivElement>({
    focusKey,
    onEnterPress: () => onSelect(),
    onFocus: () => {
      remember();
      if (row) {
        row.revealItem(ref.current);
      } else {
        revealColumn(ref.current);
      }
      onFocused?.();
    },
  });

  const showImage = Boolean(imageUrl) && !imageFailed;

  return (
    <div
      ref={ref}
      className={`tv-card tv-card--${variant} ${focused ? 'is-focused' : ''} ${
        active ? 'is-active' : ''
      }`}
      onClick={onSelect}
    >
      <div className="tv-card__frame">
        {showImage ? (
          <img
            className="tv-card__img"
            src={imageUrl!}
            alt=""
            decoding="async"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <div className="tv-card__placeholder">
            <span>{title}</span>
          </div>
        )}
        {badge && <span className={`tv-rating tv-rating--${badge.tone} tv-card__badge`}>{badge.text}</span>}
        {label && <span className="tv-card__label">{label}</span>}
        {typeof progress === 'number' && progress > 0 && (
          <span className="tv-card__progress">
            <span style={{ width: `${Math.min(100, Math.round(progress * 100))}%` }} />
          </span>
        )}
      </div>
      {(caption || variant !== 'poster') && (
        <div className="tv-card__caption">
          <div className="tv-card__title">{caption ?? title}</div>
          {subcaption && <div className="tv-card__sub">{subcaption}</div>}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Группа без прокрутки (кнопки, модалки)                              */
/* ------------------------------------------------------------------ */

interface FocusGroupProps {
  focusKey: string;
  children: ReactNode;
  className?: string;
  isBoundary?: boolean;
  preferredChildFocusKey?: string;
}

export function FocusGroup({
  focusKey,
  children,
  className = '',
  isBoundary = false,
  preferredChildFocusKey,
}: FocusGroupProps) {
  const { ref, focusKey: key } = useFocusable<object, HTMLDivElement>({
    focusKey,
    saveLastFocusedChild: true,
    trackChildren: true,
    isFocusBoundary: isBoundary,
    preferredChildFocusKey,
  });

  return (
    <FocusContext.Provider value={key}>
      <div ref={ref} className={className}>
        {children}
      </div>
    </FocusContext.Provider>
  );
}
