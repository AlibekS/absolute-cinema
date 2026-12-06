import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { fetchHomePageData } from '../../services/tmdb';
import { useUserStore } from '../../store/useUserStore';
import type { MediaItem, UserMediaEntry } from '../../types/media';
import { Backdrop } from '../components/Backdrop';
import { ScreenKeyContext, TvButton, TvCard, TvRow } from '../components/Focusables';
import { InfoPanel } from '../components/InfoPanel';
import { MediaRow, SkeletonRow } from '../components/MediaRow';
import { ScrollColumn } from '../components/ScrollColumn';
import { useInitialFocus } from '../hooks';
import { playPath, tmdbImage } from '../utils';

const SCREEN = 'home';

type Focused =
  | { kind: 'media'; item: MediaItem; eyebrow?: string }
  | { kind: 'entry'; entry: UserMediaEntry };

function entryProgressLabel(entry: UserMediaEntry): string {
  if (entry.mediaType === 'tv') {
    return `Сезон ${entry.season} · Серия ${entry.episode}`;
  }
  return 'Фильм';
}

function entryToMediaItem(entry: UserMediaEntry): MediaItem {
  return {
    id: entry.id,
    mediaType: entry.mediaType,
    title: entry.title,
    originalTitle: entry.originalTitle,
    overview: '',
    posterPath: entry.posterPath,
    backdropPath: null,
    releaseDate: '',
    releaseYear: entry.releaseYear,
    voteAverage: entry.tmdbRating ?? 0,
    voteCount: 0,
    genreIds: [],
  };
}

export function ContinueRow({
  rowKey,
  title,
  entries,
  onFocusEntry,
}: {
  rowKey: string;
  title: string;
  entries: UserMediaEntry[];
  onFocusEntry?: (entry: UserMediaEntry) => void;
}) {
  const navigate = useNavigate();
  return (
    <TvRow rowKey={rowKey} title={title} isEmpty={entries.length === 0}>
      {entries.map((entry) => (
        <TvCard
          key={entry.key}
          focusKey={`${rowKey}-${entry.mediaType}-${entry.id}`}
          title={entry.title}
          imageUrl={tmdbImage(entry.posterPath, 'w342')}
          label={entry.mediaType === 'tv' ? `S${entry.season} · E${entry.episode}` : undefined}
          onSelect={() =>
            navigate(
              playPath(
                entry.mediaType,
                entry.id,
                entry.mediaType === 'tv' ? entry.season : undefined,
                entry.mediaType === 'tv' ? entry.episode : undefined
              )
            )
          }
          onFocused={() => onFocusEntry?.(entry)}
        />
      ))}
    </TvRow>
  );
}

export function TvHomePage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['home-page'],
    queryFn: fetchHomePageData,
    staleTime: 1000 * 60 * 10,
  });

  const entries = useUserStore((s) => s.entries);
  const continueEntries = useMemo(
    () =>
      Object.values(entries)
        .filter((e) => e.status === 'watching')
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 20),
    [entries]
  );

  const [focused, setFocused] = useState<Focused | null>(null);

  const fallbackFocused: Focused | null = data?.heroItems?.[0]
    ? { kind: 'media', item: data.heroItems[0], eyebrow: 'Главное' }
    : null;
  const current = focused ?? fallbackFocused;

  const backdropUrl =
    current?.kind === 'media'
      ? tmdbImage(current.item.backdropPath, 'w1280') ?? tmdbImage(current.item.posterPath, 'w780')
      : null;

  useInitialFocus(SCREEN, 'HOME-hero', Boolean(data));

  const focusMedia = (eyebrow?: string) => (item: MediaItem) =>
    setFocused({ kind: 'media', item, eyebrow });

  return (
    <ScreenKeyContext.Provider value={SCREEN}>
      <div className="tv-screen tv-home">
        <Backdrop url={backdropUrl} />

        {current?.kind === 'entry' ? (
          <InfoPanel
            item={entryToMediaItem(current.entry)}
            eyebrow="Продолжить просмотр"
            note={entryProgressLabel(current.entry)}
          />
        ) : (
          <InfoPanel item={current?.item ?? null} eyebrow={current?.eyebrow} />
        )}

        {data?.isDemoMode && (
          <div className="tv-demo-badge">Демо-режим: в сборке нет ключа TMDb</div>
        )}

        <ScrollColumn className="tv-home__rows" clampToEnd={false}>
          {isLoading && (
            <>
              <SkeletonRow variant="wide" count={5} />
              <SkeletonRow />
            </>
          )}

          {isError && !data && (
            <div className="tv-empty">
              <p>Не удалось загрузить подборки. Проверьте подключение к интернету.</p>
              <TvButton
                focusKey="HOME-retry"
                variant="primary"
                icon={<RotateCcw size={28} />}
                label="Повторить"
                onSelect={() => void refetch()}
              />
            </div>
          )}

          {data && (
            <>
              <MediaRow
                rowKey="HOME-hero"
                title="Главное"
                items={data.heroItems}
                variant="wide"
                showRating={false}
                onFocusItem={focusMedia('Главное')}
              />
              <ContinueRow
                rowKey="HOME-continue"
                title="Продолжить просмотр"
                entries={continueEntries}
                onFocusEntry={(entry) => setFocused({ kind: 'entry', entry })}
              />
              <MediaRow
                rowKey="HOME-digital"
                title="Новинки в цифре"
                items={data.digitalReleases}
                onFocusItem={focusMedia('Новинки в цифре')}
              />
              <MediaRow
                rowKey="HOME-trending"
                title="Популярное за неделю"
                items={data.trending}
                onFocusItem={focusMedia('Популярное за неделю')}
              />
              <MediaRow
                rowKey="HOME-topTv"
                title="Лучшие сериалы"
                items={data.topTv}
                onFocusItem={focusMedia('Лучшие сериалы')}
              />
              <MediaRow
                rowKey="HOME-anime"
                title="Аниме"
                items={data.anime}
                onFocusItem={focusMedia('Аниме')}
              />
              <MediaRow
                rowKey="HOME-topImdb"
                title="Топ IMDb"
                items={data.topImdb}
                onFocusItem={focusMedia('Топ IMDb')}
              />
            </>
          )}
        </ScrollColumn>
      </div>
    </ScreenKeyContext.Provider>
  );
}
