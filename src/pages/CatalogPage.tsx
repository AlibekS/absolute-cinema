import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  ArrowUpDown,
  Filter,
  RotateCcw,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import { DemoModeBanner } from '../components/DemoModeBanner';
import { MediaCard } from '../components/MediaCard';
import { FILTER_GENRES, getGenreName, MOVIE_GENRES, TV_GENRES } from '../config/genres';
import { fetchCatalogPage } from '../services/tmdb';
import type { CatalogCategory, CatalogFilters } from '../types/media';

const DECADE_PRESETS: { label: string; from: number | null; to: number | null }[] = [
  { label: 'Все годы', from: null, to: null },
  { label: '2020-е', from: 2020, to: 2029 },
  { label: '2010-е', from: 2010, to: 2019 },
  { label: '2000-е', from: 2000, to: 2009 },
  { label: '1990-е', from: 1990, to: 1999 },
  { label: 'До 1990', from: 1950, to: 1989 },
];

export function parseGenreIdsParam(raw: string | null): number[] {
  if (!raw) return [];
  const ids = raw
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((id) => Number.isInteger(id) && id > 0);
  return Array.from(new Set(ids)).slice(0, 20);
}

function parseCategoryParam(raw: string | null): CatalogCategory {
  return raw && ['all', 'movie', 'tv', 'anime'].includes(raw) ? (raw as CatalogCategory) : 'all';
}

function parseSortParam(raw: string | null): CatalogFilters['sortBy'] {
  return raw &&
    ['popularity.desc', 'vote_average.desc', 'primary_release_date.desc'].includes(raw)
    ? (raw as CatalogFilters['sortBy'])
    : 'popularity.desc';
}

function parseMinRatingParam(raw: string | null): number {
  const num = Number(raw || 0);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [category, setCategory] = useState<CatalogCategory>(() =>
    parseCategoryParam(searchParams.get('category'))
  );
  const [genreIds, setGenreIds] = useState<number[]>(() =>
    parseGenreIdsParam(searchParams.get('genres'))
  );
  const [yearFrom, setYearFrom] = useState<number | null>(null);
  const [yearTo, setYearTo] = useState<number | null>(null);
  const [minRating, setMinRating] = useState<number>(() =>
    parseMinRatingParam(searchParams.get('minRating'))
  );
  const [sortBy, setSortBy] = useState<CatalogFilters['sortBy']>(() =>
    parseSortParam(searchParams.get('sort'))
  );

  const prevSearchRef = useRef<string>(searchParams.toString());
  const skipNextPushRef = useRef<boolean>(false);

  // Sync incoming external URL changes (e.g., clicking "Каталог" in header while already on /catalog)
  useEffect(() => {
    const serialized = searchParams.toString();
    if (serialized === prevSearchRef.current) return;
    prevSearchRef.current = serialized;

    skipNextPushRef.current = true;
    setCategory(parseCategoryParam(searchParams.get('category')));
    setGenreIds(parseGenreIdsParam(searchParams.get('genres')));
    setMinRating(parseMinRatingParam(searchParams.get('minRating')));
    setSortBy(parseSortParam(searchParams.get('sort')));
    setYearFrom(null);
    setYearTo(null);
  }, [searchParams]);

  // Sync key URL params when user changes filters
  useEffect(() => {
    if (skipNextPushRef.current) {
      skipNextPushRef.current = false;
      return;
    }
    const next = new URLSearchParams();
    if (category !== 'all') next.set('category', category);
    if (genreIds.length > 0) next.set('genres', genreIds.join(','));
    if (sortBy !== 'popularity.desc') next.set('sort', sortBy);
    if (minRating > 0) next.set('minRating', String(minRating));
    const serialized = next.toString();
    if (serialized !== prevSearchRef.current) {
      prevSearchRef.current = serialized;
      setSearchParams(next, { replace: true });
    }
  }, [category, genreIds, sortBy, minRating, setSearchParams]);

  const handleCategoryChange = (nextCategory: CatalogCategory) => {
    setCategory(nextCategory);
    if (nextCategory === 'movie') {
      setGenreIds((prev) => prev.filter((id) => id in MOVIE_GENRES));
    } else if (nextCategory === 'tv' || nextCategory === 'anime') {
      setGenreIds((prev) => prev.filter((id) => id in TV_GENRES));
    }
  };

  const filters: CatalogFilters = useMemo(
    () => ({
      category,
      genreIds,
      yearFrom,
      yearTo,
      minRating,
      sortBy,
    }),
    [category, genreIds, yearFrom, yearTo, minRating, sortBy]
  );

  const {
    data,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
  } = useInfiniteQuery({
    queryKey: ['catalog', filters],
    queryFn: ({ pageParam }) => fetchCatalogPage(filters, pageParam),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
    staleTime: 1000 * 60 * 10,
  });

  const loadMoreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !hasNextPage) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { rootMargin: '400px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const allItems = useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    const list = [];
    for (const page of data.pages) {
      for (const item of page.items) {
        const key = `${item.mediaType}:${item.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          list.push(item);
        }
      }
    }
    return list;
  }, [data]);

  const toggleGenre = (id: number) => {
    setGenreIds((prev) =>
      prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]
    );
  };

  const resetFilters = () => {
    setCategory('all');
    setGenreIds([]);
    setYearFrom(null);
    setYearTo(null);
    setMinRating(0);
    setSortBy('popularity.desc');
  };

  // Genres from a link (e.g. TV-only genres) that are not in the preset list stay visible
  const genreChips = useMemo(
    () => [
      ...FILTER_GENRES,
      ...genreIds
        .filter((id) => !FILTER_GENRES.some((g) => g.id === id))
        .map((id) => ({ id, name: getGenreName(id) ?? `Жанр #${id}` })),
    ],
    [genreIds]
  );

  const activeFilterCount =
    (category !== 'all' ? 1 : 0) +
    genreIds.length +
    (yearFrom || yearTo ? 1 : 0) +
    (minRating > 0 ? 1 : 0);

  return (
    <div className="space-y-5 pb-6">
      <DemoModeBanner />

      <div className="px-4 pt-4 sm:px-6 lg:px-8">
        {/* Title + Sort + Mobile Filter Toggle */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
              Каталог
            </h1>
            <p className="mt-0.5 text-xs text-zinc-400 sm:text-sm">
              Фильмы, сериалы и аниме с гибкой фильтрацией
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <ArrowUpDown className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <select
                aria-label="Сортировка"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as CatalogFilters['sortBy'])}
                className="h-11 w-full rounded-xl border border-white/10 bg-[#141821] pl-9 pr-8 text-xs font-semibold text-zinc-200 focus:border-[#E53935] focus:outline-none sm:w-auto sm:text-sm"
              >
                <option value="popularity.desc">По популярности</option>
                <option value="vote_average.desc">По рейтингу</option>
                <option value="primary_release_date.desc">По дате выхода</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setFiltersOpen((prev) => !prev)}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-[#141821] px-3.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-white/20 md:hidden"
            >
              <SlidersHorizontal className="h-4 w-4 text-[#E53935]" />
              <span>Фильтры</span>
              {activeFilterCount > 0 && (
                <span className="rounded-md bg-[#E53935] px-1.5 py-0.5 text-[11px] font-bold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {(
            [
              { id: 'all', label: 'Все' },
              { id: 'movie', label: 'Фильмы' },
              { id: 'tv', label: 'Сериалы' },
              { id: 'anime', label: 'Аниме' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleCategoryChange(tab.id)}
              className={`h-11 shrink-0 rounded-xl border px-4 text-sm font-semibold transition-colors ${
                category === tab.id
                  ? 'border-[#E53935] bg-[#E53935] text-white'
                  : 'border-white/10 bg-[#141821] text-zinc-300 hover:border-white/20 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Filter Panel (always visible on md+, toggleable on mobile) */}
        <div
          className={`mt-4 rounded-2xl border border-white/[0.08] bg-[#141821] p-4 ${
            filtersOpen ? 'block' : 'hidden md:block'
          }`}
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-400">
              <Filter className="h-3.5 w-3.5 text-[#E53935]" />
              <span>Фильтры</span>
            </div>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-400 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Сбросить</span>
              </button>
            )}
          </div>

          {/* Genres Multi-select */}
          <div>
            <p className="mb-2 text-xs font-medium text-zinc-400">Жанры</p>
            <div className="flex flex-wrap gap-1.5">
              {genreChips.map((genre) => {
                const selected = genreIds.includes(genre.id);
                return (
                  <button
                    key={genre.id}
                    type="button"
                    onClick={() => toggleGenre(genre.id)}
                    className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      selected
                        ? 'border-[#E53935] bg-[#E53935]/20 text-white'
                        : 'border-white/10 bg-[#0B0D12] text-zinc-300 hover:border-white/20'
                    }`}
                  >
                    {genre.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Year & Min Rating */}
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Years */}
            <div>
              <p className="mb-2 text-xs font-medium text-zinc-400">Год выпуска</p>
              <div className="flex flex-wrap gap-1.5">
                {DECADE_PRESETS.map((preset) => {
                  const active = yearFrom === preset.from && yearTo === preset.to;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setYearFrom(preset.from);
                        setYearTo(preset.to);
                      }}
                      className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#E53935] bg-[#E53935]/20 text-white'
                          : 'border-white/10 bg-[#0B0D12] text-zinc-300 hover:border-white/20'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="number"
                  min={1920}
                  max={2030}
                  placeholder="От (2015)"
                  value={yearFrom ?? ''}
                  onChange={(e) =>
                    setYearFrom(e.target.value ? Number(e.target.value) : null)
                  }
                  className="h-11 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0B0D12] px-3 text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#E53935] focus:outline-none sm:w-36 sm:flex-initial"
                />
                <span className="text-zinc-500">—</span>
                <input
                  type="number"
                  min={1920}
                  max={2030}
                  placeholder="До (2025)"
                  value={yearTo ?? ''}
                  onChange={(e) =>
                    setYearTo(e.target.value ? Number(e.target.value) : null)
                  }
                  className="h-11 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0B0D12] px-3 text-xs text-zinc-100 placeholder-zinc-500 focus:border-[#E53935] focus:outline-none sm:w-36 sm:flex-initial"
                />
              </div>
            </div>

            {/* Min IMDb Rating */}
            <div>
              <p className="mb-2 text-xs font-medium text-zinc-400">
                Минимальный рейтинг IMDb / TMDb
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[0, 5, 6, 7, 8, 9].map((score) => (
                  <button
                    key={score}
                    type="button"
                    onClick={() => setMinRating(score)}
                    className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                      minRating === score
                        ? 'border-[#F5C518]/60 bg-[#F5C518]/15 text-[#F5C518]'
                        : 'border-white/10 bg-[#0B0D12] text-zinc-300 hover:border-white/20'
                    }`}
                  >
                    {score === 0 ? (
                      'Любой'
                    ) : (
                      <>
                        <Star className="h-3 w-3 fill-current" />
                        <span>от {score}</span>
                      </>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Results Grid (2 columns on mobile, up to 6 on xl) */}
        <div className="mt-6">
          {isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4">
              {Array.from({ length: 12 }).map((_, idx) => (
                <div
                  key={idx}
                  className="aspect-[2/3] animate-pulse rounded-xl bg-[#141821]"
                />
              ))}
            </div>
          ) : allItems.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.07] bg-[#141821] py-16 text-center">
              <p className="font-display text-lg font-bold text-white">
                По заданным фильтрам ничего не найдено
              </p>
              <p className="mt-1 text-sm text-zinc-400">
                Попробуйте ослабить критерии поиска или сбросить фильтры.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 h-11 rounded-xl bg-[#E53935] px-5 text-sm font-bold text-white hover:bg-[#F44336]"
              >
                Сбросить фильтры
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4">
                {allItems.map((item) => (
                  <MediaCard key={`${item.mediaType}-${item.id}`} item={item} />
                ))}
              </div>

              {/* Infinite scroll sentinel */}
              <div ref={loadMoreRef} className="mt-8 flex justify-center">
                {isFetchingNextPage ? (
                  <div className="text-sm text-zinc-400">Загрузка...</div>
                ) : hasNextPage ? (
                  <button
                    type="button"
                    onClick={() => void fetchNextPage()}
                    className="h-11 rounded-xl border border-white/10 bg-[#141821] px-6 text-sm font-semibold text-zinc-200 hover:border-white/20 hover:bg-[#1B2130]"
                  >
                    Загрузить ещё
                  </button>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
