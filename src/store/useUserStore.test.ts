import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserMediaEntry } from '../types/media';

vi.mock('../services/supabase', () => ({
  deleteMediaEntriesRemote: vi.fn(),
  deleteMediaEntryRemote: vi.fn(),
  fetchUserProfile: vi.fn(),
  getSupabaseClient: vi.fn(),
  pullUserLibrary: vi.fn(),
  pushAllEntries: vi.fn(),
  pushMediaEntry: vi.fn(),
  updateUserProfile: vi.fn(),
}));

import * as supabase from '../services/supabase';
import { useUserStore } from './useUserStore';

const api = vi.mocked(supabase);
const USER = {
  id: 'user-1',
  email: 'user@example.com',
  displayName: 'Тест',
  avatarId: 'clapper',
  avatarUrl: null,
};

function makeEntry(id: number, patch: Partial<UserMediaEntry> = {}): UserMediaEntry {
  return {
    key: `movie:${id}`,
    id,
    mediaType: 'movie',
    title: `Movie ${id}`,
    originalTitle: `Movie ${id}`,
    posterPath: null,
    releaseYear: '2020',
    status: 'watchlist',
    isFavorite: false,
    personalRating: null,
    season: 1,
    episode: 1,
    voiceover: '',
    imdbRating: null,
    kpRating: null,
    tmdbRating: null,
    addedAt: 1000,
    updatedAt: 1000,
    ...patch,
  };
}

const payload = (id: number) => ({
  id,
  mediaType: 'movie' as const,
  title: `Movie ${id}`,
  posterPath: null,
  releaseYear: '2020',
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.resetAllMocks();
  useUserStore.setState(useUserStore.getInitialState(), true);
  api.fetchUserProfile.mockImplementation(async (_id, fallback) => fallback);
  api.pullUserLibrary.mockResolvedValue({});
  api.pushAllEntries.mockResolvedValue();
  api.pushMediaEntry.mockResolvedValue();
  api.deleteMediaEntryRemote.mockResolvedValue();
  api.deleteMediaEntriesRemote.mockResolvedValue();
  api.updateUserProfile.mockResolvedValue();
  api.getSupabaseClient.mockReturnValue(null);
});

describe('syncWithCloud — concurrency', () => {
  it('shares one in-flight sync between concurrent callers for the same user', async () => {
    useUserStore.setState({ user: USER });
    let release: (value: Record<string, UserMediaEntry>) => void = () => {};
    api.pullUserLibrary.mockReturnValue(new Promise((resolve) => (release = resolve)));

    const first = useUserStore.getState().syncWithCloud(USER.id);
    const second = useUserStore.getState().syncWithCloud(USER.id);
    release({});
    await Promise.all([first, second]);

    expect(api.pullUserLibrary).toHaveBeenCalledTimes(1);
    expect(api.fetchUserProfile).toHaveBeenCalledTimes(1);
  });

  it('runs a new sync once the previous one has finished', async () => {
    useUserStore.setState({ user: USER });
    await useUserStore.getState().syncWithCloud(USER.id);
    await useUserStore.getState().syncWithCloud(USER.id);
    expect(api.pullUserLibrary).toHaveBeenCalledTimes(2);
  });
});

describe('syncWithCloud — merge and deletions', () => {
  it('merges guest entries into the cloud on first sign-in and pushes only local winners', async () => {
    const guest = makeEntry(1, { updatedAt: 5000 });
    const remoteOnly = makeEntry(2);
    useUserStore.setState({ user: USER, entries: { [guest.key]: guest } });
    api.pullUserLibrary.mockResolvedValue({ [remoteOnly.key]: remoteOnly });

    await useUserStore.getState().syncWithCloud(USER.id);

    expect(Object.keys(useUserStore.getState().entries).sort()).toEqual(['movie:1', 'movie:2']);
    expect(api.pushAllEntries).toHaveBeenCalledWith(USER.id, { [guest.key]: guest });
  });

  it('does not resurrect a title that was deleted on another device', async () => {
    const shared = makeEntry(7);
    useUserStore.setState({ user: USER });
    api.pullUserLibrary.mockResolvedValueOnce({ [shared.key]: shared });
    await useUserStore.getState().syncWithCloud(USER.id);
    expect(useUserStore.getState().entries[shared.key]).toBeDefined();

    // Another device removed the title from the cloud
    api.pullUserLibrary.mockResolvedValueOnce({});
    api.pushAllEntries.mockClear();
    await useUserStore.getState().syncWithCloud(USER.id);

    expect(useUserStore.getState().entries[shared.key]).toBeUndefined();
    const pushed = api.pushAllEntries.mock.calls.flatMap(([, entries]) => Object.keys(entries));
    expect(pushed).not.toContain(shared.key);
  });

  it('keeps a title that was edited locally after the last sync even if the cloud lost it', async () => {
    const shared = makeEntry(7);
    useUserStore.setState({ user: USER });
    api.pullUserLibrary.mockResolvedValueOnce({ [shared.key]: shared });
    await useUserStore.getState().syncWithCloud(USER.id);

    api.pushMediaEntry.mockRejectedValueOnce(new Error('offline'));
    useUserStore.getState().toggleFavorite(payload(7));
    await flush();

    api.pullUserLibrary.mockResolvedValueOnce({});
    await useUserStore.getState().syncWithCloud(USER.id);

    expect(useUserStore.getState().entries[shared.key]?.isFavorite).toBe(true);
    expect(api.pushAllEntries).toHaveBeenLastCalledWith(
      USER.id,
      expect.objectContaining({ [shared.key]: expect.objectContaining({ isFavorite: true }) })
    );
  });

  it('does not resurrect a title removed locally when the cloud delete failed', async () => {
    const entry = makeEntry(3, { updatedAt: 1000 });
    useUserStore.setState({ user: USER, entries: { [entry.key]: entry } });
    api.deleteMediaEntryRemote.mockRejectedValueOnce(new Error('offline'));

    useUserStore.getState().removeEntry('movie', 3);
    await flush();

    api.pullUserLibrary.mockResolvedValueOnce({ [entry.key]: entry });
    await useUserStore.getState().syncWithCloud(USER.id);

    expect(useUserStore.getState().entries[entry.key]).toBeUndefined();
    expect(api.deleteMediaEntriesRemote).toHaveBeenCalledWith(USER.id, [entry.key]);
    expect(useUserStore.getState().pendingDeletes).toEqual({});
  });

  it('keeps the cloud copy when it was changed after the local removal', async () => {
    const entry = makeEntry(3);
    useUserStore.setState({ user: USER, entries: { [entry.key]: entry } });
    api.deleteMediaEntryRemote.mockRejectedValueOnce(new Error('offline'));
    useUserStore.getState().removeEntry('movie', 3);
    await flush();

    const newerRemote = makeEntry(3, { updatedAt: Date.now() + 60_000, status: 'completed' });
    api.pullUserLibrary.mockResolvedValueOnce({ [entry.key]: newerRemote });
    await useUserStore.getState().syncWithCloud(USER.id);

    expect(useUserStore.getState().entries[entry.key]?.status).toBe('completed');
  });

  it('pushes a title added while signed in even if it is missing in the cloud', async () => {
    useUserStore.setState({ user: USER });
    await useUserStore.getState().syncWithCloud(USER.id);

    api.pushMediaEntry.mockRejectedValueOnce(new Error('offline'));
    useUserStore.getState().setMediaStatus(payload(9), 'watchlist');
    await flush();

    await useUserStore.getState().syncWithCloud(USER.id);
    expect(useUserStore.getState().entries['movie:9']).toBeDefined();
    expect(api.pushAllEntries).toHaveBeenLastCalledWith(
      USER.id,
      expect.objectContaining({ 'movie:9': expect.any(Object) })
    );
  });
});

describe('cloud write errors are surfaced', () => {
  it('reports a failed single-entry upsert instead of swallowing it', async () => {
    useUserStore.setState({ user: USER });
    api.pushMediaEntry.mockRejectedValueOnce(new Error('new row violates check constraint'));

    useUserStore.getState().setMediaStatus(payload(1), 'watching');
    await flush();

    expect(useUserStore.getState().syncError).toMatch(/check constraint/);
  });

  it('reports a failed batch upsert during sync and clears the error after a good sync', async () => {
    useUserStore.setState({ user: USER, entries: { 'movie:1': makeEntry(1) } });
    api.pushAllEntries.mockRejectedValueOnce(new Error('quota exceeded'));

    await useUserStore.getState().syncWithCloud(USER.id);
    expect(useUserStore.getState().syncError).toMatch(/quota exceeded/);
    expect(useUserStore.getState().isSyncing).toBe(false);

    await useUserStore.getState().syncWithCloud(USER.id);
    expect(useUserStore.getState().syncError).toBeNull();
  });
});

describe('entry lifecycle', () => {
  it('removes an entry whose only data was a personal rating when the rating is cleared', () => {
    useUserStore.getState().setPersonalRating(payload(5), 8);
    expect(useUserStore.getState().entries['movie:5']?.personalRating).toBe(8);

    useUserStore.getState().setPersonalRating(payload(5), null);
    expect(useUserStore.getState().entries['movie:5']).toBeUndefined();
  });

  it('keeps an entry with a status when its rating is cleared', () => {
    useUserStore.getState().setMediaStatus(payload(5), 'completed');
    useUserStore.getState().setPersonalRating(payload(5), 8);
    useUserStore.getState().setPersonalRating(payload(5), null);
    expect(useUserStore.getState().entries['movie:5']?.status).toBe('completed');
  });

  it('clamps progress to the database limits', () => {
    useUserStore.getState().updateProgress(payload(4), {
      season: 999,
      episode: 99999,
      voiceover: 'x'.repeat(500),
      markWatching: true,
    });
    const entry = useUserStore.getState().entries['movie:4'];
    expect(entry.season).toBe(200);
    expect(entry.episode).toBe(5000);
    expect(entry.voiceover).toHaveLength(120);
  });
});

describe('updateProfile', () => {
  it('rolls back the optimistic profile update when saving fails', async () => {
    useUserStore.setState({ user: USER });
    api.updateUserProfile.mockRejectedValueOnce(new Error('network'));

    await expect(
      useUserStore.getState().updateProfile({ displayName: 'Новое имя', avatarId: 'popcorn' })
    ).rejects.toThrow('network');

    expect(useUserStore.getState().user).toMatchObject({
      displayName: USER.displayName,
      avatarId: USER.avatarId,
    });
  });
});

describe('importLibraryJson', () => {
  it('normalizes imported entries to the database constraints', () => {
    const future = Date.now() + 10 * 365 * 24 * 3600 * 1000;
    const json = JSON.stringify({
      entries: {
        a: {
          id: 11,
          mediaType: 'tv',
          title: '  Сериал  ',
          posterPath: '/bad path?.jpg',
          season: 2.7,
          episode: '5',
          personalRating: 9,
          status: 'watching',
          voiceover: 'v'.repeat(300),
          addedAt: 1000,
          updatedAt: future,
        },
        b: { id: -1, mediaType: 'movie', title: 'Invalid id' },
        c: { id: 12, mediaType: 'movie', title: 'Good poster', posterPath: '/abc_DEF-1.jpg' },
      },
    });

    const result = useUserStore.getState().importLibraryJson(json);
    expect(result).toEqual({ imported: 2 });

    const tv = useUserStore.getState().entries['tv:11'];
    expect(tv).toMatchObject({
      key: 'tv:11',
      title: 'Сериал',
      posterPath: null,
      season: 2,
      episode: 5,
      personalRating: 9,
      status: 'watching',
    });
    expect(tv.voiceover).toHaveLength(120);
    expect(tv.updatedAt).toBeLessThanOrEqual(Date.now());
    expect(useUserStore.getState().entries['movie:12'].posterPath).toBe('/abc_DEF-1.jpg');
  });

  it('allows overwriting existing titles when the library is at the 1500 limit', () => {
    const entries: Record<string, UserMediaEntry> = {};
    for (let i = 1; i <= 1500; i += 1) entries[`movie:${i}`] = makeEntry(i);
    useUserStore.setState({ entries });

    const json = JSON.stringify({
      entries: {
        x: { id: 1, mediaType: 'movie', title: 'Renamed', status: 'completed' },
        y: { id: 2000, mediaType: 'movie', title: 'Over limit' },
      },
    });
    expect(useUserStore.getState().importLibraryJson(json)).toEqual({ imported: 1 });
    expect(useUserStore.getState().entries['movie:1'].title).toBe('Renamed');
    expect(useUserStore.getState().entries['movie:2000']).toBeUndefined();
  });
});

describe('signOutCloud', () => {
  it('flushes pending deletions and clears local sync bookkeeping', async () => {
    useUserStore.setState({
      user: USER,
      entries: { 'movie:1': makeEntry(1) },
      pendingDeletes: { 'movie:2': 123 },
      syncedVersions: { 'movie:1': 1000 },
      syncedUserId: USER.id,
    });

    await useUserStore.getState().signOutCloud();

    expect(api.deleteMediaEntriesRemote).toHaveBeenCalledWith(USER.id, ['movie:2']);
    expect(useUserStore.getState()).toMatchObject({
      user: null,
      entries: {},
      pendingDeletes: {},
      syncedVersions: {},
      syncedUserId: null,
    });
  });
});

describe('audit regression guards', () => {
  it('blocks adding a 1501st new entry client-side so future batch syncs keep working', () => {
    const entries: Record<string, UserMediaEntry> = {};
    for (let i = 1; i <= 1500; i += 1) entries[`movie:${i}`] = makeEntry(i);
    useUserStore.setState({ user: USER, entries });

    useUserStore.getState().setMediaStatus(payload(9999), 'watchlist');

    expect(useUserStore.getState().entries['movie:9999']).toBeUndefined();
    expect(useUserStore.getState().syncError).toMatch(/1500/);
    expect(api.pushMediaEntry).not.toHaveBeenCalled();

    // Updating an existing entry at the 1500 cap is still allowed
    useUserStore.getState().setMediaStatus(payload(1), 'completed');
    expect(useUserStore.getState().entries['movie:1']?.status).toBe('completed');
    expect(api.pushMediaEntry).toHaveBeenCalledTimes(1);
  });

  it('preserves concurrent writes and write errors that happen while runSync is awaiting pushAllEntries', async () => {
    const existing = makeEntry(1, { updatedAt: 1000 });
    useUserStore.setState({ user: USER, entries: { 'movie:1': existing }, syncedUserId: USER.id });

    let releasePush: () => void = () => {};
    api.pushAllEntries.mockImplementationOnce(
      () => new Promise<void>((resolve) => { releasePush = resolve; })
    );

    const syncPromise = useUserStore.getState().syncWithCloud(USER.id);
    await flush();

    // Concurrent write fails while runSync is awaiting pushAllEntries
    api.pushMediaEntry.mockRejectedValueOnce(new Error('concurrent write failed'));
    useUserStore.getState().setMediaStatus(payload(50), 'watching');
    await flush();

    // Finish runSync — must NOT overwrite syncError with null
    releasePush();
    await syncPromise;

    expect(useUserStore.getState().entries['movie:50']).toBeDefined();
    expect(useUserStore.getState().syncError).toMatch(/concurrent write failed/);
  });

  it('updates syncedVersions after importLibraryJson pushes to cloud so remote deletes are respected', async () => {
    useUserStore.setState({ user: USER, syncedUserId: USER.id });

    const json = JSON.stringify({
      entries: {
        a: { id: 77, mediaType: 'movie', title: 'Imported', status: 'watchlist', updatedAt: 5000 },
      },
    });
    useUserStore.getState().importLibraryJson(json);
    await flush();

    expect(useUserStore.getState().syncedVersions['movie:77']).toBe(5000);

    // Deleted on another device (missing in cloud) -> should not resurrect
    api.pullUserLibrary.mockResolvedValueOnce({});
    await useUserStore.getState().syncWithCloud(USER.id);
    expect(useUserStore.getState().entries['movie:77']).toBeUndefined();
  });

  it('clears syncError automatically once the failed entry succeeds on retry', async () => {
    useUserStore.setState({ user: USER });
    api.pushMediaEntry.mockRejectedValueOnce(new Error('offline'));

    useUserStore.getState().setMediaStatus(payload(1), 'watching');
    await flush();
    expect(useUserStore.getState().syncError).toMatch(/offline/);

    // Same key succeeds -> syncError clears
    useUserStore.getState().setMediaStatus(payload(1), 'completed');
    await flush();
    expect(useUserStore.getState().syncError).toBeNull();
  });
});

describe('markAutoWatching & progress status rules', () => {
  it('promotes null, watchlist, on_hold, and dropped into watching and reports previousStatus', () => {
    // From absent entry (null)
    const r1 = useUserStore.getState().markAutoWatching(payload(101));
    expect(r1).toEqual({ promoted: true, previousStatus: null });
    expect(useUserStore.getState().entries['movie:101']?.status).toBe('watching');

    // From watchlist
    useUserStore.getState().setMediaStatus(payload(102), 'watchlist');
    const r2 = useUserStore.getState().markAutoWatching(payload(102));
    expect(r2).toEqual({ promoted: true, previousStatus: 'watchlist' });
    expect(useUserStore.getState().entries['movie:102']?.status).toBe('watching');

    // From on_hold
    useUserStore.getState().setMediaStatus(payload(103), 'on_hold');
    const r3 = useUserStore.getState().markAutoWatching(payload(103));
    expect(r3).toEqual({ promoted: true, previousStatus: 'on_hold' });
    expect(useUserStore.getState().entries['movie:103']?.status).toBe('watching');

    // From dropped
    useUserStore.getState().setMediaStatus(payload(104), 'dropped');
    const r4 = useUserStore.getState().markAutoWatching(payload(104));
    expect(r4).toEqual({ promoted: true, previousStatus: 'dropped' });
    expect(useUserStore.getState().entries['movie:104']?.status).toBe('watching');
  });

  it('never overrides completed status during auto-watching or manual progress updates', () => {
    useUserStore.getState().setMediaStatus(payload(105), 'completed');

    const res = useUserStore.getState().markAutoWatching(payload(105));
    expect(res).toEqual({ promoted: false, previousStatus: 'completed' });
    expect(useUserStore.getState().entries['movie:105']?.status).toBe('completed');

    useUserStore.getState().updateProgress(payload(105), {
      season: 2,
      episode: 3,
      markWatching: true,
    });
    expect(useUserStore.getState().entries['movie:105']?.status).toBe('completed');
    expect(useUserStore.getState().entries['movie:105']?.season).toBe(2);
    expect(useUserStore.getState().entries['movie:105']?.episode).toBe(3);
  });

  it('promotes watchlist to watching on updateProgress(markWatching: true) and keeps already-watching unpromoted', () => {
    useUserStore.getState().setMediaStatus(payload(106), 'watchlist');
    useUserStore.getState().updateProgress(payload(106), {
      season: 1,
      episode: 2,
      markWatching: true,
    });
    expect(useUserStore.getState().entries['movie:106']?.status).toBe('watching');

    const again = useUserStore.getState().markAutoWatching(payload(106), { season: 1, episode: 3 });
    expect(again).toEqual({ promoted: false, previousStatus: 'watching' });
    expect(useUserStore.getState().entries['movie:106']?.episode).toBe(3);
  });
});
