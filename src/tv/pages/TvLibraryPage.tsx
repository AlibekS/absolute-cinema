import { lazy, Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import type { UserMediaEntry } from '../../types/media';
import { TvMediaGrid, type TvMediaGridItem } from '../components/TvMediaGrid';
import { ensureCloudAuthInitialized, useTvStore } from '../tvStore';

const LazyTvAuthPanel = lazy(() =>
  import('../components/TvAuthPanel').then((mod) => ({ default: mod.TvAuthPanel }))
);

type LibraryTab = 'watching' | 'watchlist' | 'favorite' | 'on_hold' | 'completed';

const PAGE_SIZE = 20;

const LIBRARY_TABS: Array<{ id: LibraryTab; label: string }> = [
  { id: 'watching', label: 'Продолжить' },
  { id: 'watchlist', label: 'Буду смотреть' },
  { id: 'favorite', label: 'Избранное' },
  { id: 'on_hold', label: 'Отложено' },
  { id: 'completed', label: 'Просмотрено' },
];

function entryToGridItem(entry: UserMediaEntry, showProgress: boolean): TvMediaGridItem {
  const score = entry.kpRating ?? entry.imdbRating ?? entry.tmdbRating ?? 0;
  return {
    id: entry.id,
    mediaType: entry.mediaType,
    title: entry.title,
    posterPath: entry.posterPath,
    releaseYear: entry.releaseYear,
    voteAverage: score,
    progressLabel:
      showProgress && entry.mediaType === 'tv'
        ? `С${entry.season} · Э${entry.episode}`
        : undefined,
    season: showProgress && entry.mediaType === 'tv' ? entry.season : undefined,
    episode: showProgress && entry.mediaType === 'tv' ? entry.episode : undefined,
  };
}

export function TvLibraryPage() {
  const entries = useTvStore((s) => s.entries);
  const user = useTvStore((s) => s.user);
  const isSyncing = useTvStore((s) => s.isSyncing);
  const syncError = useTvStore((s) => s.syncError);
  const syncWithCloud = useTvStore((s) => s.syncWithCloud);
  const signOutCloud = useTvStore((s) => s.signOutCloud);

  // Вкладка и страница хранятся в адресе, чтобы «Назад» из фильма возвращал туда же.
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: LibraryTab = LIBRARY_TABS.find((t) => t.id === rawTab)?.id ?? 'watching';
  const rawPage = searchParams.get('page');
  const page = rawPage && /^\d+$/.test(rawPage) && Number(rawPage) >= 1 ? Number(rawPage) : 1;
  const updateParams = (tab: LibraryTab, nextPage: number) => {
    const params: Record<string, string> = {};
    if (tab !== 'watching') params.tab = tab;
    if (nextPage > 1) params.page = String(nextPage);
    setSearchParams(params, { replace: true });
  };
  const setPage = (nextPage: number) => updateParams(activeTab, nextPage);
  const [showAuth, setShowAuth] = useState(false);

  const groups = useMemo(() => {
    const all = Object.values(entries).sort((a, b) => b.updatedAt - a.updatedAt);
    return {
      watching: all.filter((e) => e.status === 'watching'),
      watchlist: all.filter((e) => e.status === 'watchlist'),
      favorite: all.filter((e) => e.isFavorite),
      on_hold: all.filter((e) => e.status === 'on_hold'),
      completed: all.filter((e) => e.status === 'completed'),
    };
  }, [entries]);

  const activeList = groups[activeTab];
  const totalPages = Math.max(1, Math.ceil(activeList.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageEntries = activeList.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const gridItems = pageEntries.map((entry) =>
    entryToGridItem(entry, activeTab === 'watching')
  );

  return (
    <main className="tv-page">
      <div className="tv-page-head">
        <div>
          <h1>Моё</h1>
          <p className="tv-muted">
            {user
              ? `Аккаунт: ${user.displayName || user.email}`
              : 'Списки и прогресс серий хранятся на этом телевизоре'}
          </p>
        </div>

        <div className="tv-library-account">
          {user ? (
            <>
              <button
                type="button"
                className="tv-btn tv-btn--sm"
                disabled={isSyncing}
                onClick={() => {
                  void ensureCloudAuthInitialized().then(() => syncWithCloud(user.id));
                }}
              >
                <RefreshCw size={16} />
                <span className="tv-btn__text">
                  {isSyncing ? 'Синхронизация…' : 'Синхронизировать'}
                </span>
              </button>
              <button
                type="button"
                className="tv-btn tv-btn--sm"
                onClick={() => void signOutCloud()}
              >
                Выйти
              </button>
            </>
          ) : (
            <button
              type="button"
              className="tv-btn tv-btn--sm"
              onClick={() => setShowAuth((prev) => !prev)}
            >
              {showAuth ? 'Скрыть вход' : 'Войти для синхронизации'}
            </button>
          )}
        </div>
      </div>

      {syncError && <div className="tv-alert tv-alert--error">{syncError}</div>}

      {showAuth && !user && (
        <Suspense fallback={<div className="tv-muted">Загрузка формы входа…</div>}>
          <LazyTvAuthPanel
            onSuccess={() => setShowAuth(false)}
            onCancel={() => setShowAuth(false)}
          />
        </Suspense>
      )}

      <div className="tv-tabs" role="tablist" aria-label="Списки">
        {LIBRARY_TABS.map((tab) => {
          const count = groups[tab.id].length;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`tv-chip ${activeTab === tab.id ? 'is-active' : ''}`}
              onClick={() => updateParams(tab.id, 1)}
            >
              {tab.label}
              {count > 0 ? ` (${count})` : ''}
            </button>
          );
        })}
      </div>

      <TvMediaGrid
        items={gridItems}
        page={safePage}
        totalPages={totalPages}
        onPageChange={setPage}
        emptyText="В этом списке пока пусто. Откройте любой фильм или сериал и добавьте его или начните просмотр."
        maxItems={PAGE_SIZE}
      />
    </main>
  );
}
