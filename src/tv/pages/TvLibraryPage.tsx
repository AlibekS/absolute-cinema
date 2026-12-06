import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUserStore } from '../../store/useUserStore';
import type { UserMediaEntry } from '../../types/media';
import { ScreenKeyContext, TvCard, TvRow } from '../components/Focusables';
import { ScrollColumn } from '../components/ScrollColumn';
import { useInitialFocus } from '../hooks';
import { ratingTone, tmdbImage, titlePath } from '../utils';
import { ContinueRow } from './TvHomePage';

const SCREEN = 'library';

function EntryRow({ rowKey, title, entries }: { rowKey: string; title: string; entries: UserMediaEntry[] }) {
  const navigate = useNavigate();
  return (
    <TvRow rowKey={rowKey} title={title} subtitle={entries.length > 0 ? String(entries.length) : undefined} isEmpty={entries.length === 0}>
      {entries.map((entry) => {
        const score = entry.kpRating ?? entry.imdbRating ?? entry.tmdbRating ?? null;
        return (
          <TvCard
            key={entry.key}
            focusKey={`${rowKey}-${entry.mediaType}-${entry.id}`}
            title={entry.title}
            imageUrl={tmdbImage(entry.posterPath, 'w342')}
            badge={score ? { text: score.toFixed(1), tone: ratingTone(score) } : null}
            label={entry.personalRating ? `Моя оценка ${entry.personalRating}` : undefined}
            onSelect={() => navigate(titlePath(entry.mediaType, entry.id))}
          />
        );
      })}
    </TvRow>
  );
}

export function TvLibraryPage() {
  const entries = useUserStore((s) => s.entries);
  const user = useUserStore((s) => s.user);

  const groups = useMemo(() => {
    const all = Object.values(entries).sort((a, b) => b.updatedAt - a.updatedAt);
    return {
      watching: all.filter((e) => e.status === 'watching'),
      watchlist: all.filter((e) => e.status === 'watchlist'),
      favorite: all.filter((e) => e.isFavorite),
      onHold: all.filter((e) => e.status === 'on_hold'),
      completed: all.filter((e) => e.status === 'completed'),
    };
  }, [entries]);

  const firstKey = groups.watching.length
    ? 'MY-continue'
    : groups.watchlist.length
      ? 'MY-watchlist'
      : groups.favorite.length
        ? 'MY-favorite'
        : groups.onHold.length
          ? 'MY-hold'
          : 'MY-completed';

  const isEmpty = Object.keys(entries).length === 0;
  useInitialFocus(SCREEN, firstKey, true);

  return (
    <ScreenKeyContext.Provider value={SCREEN}>
      <div className="tv-screen tv-library">
        <header className="tv-page-header">
          <h1>Моё</h1>
          <p>{user ? `Профиль: ${user.displayName || user.email}` : 'Списки хранятся на этом телевизоре'}</p>
        </header>

        {isEmpty ? (
          <div className="tv-empty tv-empty--left">
            <p>
              Здесь появятся тайтлы, которые вы смотрите, добавили в «Буду смотреть» или в
              избранное.
            </p>
          </div>
        ) : (
          <ScrollColumn className="tv-library__rows">
            <ContinueRow rowKey="MY-continue" title="Продолжить просмотр" entries={groups.watching} />
            <EntryRow rowKey="MY-watchlist" title="Буду смотреть" entries={groups.watchlist} />
            <EntryRow rowKey="MY-favorite" title="Избранное" entries={groups.favorite} />
            <EntryRow rowKey="MY-hold" title="Отложено" entries={groups.onHold} />
            <EntryRow rowKey="MY-completed" title="Просмотрено" entries={groups.completed} />
          </ScrollColumn>
        )}
      </div>
    </ScreenKeyContext.Provider>
  );
}
