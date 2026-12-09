import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MediaType } from '../../types/media';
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
      <button type="button" className="tv-card" onClick={onSelect}>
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
  const visibleItems = items.slice(0, maxItems);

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
    navigate(watchPath(item.mediaType, item.id, item.season, item.episode));
  };

  const handlePage = (nextPage: number) => {
    if (!onPageChange) return;
    onPageChange(nextPage);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }
  };

  return (
    <div>
      <div className="tv-grid">
        {visibleItems.map((item) => (
          <TvPosterCard
            key={`${item.mediaType}-${item.id}`}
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
