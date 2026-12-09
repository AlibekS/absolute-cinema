import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Play, RotateCcw } from 'lucide-react';
import { fetchHomePageDataLite } from '../../services/tmdb';
import type { MediaItem } from '../../types/media';
import { TvMediaGrid, type TvMediaGridItem } from '../components/TvMediaGrid';
import { useTvStore } from '../tvStore';
import { watchPath } from '../utils';

type HomeTabId = 'trending' | 'digital' | 'hero' | 'topTv' | 'anime' | 'topImdb';

const HOME_TABS: Array<{ id: HomeTabId; label: string }> = [
  { id: 'trending', label: 'В тренде' },
  { id: 'digital', label: 'Новинки в цифре' },
  { id: 'hero', label: 'Главное' },
  { id: 'topTv', label: 'Лучшие сериалы' },
  { id: 'anime', label: 'Аниме' },
  { id: 'topImdb', label: 'Топ IMDb' },
];

function mapMediaToGridItem(item: MediaItem): TvMediaGridItem {
  return {
    id: item.id,
    mediaType: item.mediaType,
    title: item.title,
    posterPath: item.posterPath,
    releaseYear: item.releaseYear,
    voteAverage: item.voteAverage,
    genreIds: item.genreIds,
    originalLanguage: item.originalLanguage,
  };
}

export function TvHomePage() {
  const navigate = useNavigate();
  // Вкладка хранится в адресе, чтобы «Назад» из фильма возвращал на неё.
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: HomeTabId = HOME_TABS.find((t) => t.id === rawTab)?.id ?? 'trending';
  const setActiveTab = (tab: HomeTabId) => {
    setSearchParams(tab === 'trending' ? {} : { tab }, { replace: true });
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['home-page'],
    queryFn: fetchHomePageDataLite,
    staleTime: 1000 * 60 * 10,
  });

  const entries = useTvStore((s) => s.entries);
  const continueEntries = useMemo(
    () =>
      Object.values(entries)
        .filter((e) => e.status === 'watching')
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 6),
    [entries]
  );

  const activeItems = useMemo<TvMediaGridItem[]>(() => {
    if (!data) return [];
    let raw: MediaItem[] = [];
    switch (activeTab) {
      case 'digital':
        raw = data.digitalReleases;
        break;
      case 'hero':
        raw = data.heroItems;
        break;
      case 'topTv':
        raw = data.topTv;
        break;
      case 'anime':
        raw = data.anime;
        break;
      case 'topImdb':
        raw = data.topImdb;
        break;
      case 'trending':
      default:
        raw = data.trending;
        break;
    }
    const seen = new Set<string>();
    const unique: TvMediaGridItem[] = [];
    for (let i = 0; i < raw.length; i += 1) {
      const item = raw[i];
      const key = `${item.mediaType}:${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(mapMediaToGridItem(item));
      if (unique.length >= 20) break;
    }
    return unique;
  }, [data, activeTab]);

  return (
    <main className="tv-page">
      {data?.isDemoMode && (
        <div className="tv-alert tv-alert--info">
          Демо-режим: ключ TMDb не задан в сборке, показаны встроенные подборки.
        </div>
      )}

      {continueEntries.length > 0 && (
        <section className="tv-section" aria-label="Продолжить просмотр">
          <div className="tv-section__head">
            <h2 className="tv-section__title">Продолжить просмотр</h2>
          </div>
          <div className="tv-continue-strip">
            {continueEntries.map((entry) => (
              <button
                key={entry.key}
                type="button"
                className="tv-continue-btn"
                onClick={() =>
                  navigate(
                    watchPath(
                      entry.mediaType,
                      entry.id,
                      entry.mediaType === 'tv' ? entry.season : undefined,
                      entry.mediaType === 'tv' ? entry.episode : undefined
                    )
                  )
                }
              >
                <span className="tv-continue-btn__icon" aria-hidden="true">
                  <Play size={16} fill="currentColor" />
                </span>
                <span className="tv-continue-btn__info">
                  <span className="tv-continue-btn__title">{entry.title}</span>
                  <span className="tv-continue-btn__sub">
                    {entry.mediaType === 'tv'
                      ? `Сезон ${entry.season} · Серия ${entry.episode}`
                      : 'Фильм'}
                    {entry.voiceover ? ` · ${entry.voiceover}` : ''}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="tv-section">
        <div className="tv-tabs" role="tablist" aria-label="Подборки">
          {HOME_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`tv-chip ${activeTab === tab.id ? 'is-active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {isError && !data ? (
          <div className="tv-empty">
            <p>Не удалось загрузить подборки. Проверьте подключение к интернету.</p>
            <button
              type="button"
              className="tv-btn tv-btn--primary"
              onClick={() => void refetch()}
            >
              <RotateCcw size={18} />
              <span className="tv-btn__text">Повторить</span>
            </button>
          </div>
        ) : (
          <TvMediaGrid items={activeItems} isLoading={isLoading} maxItems={20} />
        )}
      </section>
    </main>
  );
}
