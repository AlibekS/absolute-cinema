import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, Sparkles, X } from 'lucide-react';
import { DemoModeBanner } from '../components/DemoModeBanner';
import { MediaCard } from '../components/MediaCard';
import { useDebounce } from '../hooks/useDebounce';
import { searchMedia } from '../services/tmdb';

const QUICK_SEARCH_CHIPS = [
  'Дюна',
  'Интерстеллар',
  'Во все тяжкие',
  'Аркейн',
  'Атака титанов',
  'Оппенгеймер',
  'Dune',
  'Inception',
];

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') ?? '';
  const [query, setQuery] = useState(initialQuery);
  const debouncedQuery = useDebounce(query, 350);

  useEffect(() => {
    const paramQ = searchParams.get('q') ?? '';
    if (paramQ !== query) {
      setQuery(paramQ);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    const trimmed = debouncedQuery.trim();
    const currentParam = searchParams.get('q') ?? '';
    if (trimmed !== currentParam) {
      if (trimmed) {
        setSearchParams({ q: trimmed }, { replace: true });
      } else if (currentParam) {
        setSearchParams({}, { replace: true });
      }
    }
  }, [debouncedQuery, searchParams, setSearchParams]);

  const { data, isFetching } = useQuery({
    queryKey: ['search-page', debouncedQuery],
    queryFn: () => searchMedia(debouncedQuery, 1),
    enabled: debouncedQuery.trim().length >= 1,
    staleTime: 1000 * 60 * 5,
  });

  const hasQuery = debouncedQuery.trim().length > 0;

  return (
    <div className="space-y-5 pb-6">
      <DemoModeBanner />

      <div className="px-4 pt-4 sm:px-6 lg:px-8">
        <h1 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
          Умный поиск
        </h1>
        <p className="mt-1 text-xs text-zinc-400 sm:text-sm">
          Ищите фильмы, сериалы и аниме по русскому или оригинальному названию
        </p>

        {/* Search Input */}
        <div className="relative mt-4 max-w-2xl">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-zinc-400" />
          <input
            id="main-search-input"
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Введите название, например: Дюна, Breaking Bad..."
            className="h-12 w-full rounded-2xl border border-white/10 bg-[#141821] pl-12 pr-12 text-base text-white placeholder-zinc-500 transition-colors focus:border-[#E53935] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Очистить"
              className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Quick suggestions when empty */}
        {!hasQuery && (
          <div className="mt-6">
            <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Sparkles className="h-3.5 w-3.5 text-[#E53935]" />
              <span>Популярные запросы</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {QUICK_SEARCH_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setQuery(chip)}
                  className="min-h-[40px] rounded-xl border border-white/10 bg-[#141821] px-3.5 py-2 text-xs font-semibold text-zinc-300 transition-colors hover:border-[#E53935]/50 hover:text-white"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Search Results */}
        {hasQuery && (
          <div className="mt-6">
            {isFetching ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="aspect-[2/3] animate-pulse rounded-xl bg-[#141821]"
                  />
                ))}
              </div>
            ) : data && data.items.length > 0 ? (
              <>
                <p className="mb-3 text-xs font-medium text-zinc-400">
                  Найдено результатов: <span className="text-zinc-200">{data.totalResults}</span>
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4">
                  {data.items.map((item) => (
                    <MediaCard key={`${item.mediaType}-${item.id}`} item={item} />
                  ))}
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-white/[0.07] bg-[#141821] py-14 text-center">
                <p className="font-display text-lg font-bold text-white">
                  По запросу «{debouncedQuery}» ничего не найдено
                </p>
                <p className="mt-1 text-sm text-zinc-400">
                  Попробуйте ввести оригинальное название или проверить написание.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
