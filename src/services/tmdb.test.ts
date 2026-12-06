import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MediaItem } from '../types/media';
import { fetchHomePageData, fetchRandomRecommendation, getMediaKey, selectHeroItems } from './tmdb';

function makeItem(id: number, patch: Partial<MediaItem> = {}): MediaItem {
  return {
    id,
    mediaType: 'movie',
    title: `Фильм ${id}`,
    originalTitle: `Movie ${id}`,
    overview: `Описание фильма ${id}`,
    posterPath: `/p${id}.jpg`,
    backdropPath: `/b${id}.jpg`,
    releaseDate: '2026-02-01',
    releaseYear: '2026',
    voteAverage: 7.5,
    voteCount: 200,
    genreIds: [28],
    ...patch,
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

describe('selectHeroItems', () => {
  it('filters out unreleased titles and theatrical-only trending movies, keeps trending TV, prioritizes >= 6.0, and caps at 7', () => {
    const today = '2026-05-01';
    const digital: MediaItem[] = [
      makeItem(1, { releaseDate: '2026-06-15', voteAverage: 9.0 }), // future -> excluded
      makeItem(2, { voteAverage: 5.2 }), // low rating -> after >= 6.0
      makeItem(3, { voteAverage: 7.8 }),
      makeItem(4, { backdropPath: null }), // missing backdrop -> excluded
      makeItem(5, { overview: '' }), // missing overview -> fallback only
      makeItem(6, { voteAverage: 8.1 }),
      makeItem(7, { voteAverage: 7.1 }),
      makeItem(8, { voteAverage: 6.8 }),
    ];
    const trending: MediaItem[] = [
      makeItem(999, {
        mediaType: 'movie',
        title: 'Голодные игры: Рассвет жатвы',
        releaseDate: '2026-04-20',
        voteAverage: 8.8,
      }), // theatrical-only trending movie -> must be excluded
      makeItem(3, { voteAverage: 7.8 }), // duplicate of digital #3
      makeItem(10, { mediaType: 'tv', voteAverage: 8.5 }),
      makeItem(11, { mediaType: 'tv', voteAverage: 7.4 }),
      makeItem(12, { mediaType: 'tv', voteAverage: 6.5 }),
      makeItem(13, { mediaType: 'tv', voteAverage: 8.9 }),
    ];

    const picked = selectHeroItems(digital, trending, today, 7);

    expect(picked).toHaveLength(7);
    expect(picked.map((i) => i.id)).not.toContain(1); // unreleased
    expect(picked.map((i) => i.id)).not.toContain(4); // no backdrop
    expect(picked.map((i) => i.id)).not.toContain(999); // theatrical-only trending movie excluded
    // Trending TV shows are included alongside digital movies
    expect(picked.some((i) => i.mediaType === 'tv')).toBe(true);
    // No duplicate keys
    const keys = picked.map((i) => `${i.mediaType}:${i.id}`);
    expect(new Set(keys).size).toBe(7);
    // All 7 picked slots are filled by strong (>= 6.0) titles ahead of low-rated #2
    expect(picked.every((i) => i.voteAverage >= 6.0)).toBe(true);
    expect(picked.map((i) => i.id)).not.toContain(2);
  });
});

describe('fetchHomePageData', () => {
  it('populates heroItems (6-7 slides) and digitalReleases in demo mode without TMDb key', async () => {
    vi.stubEnv('VITE_TMDB_API_KEY', '');
    const data = await fetchHomePageData();

    expect(data.isDemoMode).toBe(true);
    expect(data.heroItems.length).toBeGreaterThanOrEqual(6);
    expect(data.heroItems.length).toBeLessThanOrEqual(7);
    expect(data.digitalReleases.length).toBeGreaterThan(0);
    expect(data.hero.id).toBe(data.heroItems[0].id);
  });

  it('requests fresh digital releases with primary_release_date bounds, drops old re-releases (2013), and excludes theatrical trending movies from Hero', async () => {
    vi.stubEnv('VITE_TMDB_API_KEY', 'test-tmdb-key');

    const freshDate = isoDaysAgo(45);
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        requestedUrls.push(url);

        if (url.includes('/discover/movie')) {
          return new Response(
            JSON.stringify({
              page: 1,
              total_pages: 1,
              total_results: 2,
              results: [
                {
                  id: 101299,
                  media_type: 'movie',
                  title: 'Голодные игры: И вспыхнет пламя',
                  original_title: 'The Hunger Games: Catching Fire',
                  overview: 'Старый фильм 2013 года.',
                  poster_path: '/old.jpg',
                  backdrop_path: '/old-b.jpg',
                  release_date: '2013-11-15',
                  vote_average: 7.4,
                  vote_count: 17000,
                  genre_ids: [12],
                },
                {
                  id: 555,
                  media_type: 'movie',
                  title: 'Новый цифровой релиз',
                  original_title: 'New Digital Release',
                  overview: 'Отличное описание на русском.',
                  poster_path: '/p555.jpg',
                  backdrop_path: '/b555.jpg',
                  release_date: freshDate,
                  vote_average: 7.6,
                  vote_count: 150,
                  genre_ids: [28],
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (url.includes('/trending/all/week')) {
          return new Response(
            JSON.stringify({
              page: 1,
              total_pages: 1,
              total_results: 2,
              results: [
                {
                  id: 777,
                  media_type: 'movie',
                  title: 'Голодные игры: Рассвет жатвы',
                  original_title: 'The Hunger Games: Sunrise on the Reaping',
                  overview: 'Идёт только в кинотеатрах.',
                  poster_path: '/cinema.jpg',
                  backdrop_path: '/cinema-b.jpg',
                  release_date: isoDaysAgo(7),
                  vote_average: 7.7,
                  vote_count: 300,
                  genre_ids: [878],
                },
                {
                  id: 888,
                  media_type: 'tv',
                  name: 'Трендовый сериал',
                  original_name: 'Trending Show',
                  overview: 'Популярный сериал недели.',
                  poster_path: '/tv888.jpg',
                  backdrop_path: '/tv888-b.jpg',
                  first_air_date: freshDate,
                  vote_average: 8.3,
                  vote_count: 420,
                  genre_ids: [18],
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        return new Response(
          JSON.stringify({ page: 1, total_pages: 1, total_results: 0, results: [] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    const data = await fetchHomePageData();

    const discoverCall = requestedUrls.find((u) => u.includes('/discover/movie'));
    expect(discoverCall).toBeDefined();
    expect(discoverCall).toContain('with_release_type=4');
    expect(discoverCall).toContain('release_date.lte=');
    expect(discoverCall).toContain('release_date.gte=');
    expect(discoverCall).toContain('primary_release_date.lte=');
    expect(discoverCall).toContain('primary_release_date.gte=');
    expect(discoverCall).toContain('vote_count.gte=20');

    expect(data.isDemoMode).toBe(false);
    // 2013 re-release filtered out; fresh digital release kept
    expect(data.digitalReleases.map((i) => i.id)).toEqual([555]);
    // Hero includes digital movie #555 and trending TV #888, but NOT theatrical movie #777
    expect(data.heroItems.map((i) => i.id)).toEqual([555, 888]);
    expect(data.heroItems.map((i) => i.id)).not.toContain(777);
  });

  it('backfills page 2 of digital releases when page 1 has fewer than 12 fresh items', async () => {
    vi.stubEnv('VITE_TMDB_API_KEY', 'test-tmdb-key');

    const freshDate = isoDaysAgo(30);
    const discoverPages: string[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/discover/movie')) {
          const parsed = new URL(url);
          const page = parsed.searchParams.get('page') ?? '1';
          discoverPages.push(page);
          const results =
            page === '1'
              ? [
                  {
                    id: 10,
                    title: 'Свежий 1',
                    original_title: 'Fresh 1',
                    overview: 'Описание 1',
                    poster_path: '/p10.jpg',
                    backdrop_path: '/b10.jpg',
                    release_date: freshDate,
                    vote_average: 7.5,
                    vote_count: 100,
                    genre_ids: [28],
                  },
                ]
              : [
                  {
                    id: 20,
                    title: 'Свежий 2',
                    original_title: 'Fresh 2',
                    overview: 'Описание 2',
                    poster_path: '/p20.jpg',
                    backdrop_path: '/b20.jpg',
                    release_date: freshDate,
                    vote_average: 7.9,
                    vote_count: 120,
                    genre_ids: [18],
                  },
                ];
          return new Response(
            JSON.stringify({ page: Number(page), total_pages: 3, total_results: 40, results }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        return new Response(
          JSON.stringify({ page: 1, total_pages: 1, total_results: 0, results: [] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    const data = await fetchHomePageData();

    expect(discoverPages).toEqual(['1', '2']);
    expect(data.digitalReleases.map((i) => i.id)).toEqual([10, 20]);
  });
});

describe('fetchRandomRecommendation', () => {
  function stubDiscover(totalPages: number, perPage: number) {
    vi.stubEnv('VITE_TMDB_API_KEY', 'test-tmdb-key');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const page = Number(new URL(url).searchParams.get('page') ?? '1');
        return new Response(
          JSON.stringify({
            page,
            total_pages: totalPages,
            total_results: totalPages * perPage,
            results: Array.from({ length: perPage }, (_, i) => ({
              id: page * 100 + i,
              title: `Фильм ${page}-${i}`,
              original_title: `Movie ${page}-${i}`,
              overview: 'Описание',
              poster_path: '/p.jpg',
              backdrop_path: '/b.jpg',
              release_date: '2025-01-01',
              vote_average: 7.5,
              vote_count: 500,
              genre_ids: [28],
            })),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );
  }

  it('never repeats a title within a session and returns null once every option was shown', async () => {
    stubDiscover(3, 4);
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const picked = await fetchRandomRecommendation({
        category: 'movie',
        genreId: null,
        minRating: 7,
        excludeKeys: seen,
      });
      expect(picked).not.toBeNull();
      const key = getMediaKey(picked!);
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
    expect(seen.size).toBe(12);

    const exhausted = await fetchRandomRecommendation({
      category: 'movie',
      genreId: null,
      minRating: 7,
      excludeKeys: seen,
    });
    expect(exhausted).toBeNull();
  });
});
