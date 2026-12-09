import type { User } from '@supabase/supabase-js';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { hasSupabaseConfig } from '../config/api';
import { PLAYER_BALANCERS } from '../config/players';
import type {
  MediaType,
  UserMediaEntry,
  UserProfile,
  WatchStatus,
} from '../types/media';
import {
  isEmptyMediaEntry,
  makeMediaKey,
  MEDIA_ENTRY_LIMITS,
  sanitizeMediaEntry,
} from '../utils/mediaEntry';

export { makeMediaKey };

export interface TvAuthUserSummary extends UserProfile {
  id: string;
  email: string;
}

export interface TvMediaPayload {
  id: number;
  mediaType: MediaType;
  title: string;
  originalTitle?: string;
  posterPath: string | null;
  releaseYear: string;
  imdbRating?: number | null;
  kpRating?: number | null;
  tmdbRating?: number | null;
}

interface TvStoreState {
  entries: Record<string, UserMediaEntry>;
  pendingDeletes: Record<string, number>;
  syncedVersions: Record<string, number>;
  syncedUserId: string | null;
  preferredPlayerId: string;
  preferredRuSource: string;
  preferredMirrors: Record<string, string>;

  user: TvAuthUserSummary | null;
  isSyncing: boolean;
  syncError: string | null;

  setUser: (user: TvAuthUserSummary | null) => void;
  clearSessionLocal: () => void;
  setPreferredRuSource: (sourceId: string) => void;
  setMediaStatus: (media: TvMediaPayload, status: WatchStatus | null) => void;
  toggleFavorite: (media: TvMediaPayload) => void;
  updateProgress: (
    media: TvMediaPayload,
    progress: { season?: number; episode?: number; voiceover?: string; markWatching?: boolean }
  ) => void;
  markAutoWatching: (
    media: TvMediaPayload,
    progress?: { season?: number; episode?: number; voiceover?: string }
  ) => { promoted: boolean; previousStatus: WatchStatus | null };
  removeEntry: (mediaType: MediaType, id: number) => void;
  syncWithCloud: (userId: string, fallbackProfile?: UserProfile) => Promise<void>;
  signOutCloud: () => Promise<void>;
}

export const TV_USER_STORE_KEY = 'absolute-cinema-user-store-v1';
const MAX_LIBRARY_ENTRIES = 1500;
const AUTO_WATCH_ELIGIBLE = new Set<WatchStatus | null>([
  null,
  'watchlist',
  'on_hold',
  'dropped',
]);

type SupabaseModule = typeof import('../services/supabase');
let supabaseModulePromise: Promise<SupabaseModule> | null = null;
let cloudAuthInitPromise: Promise<void> | null = null;
let cloudSyncedUserId: string | null = null;
let inFlightSync: { userId: string; promise: Promise<void> } | null = null;
let syncErrorSeq = 0;
let fullSyncFailed = false;
const failedCloudKeys = new Set<string>();

export function loadSupabaseService(): Promise<SupabaseModule> {
  if (!supabaseModulePromise) {
    supabaseModulePromise = import('../services/supabase');
  }
  return supabaseModulePromise;
}

function omitKeys<T>(record: Record<string, T>, keys: Iterable<string>): Record<string, T> {
  const next = { ...record };
  for (const key of keys) {
    delete next[key];
  }
  return next;
}

function buildBaseEntry(
  existing: UserMediaEntry | undefined,
  media: TvMediaPayload
): UserMediaEntry {
  const now = Date.now();
  const key = makeMediaKey(media.mediaType, media.id);
  if (existing) {
    return {
      ...existing,
      title: media.title || existing.title,
      originalTitle: media.originalTitle || existing.originalTitle,
      posterPath: media.posterPath ?? existing.posterPath,
      releaseYear: media.releaseYear || existing.releaseYear,
      imdbRating: media.imdbRating ?? existing.imdbRating,
      kpRating: media.kpRating ?? existing.kpRating,
      tmdbRating: media.tmdbRating ?? existing.tmdbRating,
      updatedAt: now,
    };
  }
  return {
    key,
    id: media.id,
    mediaType: media.mediaType,
    title: media.title,
    originalTitle: media.originalTitle || media.title,
    posterPath: media.posterPath,
    releaseYear: media.releaseYear,
    status: null,
    isFavorite: false,
    personalRating: null,
    season: 1,
    episode: 1,
    voiceover: '',
    imdbRating: media.imdbRating ?? null,
    kpRating: media.kpRating ?? null,
    tmdbRating: media.tmdbRating ?? null,
    addedAt: now,
    updatedAt: now,
  };
}

function describeCloudError(err: unknown): string {
  const msg =
    err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
      ? err.message
      : '';
  return msg
    ? `Не удалось синхронизировать с облаком: ${msg}`
    : 'Не удалось синхронизировать с облаком.';
}

export const useTvStore = create<TvStoreState>()(
  persist(
    (set, get) => {
      const reportCloudError = (err: unknown, failedKeys?: Iterable<string>) => {
        if (get().syncError === null) {
          fullSyncFailed = false;
          failedCloudKeys.clear();
        }
        syncErrorSeq += 1;
        if (failedKeys) {
          for (const k of failedKeys) {
            failedCloudKeys.add(k);
          }
        }
        set({ syncError: describeCloudError(err) });
      };

      const markKeysSyncedSuccess = (keys: Iterable<string>) => {
        for (const k of keys) {
          failedCloudKeys.delete(k);
        }
        if (failedCloudKeys.size === 0 && !fullSyncFailed && get().syncError !== null) {
          set({ syncError: null });
        }
      };

      const pushEntryToCloud = (entry: UserMediaEntry) => {
        const user = get().user;
        if (!user) return;
        const userId = user.id;
        void loadSupabaseService()
          .then((supa) => supa.pushMediaEntry(userId, entry))
          .then(() => {
            const state = get();
            if (state.user?.id !== userId) return;
            if (state.syncedUserId === userId) {
              const prevTs = state.syncedVersions[entry.key] ?? 0;
              if (entry.updatedAt >= prevTs) {
                set({
                  syncedVersions: { ...state.syncedVersions, [entry.key]: entry.updatedAt },
                });
              }
            }
            markKeysSyncedSuccess([entry.key]);
          })
          .catch((err) => reportCloudError(err, [entry.key]));
      };

      const commitEntry = (rawNext: UserMediaEntry) => {
        const next = sanitizeMediaEntry(rawNext, rawNext.updatedAt) ?? rawNext;
        const current = get();
        const isNewKey = !(next.key in current.entries);
        if (isNewKey && Object.keys(current.entries).length >= MAX_LIBRARY_ENTRIES) {
          // Локальный лимит — не ошибка облака, поэтому без префикса про синхронизацию.
          set({
            syncError: `Достигнут лимит списка (${MAX_LIBRARY_ENTRIES} тайтлов). Удалите ненужные тайтлы в разделе «Моё».`,
          });
          return;
        }

        set((state) => ({
          entries: { ...state.entries, [next.key]: next },
          pendingDeletes:
            next.key in state.pendingDeletes
              ? omitKeys(state.pendingDeletes, [next.key])
              : state.pendingDeletes,
        }));
        pushEntryToCloud(next);
      };

      const commitOrRemove = (next: UserMediaEntry) => {
        if (isEmptyMediaEntry(next)) {
          if (next.key in get().entries) {
            get().removeEntry(next.mediaType, next.id);
          }
          return;
        }
        commitEntry(next);
      };

      const runSync = async (userId: string, fallbackProfile?: UserProfile) => {
        const startErrorSeq = syncErrorSeq;
        set({ isSyncing: true });
        try {
          const supa = await loadSupabaseService();
          const currentUser = get().user;
          const fallback: UserProfile = fallbackProfile ?? {
            displayName: currentUser?.displayName || 'Киноман',
            avatarId: currentUser?.avatarId || 'clapper',
            avatarUrl: currentUser?.avatarUrl ?? null,
          };

          const loadedProfile = await supa.fetchUserProfile(userId, fallback);
          set((state) =>
            state.user && state.user.id === userId
              ? { user: { ...state.user, ...loadedProfile } }
              : state
          );

          const remoteEntries = await supa.pullUserLibrary(userId);
          if (get().user?.id !== userId) return;

          const state = get();
          const localEntries = state.entries;
          const pendingSnapshot = state.pendingDeletes;
          const knownVersions = state.syncedUserId === userId ? state.syncedVersions : {};

          const merged: Record<string, UserMediaEntry> = {};
          const toPush: Record<string, UserMediaEntry> = {};
          const toDeleteRemote: string[] = [];

          for (const [key, remote] of Object.entries(remoteEntries)) {
            const deletedAt = pendingSnapshot[key];
            if (!localEntries[key] && deletedAt !== undefined && deletedAt >= remote.updatedAt) {
              toDeleteRemote.push(key);
              continue;
            }
            merged[key] = remote;
          }

          for (const [key, local] of Object.entries(localEntries)) {
            const remote = remoteEntries[key];
            if (remote) {
              if (local.updatedAt > remote.updatedAt) {
                merged[key] = local;
                toPush[key] = local;
              }
              continue;
            }
            if (knownVersions[key] !== undefined && knownVersions[key] === local.updatedAt) {
              continue;
            }
            merged[key] = local;
            toPush[key] = local;
          }

          set({ entries: merged });

          await supa.pushAllEntries(userId, toPush);
          await supa.deleteMediaEntriesRemote(userId, toDeleteRemote);

          if (get().user?.id !== userId) return;

          const noConcurrentError = syncErrorSeq === startErrorSeq;
          if (noConcurrentError) {
            fullSyncFailed = false;
            failedCloudKeys.clear();
          }

          set((current) => {
            const nextSynced: Record<string, number> = {};
            for (const [key, entry] of Object.entries(merged)) {
              if (key in current.entries) {
                nextSynced[key] = entry.updatedAt;
              }
            }
            if (current.syncedUserId === userId) {
              for (const [key, ts] of Object.entries(current.syncedVersions)) {
                if (key in current.entries && (nextSynced[key] === undefined || ts > nextSynced[key])) {
                  nextSynced[key] = ts;
                }
              }
            }

            return {
              pendingDeletes: omitKeys(
                current.pendingDeletes,
                Object.keys(pendingSnapshot).filter(
                  (key) => current.pendingDeletes[key] === pendingSnapshot[key]
                )
              ),
              syncedVersions: nextSynced,
              syncedUserId: userId,
              syncError: noConcurrentError ? null : current.syncError,
            };
          });
        } catch (err) {
          fullSyncFailed = true;
          reportCloudError(err);
        } finally {
          set({ isSyncing: false });
        }
      };

      return {
        entries: {},
        pendingDeletes: {},
        syncedVersions: {},
        syncedUserId: null,
        preferredPlayerId: PLAYER_BALANCERS[0].id,
        preferredRuSource: '',
        preferredMirrors: {},
        user: null,
        isSyncing: false,
        syncError: null,

        setUser: (user) => set({ user }),

        clearSessionLocal: () => {
          fullSyncFailed = false;
          failedCloudKeys.clear();
          set({
            user: null,
            entries: {},
            pendingDeletes: {},
            syncedVersions: {},
            syncedUserId: null,
            syncError: null,
          });
        },

        setPreferredRuSource: (sourceId) => set({ preferredRuSource: sourceId }),

        setMediaStatus: (media, status) => {
          const existing = get().entries[makeMediaKey(media.mediaType, media.id)];
          const next = buildBaseEntry(existing, media);
          next.status = status;
          commitOrRemove(next);
        },

        toggleFavorite: (media) => {
          const existing = get().entries[makeMediaKey(media.mediaType, media.id)];
          const next = buildBaseEntry(existing, media);
          next.isFavorite = !next.isFavorite;
          commitOrRemove(next);
        },

        updateProgress: (media, progress) => {
          const existing = get().entries[makeMediaKey(media.mediaType, media.id)];
          const next = buildBaseEntry(existing, media);

          if (typeof progress.season === 'number' && Number.isFinite(progress.season)) {
            next.season = Math.min(
              MEDIA_ENTRY_LIMITS.seasonMax,
              Math.max(1, Math.floor(progress.season))
            );
          }
          if (typeof progress.episode === 'number' && Number.isFinite(progress.episode)) {
            next.episode = Math.min(
              MEDIA_ENTRY_LIMITS.episodeMax,
              Math.max(1, Math.floor(progress.episode))
            );
          }
          if (typeof progress.voiceover === 'string') {
            next.voiceover = progress.voiceover.slice(0, MEDIA_ENTRY_LIMITS.voiceoverMax);
          }
          if (progress.markWatching && AUTO_WATCH_ELIGIBLE.has(next.status)) {
            next.status = 'watching';
          }

          commitEntry(next);
        },

        markAutoWatching: (media, progress) => {
          const key = makeMediaKey(media.mediaType, media.id);
          const existing = get().entries[key];
          const previousStatus: WatchStatus | null = existing?.status ?? null;

          if (previousStatus === 'completed') {
            return { promoted: false, previousStatus };
          }

          const next = buildBaseEntry(existing, media);
          if (typeof progress?.season === 'number' && Number.isFinite(progress.season)) {
            next.season = Math.min(
              MEDIA_ENTRY_LIMITS.seasonMax,
              Math.max(1, Math.floor(progress.season))
            );
          }
          if (typeof progress?.episode === 'number' && Number.isFinite(progress.episode)) {
            next.episode = Math.min(
              MEDIA_ENTRY_LIMITS.episodeMax,
              Math.max(1, Math.floor(progress.episode))
            );
          }
          if (typeof progress?.voiceover === 'string' && progress.voiceover.trim()) {
            next.voiceover = progress.voiceover.trim().slice(0, MEDIA_ENTRY_LIMITS.voiceoverMax);
          }

          const shouldPromote = AUTO_WATCH_ELIGIBLE.has(previousStatus);
          if (shouldPromote) {
            next.status = 'watching';
          }

          commitEntry(next);

          const committed = get().entries[key]?.status === 'watching';
          return {
            promoted: shouldPromote && committed,
            previousStatus,
          };
        },

        removeEntry: (mediaType, id) => {
          const key = makeMediaKey(mediaType, id);
          const user = get().user;
          const deletedAt = Date.now();

          set((state) => ({
            entries: omitKeys(state.entries, [key]),
            pendingDeletes: user
              ? { ...state.pendingDeletes, [key]: deletedAt }
              : state.pendingDeletes,
          }));

          if (user) {
            const userId = user.id;
            void loadSupabaseService()
              .then((supa) => supa.deleteMediaEntryRemote(userId, key))
              .then(() => {
                const state = get();
                if (state.user?.id !== userId) return;
                set({
                  pendingDeletes:
                    state.pendingDeletes[key] === deletedAt
                      ? omitKeys(state.pendingDeletes, [key])
                      : state.pendingDeletes,
                  syncedVersions: omitKeys(state.syncedVersions, [key]),
                });
                markKeysSyncedSuccess([key]);
              })
              .catch((err) => reportCloudError(err, [key]));
          }
        },

        syncWithCloud: (userId, fallbackProfile) => {
          if (inFlightSync && inFlightSync.userId === userId) {
            return inFlightSync.promise;
          }
          const promise = runSync(userId, fallbackProfile).finally(() => {
            if (inFlightSync?.promise === promise) {
              inFlightSync = null;
            }
          });
          inFlightSync = { userId, promise };
          return promise;
        },

        signOutCloud: async () => {
          const { user, pendingDeletes } = get();
          const pendingKeys = Object.keys(pendingDeletes);
          try {
            const supa = await loadSupabaseService();
            if (user && pendingKeys.length > 0) {
              try {
                await supa.deleteMediaEntriesRemote(user.id, pendingKeys);
              } catch {
                // ignore network error on sign out
              }
            }
            const client = supa.getSupabaseClient();
            if (client) {
              await client.auth.signOut();
            }
          } catch {
            // ignore
          }
          cloudSyncedUserId = null;
          get().clearSessionLocal();
        },
      };
    },
    {
      name: TV_USER_STORE_KEY,
      partialize: (state) => ({
        entries: state.entries,
        pendingDeletes: state.pendingDeletes,
        syncedVersions: state.syncedVersions,
        syncedUserId: state.syncedUserId,
        preferredPlayerId: state.preferredPlayerId,
        preferredRuSource: state.preferredRuSource,
        preferredMirrors: state.preferredMirrors,
      }),
    }
  )
);

/** Проверяет без загрузки Supabase SDK, есть ли сохранённая сессия или OAuth-возврат. */
export function hasStoredSupabaseSession(): boolean {
  if (!hasSupabaseConfig() || typeof window === 'undefined') return false;
  try {
    const search = window.location.search || '';
    if (search.indexOf('code=') >= 0 || search.indexOf('error=') >= 0) {
      return true;
    }
    const storage = window.localStorage;
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && /^sb-.*-auth-token$/.test(key)) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

function cleanOAuthQueryParams(): void {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('code') || url.searchParams.has('error')) {
      url.searchParams.delete('code');
      url.searchParams.delete('error');
      url.searchParams.delete('error_description');
      const cleanSearch = url.searchParams.toString();
      const nextUrl = `${url.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${url.hash}`;
      window.history.replaceState({}, document.title, nextUrl);
    }
  } catch {
    // ignore
  }
}

/** Лениво подключает Supabase Auth и синхронизацию с облаком. */
export function ensureCloudAuthInitialized(): Promise<void> {
  if (cloudAuthInitPromise) return cloudAuthInitPromise;
  if (!hasSupabaseConfig()) return Promise.resolve();

  cloudAuthInitPromise = loadSupabaseService()
    .then((supa) => {
      const client = supa.getSupabaseClient();
      if (!client) return;

      const applyAuthUser = (authUser: User) => {
        const { user, setUser } = useTvStore.getState();
        if (user && user.id === authUser.id) {
          if (authUser.email && authUser.email !== user.email) {
            setUser({ ...user, email: authUser.email });
          }
          return;
        }
        setUser({
          id: authUser.id,
          email: authUser.email || '',
          ...supa.extractFallbackProfile(authUser),
        });
      };

      client.auth.onAuthStateChange((event, session) => {
        const authUser = session?.user;
        const store = useTvStore.getState();

        if (event === 'SIGNED_OUT') {
          cloudSyncedUserId = null;
          store.clearSessionLocal();
          return;
        }

        if (!authUser) return;

        applyAuthUser(authUser);

        if (cloudSyncedUserId !== authUser.id) {
          cloudSyncedUserId = authUser.id;
          void useTvStore
            .getState()
            .syncWithCloud(authUser.id, supa.extractFallbackProfile(authUser))
            .then(() => {
              if (useTvStore.getState().syncError && cloudSyncedUserId === authUser.id) {
                cloudSyncedUserId = null;
              }
            });
        }

        if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN') {
          cleanOAuthQueryParams();
        }
      });
    })
    .catch(() => {
      cloudAuthInitPromise = null;
    });

  return cloudAuthInitPromise;
}
