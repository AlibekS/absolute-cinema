import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  Clock,
  Flame,
  PlayCircle,
  Sparkles,
  TrendingUp,
  Tv,
} from 'lucide-react';
import { DemoModeBanner } from '../components/DemoModeBanner';
import { HeroSlider } from '../components/HeroSlider';
import { MediaCarousel } from '../components/MediaCarousel';
import { fetchHomePageData } from '../services/tmdb';
import { makeMediaKey, useUserStore } from '../store/useUserStore';
import type { MediaItem } from '../types/media';

export function HomePage() {
  const entries = useUserStore((s) => s.entries);
  const setMediaStatus = useUserStore((s) => s.setMediaStatus);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['home-page'],
    queryFn: fetchHomePageData,
    staleTime: 1000 * 60 * 15,
  });

  const digitalIds = useMemo(
    () =>
      new Set(
        (data?.digitalReleases ?? []).map((item) => makeMediaKey(item.mediaType, item.id))
      ),
    [data?.digitalReleases]
  );

  const continueWatchingItems = useMemo(() => {
    const watching = Object.values(entries)
      .filter((e) => e.status === 'watching')
      .sort((a, b) => b.updatedAt - a.updatedAt);

    return watching.map(
      (
        e
      ): {
        media: MediaItem;
        progressLabel: string;
        voiceoverLabel?: string;
        linkTo: string;
        entryPayload: {
          id: number;
          mediaType: MediaItem['mediaType'];
          title: string;
          originalTitle: string;
          posterPath: string | null;
          releaseYear: string;
        };
      } => ({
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
          e.mediaType === 'tv' ? `Сезон ${e.season} · Серия ${e.episode}` : 'Смотрю',
        voiceoverLabel: e.voiceover || undefined,
        linkTo: `/watch/${e.mediaType}/${e.id}?resume=1`,
        entryPayload: {
          id: e.id,
          mediaType: e.mediaType,
          title: e.title,
          originalTitle: e.originalTitle,
          posterPath: e.posterPath,
          releaseYear: e.releaseYear,
        },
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

  const heroItems = data?.heroItems?.length ? data.heroItems : data?.hero ? [data.hero] : [];

  if (isError || !data || heroItems.length === 0) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-white">
          Не удалось загрузить каталог
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Проверьте подключение к сети и попробуйте обновить страницу.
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
            to="/catalog"
            className="inline-flex h-11 items-center rounded-xl border border-white/10 bg-[#141821] px-5 text-sm font-semibold text-zinc-200 hover:bg-[#1B2130]"
          >
            Открыть каталог
          </Link>
        </div>
      </div>
    );
  }

  const progressMap = new Map(
    continueWatchingItems.map((item) => [
      makeMediaKey(item.media.mediaType, item.media.id),
      {
        progressLabel: item.progressLabel,
        voiceoverLabel: item.voiceoverLabel,
        linkTo: item.linkTo,
        watchingActions: {
          onComplete: () => setMediaStatus(item.entryPayload, 'completed'),
          onRemove: () => setMediaStatus(item.entryPayload, null),
        },
      },
    ])
  );

  return (
    <div className="space-y-8 pb-6 sm:space-y-10">
      <DemoModeBanner />

      {/* Interactive Hero Slider */}
      <HeroSlider items={heroItems} digitalIds={digitalIds} />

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

      {/* Digital Releases ("Новые фильмы в сети") */}
      <MediaCarousel
        title="Новые фильмы в сети"
        subtitle="Свежие цифровые релизы, уже доступные в хорошем качестве"
        items={data.digitalReleases}
        seeAllTo="/catalog?category=movie&sort=primary_release_date.desc"
        icon={<PlayCircle className="h-5 w-5 text-emerald-400" />}
      />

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
