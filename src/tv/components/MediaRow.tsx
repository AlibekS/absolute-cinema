import { useNavigate } from 'react-router-dom';
import type { MediaItem } from '../../types/media';
import { ratingTone, tmdbImage, titlePath } from '../utils';
import { TvCard, TvRow } from './Focusables';

interface MediaRowProps {
  rowKey: string;
  title?: string;
  subtitle?: string;
  items: MediaItem[];
  variant?: 'poster' | 'wide';
  onFocusItem?: (item: MediaItem) => void;
  /** Показывать рейтинг TMDb на постере. */
  showRating?: boolean;
  label?: (item: MediaItem) => string | undefined;
}

export function mediaCardKey(rowKey: string, item: Pick<MediaItem, 'mediaType' | 'id'>): string {
  return `${rowKey}-${item.mediaType}-${item.id}`;
}

export function MediaRow({
  rowKey,
  title,
  subtitle,
  items,
  variant = 'poster',
  onFocusItem,
  showRating = true,
  label,
}: MediaRowProps) {
  const navigate = useNavigate();

  // Один и тот же тайтл может прийти дважды (фильм из двух подборок) — ключи должны быть уникальны
  const seen = new Set<string>();
  const unique = items.filter((item) => {
    const key = `${item.mediaType}:${item.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return (
    <TvRow rowKey={rowKey} title={title} subtitle={subtitle} isEmpty={unique.length === 0}>
      {unique.map((item) => (
        <TvCard
          key={`${item.mediaType}-${item.id}`}
          focusKey={mediaCardKey(rowKey, item)}
          variant={variant}
          title={item.title}
          caption={variant === 'wide' ? item.title : undefined}
          subcaption={variant === 'wide' ? item.releaseYear : undefined}
          imageUrl={
            variant === 'wide'
              ? tmdbImage(item.backdropPath, 'w780') ?? tmdbImage(item.posterPath, 'w342')
              : tmdbImage(item.posterPath, 'w342')
          }
          badge={
            showRating && item.voteAverage > 0
              ? { text: item.voteAverage.toFixed(1), tone: ratingTone(item.voteAverage) }
              : null
          }
          label={label?.(item)}
          onSelect={() => navigate(titlePath(item.mediaType, item.id))}
          onFocused={() => onFocusItem?.(item)}
        />
      ))}
    </TvRow>
  );
}

/** Заглушка ряда на время загрузки. */
export function SkeletonRow({ variant = 'poster', count = 8 }: { variant?: 'poster' | 'wide'; count?: number }) {
  return (
    <section className="tv-row tv-row--skeleton">
      <div className="tv-row__title tv-skeleton tv-skeleton--text" />
      <div className="tv-row__viewport">
        <div className="tv-row__track">
          {Array.from({ length: count }, (_, i) => (
            <div key={i} className={`tv-card tv-card--${variant}`}>
              <div className="tv-card__frame tv-skeleton" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
