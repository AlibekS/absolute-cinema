import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MediaItem } from '../types/media';
import { fetchHomePageData, selectHeroItems } from './tmdb';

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

describe('selectHeroItems', () => {
  it('filters out unreleased titles, deduplicates digital & trending, prioritizes >= 6.0, and caps at 7', () => {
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

  it('requests TMDb /discover/movie with with_release_type=4 for digitalReleases', async () => {
    vi.stubEnv('VITE_TMDB_API_KEY', 'test-tmdb-key');

    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        requestedUrls.push(url);
        return new Response(
          JSON.stringify({
            page: 1,
            total_pages: 1,
            total_results: 1,
            results: [
              {
                id: 555,
                media_type: 'movie',
                title: 'Новый цифровой релиз',
                original_title: 'New Digital Release',
                overview: 'Отличное описание на русском.',
                poster_path: '/p555.jpg',
                backdrop_path: '/b555.jpg',
                release_date: '2024-01-15',
                vote_average: 7.6,
                vote_count: 150,
                genre_ids: [28],
              },
            ],
          }),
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
    expect(discoverCall).toContain('vote_count.gte=20');
    expect(data.isDemoMode).toBe(false);
    expect(data.digitalReleases[0]?.id).toBe(555);
    expect(data.heroItems[0]?.id).toBe(555);
  });
});
