import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { MediaType } from '../../types/media';
import { forgetRememberedCard, peekRememberedCard, rememberFocusedCard } from '../focusMemory';
import { focusAndReveal } from '../spatialNav';
import { mediaTypeLabel, ratingTone, tmdbImage, watchPath } from '../utils';

export interface TvMediaGridItem {
  id: number;
  mediaType: MediaType;
  title: string;
  posterPath: string | null;
  releaseYear: string;
  voteAverage: number;
  genreIds?: number[];
  originalLanguage?: string;
  progressLabel?: string;
  season?: number;
  episode?: number;
}

interface TvMediaGridProps {
  items: TvMediaGridItem[];
  page?: number;
  totalPages?: number;
  onPageChange?: (nextPage: number) => void;
  onSelectItem?: (item: TvMediaGridItem) => void;
  emptyText?: string;
  isLoading?: boolean;
  maxItems?: number;
}

function cardKeyOf(item: Pick<TvMediaGridItem, 'mediaType' | 'id'>): string {
  return `${item.mediaType}-${item.id}`;
}

function findCard(container: HTMLElement | null, key?: string): HTMLElement | null {
  if (!container) return null;
  const cards = container.querySelectorAll<HTMLElement>('[data-tv-card-key]');
  if (!key) return cards.length > 0 ? cards[0] : null;
  for (let i = 0; i < cards.length; i += 1) {
    if (cards[i].getAttribute('data-tv-card-key') === key) return cards[i];
  }
  return null;
}

function TvPosterCard({
  item,
  onSelect,
}: {
  item: TvMediaGridItem;
  onSelect: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const posterUrl = tmdbImage(item.posterPath, 'w342');
  const showImage = Boolean(posterUrl) && !imgFailed;
  const tone = ratingTone(item.voteAverage);
  const typeLabel = mediaTypeLabel({
    mediaType: item.mediaType,
    genreIds: item.genreIds ?? [],
    originalLanguage: item.originalLanguage,
  });

  const metaParts = [item.releaseYear, typeLabel].filter(Boolean).join(' · ');

  return (
    <div className="tv-grid__cell">
      <button
        type="button"
        className="tv-card"
        data-tv-card-key={cardKeyOf(item)}
        onClick={onSelect}
      >
        <div className="tv-card__frame">
          {showImage ? (
            <img
              className="tv-card__img"
              src={posterUrl!}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
            />
          ) : (
            <div className="tv-card__placeholder">
              <span>{item.title}</span>
            </div>
          )}

          {tone !== 'none' && (
            <span className={`tv-rating tv-rating--${tone} tv-card__badge`}>
              {item.voteAverage.toFixed(1)}
            </span>
          )}

          {item.progressLabel && (
            <span className="tv-card__pill">{item.progressLabel}</span>
          )}
        </div>

        <div className="tv-card__caption">
          <div className="tv-card__title">{item.title}</div>
          {metaParts && <div className="tv-card__meta">{metaParts}</div>}
        </div>
      </button>
    </div>
  );
}

export function TvMediaGrid({
  items,
  page = 1,
  totalPages = 1,
  onPageChange,
  onSelectItem,
  emptyText = 'Ничего не найдено.',
  isLoading = false,
  maxItems = 20,
}: TvMediaGridProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const gridRef = useRef<HTMLDivElement>(null);
  /** Ключ первой карточки на момент нажатия «Следующая/Предыдущая». */
  const pendingPageFocusRef = useRef<string | null>(null);
  const visibleItems = items.slice(0, maxItems);
  const firstKey = visibleItems.length > 0 ? cardKeyOf(visibleItems[0]) : '';

  // После «Назад» возвращаем фокус на карточку, с которой ушли на просмотр.
  useEffect(() => {
    const rememberedKey = peekRememberedCard(location.key);
    if (!rememberedKey || visibleItems.length === 0) return;
    const card = findCard(gridRef.current, rememberedKey);
    forgetRememberedCard(location.key);
    if (card) focusAndReveal(card);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key, firstKey, visibleItems.length]);

  // После смены страницы переводим фокус на первую карточку новой страницы.
  useEffect(() => {
    const pending = pendingPageFocusRef.current;
    if (pending === null || isLoading || !firstKey || firstKey === pending) return;
    pendingPageFocusRef.current = null;
    const card = findCard(gridRef.current);
    if (card) focusAndReveal(card);
  }, [firstKey, isLoading]);

  if (isLoading && visibleItems.length === 0) {
    return (
      <div className="tv-grid" aria-busy="true">
        {Array.from({ length: 10 }, (_, idx) => (
          <div key={idx} className="tv-grid__cell">
            <div className="tv-card tv-card--skeleton">
              <div className="tv-card__frame" />
              <div className="tv-card__skeleton-line" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (visibleItems.length === 0) {
    return <div className="tv-empty">{emptyText}</div>;
  }

  const handleSelect = (item: TvMediaGridItem) => {
    if (onSelectItem) {
      onSelectItem(item);
      return;
    }
    rememberFocusedCard(location.key, cardKeyOf(item));
    navigate(watchPath(item.mediaType, item.id, item.season, item.episode));
  };

  const handlePage = (nextPage: number) => {
    if (!onPageChange) return;
    pendingPageFocusRef.current = firstKey;
    onPageChange(nextPage);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }
  };

  return (
    <div>
      <div className="tv-grid" ref={gridRef}>
        {visibleItems.map((item) => (
          <TvPosterCard
            key={cardKeyOf(item)}
            item={item}
            onSelect={() => handleSelect(item)}
          />
        ))}
      </div>

      {onPageChange && (page > 1 || totalPages > 1) && (
        <div className="tv-pagination">
          <button
            type="button"
            className="tv-btn"
            disabled={page <= 1}
            onClick={() => handlePage(page - 1)}
          >
            ← Предыдущая
          </button>
          <span className="tv-pagination__info">
            Страница {page}
            {totalPages > 1 ? ` из ${totalPages}` : ''}
          </span>
          <button
            type="button"
            className="tv-btn"
            disabled={page >= totalPages}
            onClick={() => handlePage(page + 1)}
          >
            Следующая →
          </button>
        </div>
      )}
    </div>
  );
}
