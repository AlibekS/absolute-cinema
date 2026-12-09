import { getEffectiveApiKeys } from '../config/api';
import { getMockMediaDetails, MOCK_MEDIA_ITEMS } from '../data/mockData';
import type {
  CatalogFilters,
  CollectionInfo,
  MediaDetails,
  MediaItem,
  MediaType,
  PersonSummary,
  SeasonSummary,
  VideoTrailer,
} from '../types/media';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

export function getPosterUrl(path: string | null | undefined, size: 'w342' | 'w500' = 'w500'): string | null {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

export function getBackdropUrl(
  path: string | null | undefined,
  size: 'w780' | 'w1280' | 'original' = 'original'
): string | null {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

export function getProfileUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return `${TMDB_IMAGE_BASE}/w185${path}`;
}

interface TmdbRawItem {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  vote_count?: number;
  genre_ids?: number[];
  genres?: { id: number; name: string }[];
  original_language?: string;
  popularity?: number;
}

interface TmdbPagedResponse<T = TmdbRawItem> {
  page: number;
  total_pages: number;
  total_results: number;
  results: T[];
}

function normalizeMediaItem(raw: TmdbRawItem, forcedType?: MediaType): MediaItem {
  const mediaType: MediaType =
    forcedType ?? (raw.media_type === 'tv' || (!raw.title && Boolean(raw.name)) ? 'tv' : 'movie');
  const releaseDate = raw.release_date || raw.first_air_date || '';
  const releaseYear = releaseDate ? releaseDate.slice(0, 4) : '';
  const title = raw.title || raw.name || raw.original_title || raw.original_name || 'Без названия';
  const originalTitle = raw.original_title || raw.original_name || title;

  return {
    id: raw.id,
    mediaType,
    title,
    originalTitle,
    overview: raw.overview || '',
    posterPath: raw.poster_path ?? null,
    backdropPath: raw.backdrop_path ?? null,
    releaseDate,
    releaseYear,
    voteAverage: typeof raw.vote_average === 'number' ? Number(raw.vote_average.toFixed(1)) : 0,
    voteCount: raw.vote_count ?? 0,
    genreIds: raw.genre_ids ?? raw.genres?.map((g) => g.id) ?? [],
    originalLanguage: raw.original_language,
    popularity: raw.popularity,
  };
}

async function tmdbFetch<T>(
  endpoint: string,
  params: Record<string, string | number | boolean | undefined> = {},
  language = 'ru-RU'
): Promise<T> {
  const { tmdbApiKey } = getEffectiveApiKeys();
  if (!tmdbApiKey) {
    throw new Error('NO_TMDB_KEY');
  }

  const searchParams = new URLSearchParams();
  searchParams.set('api_key', tmdbApiKey);
  searchParams.set('language', language);

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      searchParams.set(key, String(value));
    }
  }

  const response = await fetch(`${TMDB_BASE_URL}${endpoint}?${searchParams.toString()}`);
  if (!response.ok) {
    throw new Error(`TMDb HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

export interface HomePageData {
  hero: MediaItem;
  heroItems: MediaItem[];
  digitalReleases: MediaItem[];
  trending: MediaItem[];
  nowPlaying: MediaItem[];
  topTv: MediaItem[];
  anime: MediaItem[];
  topImdb: MediaItem[];
  isDemoMode: boolean;
}

function formatLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getIsoDateOffset(daysOffset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysOffset);
  return formatLocalIsoDate(date);
}

const DIGITAL_RELEASE_WINDOW_DAYS = 180;
const FRESH_PRIMARY_RELEASE_WINDOW_DAYS = 450;
const MIN_DIGITAL_RELEASES_COUNT = 12;

function isAlreadyReleased(item: MediaItem, todayIso: string): boolean {
  const raw = item.releaseDate?.trim() ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  return raw <= todayIso;
}

function isFreshPrimaryRelease(
  item: MediaItem,
  minDateIso: string,
  maxDateIso: string
): boolean {
  const raw = item.releaseDate?.trim() ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  return raw >= minDateIso && raw <= maxDateIso;
}

/**
 * Selects up to `limit` (default 7) Hero slides by interleaving fresh digital movie
 * releases and weekly trending TV series without duplicates (theatrical-only movies
 * from trending are excluded so Hero never advertises titles unavailable in good quality),
 * filtering to already-released titles with a backdrop and Russian overview, and
 * prioritizing titles rated >= 6.0.
 */
export function selectHeroItems(
  digitalReleases: MediaItem[],
  trending: MediaItem[],
  todayIso: string = getIsoDateOffset(0),
  limit = 7
): MediaItem[] {
  const trendingSeries = trending.filter((item) => item.mediaType === 'tv');
  const combined: MediaItem[] = [];
  const seen = new Set<string>();
  const maxLen = Math.max(digitalReleases.length, trendingSeries.length);

  const pushUnique = (item: MediaItem | undefined) => {
    if (!item) return;
    const key = `${item.mediaType}:${item.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    combined.push(item);
  };

  for (let i = 0; i < maxLen; i += 1) {
    pushUnique(digitalReleases[i]);
    pushUnique(trendingSeries[i]);
  }

  const releasedWithFullMeta = combined.filter(
    (item) =>
      isAlreadyReleased(item, todayIso) &&
      Boolean(item.backdropPath) &&
      Boolean(item.overview.trim())
  );

  const strong = releasedWithFullMeta.filter((item) => item.voteAverage >= 6.0);
  const regular = releasedWithFullMeta.filter((item) => item.voteAverage < 6.0);
  const picked: MediaItem[] = [...strong, ...regular].slice(0, limit);

  if (picked.length < limit) {
    const pickedKeys = new Set(picked.map((item) => `${item.mediaType}:${item.id}`));
    const fallbackReleased = combined.filter(
      (item) =>
        !pickedKeys.has(`${item.mediaType}:${item.id}`) &&
        isAlreadyReleased(item, todayIso) &&
        Boolean(item.backdropPath)
    );
    for (const item of fallbackReleased) {
      if (picked.length >= limit) break;
      picked.push(item);
    }
  }

  if (picked.length === 0) {
    const firstValid =
      combined.find((item) => isAlreadyReleased(item, todayIso)) ??
      combined[0] ??
      MOCK_MEDIA_ITEMS[0];
    return [firstValid];
  }

  return picked;
}

export function fetchHomePageData(): Promise<HomePageData> {
  return loadHomePageData(true);
}

/**
 * Облегчённый вариант для ТВ-версии: без запроса «Сейчас в кино»,
 * который на телевизоре не показывается.
 */
export function fetchHomePageDataLite(): Promise<HomePageData> {
  return loadHomePageData(false);
}

async function loadHomePageData(includeNowPlaying: boolean): Promise<HomePageData> {
  const todayIso = getIsoDateOffset(0);
  const since180Iso = getIsoDateOffset(-DIGITAL_RELEASE_WINDOW_DAYS);
  const primarySinceIso = getIsoDateOffset(-FRESH_PRIMARY_RELEASE_WINDOW_DAYS);

  const { tmdbApiKey } = getEffectiveApiKeys();
  if (!tmdbApiKey) {
    const movies = MOCK_MEDIA_ITEMS.filter((i) => i.mediaType === 'movie');
    const tv = MOCK_MEDIA_ITEMS.filter((i) => i.mediaType === 'tv' && i.originalLanguage !== 'ja');
    const anime = MOCK_MEDIA_ITEMS.filter(
      (i) => i.genreIds.includes(16) && i.originalLanguage === 'ja'
    );
    const highRated = [...MOCK_MEDIA_ITEMS].sort(
      (a, b) => (b.imdbRating ?? b.voteAverage) - (a.imdbRating ?? a.voteAverage)
    );
    const digitalReleases = [...movies].sort((a, b) =>
      b.releaseDate.localeCompare(a.releaseDate)
    );
    const trending = MOCK_MEDIA_ITEMS.slice(0, 12);
    const heroItems = selectHeroItems(digitalReleases, trending, todayIso, 7);

    return {
      hero: heroItems[0],
      heroItems,
      digitalReleases,
      trending,
      nowPlaying: movies,
      topTv: tv,
      anime,
      topImdb: highRated.slice(0, 12),
      isDemoMode: true,
    };
  }

  const digitalDiscoverParams = {
    with_release_type: '4',
    'release_date.lte': todayIso,
    'release_date.gte': since180Iso,
    'primary_release_date.lte': todayIso,
    'primary_release_date.gte': primarySinceIso,
    sort_by: 'popularity.desc',
    'vote_count.gte': 20,
  };

  const [digitalRes, trendingRes, nowPlayingRes, topTvRes, animeRes, topRatedRes] =
    await Promise.all([
      tmdbFetch<TmdbPagedResponse>('/discover/movie', {
        ...digitalDiscoverParams,
        page: 1,
      }),
      tmdbFetch<TmdbPagedResponse>('/trending/all/week', { page: 1 }),
      includeNowPlaying
        ? tmdbFetch<TmdbPagedResponse>('/movie/now_playing', { page: 1, region: 'RU' })
        : Promise.resolve<TmdbPagedResponse>({
            page: 1,
            total_pages: 0,
            total_results: 0,
            results: [],
          }),
      tmdbFetch<TmdbPagedResponse>('/tv/top_rated', { page: 1 }),
      tmdbFetch<TmdbPagedResponse>('/discover/tv', {
        page: 1,
        with_genres: '16',
        with_original_language: 'ja',
        sort_by: 'popularity.desc',
      }),
      tmdbFetch<TmdbPagedResponse>('/movie/top_rated', { page: 1 }),
    ]);

  const seenDigitalIds = new Set<number>();
  const digitalReleases: MediaItem[] = [];
  const collectFreshDigital = (rawItems: TmdbRawItem[]) => {
    for (const raw of rawItems) {
      const normalized = normalizeMediaItem(raw, 'movie');
      if (seenDigitalIds.has(normalized.id)) continue;
      if (!isFreshPrimaryRelease(normalized, primarySinceIso, todayIso)) continue;
      seenDigitalIds.add(normalized.id);
      digitalReleases.push(normalized);
    }
  };

  collectFreshDigital(digitalRes.results);

  if (digitalReleases.length < MIN_DIGITAL_RELEASES_COUNT && digitalRes.total_pages > 1) {
    try {
      const page2Res = await tmdbFetch<TmdbPagedResponse>('/discover/movie', {
        ...digitalDiscoverParams,
        page: 2,
      });
      collectFreshDigital(page2Res.results);
    } catch {
      // Page 1 results are still valid even if page 2 fails
    }
  }

  const trending = trendingRes.results
    .filter((item) => item.media_type === 'movie' || item.media_type === 'tv')
    .map((item) => normalizeMediaItem(item));

  const heroItems = selectHeroItems(digitalReleases, trending, todayIso, 7);

  return {
    hero: heroItems[0],
    heroItems,
    digitalReleases,
    trending,
    nowPlaying: nowPlayingRes.results.map((item) => normalizeMediaItem(item, 'movie')),
    topTv: topTvRes.results.map((item) => normalizeMediaItem(item, 'tv')),
    anime: animeRes.results.map((item) => normalizeMediaItem(item, 'tv')),
    topImdb: topRatedRes.results.map((item) => normalizeMediaItem(item, 'movie')),
    isDemoMode: false,
  };
}

export interface PaginatedMediaResult {
  items: MediaItem[];
  page: number;
  totalPages: number;
  totalResults: number;
  isDemoMode: boolean;
}

export async function fetchCatalogPage(
  filters: CatalogFilters,
  page = 1
): Promise<PaginatedMediaResult> {
  const { tmdbApiKey } = getEffectiveApiKeys();

  if (!tmdbApiKey) {
    let filtered = [...MOCK_MEDIA_ITEMS];

    if (filters.category === 'movie') {
      filtered = filtered.filter((item) => item.mediaType === 'movie');
    } else if (filters.category === 'tv') {
      filtered = filtered.filter((item) => item.mediaType === 'tv');
    } else if (filters.category === 'anime') {
      filtered = filtered.filter(
        (item) => item.genreIds.includes(16) && item.originalLanguage === 'ja'
      );
    }

    if (filters.genreIds.length > 0) {
      filtered = filtered.filter((item) =>
        filters.genreIds.some((gid) => item.genreIds.includes(gid))
      );
    }

    if (filters.yearFrom) {
      filtered = filtered.filter((item) => Number(item.releaseYear) >= filters.yearFrom!);
    }
    if (filters.yearTo) {
      filtered = filtered.filter((item) => Number(item.releaseYear) <= filters.yearTo!);
    }

    if (filters.minRating > 0) {
      filtered = filtered.filter(
        (item) => (item.imdbRating ?? item.voteAverage) >= filters.minRating
      );
    }

    if (filters.sortBy === 'vote_average.desc') {
      filtered.sort((a, b) => (b.imdbRating ?? b.voteAverage) - (a.imdbRating ?? a.voteAverage));
    } else if (filters.sortBy === 'primary_release_date.desc') {
      filtered.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
    } else {
      filtered.sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
    }

    return {
      items: page === 1 ? filtered : [],
      page,
      totalPages: 1,
      totalResults: filtered.length,
      isDemoMode: true,
    };
  }

  const isTv = filters.category === 'tv' || filters.category === 'anime';
  const endpoint = isTv ? '/discover/tv' : '/discover/movie';
  const dateField = isTv ? 'first_air_date' : 'primary_release_date';
  const sortBy =
    filters.sortBy === 'primary_release_date.desc' && isTv
      ? 'first_air_date.desc'
      : filters.sortBy;

  const genreSet = new Set(filters.genreIds);
  if (filters.category === 'anime') {
    genreSet.add(16);
  }

  const commonParams: Record<string, string | number | undefined> = {
    page,
    sort_by: sortBy,
    with_genres: genreSet.size > 0 ? Array.from(genreSet).join(',') : undefined,
    'vote_average.gte': filters.minRating > 0 ? filters.minRating : undefined,
    'vote_count.gte': filters.sortBy === 'vote_average.desc' ? 200 : 25,
    with_original_language: filters.category === 'anime' ? 'ja' : undefined,
    [`${dateField}.gte`]: filters.yearFrom ? `${filters.yearFrom}-01-01` : undefined,
    [`${dateField}.lte`]: filters.yearTo ? `${filters.yearTo}-12-31` : undefined,
  };

  if (filters.category === 'all') {
    const [movieRes, tvRes] = await Promise.all([
      tmdbFetch<TmdbPagedResponse>('/discover/movie', commonParams),
      tmdbFetch<TmdbPagedResponse>('/discover/tv', {
        ...commonParams,
        sort_by:
          filters.sortBy === 'primary_release_date.desc' ? 'first_air_date.desc' : filters.sortBy,
        'first_air_date.gte': filters.yearFrom ? `${filters.yearFrom}-01-01` : undefined,
        'first_air_date.lte': filters.yearTo ? `${filters.yearTo}-12-31` : undefined,
        'primary_release_date.gte': undefined,
        'primary_release_date.lte': undefined,
      }),
    ]);

    const merged = [
      ...movieRes.results.map((i) => normalizeMediaItem(i, 'movie')),
      ...tvRes.results.map((i) => normalizeMediaItem(i, 'tv')),
    ];

    if (filters.sortBy === 'vote_average.desc') {
      merged.sort((a, b) => b.voteAverage - a.voteAverage);
    } else if (filters.sortBy === 'primary_release_date.desc') {
      merged.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
    } else {
      merged.sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
    }

    return {
      items: merged,
      page,
      totalPages: Math.min(Math.max(movieRes.total_pages, tvRes.total_pages), 500),
      totalResults: movieRes.total_results + tvRes.total_results,
      isDemoMode: false,
    };
  }

  const res = await tmdbFetch<TmdbPagedResponse>(endpoint, commonParams);
  return {
    items: res.results.map((i) => normalizeMediaItem(i, isTv ? 'tv' : 'movie')),
    page: res.page,
    totalPages: Math.min(res.total_pages, 500),
    totalResults: res.total_results,
    isDemoMode: false,
  };
}

export interface SearchMediaResult extends PaginatedMediaResult {
  people: PersonSummary[];
  matchedPerson?: PersonSummary | null;
}

interface TmdbRawPerson {
  id: number;
  media_type?: string;
  name?: string;
  profile_path?: string | null;
  known_for_department?: string;
  known_for?: TmdbRawItem[];
}

function translateDepartment(dept?: string): string {
  switch (dept) {
    case 'Acting':
      return 'Актёр / Актриса';
    case 'Directing':
      return 'Режиссёр';
    case 'Writing':
      return 'Сценарист';
    case 'Production':
      return 'Продюсер';
    default:
      return 'Киноиндустрия';
  }
}

export async function fetchPersonFilmography(
  personId: number,
  fallbackName = ''
): Promise<{ person: PersonSummary; items: MediaItem[]; isDemoMode: boolean }> {
  const { tmdbApiKey } = getEffectiveApiKeys();
  if (!tmdbApiKey) {
    return {
      person: {
        id: personId,
        name: fallbackName || 'Актёр',
        profilePath: null,
        knownForDepartment: 'Актёр / Актриса',
        knownForTitles: [],
      },
      items: MOCK_MEDIA_ITEMS.slice(0, 8),
      isDemoMode: true,
    };
  }

  const [personRes, creditsRes] = await Promise.all([
    tmdbFetch<{
      id: number;
      name: string;
      profile_path?: string | null;
      known_for_department?: string;
    }>(`/person/${personId}`),
    tmdbFetch<{
      cast?: TmdbRawItem[];
      crew?: (TmdbRawItem & { job?: string })[];
    }>(`/person/${personId}/combined_credits`),
  ]);

  const combinedRaw: TmdbRawItem[] = [
    ...(creditsRes.cast ?? []),
    ...(creditsRes.crew ?? []).filter(
      (c) => c.job === 'Director' || c.job === 'Creator' || c.job === 'Screenplay'
    ),
  ];

  const seen = new Set<string>();
  const items: MediaItem[] = [];

  for (const raw of combinedRaw) {
    if (raw.media_type !== 'movie' && raw.media_type !== 'tv') continue;
    const item = normalizeMediaItem(raw);
    const key = `${item.mediaType}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }

  items.sort((a, b) => {
    const scoreA = (a.popularity ?? 0) + (a.voteCount > 50 ? 25 : 0);
    const scoreB = (b.popularity ?? 0) + (b.voteCount > 50 ? 25 : 0);
    return scoreB - scoreA;
  });

  return {
    person: {
      id: personRes.id,
      name: personRes.name || fallbackName,
      profilePath: personRes.profile_path ?? null,
      knownForDepartment: translateDepartment(personRes.known_for_department),
      knownForTitles: items.slice(0, 3).map((i) => i.title),
    },
    items,
    isDemoMode: false,
  };
}

export async function searchMedia(query: string, page = 1): Promise<SearchMediaResult> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { items: [], people: [], page: 1, totalPages: 1, totalResults: 0, isDemoMode: false };
  }

  const { tmdbApiKey } = getEffectiveApiKeys();
  if (!tmdbApiKey) {
    const q = trimmed.toLowerCase();
    const matched = MOCK_MEDIA_ITEMS.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.originalTitle.toLowerCase().includes(q) ||
        item.overview.toLowerCase().includes(q) ||
        item.releaseYear.includes(q)
    );
    return {
      items: matched,
      people: [],
      page: 1,
      totalPages: 1,
      totalResults: matched.length,
      isDemoMode: true,
    };
  }

  const res = await tmdbFetch<TmdbPagedResponse<TmdbRawItem & TmdbRawPerson>>('/search/multi', {
    query: trimmed,
    page,
    include_adult: false,
  });

  const mediaItems = res.results
    .filter((item) => item.media_type === 'movie' || item.media_type === 'tv')
    .map((item) => normalizeMediaItem(item));

  const people: PersonSummary[] = res.results
    .filter((item) => item.media_type === 'person' && Boolean(item.name))
    .map((p) => ({
      id: p.id,
      name: p.name!,
      profilePath: p.profile_path ?? null,
      knownForDepartment: translateDepartment(p.known_for_department),
      knownForTitles: (p.known_for ?? [])
        .map((k) => k.title || k.name || '')
        .filter(Boolean)
        .slice(0, 3),
    }));

  // If the user searched for an actor/director by name and no movies matched directly,
  // automatically fetch the top matched person's filmography so results appear immediately.
  if (mediaItems.length === 0 && people.length > 0 && page === 1) {
    try {
      const filmography = await fetchPersonFilmography(people[0].id, people[0].name);
      return {
        items: filmography.items,
        people,
        matchedPerson: filmography.person,
        page: 1,
        totalPages: 1,
        totalResults: filmography.items.length,
        isDemoMode: false,
      };
    } catch {
      // Fall back to known_for entries from search/multi
      const knownForItems: MediaItem[] = [];
      const seen = new Set<string>();
      for (const rawPerson of res.results) {
        if (rawPerson.media_type !== 'person' || !rawPerson.known_for) continue;
        for (const k of rawPerson.known_for) {
          if (k.media_type !== 'movie' && k.media_type !== 'tv') continue;
          const normalized = normalizeMediaItem(k);
          const key = `${normalized.mediaType}:${normalized.id}`;
          if (!seen.has(key)) {
            seen.add(key);
            knownForItems.push(normalized);
          }
        }
      }
      return {
        items: knownForItems,
        people,
        matchedPerson: people[0],
        page: 1,
        totalPages: 1,
        totalResults: knownForItems.length,
        isDemoMode: false,
      };
    }
  }

  return {
    items: mediaItems,
    people,
    matchedPerson: null,
    page: res.page,
    totalPages: Math.min(res.total_pages, 500),
    totalResults: res.total_results,
    isDemoMode: false,
  };
}

interface TmdbDetailResponse extends TmdbRawItem {
  status?: string;
  tagline?: string;
  runtime?: number;
  episode_run_time?: number[];
  production_countries?: { iso_3166_1: string; name: string }[];
  origin_country?: string[];
  external_ids?: { imdb_id?: string | null };
  imdb_id?: string | null;
  credits?: {
    cast?: { id: number; name: string; character?: string; profile_path?: string | null }[];
    crew?: { id: number; name: string; job?: string }[];
  };
  created_by?: { id: number; name: string }[];
  videos?: {
    results?: {
      id: string;
      key: string;
      name: string;
      site: string;
      type: string;
      iso_639_1?: string;
    }[];
  };
  release_dates?: {
    results?: {
      iso_3166_1: string;
      release_dates: { certification: string }[];
    }[];
  };
  content_ratings?: {
    results?: {
      iso_3166_1: string;
      rating: string;
    }[];
  };
  number_of_seasons?: number;
  number_of_episodes?: number;
  seasons?: {
    id: number;
    season_number: number;
    name: string;
    episode_count: number;
    air_date?: string | null;
    poster_path?: string | null;
  }[];
  belongs_to_collection?: {
    id: number;
    name: string;
    poster_path: string | null;
    backdrop_path: string | null;
  } | null;
  alternative_titles?: {
    titles?: { iso_3166_1: string; title: string; type?: string }[];
    results?: { iso_3166_1: string; title: string; type?: string }[];
  };
  similar?: TmdbPagedResponse;
  recommendations?: TmdbPagedResponse;
}

function extractEnglishTitle(
  ruData: TmdbDetailResponse,
  enData: TmdbDetailResponse | null,
  base: MediaItem
): string | undefined {
  const fromEn = enData?.title?.trim() || enData?.name?.trim();
  if (fromEn) return fromEn;
  if (base.originalLanguage === 'en' && base.originalTitle.trim()) {
    return base.originalTitle.trim();
  }
  const altList = ruData.alternative_titles?.titles ?? ruData.alternative_titles?.results ?? [];
  const us = altList.find((item) => item.iso_3166_1 === 'US' && item.title?.trim());
  if (us?.title) return us.title.trim();
  const gb = altList.find((item) => item.iso_3166_1 === 'GB' && item.title?.trim());
  if (gb?.title) return gb.title.trim();
  return undefined;
}

function extractCertification(raw: TmdbDetailResponse, mediaType: MediaType): string | null {
  if (mediaType === 'movie' && raw.release_dates?.results) {
    const ru = raw.release_dates.results.find((r) => r.iso_3166_1 === 'RU');
    const us = raw.release_dates.results.find((r) => r.iso_3166_1 === 'US');
    const pick = ru ?? us;
    const cert = pick?.release_dates.find((d) => d.certification)?.certification;
    if (cert) return cert;
  }
  if (mediaType === 'tv' && raw.content_ratings?.results) {
    const ru = raw.content_ratings.results.find((r) => r.iso_3166_1 === 'RU');
    const us = raw.content_ratings.results.find((r) => r.iso_3166_1 === 'US');
    return ru?.rating || us?.rating || null;
  }
  return null;
}

export async function searchTmdbMultiCandidates(query: string): Promise<MediaItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const { tmdbApiKey } = getEffectiveApiKeys();
  if (!tmdbApiKey) return [];

  const res = await tmdbFetch<TmdbPagedResponse<TmdbRawItem>>('/search/multi', {
    query: trimmed,
    page: 1,
    include_adult: false,
  });

  return (res.results ?? [])
    .filter((item) => item.media_type === 'movie' || item.media_type === 'tv')
    .map((item) => normalizeMediaItem(item));
}

export async function fetchTvSeasonsSummary(tvId: number): Promise<SeasonSummary[]> {
  const { tmdbApiKey } = getEffectiveApiKeys();
  if (!tmdbApiKey || !Number.isFinite(tvId) || tvId <= 0) return [];

  const data = await tmdbFetch<TmdbDetailResponse>(`/tv/${tvId}`);
  return (data.seasons ?? [])
    .filter((s) => s.season_number > 0)
    .map((s) => ({
      id: s.id,
      seasonNumber: s.season_number,
      name: s.name,
      episodeCount: s.episode_count,
      airDate: s.air_date,
      posterPath: s.poster_path,
    }));
}

export interface EpisodeSummary {
  episodeNumber: number;
  name: string;
  overview: string;
  stillPath: string | null;
  airDate: string | null;
  runtime: number | null;
}

interface TmdbRawEpisode {
  episode_number: number;
  name?: string;
  overview?: string;
  still_path?: string | null;
  air_date?: string | null;
  runtime?: number | null;
}

/** Список серий сезона (названия и кадры) — для выбора серии на ТВ. */
export async function fetchTvSeasonEpisodes(
  tvId: number,
  seasonNumber: number
): Promise<EpisodeSummary[]> {
  const { tmdbApiKey } = getEffectiveApiKeys();
  if (!tmdbApiKey || !Number.isFinite(tvId) || tvId <= 0 || seasonNumber < 0) return [];

  const data = await tmdbFetch<{ episodes?: TmdbRawEpisode[] }>(
    `/tv/${tvId}/season/${seasonNumber}`
  );
  return (data.episodes ?? [])
    .filter((ep) => Number.isInteger(ep.episode_number) && ep.episode_number > 0)
    .map((ep) => ({
      episodeNumber: ep.episode_number,
      name: ep.name?.trim() || `Серия ${ep.episode_number}`,
      overview: ep.overview?.trim() || '',
      stillPath: ep.still_path ?? null,
      airDate: ep.air_date ?? null,
      runtime: typeof ep.runtime === 'number' && ep.runtime > 0 ? ep.runtime : null,
    }));
}

export async function fetchTmdbImdbId(
  mediaType: MediaType,
  id: number
): Promise<string | null> {
  const { tmdbApiKey } = getEffectiveApiKeys();
  if (!tmdbApiKey || !Number.isFinite(id) || id <= 0) return null;

  const data = await tmdbFetch<{ imdb_id?: string | null }>(`/${mediaType}/${id}/external_ids`);
  return data.imdb_id?.trim() || null;
}

export interface FetchMediaDetailsOptions {
  /**
   * Облегчённый ответ для ТВ: без похожих, рекомендаций и коллекции
   * (меньше JSON и на один запрос меньше).
   */
  lite?: boolean;
}

export async function fetchMediaDetails(
  mediaType: MediaType,
  id: number,
  options: FetchMediaDetailsOptions = {}
): Promise<{ details: MediaDetails; isDemoMode: boolean }> {
  const lite = Boolean(options.lite);
  const { tmdbApiKey } = getEffectiveApiKeys();
  if (!tmdbApiKey) {
    return {
      details: getMockMediaDetails(mediaType, id),
      isDemoMode: true,
    };
  }

  const appendParts = [
    'external_ids',
    'credits',
    'videos',
    ...(lite ? [] : ['recommendations', 'similar']),
    mediaType === 'movie' ? 'release_dates' : 'content_ratings',
    'alternative_titles',
  ];
  const append = appendParts.join(',');

  const ruData = await tmdbFetch<TmdbDetailResponse>(`/${mediaType}/${id}`, {
    append_to_response: append,
    include_video_language: 'ru,en,null',
  });

  // Fallback to en-US if Russian overview or videos are missing
  let enData: TmdbDetailResponse | null = null;
  if (!ruData.overview || (ruData.videos?.results?.length ?? 0) === 0) {
    try {
      enData = await tmdbFetch<TmdbDetailResponse>(
        `/${mediaType}/${id}`,
        { append_to_response: 'videos' },
        'en-US'
      );
    } catch {
      enData = null;
    }
  }

  const base = normalizeMediaItem(ruData, mediaType);
  const englishTitle = extractEnglishTitle(ruData, enData, base);
  const overview = ruData.overview || enData?.overview || '';
  const tagline = ruData.tagline || enData?.tagline || '';

  const director =
    ruData.credits?.crew?.find((c) => c.job === 'Director')?.name ??
    ruData.created_by?.[0]?.name ??
    null;

  const rawVideos = [
    ...(ruData.videos?.results ?? []),
    ...(enData?.videos?.results ?? []),
  ].filter((v) => v.site === 'YouTube');

  const seenVideoKeys = new Set<string>();
  const videos: VideoTrailer[] = [];
  for (const v of rawVideos) {
    if (seenVideoKeys.has(v.key)) continue;
    seenVideoKeys.add(v.key);
    videos.push({
      id: v.id,
      key: v.key,
      name: v.name,
      site: v.site,
      type: v.type,
      iso6391: v.iso_639_1,
    });
  }

  // Sort trailers first, preferring Russian trailers
  videos.sort((a, b) => {
    const aScore = (a.type === 'Trailer' ? 2 : 0) + (a.iso6391 === 'ru' ? 1 : 0);
    const bScore = (b.type === 'Trailer' ? 2 : 0) + (b.iso6391 === 'ru' ? 1 : 0);
    return bScore - aScore;
  });

  let collection: CollectionInfo | null = null;
  if (!lite && ruData.belongs_to_collection?.id) {
    try {
      const colRes = await tmdbFetch<{
        id: number;
        name: string;
        poster_path: string | null;
        backdrop_path: string | null;
        parts?: TmdbRawItem[];
      }>(`/collection/${ruData.belongs_to_collection.id}`);
      const parts = (colRes.parts ?? [])
        .map((p) => normalizeMediaItem(p, 'movie'))
        .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
      if (parts.length > 1) {
        collection = {
          id: colRes.id,
          name: colRes.name,
          posterPath: colRes.poster_path,
          backdropPath: colRes.backdrop_path,
          parts,
        };
      }
    } catch {
      collection = null;
    }
  }

  const seasons: SeasonSummary[] | undefined = ruData.seasons
    ?.filter((s) => s.season_number > 0)
    .map((s) => ({
      id: s.id,
      seasonNumber: s.season_number,
      name: s.name,
      episodeCount: s.episode_count,
      airDate: s.air_date,
      posterPath: s.poster_path,
    }));

  const runtime =
    mediaType === 'movie'
      ? ruData.runtime ?? null
      : ruData.episode_run_time?.[0] ?? null;

  const countries =
    ruData.production_countries?.map((c) => c.name) ?? ruData.origin_country ?? [];

  const details: MediaDetails = {
    ...base,
    englishTitle,
    status: ruData.status ?? enData?.status,
    overview,
    tagline,
    imdbId: ruData.external_ids?.imdb_id ?? ruData.imdb_id ?? null,
    genres: ruData.genres ?? [],
    runtime,
    countries,
    certification: extractCertification(ruData, mediaType),
    director,
    cast: (ruData.credits?.cast ?? []).slice(0, 14).map((c) => ({
      id: c.id,
      name: c.name,
      character: c.character || '',
      profilePath: c.profile_path ?? null,
    })),
    videos,
    numberOfSeasons: ruData.number_of_seasons,
    numberOfEpisodes: ruData.number_of_episodes,
    seasons,
    collection,
    similar: (ruData.similar?.results ?? []).slice(0, 12).map((s) => normalizeMediaItem(s, mediaType)),
    recommendations: (ruData.recommendations?.results ?? [])
      .slice(0, 12)
      .map((r) => normalizeMediaItem(r, mediaType)),
  };

  return { details, isDemoMode: false };
}

export const RANDOM_RECOMMENDATION_MAX_PAGES = 15;

export function getMediaKey(item: Pick<MediaItem, 'mediaType' | 'id'>): string {
  return `${item.mediaType}:${item.id}`;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Picks a random title matching the criteria. Titles whose key
 * (see getMediaKey) is in `excludeKeys` are never returned, so a caller can
 * guarantee no repeats within one session. Pages are scanned in random order
 * until an unseen title is found; null means nothing (new) matches.
 */
export async function fetchRandomRecommendation(params: {
  category: 'movie' | 'tv' | 'anime';
  genreId: number | null;
  minRating: number;
  excludeKeys?: ReadonlySet<string>;
}): Promise<MediaItem | null> {
  const filters: CatalogFilters = {
    category: params.category,
    genreIds: params.genreId ? [params.genreId] : [],
    yearFrom: null,
    yearTo: null,
    minRating: params.minRating,
    sortBy: 'popularity.desc',
  };
  const exclude = params.excludeKeys ?? new Set<string>();
  const pickFrom = (items: MediaItem[]): MediaItem | null => {
    const fresh = items.filter((item) => !exclude.has(getMediaKey(item)));
    if (fresh.length === 0) return null;
    return fresh[Math.floor(Math.random() * fresh.length)] ?? null;
  };

  const firstPage = await fetchCatalogPage(filters, 1);
  if (firstPage.items.length === 0) return null;
  if (firstPage.isDemoMode || firstPage.totalPages <= 1) {
    return pickFrom(firstPage.items);
  }

  const pageCount = Math.min(firstPage.totalPages, RANDOM_RECOMMENDATION_MAX_PAGES);
  const pages = shuffle(Array.from({ length: pageCount }, (_, i) => i + 1));
  for (const page of pages) {
    let items = firstPage.items;
    if (page !== 1) {
      try {
        items = (await fetchCatalogPage(filters, page)).items;
      } catch {
        continue;
      }
    }
    const picked = pickFrom(items);
    if (picked) return picked;
  }
  return null;
}
