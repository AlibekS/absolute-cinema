import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Search, Sparkles, User, X } from 'lucide-react';
import { DemoModeBanner } from '../components/DemoModeBanner';
import { MediaCard } from '../components/MediaCard';
import { useDebounce } from '../hooks/useDebounce';
import {
  fetchPersonFilmography,
  getProfileUrl,
  searchMedia,
} from '../services/tmdb';
import type { PersonSummary } from '../types/media';

const QUICK_SEARCH_CHIPS = [
  'Дюна',
  'Интерстеллар',
  'Во все тяжкие',
  'Элизабет Дебики',
  'Кристофер Нолан',
  'Аркейн',
  'Атака титанов',
  'Оппенгеймер',
];

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const personIdParam = searchParams.get('person');
  const personNameParam = searchParams.get('name') ?? '';
  const personId = personIdParam ? Number(personIdParam) : null;
  const isPersonMode = Boolean(personId && Number.isFinite(personId) && personId > 0);

  const initialQuery = searchParams.get('q') ?? '';
  const [query, setQuery] = useState(initialQuery);
  const debouncedQuery = useDebounce(query, 350);
  const lastPushedQueryRef = useRef<string | null>(null);

  useEffect(() => {
    if (isPersonMode) return;
    const paramQ = searchParams.get('q') ?? '';
    // Ignore URL updates initiated by our own debounced input / person-mode edit
    if (lastPushedQueryRef.current !== null && paramQ === lastPushedQueryRef.current) {
      lastPushedQueryRef.current = null;
      return;
    }
    if (paramQ !== query.trim()) {
      setQuery(paramQ);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, isPersonMode]);

  useEffect(() => {
    if (isPersonMode) return;
    const trimmed = debouncedQuery.trim();
    const currentParam = searchParams.get('q') ?? '';
    if (trimmed !== currentParam) {
      lastPushedQueryRef.current = trimmed;
      if (trimmed) {
        setSearchParams({ q: trimmed }, { replace: true });
      } else if (currentParam) {
        setSearchParams({}, { replace: true });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, isPersonMode, setSearchParams]);

  const { data: searchData, isFetching: isSearchingText } = useQuery({
    queryKey: ['search-page', debouncedQuery],
    queryFn: () => searchMedia(debouncedQuery, 1),
    enabled: !isPersonMode && debouncedQuery.trim().length >= 1,
    staleTime: 1000 * 60 * 5,
  });

  const { data: personData, isFetching: isFetchingPerson } = useQuery({
    queryKey: ['person-filmography', personId],
    queryFn: () => fetchPersonFilmography(personId!, personNameParam),
    enabled: isPersonMode,
    staleTime: 1000 * 60 * 15,
  });

  const openPerson = (person: PersonSummary) => {
    setSearchParams({ person: String(person.id), name: person.name });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const exitPersonMode = () => {
    lastPushedQueryRef.current = '';
    setQuery('');
    setSearchParams({});
  };

  const hasQuery = !isPersonMode && debouncedQuery.trim().length > 0;
  const isLoading = isPersonMode ? isFetchingPerson : isSearchingText;

  const activeItems = isPersonMode ? personData?.items ?? [] : searchData?.items ?? [];
  const activePeople = !isPersonMode ? searchData?.people ?? [] : [];
  const bannerPerson = isPersonMode
    ? personData?.person ?? {
        id: personId!,
        name: personNameParam || 'Персона',
        profilePath: null,
        knownForDepartment: 'Актёр / Актриса',
        knownForTitles: [],
      }
    : searchData?.matchedPerson ?? null;

  return (
    <div className="space-y-5 pb-6">
      <DemoModeBanner />

      <div className="px-4 pt-4 sm:px-6 lg:px-8">
        <h1 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
          Умный поиск
        </h1>
        <p className="mt-1 text-xs text-zinc-400 sm:text-sm">
          Ищите фильмы, сериалы, аниме, актёров и режиссёров на русском или в оригинале
        </p>

        {/* Search Input */}
        <div className="relative mt-4 max-w-2xl">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-zinc-400" />
          <input
            id="main-search-input"
            type="search"
            value={isPersonMode ? bannerPerson?.name ?? personNameParam : query}
            onChange={(e) => {
              if (isPersonMode) {
                lastPushedQueryRef.current = '';
                setSearchParams({}, { replace: true });
              }
              setQuery(e.target.value);
            }}
            placeholder="Введите название фильма или имя актёра..."
            className="h-12 w-full rounded-2xl border border-white/10 bg-[#141821] pl-12 pr-12 text-base text-white placeholder-zinc-500 transition-colors focus:border-[#E53935] focus:outline-none"
          />
          {(query || isPersonMode) && (
            <button
              type="button"
              onClick={exitPersonMode}
              aria-label="Очистить поиск"
              className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Quick suggestions when empty */}
        {!hasQuery && !isPersonMode && (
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
                  className="min-h-[44px] rounded-xl border border-white/10 bg-[#141821] px-3.5 py-2 text-xs font-semibold text-zinc-300 transition-colors hover:border-[#E53935]/50 hover:text-white"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Matched Actors / Directors Horizontal Strip */}
        {!isPersonMode && activePeople.length > 0 && !isLoading && (
          <div className="mt-6">
            <h2 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-zinc-400">
              Актёры и режиссёры
            </h2>
            <div className="carousel-scroll flex gap-2.5 overflow-x-auto pb-1">
              {activePeople.slice(0, 10).map((person) => {
                const avatar = getProfileUrl(person.profilePath);
                const isMatched = bannerPerson?.id === person.id;
                return (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => openPerson(person)}
                    className={`carousel-item flex min-h-[60px] w-56 shrink-0 items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                      isMatched
                        ? 'border-[#E53935]/60 bg-[#E53935]/10'
                        : 'border-white/[0.08] bg-[#141821] hover:border-white/20 hover:bg-[#1B2130]'
                    }`}
                  >
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full bg-[#0B0D12]">
                      {avatar ? (
                        <img
                          src={avatar}
                          alt={person.name}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-zinc-500">
                          <User className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white">{person.name}</p>
                      <p className="truncate text-[11px] text-zinc-400">
                        {person.knownForDepartment}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Active Person Filmography Header */}
        {bannerPerson && !isLoading && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#141821] p-3.5 sm:p-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border border-white/10 bg-[#0B0D12]">
                {getProfileUrl(bannerPerson.profilePath) ? (
                  <img
                    src={getProfileUrl(bannerPerson.profilePath)!}
                    alt={bannerPerson.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-zinc-500">
                    <User className="h-6 w-6" />
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#E53935]">
                  Фильмография · {bannerPerson.knownForDepartment}
                </p>
                <h2 className="truncate font-display text-lg font-extrabold text-white sm:text-xl">
                  {bannerPerson.name}
                </h2>
              </div>
            </div>

            {isPersonMode && (
              <button
                type="button"
                onClick={exitPersonMode}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-[#0B0D12] px-4 text-xs font-semibold text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Сбросить</span>
              </button>
            )}
          </div>
        )}

        {/* Search Results Grid */}
        {(hasQuery || isPersonMode) && (
          <div className="mt-6">
            {isLoading ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="aspect-[2/3] animate-pulse rounded-xl bg-[#141821]"
                  />
                ))}
              </div>
            ) : activeItems.length > 0 ? (
              <>
                <p className="mb-3 text-xs font-medium text-zinc-400">
                  Найдено фильмов и сериалов:{' '}
                  <span className="text-zinc-200">{activeItems.length}</span>
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4">
                  {activeItems.map((item) => (
                    <MediaCard key={`${item.mediaType}-${item.id}`} item={item} />
                  ))}
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-white/[0.07] bg-[#141821] px-4 py-14 text-center">
                <p className="font-display text-lg font-bold text-white">
                  По запросу «{isPersonMode ? bannerPerson?.name : debouncedQuery}» ничего не найдено
                </p>
                <p className="mt-1 text-sm text-zinc-400">
                  Попробуйте ввести оригинальное название или имя актёра на латинице.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
