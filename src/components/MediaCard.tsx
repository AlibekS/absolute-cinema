import { useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { Check, Film, Plus, Play, X } from 'lucide-react';
import { getPrimaryGenreLabel } from '../config/genres';
import { getCachedRating } from '../services/ratings';
import { getPosterUrl } from '../services/tmdb';
import { makeMediaKey, useUserStore } from '../store/useUserStore';
import type { MediaItem } from '../types/media';
import { formatRating, getRatingBadgeClasses } from '../utils/rating';

export interface MediaCardWatchingActions {
  onComplete: () => void;
  onRemove: () => void;
}

interface MediaCardProps {
  item: MediaItem;
  progressLabel?: string;
  voiceoverLabel?: string;
  linkTo?: string;
  watchingActions?: MediaCardWatchingActions;
  className?: string;
}

export function MediaCard({
  item,
  progressLabel,
  voiceoverLabel,
  linkTo,
  watchingActions,
  className = '',
}: MediaCardProps) {
  const [imgError, setImgError] = useState(false);
  const entry = useUserStore((s) => s.entries[makeMediaKey(item.mediaType, item.id)]);
  const toggleWatchlist = useUserStore((s) => s.toggleWatchlist);

  const cachedRatings = getCachedRating(makeMediaKey(item.mediaType, item.id));
  const imdbScore = item.imdbRating ?? cachedRatings?.imdbRating ?? null;
  const kpScore = item.kpRating ?? cachedRatings?.kpRating ?? null;
  const tmdbScore = item.voteAverage > 0 ? item.voteAverage : null;

  const isInWatchlist = entry?.status === 'watchlist';
  const posterUrl = !imgError ? getPosterUrl(item.posterPath, 'w500') : null;
  const primaryGenre = getPrimaryGenreLabel(item.genreIds);

  const handleToggleWatchlist = (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWatchlist(item);
  };

  const handleCompleteWatching = (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    watchingActions?.onComplete();
  };

  const handleRemoveWatching = (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    watchingActions?.onRemove();
  };

  return (
    <Link
      to={linkTo ?? `/watch/${item.mediaType}/${item.id}`}
      className={`group relative flex flex-col rounded-xl overflow-hidden cinema-card transition-all duration-200 hover:-translate-y-1 hover:border-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E53935] ${className}`}
    >
      {/* Poster container */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#10141D]">
        {posterUrl ? (
          <img
            src={posterUrl}
            alt={item.title}
            loading="lazy"
            decoding="async"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#171D2B] to-[#0E121A] p-4 text-center text-zinc-500">
            <Film className="h-9 w-9 opacity-40" />
            <span className="text-xs font-medium line-clamp-2 text-zinc-400">{item.title}</span>
          </div>
        )}

        {/* Top gradient for legible badges */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/80 via-black/35 to-transparent" />

        {/* Rating badges (top-left) */}
        <div className="absolute left-2 top-2 flex flex-col gap-1">
          {imdbScore !== null && (
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold backdrop-blur-md ${getRatingBadgeClasses(
                imdbScore
              )}`}
            >
              <span className="text-[#F5C518] font-bold">IMDb</span>
              <span>{formatRating(imdbScore)}</span>
            </span>
          )}
          {kpScore !== null ? (
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold backdrop-blur-md ${getRatingBadgeClasses(
                kpScore
              )}`}
            >
              <span className="text-[#FF6B00] font-bold">КП</span>
              <span>{formatRating(kpScore)}</span>
            </span>
          ) : (
            tmdbScore !== null && (
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold backdrop-blur-md ${getRatingBadgeClasses(
                  tmdbScore
                )}`}
              >
                <span className="text-[#01B4E4] font-bold">TMDb</span>
                <span>{formatRating(tmdbScore)}</span>
              </span>
            )
          )}
        </div>

        {/* Top-right action buttons: Continue Watching quick actions OR Quick Watchlist toggle */}
        {watchingActions ? (
          <div className="absolute right-2 top-2 z-10 flex items-center gap-1">
            <button
              type="button"
              onClick={handleCompleteWatching}
              title="Закончил просмотр"
              aria-label={`Закончил просмотр: ${item.title}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/70 text-emerald-300 backdrop-blur-md transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/85 hover:text-white"
            >
              <Check className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleRemoveWatching}
              title="Убрать из «Смотрю»"
              aria-label={`Убрать из «Смотрю»: ${item.title}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/70 text-zinc-200 backdrop-blur-md transition-colors hover:border-rose-400/60 hover:bg-rose-500/85 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleToggleWatchlist}
            title={isInWatchlist ? 'Убрать из листа ожидания' : 'Добавить в лист ожидания'}
            aria-label={isInWatchlist ? 'Убрать из листа ожидания' : 'Добавить в лист ожидания'}
            className={`absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-lg border backdrop-blur-md transition-colors ${
              isInWatchlist
                ? 'border-[#E53935]/60 bg-[#E53935] text-white'
                : 'border-white/15 bg-black/60 text-zinc-200 hover:bg-black/85 hover:text-white'
            }`}
          >
            {isInWatchlist ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          </button>
        )}

        {/* Hover play overlay on desktop */}
        <div className="pointer-events-none absolute inset-0 hidden items-center justify-center bg-black/30 opacity-0 transition-opacity duration-200 group-hover:opacity-100 md:flex">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#E53935]/95 text-white shadow-lg shadow-black/50">
            <Play className="h-5 w-5 fill-current ml-0.5" />
          </div>
        </div>

        {/* Bottom progress bar / series badge */}
        {progressLabel && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-2.5 pb-2 pt-6">
            <div className="inline-flex items-center gap-1 rounded bg-[#E53935] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
              {progressLabel}
            </div>
            {voiceoverLabel && (
              <p className="mt-1 truncate text-[11px] text-zinc-300">{voiceoverLabel}</p>
            )}
          </div>
        )}
      </div>

      {/* Metadata footer */}
      <div className="flex flex-1 flex-col justify-between p-2.5 sm:p-3">
        <h3 className="font-display text-sm font-semibold leading-snug text-zinc-100 line-clamp-2 group-hover:text-white">
          {item.title}
        </h3>
        <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-zinc-400">
          <span className="truncate">{primaryGenre}</span>
          <span className="shrink-0 font-medium text-zinc-500">
            {item.releaseYear || '—'}
          </span>
        </div>
      </div>
    </Link>
  );
}
