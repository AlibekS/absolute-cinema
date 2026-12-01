import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bookmark,
  Calendar,
  ChevronDown,
  Clock,
  Film,
  Globe,
  Heart,
  Layers,
  Play,
  User as UserIcon,
} from 'lucide-react';
import { DemoModeBanner } from '../components/DemoModeBanner';
import { MediaCarousel } from '../components/MediaCarousel';
import { TrailerModal } from '../components/TrailerModal';
import { VideoPlayer } from '../components/VideoPlayer';
import { WatchOrderSection } from '../components/WatchOrderSection';
import { WATCH_STATUS_META, WATCH_STATUS_ORDER } from '../config/genres';
import { useExternalRatings } from '../hooks/useExternalRatings';
import { useFranchiseWatchOrder } from '../hooks/useFranchiseWatchOrder';
import {
  fetchMediaDetails,
  getBackdropUrl,
  getPosterUrl,
  getProfileUrl,
} from '../services/tmdb';
import { makeMediaKey, useUserStore } from '../store/useUserStore';
import type { MediaType, VideoTrailer, WatchStatus } from '../types/media';
import {
  formatRating,
  formatRuntime,
  getRatingBadgeClasses,
  getRatingTextColor,
} from '../utils/rating';
import { formatReleaseDateRu, isUnreleasedMedia } from '../utils/release';

function parsePositiveSeason(raw: string | null): number | null {
  if (!raw) return null;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) return null;
  return parsed;
}

export function WatchPage() {
  const { type, id } = useParams<{ type: string; id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const mediaType: MediaType = type === 'tv' ? 'tv' : 'movie';
  const numericId = Number(id);
  const shouldResumeScroll = searchParams.get('resume') === '1';
  const urlSeasonParam = mediaType === 'tv' ? parsePositiveSeason(searchParams.get('season')) : null;

  const [activeTrailer, setActiveTrailer] = useState<VideoTrailer | null>(null);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [requestedSeason, setRequestedSeason] = useState<{ season: number; nonce: number } | null>(
    () => (urlSeasonParam !== null ? { season: urlSeasonParam, nonce: 1 } : null)
  );
  const resumeScrolledKeyRef = useRef<string | null>(null);
  const seasonNonceRef = useRef(1);

  const entry = useUserStore((s) => s.entries[makeMediaKey(mediaType, numericId)]);
  const setMediaStatus = useUserStore((s) => s.setMediaStatus);
  const toggleFavorite = useUserStore((s) => s.toggleFavorite);
  const setPersonalRating = useUserStore((s) => s.setPersonalRating);

  useEffect(() => {
    if (!shouldResumeScroll) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    setStatusMenuOpen(false);
  }, [mediaType, numericId, shouldResumeScroll]);

  useEffect(() => {
    if (urlSeasonParam !== null) {
      seasonNonceRef.current += 1;
      setRequestedSeason({ season: urlSeasonParam, nonce: seasonNonceRef.current });
    } else {
      setRequestedSeason(null);
    }
  }, [mediaType, numericId, urlSeasonParam]);

  const handleSelectSeason = useCallback(
    (seasonNumber: number) => {
      seasonNonceRef.current += 1;
      setRequestedSeason({ season: seasonNumber, nonce: seasonNonceRef.current });
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set('season', String(seasonNumber));
      setSearchParams(nextParams, { replace: true });
      window.requestAnimationFrame(() => {
        document
          .getElementById('video-player-section')
          ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      });
    },
    [searchParams, setSearchParams]
  );

  const { data, isLoading, isError } = useQuery({
    queryKey: ['media-details', mediaType, numericId],
    queryFn: () => fetchMediaDetails(mediaType, numericId),
    enabled: Number.isFinite(numericId) && numericId > 0,
    staleTime: 1000 * 60 * 20,
  });

  const details = data?.details;

  const { data: extRatings, isLoading: isExtRatingsLoading } = useExternalRatings({
    mediaType,
    tmdbId: numericId,
    imdbId: details?.imdbId,
    title: details?.title,
    originalTitle: details?.originalTitle,
    year: details?.releaseYear,
    tmdbRating: details?.voteAverage,
    fallbackImdbRating: details?.imdbRating,
    fallbackKpRating: details?.kpRating,
    fallbackKpId: details?.kpId,
    enabled: Boolean(details),
  });

  const { data: franchiseOrder } = useFranchiseWatchOrder({
    details,
    kpId: extRatings?.kpId ?? details?.kpId ?? null,
    isKpLoading: isExtRatingsLoading,
  });

  useEffect(() => {
    if (details?.title) {
      document.title = `${details.title} (${details.releaseYear || ''}) — Absolute Cinema`;
    }
    return () => {
      document.title = 'Absolute Cinema — Фильмы, сериалы и аниме онлайн';
    };
  }, [details?.title, details?.releaseYear]);

  useEffect(() => {
    const key = `${mediaType}:${numericId}`;
    if (!shouldResumeScroll) {
      resumeScrolledKeyRef.current = null;
      return;
    }
    if (!details || resumeScrolledKeyRef.current === key) return;
    resumeScrolledKeyRef.current = key;
    window.requestAnimationFrame(() => {
      document
        .getElementById('video-player-section')
        ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    });
  }, [shouldResumeScroll, details, mediaType, numericId]);

  if (isLoading) {
    return (
      <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="h-80 w-full animate-pulse rounded-2xl bg-[#141821]" />
        <div className="aspect-video w-full animate-pulse rounded-2xl bg-[#141821]" />
      </div>
    );
  }

  if (isError || !details) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-white">
          Тайтл не найден
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Не удалось загрузить информацию о фильме или сериале.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex h-11 items-center rounded-xl bg-[#E53935] px-5 text-sm font-bold text-white hover:bg-[#F44336]"
        >
          На главную
        </Link>
      </div>
    );
  }

  const backdropUrl = getBackdropUrl(details.backdropPath, 'original');
  const posterUrl = getPosterUrl(details.posterPath, 'w500');
  const imdbScore = extRatings?.imdbRating ?? details.imdbRating ?? null;
  const kpScore = extRatings?.kpRating ?? details.kpRating ?? null;
  const kpId = extRatings?.kpId ?? details.kpId ?? null;
  const tmdbScore = details.voteAverage > 0 ? details.voteAverage : null;
  const mainTrailer = details.videos[0] ?? null;
  const isUnreleased = isUnreleasedMedia(details);
  const premiereDateLabel = formatReleaseDateRu(details.releaseDate);

  const mediaPayload = {
    id: details.id,
    mediaType: details.mediaType,
    title: details.title,
    originalTitle: details.originalTitle,
    posterPath: details.posterPath,
    releaseYear: details.releaseYear,
    imdbRating: imdbScore,
    kpRating: kpScore,
    tmdbRating: tmdbScore,
  };

  const currentStatusMeta = entry?.status ? WATCH_STATUS_META[entry.status] : null;
  const relatedItems =
    details.recommendations.length > 0 ? details.recommendations : details.similar;

  return (
    <div className="space-y-8 pb-8">
      <DemoModeBanner />

      {/* Backdrop Header + Metadata */}
      <section className="relative border-b border-white/[0.06] bg-[#0D1017]">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {backdropUrl && (
            <img
              src={backdropUrl}
              alt=""
              aria-hidden="true"
              className="h-full w-full object-cover object-top opacity-25 blur-[2px]"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D12] via-[#0B0D12]/80 to-[#0B0D12]/50" />
        </div>

        <div className="relative mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div className="flex flex-col gap-6 md:flex-row md:gap-8">
            {/* Poster */}
            <div className="mx-auto w-48 shrink-0 sm:w-56 md:mx-0 md:w-64 lg:w-72">
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#141821] shadow-2xl shadow-black/70">
                <div className="aspect-[2/3] w-full">
                  {posterUrl ? (
                    <img
                      src={posterUrl}
                      alt={details.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-zinc-600">
                      <Film className="h-12 w-12" />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Info Column */}
            <div className="flex min-w-0 flex-1 flex-col justify-between">
              <div>
                {/* Title & Original Title */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-zinc-200">
                    {details.mediaType === 'tv' ? 'Сериал' : 'Фильм'}
                  </span>
                  {details.certification && (
                    <span className="rounded-md border border-white/15 px-2 py-0.5 text-[11px] font-bold text-zinc-300">
                      {details.certification}
                    </span>
                  )}
                  {isUnreleased && (
                    <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                      {premiereDateLabel ? `Скоро выйдет · ${premiereDateLabel}` : 'Скоро выйдет'}
                    </span>
                  )}
                </div>

                <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl lg:text-4xl">
                  {details.title}
                </h1>

                {details.originalTitle && details.originalTitle !== details.title && (
                  <p className="mt-1 text-sm font-medium text-zinc-400">
                    {details.originalTitle}
                  </p>
                )}

                {details.tagline && (
                  <p className="mt-2 text-sm italic text-zinc-400">«{details.tagline}»</p>
                )}

                {/* Meta chips */}
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-300 sm:text-sm">
                  {details.releaseYear && (
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-4 w-4 text-zinc-500" />
                      {details.releaseYear}
                    </span>
                  )}
                  {details.countries.length > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Globe className="h-4 w-4 text-zinc-500" />
                      {details.countries.slice(0, 2).join(', ')}
                    </span>
                  )}
                  {details.runtime != null && details.runtime > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-zinc-500" />
                      {details.mediaType === 'tv'
                        ? `~${details.runtime} мин / серия`
                        : formatRuntime(details.runtime)}
                    </span>
                  )}
                  {details.mediaType === 'tv' && (details.numberOfSeasons ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="h-4 w-4 text-zinc-500" />
                      {details.numberOfSeasons} сез.
                      {details.numberOfEpisodes ? ` · ${details.numberOfEpisodes} сер.` : ''}
                    </span>
                  )}
                </div>

                {/* Genres */}
                {details.genres.length > 0 && (
                  <div className="mt-3.5 flex flex-wrap gap-1.5">
                    {details.genres.map((genre) => (
                      <Link
                        key={genre.id}
                        to={`/catalog?category=${details.mediaType}&genres=${genre.id}`}
                        className="rounded-lg border border-white/10 bg-[#141821]/90 px-2.5 py-1 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                      >
                        {genre.name}
                      </Link>
                    ))}
                  </div>
                )}

                {/* 3 Ratings Block: IMDb, KP, TMDb */}
                <div className="mt-5 grid grid-cols-3 gap-2.5 sm:max-w-md">
                  <div className="rounded-xl border border-white/[0.08] bg-[#141821]/90 p-3 text-center">
                    <div className="text-[11px] font-extrabold tracking-wider text-[#F5C518]">
                      IMDb
                    </div>
                    <div
                      className={`mt-1 font-display text-xl font-extrabold ${getRatingTextColor(
                        imdbScore
                      )}`}
                    >
                      {formatRating(imdbScore)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#141821]/90 p-3 text-center">
                    <div className="text-[11px] font-extrabold tracking-wider text-[#FF6B00]">
                      Кинопоиск
                    </div>
                    <div
                      className={`mt-1 font-display text-xl font-extrabold ${getRatingTextColor(
                        kpScore
                      )}`}
                    >
                      {formatRating(kpScore)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#141821]/90 p-3 text-center">
                    <div className="text-[11px] font-extrabold tracking-wider text-[#01B4E4]">
                      TMDb
                    </div>
                    <div
                      className={`mt-1 font-display text-xl font-extrabold ${getRatingTextColor(
                        tmdbScore
                      )}`}
                    >
                      {formatRating(tmdbScore)}
                    </div>
                  </div>
                </div>

                {/* Action Buttons: Watch / Status Dropdown / Favorite / Trailer */}
                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  <a
                    href="#video-player-section"
                    onClick={(e) => {
                      e.preventDefault();
                      document
                        .getElementById('video-player-section')
                        ?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#E53935] px-5 text-sm font-bold text-white shadow-lg shadow-[#E53935]/20 transition-colors hover:bg-[#F44336]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>
                      {isUnreleased
                        ? 'Смотреть трейлер'
                        : entry?.status === 'watching'
                          ? details.mediaType === 'tv'
                            ? `Продолжить · С${entry.season} Э${entry.episode}`
                            : 'Продолжить'
                          : 'Смотреть'}
                    </span>
                  </a>

                  {/* Status Dropdown */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setStatusMenuOpen((prev) => !prev)}
                      className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors ${
                        currentStatusMeta
                          ? currentStatusMeta.badgeClass
                          : 'border-white/15 bg-[#141821] text-zinc-100 hover:border-white/25'
                      }`}
                    >
                      <Bookmark className="h-4 w-4" />
                      <span>{currentStatusMeta ? currentStatusMeta.label : 'В список'}</span>
                      <ChevronDown className="h-4 w-4 opacity-70" />
                    </button>

                    {statusMenuOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setStatusMenuOpen(false)}
                          aria-hidden="true"
                        />
                        <div className="absolute left-0 top-12 z-30 w-52 overflow-hidden rounded-xl border border-white/10 bg-[#141821] p-1 shadow-2xl shadow-black/80">
                          {WATCH_STATUS_ORDER.map((status: WatchStatus) => {
                            const meta = WATCH_STATUS_META[status];
                            const active = entry?.status === status;
                            return (
                              <button
                                key={status}
                                type="button"
                                onClick={() => {
                                  setMediaStatus(mediaPayload, active ? null : status);
                                  setStatusMenuOpen(false);
                                }}
                                className={`flex min-h-[44px] w-full items-center justify-between rounded-lg px-3 text-left text-sm font-medium transition-colors ${
                                  active
                                    ? 'bg-white/10 text-white'
                                    : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                                }`}
                              >
                                <span className={meta.colorClass}>{meta.label}</span>
                                {active && <span className="text-xs text-zinc-400">✓</span>}
                              </button>
                            );
                          })}
                          {entry?.status && (
                            <button
                              type="button"
                              onClick={() => {
                                setMediaStatus(mediaPayload, null);
                                setStatusMenuOpen(false);
                              }}
                              className="mt-1 flex min-h-[44px] w-full items-center rounded-lg border-t border-white/[0.06] px-3 text-left text-xs font-medium text-zinc-400 hover:bg-white/5 hover:text-rose-300"
                            >
                              Убрать из списков
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Favorite Heart Button */}
                  <button
                    type="button"
                    onClick={() => toggleFavorite(mediaPayload)}
                    aria-label={entry?.isFavorite ? 'Убрать из избранного' : 'В избранное'}
                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors ${
                      entry?.isFavorite
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                        : 'border-white/15 bg-[#141821] text-zinc-200 hover:border-white/25'
                    }`}
                  >
                    <Heart
                      className={`h-4 w-4 ${entry?.isFavorite ? 'fill-current text-rose-400' : ''}`}
                    />
                    <span className="hidden sm:inline">Избранное</span>
                  </button>

                  {/* Trailer Button */}
                  {mainTrailer && (
                    <button
                      type="button"
                      onClick={() => setActiveTrailer(mainTrailer)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#141821] px-4 text-sm font-semibold text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                    >
                      <Play className="h-4 w-4 text-[#E53935]" />
                      <span>Трейлер</span>
                    </button>
                  )}
                </div>

                {/* Personal Rating 1..10 */}
                <div className="mt-5 rounded-xl border border-white/[0.07] bg-[#141821]/85 p-3.5">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-300">Ваша личная оценка</span>
                    {entry?.personalRating ? (
                      <button
                        type="button"
                        onClick={() => setPersonalRating(mediaPayload, null)}
                        className="text-zinc-400 hover:text-rose-300"
                      >
                        Сбросить ({entry.personalRating}/10)
                      </button>
                    ) : (
                      <span className="text-zinc-500">Не оценено</span>
                    )}
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10 sm:gap-1">
                    {Array.from({ length: 10 }, (_, idx) => {
                      const score = idx + 1;
                      const isSelected = entry?.personalRating === score;
                      const isFilled = (entry?.personalRating ?? 0) >= score;
                      return (
                        <button
                          key={score}
                          type="button"
                          onClick={() =>
                            setPersonalRating(mediaPayload, isSelected ? null : score)
                          }
                          className={`flex h-11 items-center justify-center rounded-lg border text-xs font-bold transition-colors sm:h-9 ${
                            isSelected
                              ? 'border-[#F5C518] bg-[#F5C518] text-black'
                              : isFilled
                              ? 'border-[#F5C518]/35 bg-[#F5C518]/15 text-[#F5C518]'
                              : 'border-white/10 bg-[#0B0D12] text-zinc-400 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          {score}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Overview & Director */}
                {details.overview && (
                  <p className="mt-5 text-sm leading-relaxed text-zinc-300 sm:text-base">
                    {details.overview}
                  </p>
                )}

                {details.director && (
                  <p className="mt-3 text-xs text-zinc-400 sm:text-sm">
                    <span className="text-zinc-500">Режиссёр / Создатель:</span>{' '}
                    <span className="font-semibold text-zinc-200">{details.director}</span>
                  </p>
                )}

                {/* Franchise Watch Order Accordion */}
                <WatchOrderSection
                  franchise={franchiseOrder}
                  currentMediaType={details.mediaType}
                  currentId={details.id}
                  activeSeason={requestedSeason?.season ?? entry?.season ?? 1}
                  onSelectSeason={details.mediaType === 'tv' ? handleSelectSeason : undefined}
                />
              </div>
            </div>
          </div>

          {/* Clickable Cast Strip */}
          {details.cast.length > 0 && (
            <div className="mt-7">
              <h2 className="mb-3 font-display text-sm font-bold uppercase tracking-wider text-zinc-400">
                В главных ролях
              </h2>
              <div className="carousel-scroll flex gap-2.5 overflow-x-auto pb-1">
                {details.cast.map((actor) => {
                  const avatar = getProfileUrl(actor.profilePath);
                  return (
                    <button
                      key={actor.id}
                      type="button"
                      onClick={() =>
                        navigate(
                          `/search?person=${actor.id}&name=${encodeURIComponent(actor.name)}`
                        )
                      }
                      className="carousel-item flex w-36 shrink-0 items-center gap-2.5 rounded-xl border border-white/[0.07] bg-[#141821] p-2 text-left transition-colors hover:border-white/20 hover:bg-[#1B2130]"
                    >
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-[#0B0D12]">
                        {avatar ? (
                          <img
                            src={avatar}
                            alt={actor.name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-zinc-500">
                            <UserIcon className="h-4 w-4" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-zinc-100">
                          {actor.name}
                        </p>
                        {actor.character && (
                          <p className="truncate text-[11px] text-zinc-400">
                            {actor.character}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Video Player Block */}
      <div className="px-4 sm:px-6 lg:px-8">
        <VideoPlayer
          details={details}
          kpId={kpId}
          isKpLoading={isExtRatingsLoading}
          imdbRating={imdbScore}
          kpRating={kpScore}
          requestedSeason={requestedSeason}
        />
      </div>

      {/* Similar / Recommended */}
      {relatedItems.length > 0 && (
        <MediaCarousel
          title={details.mediaType === 'tv' ? 'Похожие сериалы' : 'Похожие фильмы'}
          items={relatedItems}
          icon={
            <span
              className={`inline-flex h-5 w-5 items-center justify-center rounded text-[11px] font-bold border ${getRatingBadgeClasses(
                7.5
              )}`}
            >
              ★
            </span>
          }
        />
      )}

      {/* YouTube Trailer Modal */}
      <TrailerModal trailer={activeTrailer} onClose={() => setActiveTrailer(null)} />
    </div>
  );
}
