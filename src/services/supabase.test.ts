import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserMediaEntry } from '../types/media';

const calls = {
  upsert: vi.fn(),
  deleteEq: vi.fn(),
  selectRange: vi.fn(),
};
let nextResult: { error: { message: string } | null } = { error: null };
let selectPages: Array<{ data: Record<string, unknown>[] | null; error: { message: string } | null }> = [];

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            range: (from: number, to: number) => {
              calls.selectRange(from, to);
              const page = selectPages.shift() ?? { data: [], error: null };
              return Promise.resolve(page);
            },
          }),
        }),
      }),
      upsert: (rows: unknown, options: unknown) => {
        calls.upsert(rows, options);
        return Promise.resolve(nextResult);
      },
      delete: () => {
        const chain = {
          eq: (column: string, value: unknown) => {
            calls.deleteEq(column, value);
            return Object.assign(Promise.resolve(nextResult), chain);
          },
          in: (column: string, value: unknown) => {
            calls.deleteEq(column, value);
            return Promise.resolve(nextResult);
          },
        };
        return chain;
      },
    }),
  }),
}));

vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');

const {
  deleteMediaEntryRemote,
  entryToRow,
  pullUserLibrary,
  pushAllEntries,
  pushMediaEntry,
  updateUserProfile,
} = await import('./supabase');

function makeEntry(patch: Partial<UserMediaEntry> = {}): UserMediaEntry {
  return {
    key: 'tv:10',
    id: 10,
    mediaType: 'tv',
    title: 'Series',
    originalTitle: 'Series',
    posterPath: '/poster.jpg',
    releaseYear: '2021',
    status: 'watching',
    isFavorite: false,
    personalRating: null,
    season: 1,
    episode: 1,
    voiceover: '',
    imdbRating: 8.1,
    kpRating: null,
    tmdbRating: 7.9,
    addedAt: 1000,
    updatedAt: 2000,
    ...patch,
  };
}

beforeEach(() => {
  calls.upsert.mockReset();
  calls.deleteEq.mockReset();
  calls.selectRange.mockReset();
  nextResult = { error: null };
  selectPages = [];
});

describe('cloud writes propagate server errors', () => {
  it('pushMediaEntry rejects when Supabase returns an error', async () => {
    nextResult = { error: { message: 'violates check constraint' } };
    await expect(pushMediaEntry('u1', makeEntry())).rejects.toMatchObject({
      message: 'violates check constraint',
    });
  });

  it('pushAllEntries rejects when Supabase returns an error', async () => {
    nextResult = { error: { message: 'limit reached' } };
    await expect(pushAllEntries('u1', { 'tv:10': makeEntry() })).rejects.toMatchObject({
      message: 'limit reached',
    });
  });

  it('deleteMediaEntryRemote rejects when Supabase returns an error', async () => {
    nextResult = { error: { message: 'JWT expired' } };
    await expect(deleteMediaEntryRemote('u1', 'tv:10')).rejects.toMatchObject({
      message: 'JWT expired',
    });
  });

  it('resolves when the write succeeds', async () => {
    await expect(pushMediaEntry('u1', makeEntry())).resolves.toBeUndefined();
    expect(calls.upsert).toHaveBeenCalledTimes(1);
  });
});

describe('rows sent to the database satisfy its CHECK constraints', () => {
  it('normalizes fields that would make the batch upsert fail', async () => {
    const bad = makeEntry({
      posterPath: '/has space.jpg',
      season: 3.6,
      episode: 9000,
      voiceover: 'v'.repeat(200),
      title: 't'.repeat(400),
    });
    const invalid = makeEntry({ key: 'movie:0', id: 0, mediaType: 'movie' });

    await pushAllEntries('u1', { a: bad, b: invalid });

    const [rows] = calls.upsert.mock.calls[0] as [Record<string, unknown>[]];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      user_id: 'u1',
      media_key: 'tv:10',
      poster_path: null,
      season: 3,
      episode: 5000,
    });
    expect((rows[0].voiceover as string).length).toBe(120);
    expect((rows[0].title as string).length).toBe(300);
  });

  it('keeps valid TMDb poster paths and https URLs', () => {
    expect(entryToRow('u1', makeEntry({ posterPath: '/a-B_9.jpg' }))?.poster_path).toBe('/a-B_9.jpg');
    expect(entryToRow('u1', makeEntry({ posterPath: 'https://cdn.example/p.jpg' }))?.poster_path).toBe(
      'https://cdn.example/p.jpg'
    );
  });

  it('drops a non-https avatar URL and over-long names when saving a profile', async () => {
    await updateUserProfile('u1', {
      displayName: `  ${'n'.repeat(60)}  `,
      avatarId: 'google',
      avatarUrl: 'http://insecure.example/avatar.png',
    });
    const [row] = calls.upsert.mock.calls[0] as [Record<string, unknown>];
    expect(row.avatar_url).toBeNull();
    expect((row.display_name as string).length).toBe(40);
  });
});

describe('pullUserLibrary pagination', () => {
  it('fetches all pages when library exceeds PostgREST 1000-row default page size', async () => {
    const makeRow = (i: number) => ({
      user_id: 'u1',
      media_key: `movie:${i}`,
      media_id: i,
      media_type: 'movie',
      title: `Movie ${i}`,
      original_title: `Movie ${i}`,
      poster_path: null,
      release_year: '2024',
      status: 'watchlist',
      is_favorite: false,
      personal_rating: null,
      season: 1,
      episode: 1,
      voiceover: '',
      imdb_rating: null,
      kp_rating: null,
      tmdb_rating: null,
      added_at: 1000,
      updated_at: 2000,
    });

    const page1 = Array.from({ length: 1000 }, (_, i) => makeRow(i + 1));
    const page2 = Array.from({ length: 150 }, (_, i) => makeRow(1001 + i));
    selectPages = [
      { data: page1, error: null },
      { data: page2, error: null },
    ];

    const library = await pullUserLibrary('u1');
    expect(Object.keys(library)).toHaveLength(1150);
    expect(library['movie:1150']?.title).toBe('Movie 1150');
    expect(calls.selectRange).toHaveBeenCalledTimes(2);
    expect(calls.selectRange).toHaveBeenNthCalledWith(1, 0, 999);
    expect(calls.selectRange).toHaveBeenNthCalledWith(2, 1000, 1999);
  });
});
