import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchExternalRatings, getCachedRating } from './ratings';

const params = {
  mediaType: 'movie' as const,
  tmdbId: 603,
  imdbId: 'tt0133093',
  title: 'Матрица',
  originalTitle: 'The Matrix',
  year: '1999',
  tmdbRating: 8.2,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const omdbOk = { Response: 'True', imdbRating: '8.7', imdbVotes: '2,000,000' };
const kpOk = { items: [{ kinopoiskId: 301, ratingKinopoisk: 8.5, ratingImdb: 8.7 }] };

beforeEach(() => {
  vi.stubEnv('VITE_OMDB_API_KEY', 'omdb-key');
  vi.stubEnv('VITE_KP_API_KEY', 'kp-key');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('fetchExternalRatings caching', () => {
  it('caches a complete successful answer', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('omdbapi') ? jsonResponse(omdbOk) : jsonResponse(kpOk)
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchExternalRatings(params);
    expect(result).toMatchObject({ imdbRating: 8.7, kpRating: 8.5, kpId: 301 });
    expect(getCachedRating('movie:603')).not.toBeNull();

    await fetchExternalRatings(params);
    expect(fetchMock).toHaveBeenCalledTimes(2); // second call served from cache
  });

  it('does not cache empty ratings after a rate limit, so the next visit retries', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ message: 'Too many requests' }, 429));
    vi.stubGlobal('fetch', fetchMock);

    const failed = await fetchExternalRatings(params);
    expect(failed.imdbRating).toBeNull();
    expect(failed.kpRating).toBeNull();
    expect(getCachedRating('movie:603')).toBeNull();

    fetchMock.mockImplementation(async (url?: unknown) =>
      String(url).includes('omdbapi') ? jsonResponse(omdbOk) : jsonResponse(kpOk)
    );
    const recovered = await fetchExternalRatings(params);
    expect(recovered).toMatchObject({ imdbRating: 8.7, kpRating: 8.5 });
  });

  it('does not cache after a network error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      })
    );

    await fetchExternalRatings(params);
    expect(getCachedRating('movie:603')).toBeNull();
  });

  it('still falls back to the Kinopoisk keyword search when the IMDb lookup fails', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('omdbapi')) return jsonResponse(omdbOk);
      if (url.includes('imdbId=')) return jsonResponse({}, 500);
      return jsonResponse({ items: [{ kinopoiskId: 301, ratingKinopoisk: 8.5, year: 1999 }] });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchExternalRatings(params);
    expect(result.kpRating).toBe(8.5);
    // The keyword search found the title, so the answer is complete and cacheable
    expect(getCachedRating('movie:603')).not.toBeNull();
  });

  it('does not cache when the IMDb lookup failed and the keyword search found nothing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('omdbapi')) return jsonResponse(omdbOk);
        if (url.includes('imdbId=')) return jsonResponse({}, 503);
        return jsonResponse({ items: [] });
      })
    );

    const result = await fetchExternalRatings(params);
    expect(result.kpRating).toBeNull();
    expect(getCachedRating('movie:603')).toBeNull();
  });

  it('caches a definitive "not found" answer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('omdbapi')
          ? jsonResponse({ Response: 'False', Error: 'Movie not found!' })
          : jsonResponse({ items: [] })
      )
    );

    await fetchExternalRatings(params);
    expect(getCachedRating('movie:603')).not.toBeNull();
  });

  it('does not cache OMDb HTTP 200 "Request limit reached!" responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('omdbapi')
          ? jsonResponse({ Response: 'False', Error: 'Request limit reached!' }, 200)
          : jsonResponse(kpOk)
      )
    );

    await fetchExternalRatings(params);
    expect(getCachedRating('movie:603')).toBeNull();
  });

  it('upgrades cached Hero ratings (without imdbId) via OMDb once imdbId is known on WatchPage', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('omdbapi')) return jsonResponse(omdbOk);
      return jsonResponse({ items: [{ kinopoiskId: 301, ratingKinopoisk: 8.5, ratingImdb: null }] });
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1. HomePage Hero fetches without imdbId -> KP returns kpRating only, imdbRating is null
    const heroResult = await fetchExternalRatings({ ...params, imdbId: undefined });
    expect(heroResult).toMatchObject({ kpRating: 8.5, imdbRating: null });
    expect(getCachedRating('movie:603')?.omdbChecked).toBe(false);

    // 2. WatchPage fetches with imdbId -> upgrades via OMDb without re-querying KP
    const watchResult = await fetchExternalRatings(params);
    expect(watchResult).toMatchObject({ kpRating: 8.5, imdbRating: 8.7 });
    expect(getCachedRating('movie:603')?.omdbChecked).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2); // 1 KP call + 1 OMDb call
  });
});
