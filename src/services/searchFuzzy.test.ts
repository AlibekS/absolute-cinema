import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  editDistance,
  normalizeSearchText,
  significantWords,
  stemmedQuery,
  swapKeyboardLayout,
  titleSimilarity,
  yoVariants,
} from './searchFuzzy';
import { searchMedia } from './tmdb';

describe('search text helpers', () => {
  it('folds ё, case and punctuation', () => {
    expect(normalizeSearchText('  Зелёная   КНИГА! ')).toBe('зеленая книга');
    expect(normalizeSearchText('Человек-паук: Нет пути домой')).toBe('человек паук нет пути домой');
  });

  it('counts typos, including swapped neighbours', () => {
    expect(editDistance('книга', 'книга')).toBe(0);
    expect(editDistance('кинга', 'книга')).toBe(1);
    expect(editDistance('интерстелар', 'интерстеллар')).toBe(1);
  });

  it('scores titles by closeness to the query', () => {
    expect(titleSimilarity('зеленая книга', 'Зелёная книга')).toBe(1);
    expect(titleSimilarity('зиленая кинга', 'Зелёная книга')).toBeGreaterThan(0.75);
    expect(titleSimilarity('интерс', 'Интерстеллар')).toBeGreaterThan(0.9);
    expect(titleSimilarity('человекпаук', 'Человек-паук')).toBe(1);
    expect(titleSimilarity('зеленая книга', 'Книга Илая')).toBeLessThan(0.6);
  });

  it('builds spellings with ё and with a switched keyboard layout', () => {
    expect(yoVariants('зеленая книга')).toContain('зелёная книга');
    expect(yoVariants('Тёмный рыцарь')[0]).toBe('Темный рыцарь');
    expect(swapKeyboardLayout('ptktyfz rybuf')).toBe('зеленая книга');
    expect(swapKeyboardLayout('ltlgek')).toBe('дедпул');
    expect(swapKeyboardLayout('mixed смесь')).toBeNull();
  });

  it('builds shorter queries to retry with', () => {
    expect(stemmedQuery('ведьми лес')).toBe('ведьм лес');
    expect(stemmedQuery('интерстелар')).toBe('интерстел');
    expect(stemmedQuery('лес')).toBeNull();
    expect(significantWords('зеленая книга')).toEqual(['зеленая', 'книга']);
    expect(significantWords('дюна')).toEqual([]);
  });
});

/**
 * A stand-in for TMDb search: like the real one it matches word prefixes only and treats
 * «е» and «ё» as different letters.
 */
const CATALOG = [
  { id: 490132, media_type: 'movie', title: 'Зелёная книга', original_title: 'Green Book', release_date: '2018-11-16', vote_count: 12000 },
  { id: 497, media_type: 'movie', title: 'Зелёная миля', original_title: 'The Green Mile', release_date: '1999-12-10', vote_count: 17000 },
  { id: 20504, media_type: 'movie', title: 'Книга Илая', original_title: 'The Book of Eli', release_date: '2010-01-11', vote_count: 7000 },
  { id: 157336, media_type: 'movie', title: 'Интерстеллар', original_title: 'Interstellar', release_date: '2014-11-05', vote_count: 35000 },
  { id: 9001, media_type: 'movie', title: 'Ведьмин лес', original_title: 'Witch Forest', release_date: '2021-01-01', vote_count: 300 },
  { id: 525, media_type: 'person', name: 'Кристофер Нолан', known_for: [] },
];

function fakeTmdbSearch(query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return CATALOG.filter((item) => {
    const names = [item.title, item.original_title, item.name]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .split(/[\s:,-]+/);
    return words.every((w) => names.some((n) => n.startsWith(w)));
  });
}

function installFetch(kpFilms: { nameRu?: string; nameEn?: string; year?: string }[] = []) {
  const tmdbQueries: string[] = [];
  const fetchMock = vi.fn(async (input: string) => {
    const url = new URL(input);
    if (url.hostname === 'kinopoiskapiunofficial.tech') {
      return new Response(JSON.stringify({ films: kpFilms }), { status: 200 });
    }
    const query = url.searchParams.get('query') ?? '';
    tmdbQueries.push(query);
    const results = fakeTmdbSearch(query);
    return new Response(
      JSON.stringify({ page: 1, total_pages: 1, total_results: results.length, results }),
      { status: 200 }
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, tmdbQueries };
}

describe('searchMedia typo tolerance', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('makes a single request when TMDb already finds the title', async () => {
    vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-key');
    vi.stubEnv('VITE_KP_API_KEY', '');
    const { tmdbQueries } = installFetch();

    const result = await searchMedia('Зелёная книга');
    expect(result.items[0]?.title).toBe('Зелёная книга');
    expect(tmdbQueries).toEqual(['Зелёная книга']);
  });

  it('finds «Зелёная книга» when typed with «е»', async () => {
    vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-key');
    vi.stubEnv('VITE_KP_API_KEY', '');
    const { tmdbQueries } = installFetch();

    const result = await searchMedia('зеленая книга');
    expect(result.items[0]?.title).toBe('Зелёная книга');
    expect(tmdbQueries).toContain('зелёная книга');
    expect(tmdbQueries.length).toBeLessThanOrEqual(4);
    expect(result.items.map((i) => i.title)).not.toContain('Книга Илая');
  });

  it('finds titles typed with the wrong keyboard layout', async () => {
    vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-key');
    vi.stubEnv('VITE_KP_API_KEY', '');
    installFetch();

    const result = await searchMedia('ptktyfz rybuf');
    expect(result.items[0]?.title).toBe('Зелёная книга');
  });

  it('forgives typos in a word', async () => {
    vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-key');
    vi.stubEnv('VITE_KP_API_KEY', '');
    installFetch();

    expect((await searchMedia('интерстелар')).items[0]?.title).toBe('Интерстеллар');
    expect((await searchMedia('ведьми лес')).items[0]?.title).toBe('Ведьмин лес');
  });

  it('finds people whose name is misspelled', async () => {
    vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-key');
    vi.stubEnv('VITE_KP_API_KEY', '');
    installFetch();

    const result = await searchMedia('Кристофер Нолон');
    expect(result.people[0]?.name).toBe('Кристофер Нолан');
  });

  it('asks Kinopoisk what was meant when nothing else matches', async () => {
    vi.stubEnv('VITE_TMDB_API_KEY', 'tmdb-key');
    vi.stubEnv('VITE_KP_API_KEY', 'kp-key');
    installFetch([{ nameRu: 'Зелёная книга', nameEn: 'Green Book', year: '2018' }]);

    const result = await searchMedia('грин бук');
    expect(result.items[0]?.title).toBe('Зелёная книга');
  });

  it('matches demo titles with typos and without ё', async () => {
    vi.stubEnv('VITE_TMDB_API_KEY', '');
    const dark = await searchMedia('темный рыцарь');
    expect(dark.items[0]?.title).toBe('Тёмный рыцарь');
    const typo = await searchMedia('интерстелар');
    expect(typo.items[0]?.title).toBe('Интерстеллар');
  });
});
