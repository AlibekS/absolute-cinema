import { getEffectiveApiKeys } from '../config/api';
import type { ExternalRatings } from '../types/media';
import { fetchWithTimeout } from '../utils/fetchWithTimeout';

const RATINGS_CACHE_KEY = 'absolute_cinema_ratings_cache_v1';
const RATINGS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

type RatingsCacheStore = Record<string, ExternalRatings>;

function readCache(): RatingsCacheStore {
  try {
    const raw = localStorage.getItem(RATINGS_CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as RatingsCacheStore;
  } catch {
    return {};
  }
}

function writeCache(store: RatingsCacheStore): void {
  try {
    const now = Date.now();
    // Prune expired entries to keep localStorage lean
    const pruned: RatingsCacheStore = {};
    for (const [k, v] of Object.entries(store)) {
      if (v && typeof v.fetchedAt === 'number' && now - v.fetchedAt < RATINGS_TTL_MS) {
        pruned[k] = v;
      }
    }
    localStorage.setItem(RATINGS_CACHE_KEY, JSON.stringify(pruned));
  } catch {
    // Ignore quota errors
  }
}

export function clearRatingsCache(): void {
  try {
    localStorage.removeItem(RATINGS_CACHE_KEY);
  } catch {
    // Ignore
  }
}

export function getCachedRating(cacheKey: string): ExternalRatings | null {
  const store = readCache();
  const entry = store[cacheKey];
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > RATINGS_TTL_MS) return null;
  return entry;
}

function saveCachedRating(cacheKey: string, data: ExternalRatings): void {
  const store = readCache();
  store[cacheKey] = data;
  writeCache(store);
}

interface FetchRatingsParams {
  mediaType: 'movie' | 'tv';
  tmdbId: number;
  imdbId?: string | null;
  title?: string;
  originalTitle?: string;
  year?: string;
  tmdbRating?: number | null;
  fallbackImdbRating?: number | null;
  fallbackKpRating?: number | null;
  fallbackKpId?: number | null;
}

interface OmdbResult {
  rating: number | null;
  votes: string | null;
  /** False on network/HTTP failures, i.e. when the answer must not be cached */
  ok: boolean;
}

const OMDB_NOT_FOUND_RE = /not found|incorrect imdb id/i;

async function fetchFromOmdb(imdbId: string, apiKey: string): Promise<OmdbResult> {
  try {
    const res = await fetchWithTimeout(
      `https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&apikey=${encodeURIComponent(apiKey)}`
    );
    if (!res.ok) return { rating: null, votes: null, ok: false };
    const data = (await res.json()) as {
      Response?: string;
      Error?: string;
      imdbRating?: string;
      imdbVotes?: string;
    };
    if (data.Response !== 'True') {
      // OMDb returns HTTP 200 with Response: "False" for both "Movie not found!"
      // AND "Request limit reached!" / "Invalid API key!". Only cache definitive misses.
      const isDefinitiveMiss = OMDB_NOT_FOUND_RE.test(data.Error ?? '');
      return { rating: null, votes: null, ok: isDefinitiveMiss };
    }
    if (!data.imdbRating || data.imdbRating === 'N/A') {
      return { rating: null, votes: null, ok: true };
    }
    const parsed = parseFloat(data.imdbRating);
    return {
      rating: Number.isFinite(parsed) ? parsed : null,
      votes: data.imdbVotes && data.imdbVotes !== 'N/A' ? data.imdbVotes : null,
      ok: true,
    };
  } catch {
    return { rating: null, votes: null, ok: false };
  }
}

interface KpFilmResult {
  kinopoiskId?: number;
  filmId?: number;
  ratingKinopoisk?: number | null;
  ratingImdb?: number | null;
  year?: number | string | null;
  imdbId?: string | null;
}

interface KinopoiskResult {
  kpRating: number | null;
  kpId: number | null;
  imdbRating: number | null;
  /** False on network/HTTP failures (rate limit, outage), i.e. when not to cache */
  ok: boolean;
}

async function fetchFromKinopoisk(
  params: { imdbId?: string | null; keyword?: string; year?: string },
  apiKey: string
): Promise<KinopoiskResult> {
  const headers = {
    'X-API-KEY': apiKey,
    'Content-Type': 'application/json',
  };
  const toResult = (match: KpFilmResult): KinopoiskResult => ({
    kpRating: typeof match.ratingKinopoisk === 'number' ? match.ratingKinopoisk : null,
    kpId: match.kinopoiskId ?? match.filmId ?? null,
    imdbRating: typeof match.ratingImdb === 'number' ? match.ratingImdb : null,
    ok: true,
  });
  let hadFailure = false;

  try {
    // 1. Prefer exact lookup by imdbId via v2.2/films
    if (params.imdbId) {
      const url = `https://kinopoiskapiunofficial.tech/api/v2.2/films?imdbId=${encodeURIComponent(params.imdbId)}`;
      const res = await fetchWithTimeout(url, { headers });
      if (res.ok) {
        const data = (await res.json()) as { items?: KpFilmResult[] };
        const match = data.items?.[0];
        if (match) {
          return toResult(match);
        }
      } else {
        hadFailure = true;
      }
    }

    // 2. Fallback keyword search with optional year filtering
    if (params.keyword) {
      const searchParams = new URLSearchParams({
        keyword: params.keyword,
        page: '1',
      });
      if (params.year && /^\d{4}$/.test(params.year)) {
        searchParams.set('yearFrom', params.year);
        searchParams.set('yearTo', params.year);
      }
      const url = `https://kinopoiskapiunofficial.tech/api/v2.2/films?${searchParams.toString()}`;
      const res = await fetchWithTimeout(url, { headers });
      if (res.ok) {
        const data = (await res.json()) as { items?: KpFilmResult[] };
        const items = data.items ?? [];
        const match = items.find((item) => {
          if (params.imdbId && item.imdbId && item.imdbId !== params.imdbId) {
            return false;
          }
          if (params.year && /^\d{4}$/.test(params.year) && item.year) {
            const itemYear = Number(item.year);
            if (Number.isFinite(itemYear) && Math.abs(itemYear - Number(params.year)) > 1) {
              return false;
            }
          }
          return true;
        });
        if (match) {
          return toResult(match);
        }
      } else {
        hadFailure = true;
      }
    }
  } catch {
    // Graceful degradation on network or rate limit failure
    hadFailure = true;
  }

  return { kpRating: null, kpId: null, imdbRating: null, ok: !hadFailure };
}

export async function fetchExternalRatings(params: FetchRatingsParams): Promise<ExternalRatings> {
  const { omdbApiKey, kpApiKey } = getEffectiveApiKeys();
  const cacheKey = `${params.mediaType}:${params.tmdbId}`;
  const cached = getCachedRating(cacheKey);
  const canUpgradeWithOmdb = Boolean(
    cached &&
      omdbApiKey &&
      params.imdbId &&
      cached.imdbRating === null &&
      !cached.omdbChecked
  );

  if (cached && !canUpgradeWithOmdb) {
    return {
      ...cached,
      tmdbRating: params.tmdbRating ?? cached.tmdbRating,
    };
  }

  let imdbRating: number | null = cached?.imdbRating ?? params.fallbackImdbRating ?? null;
  let imdbVotes: string | null = cached?.imdbVotes ?? null;
  let kpRating: number | null = cached?.kpRating ?? params.fallbackKpRating ?? null;
  let kpId: number | null = cached?.kpId ?? params.fallbackKpId ?? null;

  const tasks: Promise<void>[] = [];
  let allRequestsSucceeded = true;
  const shouldQueryOmdb = Boolean(omdbApiKey && params.imdbId);
  const shouldQueryKp = Boolean(
    !canUpgradeWithOmdb && kpApiKey && (params.imdbId || params.originalTitle || params.title)
  );

  if (shouldQueryOmdb && params.imdbId) {
    tasks.push(
      fetchFromOmdb(params.imdbId, omdbApiKey).then((res) => {
        if (!res.ok) allRequestsSucceeded = false;
        if (res.rating !== null) imdbRating = res.rating;
        if (res.votes) imdbVotes = res.votes;
      })
    );
  }

  if (shouldQueryKp) {
    tasks.push(
      fetchFromKinopoisk(
        {
          imdbId: params.imdbId,
          keyword: params.originalTitle || params.title,
          year: params.year,
        },
        kpApiKey
      ).then((res) => {
        if (!res.ok) allRequestsSucceeded = false;
        if (res.kpRating !== null) kpRating = res.kpRating;
        if (res.kpId !== null) kpId = res.kpId;
        if (imdbRating === null && res.imdbRating !== null) {
          imdbRating = res.imdbRating;
        }
      })
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }

  const result: ExternalRatings = {
    imdbRating,
    imdbVotes,
    kpRating,
    kpId,
    tmdbRating: params.tmdbRating ?? null,
    omdbChecked: shouldQueryOmdb || Boolean(cached?.omdbChecked),
    fetchedAt: Date.now(),
  };

  // Cache only complete answers: a rate limit or outage must not hide ratings for 7 days
  const queriedExternalApis = tasks.length > 0;
  if (
    allRequestsSucceeded &&
    (queriedExternalApis || imdbRating !== null || kpRating !== null)
  ) {
    saveCachedRating(cacheKey, result);
  }

  return result;
}
