import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  Check,
  Clock,
  Flame,
  Play,
  Plus,
  Sparkles,
  TrendingUp,
  Tv,
} from 'lucide-react';
import { DemoModeBanner } from '../components/DemoModeBanner';
import { MediaCarousel } from '../components/MediaCarousel';
import { getGenreName } from '../config/genres';
import { useExternalRatings } from '../hooks/useExternalRatings';
import { fetchHomePageData, getBackdropUrl } from '../services/tmdb';
import { makeMediaKey, useUserStore } from '../store/useUserStore';
import type { MediaItem } from '../types/media';
import { formatRating, getRatingBadgeClasses } from '../utils/rating';

export function HomePage() {
  const entries = useUserStore((s) => s.entries);
  const toggleWatchlist = useUserStore((s) => s.toggleWatchlist);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['home-page'],
    queryFn: fetchHomePageData,
    staleTime: 1000 * 60 * 15,
  });

  const hero = data?.hero;

  const { data: heroRatings } = useExternalRatings({
    mediaType: hero?.mediaType ?? 'movie',
    tmdbId: hero?.id ?? 0,
    imdbId: hero?.imdbId,
    title: hero?.title,
    originalTitle: hero?.originalTitle,
    year: hero?.releaseYear,
    tmdbRating: hero?.voteAverage,
    fallbackImdbRating: hero?.imdbRating,
    fallbackKpRating: hero?.kpRating,
    fallbackKpId: hero?.kpId,
    enabled: Boolean(hero),
  });

  const continueWatchingItems = useMemo(() => {
    const watching = Object.values(entries)
      .filter((e) => e.status === 'watching')
      .sort((a, b) => b.updatedAt - a.updatedAt);

    return watching.map(
      (e): { media: MediaItem; progressLabel: string; voiceoverLabel?: string } => ({
        media: {
          id: e.id,
          mediaType: e.mediaType,
          title: e.title,
          originalTitle: e.originalTitle,
          overview: '',
          posterPath: e.posterPath,
          backdropPath: null,
          releaseDate: e.releaseYear ? `${e.releaseYear}-01-01` : '',
          releaseYear: e.releaseYear,
          voteAverage: e.tmdbRating ?? 0,
          voteCount: 0,
          genreIds: [],
          imdbRating: e.imdbRating,
          kpRating: e.kpRating,
        },
        progressLabel:
          e.mediaType === 'tv' ? `S${e.season} · E${e.episode}` : 'Продолжить',
        voiceoverLabel: e.voiceover || undefined,
      })
    );
  }, [entries]);

  if (isLoading) {
    return (
      <div className="space-y-8 px-4 py-6 sm:px-6 lg:px-8">
        <div className="h-[420px] w-full animate-pulse rounded-2xl bg-[#141821] sm:h-[500px]" />
        {[1, 2, 3].map((row) => (
          <div key={row} className="space-y-3">
            <div className="h-6 w-48 animate-pulse rounded bg-[#141821]" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
              {[1, 2, 3, 4, 5, 6].map((card) => (
                <div
                  key={card}
                  className="aspect-[2/3] animate-pulse rounded-xl bg-[#141821]"
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (isError || !data || !hero) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-white">
          Не удалось загрузить каталог
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Проверьте подключение к сети или API-ключ TMDb в настройках профиля.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => void refetch()}
            className="h-11 rounded-xl bg-[#E53935] px-5 text-sm font-bold text-white hover:bg-[#F44336]"
          >
            Повторить
          </button>
          <Link
            to="/profile?tab=settings"
            className="inline-flex h-11 items-center rounded-xl border border-white/10 bg-[#141821] px-5 text-sm font-semibold text-zinc-200 hover:bg-[#1B2130]"
          >
            Настройки API
          </Link>
        </div>
      </div>
    );
  }

  const heroBackdrop = getBackdropUrl(hero.backdropPath, 'original');
  const heroEntry = entries[makeMediaKey(hero.mediaType, hero.id)];
  const heroInWatchlist = heroEntry?.status === 'watchlist';
  const heroImdb = heroRatings?.imdbRating ?? hero.imdbRating ?? null;
  const heroKp = heroRatings?.kpRating ?? hero.kpRating ?? null;
  const heroGenres = hero.genreIds
    .map((id) => getGenreName(id))
    .filter((name): name is string => Boolean(name))
    .slice(0, 3);

  const progressMap = new Map(
    continueWatchingItems.map((item) => [
      makeMediaKey(item.media.mediaType, item.media.id),
      { progressLabel: item.progressLabel, voiceoverLabel: item.voiceoverLabel },
    ])
  );

  return (
    <div className="space-y-8 pb-6 sm:space-y-10">
      <DemoModeBanner />

      {/* Hero Section */}
      <section className="px-4 pt-3 sm:px-6 sm:pt-5 lg:px-8">
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#141821] shadow-2xl">
          {heroBackdrop && (
            <img
              src={heroBackdrop}
              alt={hero.title}
              className="absolute inset-0 h-full w-full object-cover object-center opacity-60 sm:opacity-70"
            />
          )}
          {/* Cinematic Gradients */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#0B0D12] via-[#0B0D12]/80 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D12] via-[#0B0D12]/30 to-transparent" />

          <div className="relative flex min-h-[380px] flex-col justify-end p-5 sm:min-h-[460px] sm:p-8 lg:min-h-[520px] lg:p-12">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="rounded-md bg-[#E53935] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                  Тренд недели
                </span>
                {hero.releaseYear && (
                  <span className="rounded-md border border-white/15 bg-black/50 px-2 py-0.5 text-zinc-200 backdrop-blur-sm">
                    {hero.releaseYear}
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

              <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
                {hero.title}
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
                {hero.voteAverage > 0 && (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold backdrop-blur-md ${getRatingBadgeClasses(
                      hero.voteAverage
                    )}`}
                  >
                    <span className="text-[#01B4E4]">TMDb</span>
                    <span>{formatRating(hero.voteAverage)}</span>
                  </span>
                )}
              </div>

              {hero.overview && (
                <p className="mt-3.5 text-sm leading-relaxed text-zinc-300 line-clamp-3 sm:text-base">
                  {hero.overview}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  to={`/watch/${hero.mediaType}/${hero.id}`}
                  className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#E53935] px-6 text-sm font-bold text-white shadow-lg shadow-[#E53935]/25 transition-colors hover:bg-[#F44336]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Смотреть</span>
                </Link>

                <button
                  type="button"
                  onClick={() => toggleWatchlist(hero)}
                  className={`inline-flex h-12 items-center gap-2 rounded-xl border px-5 text-sm font-semibold backdrop-blur-md transition-colors ${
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
          </div>
        </div>
      </section>

      {/* Continue Watching Row (only when user has active items) */}
      {continueWatchingItems.length > 0 && (
        <MediaCarousel
          title="Продолжить просмотр"
          subtitle="Ваши текущие фильмы и сериалы с сохранённой серией и озвучкой"
          items={continueWatchingItems.map((i) => i.media)}
          seeAllTo="/profile"
          icon={<Clock className="h-5 w-5 text-[#E53935]" />}
          getCardExtras={(item) =>
            progressMap.get(makeMediaKey(item.mediaType, item.id)) ?? {}
          }
        />
      )}

      {/* Thematic Carousels */}
      <MediaCarousel
        title="Популярное сейчас"
        items={data.trending}
        seeAllTo="/catalog?category=all&sort=popularity.desc"
        icon={<Flame className="h-5 w-5 text-[#E53935]" />}
      />

      <MediaCarousel
        title="Новинки кино"
        items={data.nowPlaying}
        seeAllTo="/catalog?category=movie&sort=primary_release_date.desc"
        icon={<TrendingUp className="h-5 w-5 text-sky-400" />}
      />

      <MediaCarousel
        title="Топ сериалов"
        items={data.topTv}
        seeAllTo="/catalog?category=tv&sort=vote_average.desc"
        icon={<Tv className="h-5 w-5 text-emerald-400" />}
      />

      <MediaCarousel
        title="Аниме"
        items={data.anime}
        seeAllTo="/catalog?category=anime&sort=popularity.desc"
        icon={<Sparkles className="h-5 w-5 text-amber-400" />}
      />

      <MediaCarousel
        title="Высокий рейтинг IMDb"
        items={data.topImdb}
        seeAllTo="/catalog?category=movie&sort=vote_average.desc&minRating=8"
        icon={<Award className="h-5 w-5 text-[#F5C518]" />}
      />
    </div>
  );
}
