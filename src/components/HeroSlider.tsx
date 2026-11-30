import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type TouchEvent,
} from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Film,
  Flame,
  Play,
  Plus,
} from 'lucide-react';
import { getGenreName } from '../config/genres';
import { useExternalRatings } from '../hooks/useExternalRatings';
import { getBackdropUrl, getPosterUrl } from '../services/tmdb';
import { makeMediaKey, useUserStore } from '../store/useUserStore';
import type { MediaItem } from '../types/media';
import { formatRating, getRatingBadgeClasses } from '../utils/rating';

const AUTOPLAY_INTERVAL_MS = 8000;
const SWIPE_THRESHOLD_PX = 40;

export interface HeroSliderProps {
  items: MediaItem[];
  digitalIds: Set<string>;
}

export function HeroSlider({ items, digitalIds }: HeroSliderProps) {
  const entries = useUserStore((s) => s.entries);
  const toggleWatchlist = useUserStore((s) => s.toggleWatchlist);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isTouching, setIsTouching] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const slideCount = items.length;
  const safeIndex = slideCount > 0 ? activeIndex % slideCount : 0;
  const activeItem = items[safeIndex];
  const isPaused = isHovered || isFocused || isTouching;

  useEffect(() => {
    if (slideCount > 0 && activeIndex >= slideCount) {
      setActiveIndex(0);
    }
  }, [slideCount, activeIndex]);

  const goNext = useCallback(() => {
    if (slideCount <= 1) return;
    setActiveIndex((prev) => (prev + 1) % slideCount);
  }, [slideCount]);

  const goPrev = useCallback(() => {
    if (slideCount <= 1) return;
    setActiveIndex((prev) => (prev - 1 + slideCount) % slideCount);
  }, [slideCount]);

  // Reset the 8-second timer whenever activeIndex changes (manual click, swipe, or auto-advance)
  useEffect(() => {
    if (slideCount <= 1 || isPaused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slideCount);
    }, AUTOPLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [slideCount, isPaused, safeIndex]);

  const { data: heroRatings } = useExternalRatings({
    mediaType: activeItem?.mediaType ?? 'movie',
    tmdbId: activeItem?.id ?? 0,
    imdbId: activeItem?.imdbId,
    title: activeItem?.title,
    originalTitle: activeItem?.originalTitle,
    year: activeItem?.releaseYear,
    tmdbRating: activeItem?.voteAverage,
    fallbackImdbRating: activeItem?.imdbRating,
    fallbackKpRating: activeItem?.kpRating,
    fallbackKpId: activeItem?.kpId,
    enabled: Boolean(activeItem),
  });

  if (!activeItem) return null;

  const activeKey = makeMediaKey(activeItem.mediaType, activeItem.id);
  const isDigitalRelease = digitalIds.has(activeKey);
  const heroEntry = entries[activeKey];
  const heroInWatchlist = heroEntry?.status === 'watchlist';
  const heroImdb = heroRatings?.imdbRating ?? activeItem.imdbRating ?? null;
  const heroKp = heroRatings?.kpRating ?? activeItem.kpRating ?? null;
  const heroGenres = activeItem.genreIds
    .map((id) => getGenreName(id))
    .filter((name): name is string => Boolean(name))
    .slice(0, 3);

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (slideCount <= 1) return;
    const touch = e.touches[0];
    if (!touch) return;
    setIsTouching(true);
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    setIsTouching(false);
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || slideCount <= 1) return;

    const touch = e.changedTouches[0];
    if (!touch) return;

    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;

    // Only react to deliberate horizontal swipes so vertical page scroll stays untouched
    if (Math.abs(deltaX) >= SWIPE_THRESHOLD_PX && Math.abs(deltaX) > Math.abs(deltaY)) {
      if (deltaX < 0) {
        goNext();
      } else {
        goPrev();
      }
    }
  };

  const handleTouchCancel = () => {
    setIsTouching(false);
    touchStartRef.current = null;
  };

  const handleBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsFocused(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (slideCount <= 1) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    }
  };

  return (
    <section
      className="px-4 pt-3 sm:px-6 sm:pt-5 lg:px-8"
      aria-roledescription="carousel"
      aria-label="Горячие новинки"
    >
      <div
        className="group relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141821] shadow-2xl"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onFocus={() => setIsFocused(true)}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
      >
        {/* Crossfading Backdrops */}
        {items.map((item, idx) => {
          const backdropUrl = getBackdropUrl(item.backdropPath, 'original');
          if (!backdropUrl) return null;
          const isCurrent = idx === safeIndex;
          return (
            <img
              key={makeMediaKey(item.mediaType, item.id)}
              src={backdropUrl}
              alt={isCurrent ? item.title : ''}
              aria-hidden={!isCurrent}
              loading={isCurrent ? 'eager' : 'lazy'}
              className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ${
                isCurrent ? 'opacity-60 sm:opacity-70' : 'opacity-0'
              }`}
            />
          );
        })}

        {/* Cinematic Gradients */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B0D12] via-[#0B0D12]/80 to-transparent" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0D12] via-[#0B0D12]/35 to-transparent" />

        {/* Desktop Left / Right Arrow Buttons */}
        {slideCount > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Предыдущий слайд"
              className="absolute left-3.5 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white backdrop-blur-md transition-all hover:border-white/30 hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E53935] lg:flex"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Следующий слайд"
              className="absolute right-3.5 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white backdrop-blur-md transition-all hover:border-white/30 hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E53935] lg:flex"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}

        {/* Main Content + Desktop Thumbnails Rail */}
        <div className="relative z-10 flex min-h-[390px] flex-col justify-end p-5 sm:min-h-[460px] sm:p-8 lg:min-h-[520px] lg:flex-row lg:items-end lg:justify-between lg:gap-6 lg:px-16 lg:py-10 xl:gap-8 xl:px-20 xl:py-11">
          <div className="min-w-0 max-w-xl xl:max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              {isDigitalRelease ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#E53935] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                  <Film className="h-3 w-3" />
                  <span>Новинка в сети</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-zinc-950">
                  <Flame className="h-3 w-3" />
                  <span>Горячая новинка</span>
                </span>
              )}
              {activeItem.releaseYear && (
                <span className="rounded-md border border-white/15 bg-black/50 px-2 py-0.5 text-zinc-200 backdrop-blur-sm">
                  {activeItem.releaseYear}
                </span>
              )}
              {heroGenres.map((genre) => (
                <span
                  key={genre}
                  className="rounded-md border border-white/10 bg-black/45 px-2 py-0.5 text-zinc-300 backdrop-blur-sm"
                >
                  {genre}
                </span>
              ))}
            </div>

            <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-white sm:text-4xl xl:text-5xl">
              {activeItem.title}
            </h1>

            {/* Ratings Row */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {heroImdb !== null && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold backdrop-blur-md ${getRatingBadgeClasses(
                    heroImdb
                  )}`}
                >
                  <span className="text-[#F5C518]">IMDb</span>
                  <span>{formatRating(heroImdb)}</span>
                </span>
              )}
              {heroKp !== null && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold backdrop-blur-md ${getRatingBadgeClasses(
                    heroKp
                  )}`}
                >
                  <span className="text-[#FF6B00]">КП</span>
                  <span>{formatRating(heroKp)}</span>
                </span>
              )}
              {activeItem.voteAverage > 0 && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold backdrop-blur-md ${getRatingBadgeClasses(
                    activeItem.voteAverage
                  )}`}
                >
                  <span className="text-[#01B4E4]">TMDb</span>
                  <span>{formatRating(activeItem.voteAverage)}</span>
                </span>
              )}
            </div>

            {activeItem.overview && (
              <p className="mt-3.5 text-sm leading-relaxed text-zinc-300 line-clamp-3 sm:text-base">
                {activeItem.overview}
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-3 sm:mt-6">
              <Link
                to={`/watch/${activeItem.mediaType}/${activeItem.id}`}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#E53935] px-6 text-sm font-bold text-white shadow-lg shadow-[#E53935]/25 transition-colors hover:bg-[#F44336] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Смотреть</span>
              </Link>

              <button
                type="button"
                onClick={() => toggleWatchlist(activeItem)}
                className={`inline-flex h-12 items-center gap-2 rounded-xl border px-5 text-sm font-semibold backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E53935] ${
                  heroInWatchlist
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-white/15 bg-white/10 text-white hover:bg-white/15'
                }`}
              >
                {heroInWatchlist ? (
                  <>
                    <Check className="h-4 w-4" />
                    <span>В списке</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    <span>В список</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Desktop Mini-Poster Thumbnails (lg+) */}
          {slideCount > 1 && (
            <div
              className="hidden shrink-0 items-end gap-1.5 lg:flex xl:gap-2.5"
              aria-label="Выбор слайда"
            >
              {items.map((item, idx) => {
                const isCurrent = idx === safeIndex;
                const posterUrl = getPosterUrl(item.posterPath, 'w342');
                return (
                  <button
                    key={makeMediaKey(item.mediaType, item.id)}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`Показать слайд: ${item.title}`}
                    aria-current={isCurrent ? 'true' : undefined}
                    title={item.title}
                    className={`relative h-[68px] w-12 shrink-0 overflow-hidden rounded-lg bg-[#1B2130] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E53935] xl:h-20 xl:w-14 ${
                      isCurrent
                        ? 'scale-105 border-2 border-[#E53935] opacity-100 shadow-lg'
                        : 'border border-white/15 opacity-60 hover:scale-105 hover:border-white/35 hover:opacity-95'
                    }`}
                  >
                    {posterUrl ? (
                      <img
                        src={posterUrl}
                        alt={item.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center px-1 text-center text-[10px] font-bold text-zinc-300">
                        {item.title.slice(0, 12)}
                      </span>
                    )}
                    {isCurrent && (
                      <span
                        key={`thumb-progress-${safeIndex}`}
                        aria-hidden="true"
                        style={{ animationPlayState: isPaused ? 'paused' : 'running' }}
                        className="animate-hero-progress absolute inset-x-0 bottom-0 h-1 bg-[#E53935]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Mobile & Tablet Controls: Pill Indicators + Compact Arrows (< lg) */}
          {slideCount > 1 && (
            <div className="mt-5 flex items-center justify-between gap-3 lg:hidden">
              <div className="flex items-center gap-1.5" role="tablist" aria-label="Слайды">
                {items.map((item, idx) => {
                  const isCurrent = idx === safeIndex;
                  return (
                    <button
                      key={makeMediaKey(item.mediaType, item.id)}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      aria-label={`Слайд ${idx + 1}: ${item.title}`}
                      onClick={() => setActiveIndex(idx)}
                      className="flex h-8 items-center px-0.5 focus-visible:outline-none"
                    >
                      <span
                        className={`relative block h-1.5 overflow-hidden rounded-full transition-all duration-300 ${
                          isCurrent ? 'w-8 bg-white/25' : 'w-2.5 bg-white/30 hover:bg-white/50'
                        }`}
                      >
                        {isCurrent && (
                          <span
                            key={`pill-progress-${safeIndex}`}
                            style={{ animationPlayState: isPaused ? 'paused' : 'running' }}
                            className="animate-hero-progress absolute inset-0 rounded-full bg-[#E53935]"
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Предыдущий слайд (мобильная кнопка)"
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-black/50 text-white backdrop-blur-md transition-colors hover:border-white/30 hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E53935]"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Следующий слайд (мобильная кнопка)"
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-black/50 text-white backdrop-blur-md transition-colors hover:border-white/30 hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E53935]"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
