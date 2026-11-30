import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { PLAYER_BALANCERS } from '../config/players';
import {
  deleteMediaEntriesRemote,
  deleteMediaEntryRemote,
  fetchUserProfile,
  getSupabaseClient,
  pullUserLibrary,
  pushAllEntries,
  pushMediaEntry,
  updateUserProfile,
} from '../services/supabase';
import type { MediaItem, MediaType, UserMediaEntry, UserProfile, WatchStatus } from '../types/media';
import {
  isEmptyMediaEntry,
  makeMediaKey,
  MEDIA_ENTRY_LIMITS,
  sanitizeMediaEntry,
} from '../utils/mediaEntry';

export { makeMediaKey };

export interface AuthUserSummary extends UserProfile {
  id: string;
  email: string;
}

export type AuthModalMode = 'signin' | 'signup' | 'magic' | 'forgot' | 'reset_password';

interface UpsertMediaPayload {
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

interface UserStoreState {
  entries: Record<string, UserMediaEntry>;
  /**
   * Keys removed locally while signed in whose cloud deletion has not been confirmed yet
   * (value = deletion time). Applied on the next sync so removed titles don't come back.
   */
  pendingDeletes: Record<string, number>;
  /**
   * `updatedAt` of each entry as last confirmed in the cloud for `syncedUserId`.
   * Lets sync tell "deleted on another device" apart from "added locally".
   */
  syncedVersions: Record<string, number>;
  syncedUserId: string | null;
  preferredPlayerId: string;
  preferredRuSource: string;
  preferredMirrors: Record<string, string>;
  user: AuthUserSummary | null;
  isSyncing: boolean;
  syncError: string | null;
  isRandomizerOpen: boolean;
  isAuthModalOpen: boolean;
  authModalMode: AuthModalMode;

  setUser: (user: AuthUserSummary | null) => void;
  clearSessionLocal: () => void;
  setPreferredPlayerId: (playerId: string) => void;
  setPreferredRuSource: (sourceId: string) => void;
  setPreferredMirror: (balancerId: string, mirrorId: string) => void;
  openRandomizer: () => void;
  closeRandomizer: () => void;
  openAuthModal: (mode?: AuthModalMode) => void;
  closeAuthModal: () => void;
  setAuthModalMode: (mode: AuthModalMode) => void;

  getEntry: (mediaType: MediaType, id: number) => UserMediaEntry | undefined;
  setMediaStatus: (media: UpsertMediaPayload, status: WatchStatus | null) => void;
  toggleWatchlist: (media: MediaItem) => void;
  toggleFavorite: (media: UpsertMediaPayload) => void;
  setPersonalRating: (media: UpsertMediaPayload, rating: number | null) => void;
  updateProgress: (
    media: UpsertMediaPayload,
    progress: { season?: number; episode?: number; voiceover?: string; markWatching?: boolean }
  ) => void;
  markAutoWatching: (
    media: UpsertMediaPayload,
    progress?: { season?: number; episode?: number; voiceover?: string }
  ) => { promoted: boolean; previousStatus: WatchStatus | null };
  removeEntry: (mediaType: MediaType, id: number) => void;

  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  syncWithCloud: (userId: string, fallbackProfile?: UserProfile) => Promise<void>;
  signOutCloud: () => Promise<void>;

  exportLibraryJson: () => string;
  importLibraryJson: (rawJson: string) => { imported: number; error?: string };
}

const MAX_LIBRARY_ENTRIES = 1500;

/** Statuses that auto-promote into 'watching' when playback or episode tracking starts. */
const AUTO_WATCH_ELIGIBLE_STATUSES = new Set<WatchStatus | null>([
  null,
  'watchlist',
  'on_hold',
  'dropped',
]);

function buildBaseEntry(
  existing: UserMediaEntry | undefined,
  media: UpsertMediaPayload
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

function omitKeys<T>(record: Record<string, T>, keys: Iterable<string>): Record<string, T> {
  const next = { ...record };
  for (const key of keys) {
    delete next[key];
  }
  return next;
}

export function describeCloudError(err: unknown): string {
  const message =
    err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
      ? err.message
      : '';
  return message
    ? `Не удалось синхронизировать с облаком: ${message}`
    : 'Не удалось синхронизировать с облаком.';
}

/** One in-flight sync per user: concurrent callers share the same promise. */
let inFlightSync: { userId: string; promise: Promise<void> } | null = null;
/** Tracks cloud write errors across concurrent calls so errors are never hidden or stuck. */
let syncErrorSeq = 0;
let fullSyncFailed = false;
const failedCloudKeys = new Set<string>();

export const useUserStore = create<UserStoreState>()(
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
        pushMediaEntry(userId, entry)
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

      /** Saves an entry locally (cancelling a pending deletion) and mirrors it to the cloud. */
      const commitEntry = (next: UserMediaEntry) => {
        const current = get();
        const isNewKey = !(next.key in current.entries);
        if (isNewKey && Object.keys(current.entries).length >= MAX_LIBRARY_ENTRIES) {
          reportCloudError(
            new Error(`Лимит списка (${MAX_LIBRARY_ENTRIES} тайтлов на аккаунт) достигнут.`)
          );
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
          // 1. Load user profile from public.profiles
          const currentUser = get().user;
          const fallback: UserProfile = fallbackProfile ?? {
            displayName: currentUser?.displayName || 'Киноман',
            avatarId: currentUser?.avatarId || 'clapper',
            avatarUrl: currentUser?.avatarUrl ?? null,
          };

          const loadedProfile = await fetchUserProfile(userId, fallback);
          set((state) =>
            state.user && state.user.id === userId
              ? { user: { ...state.user, ...loadedProfile } }
              : state
          );

          // 2. Merge local entries with the cloud library (last-write-wins + deletions)
          const remoteEntries = await pullUserLibrary(userId);
          if (get().user?.id !== userId) return; // signed out while syncing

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
              // Removed here, the cloud copy is not newer than the removal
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
              // Was in the cloud, unchanged locally since then, now gone: deleted on another device
              continue;
            }
            merged[key] = local;
            toPush[key] = local;
          }

          set({ entries: merged });

          await pushAllEntries(userId, toPush);
          await deleteMediaEntriesRemote(userId, toDeleteRemote);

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
            // Preserve newer syncedVersions recorded by concurrent writes while runSync was in-flight
            if (current.syncedUserId === userId) {
              for (const [key, ts] of Object.entries(current.syncedVersions)) {
                if (key in current.entries && (nextSynced[key] === undefined || ts > nextSynced[key])) {
                  nextSynced[key] = ts;
                }
              }
            }

            return {
              // Keep deletions made while this sync was running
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
          // Stay operational with local data, but let the user know the cloud copy is stale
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
        isRandomizerOpen: false,
        isAuthModalOpen: false,
        authModalMode: 'signin',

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
        setPreferredPlayerId: (playerId) => set({ preferredPlayerId: playerId }),
        setPreferredRuSource: (sourceId) => set({ preferredRuSource: sourceId }),
        setPreferredMirror: (balancerId, mirrorId) =>
          set((state) => ({
            preferredMirrors: {
              ...state.preferredMirrors,
              [balancerId]: mirrorId,
            },
          })),
        openRandomizer: () => set({ isRandomizerOpen: true }),
        closeRandomizer: () => set({ isRandomizerOpen: false }),
        openAuthModal: (mode = 'signin') => set({ isAuthModalOpen: true, authModalMode: mode }),
        closeAuthModal: () => set({ isAuthModalOpen: false }),
        setAuthModalMode: (mode) => set({ authModalMode: mode }),

        getEntry: (mediaType, id) => get().entries[makeMediaKey(mediaType, id)],

        setMediaStatus: (media, status) => {
          const existing = get().entries[makeMediaKey(media.mediaType, media.id)];
          const next = buildBaseEntry(existing, media);
          next.status = status;
          commitOrRemove(next);
        },

        toggleWatchlist: (media) => {
          const key = makeMediaKey(media.mediaType, media.id);
          const existing = get().entries[key];
          const nextStatus: WatchStatus | null =
            existing?.status === 'watchlist' ? null : 'watchlist';

          get().setMediaStatus(
            {
              id: media.id,
              mediaType: media.mediaType,
              title: media.title,
              originalTitle: media.originalTitle,
              posterPath: media.posterPath,
              releaseYear: media.releaseYear,
              imdbRating: media.imdbRating,
              kpRating: media.kpRating,
              tmdbRating: media.voteAverage,
            },
            nextStatus
          );
        },

        toggleFavorite: (media) => {
          const existing = get().entries[makeMediaKey(media.mediaType, media.id)];
          const next = buildBaseEntry(existing, media);
          next.isFavorite = !next.isFavorite;
          commitOrRemove(next);
        },

        setPersonalRating: (media, rating) => {
          const existing = get().entries[makeMediaKey(media.mediaType, media.id)];
          const next = buildBaseEntry(existing, media);
          next.personalRating = rating;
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
          if (progress.markWatching && AUTO_WATCH_ELIGIBLE_STATUSES.has(next.status)) {
            next.status = 'watching';
          }

          commitEntry(next);
        },

        markAutoWatching: (media, progress) => {
          const key = makeMediaKey(media.mediaType, media.id);
          const existing = get().entries[key];
          const previousStatus: WatchStatus | null = existing?.status ?? null;

          // Never override 'completed' during automatic playback detection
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

          const shouldPromote = AUTO_WATCH_ELIGIBLE_STATUSES.has(previousStatus);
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
            deleteMediaEntryRemote(userId, key)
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

        updateProfile: async (patch) => {
          const currentUser = get().user;
          if (!currentUser) return;

          const nextProfile: UserProfile = {
            displayName: patch.displayName !== undefined ? patch.displayName : currentUser.displayName,
            avatarId: patch.avatarId !== undefined ? patch.avatarId : currentUser.avatarId,
            avatarUrl: patch.avatarUrl !== undefined ? patch.avatarUrl : currentUser.avatarUrl,
          };

          set({
            user: {
              ...currentUser,
              ...nextProfile,
            },
          });

          try {
            await updateUserProfile(currentUser.id, nextProfile);
          } catch (err) {
            // Roll back the optimistic update so the UI matches what is stored in the cloud
            set((state) =>
              state.user && state.user.id === currentUser.id
                ? {
                    user: {
                      ...state.user,
                      displayName: currentUser.displayName,
                      avatarId: currentUser.avatarId,
                      avatarUrl: currentUser.avatarUrl,
                    },
                  }
                : state
            );
            throw err;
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
          if (user && pendingKeys.length > 0) {
            // Best effort: local data is wiped below, so flush deletions while still authorized
            try {
              await deleteMediaEntriesRemote(user.id, pendingKeys);
            } catch {
              // Ignore: signing out must not be blocked by the network
            }
          }

          const client = getSupabaseClient();
          if (client) {
            await client.auth.signOut();
          }
          // Clear both user session and local entries so shared PCs don't retain private lists
          get().clearSessionLocal();
        },

        exportLibraryJson: () => {
          const payload = {
            version: 1,
            exportedAt: new Date().toISOString(),
            preferredPlayerId: get().preferredPlayerId,
            entries: get().entries,
          };
          return JSON.stringify(payload, null, 2);
        },

        importLibraryJson: (rawJson) => {
          try {
            if (rawJson.length > 2 * 1024 * 1024) {
              return { imported: 0, error: 'Файл слишком большой (максимум 2 МБ).' };
            }

            const parsed = JSON.parse(rawJson) as {
              entries?: Record<string, unknown>;
              preferredPlayerId?: unknown;
            };

            if (
              !parsed ||
              typeof parsed !== 'object' ||
              !parsed.entries ||
              typeof parsed.entries !== 'object' ||
              Array.isArray(parsed.entries)
            ) {
              return { imported: 0, error: 'Неверный формат файла: отсутствует поле entries.' };
            }

            const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
            const now = Date.now();

            const nextEntries: Record<string, UserMediaEntry> = { ...get().entries };
            const importedEntries: Record<string, UserMediaEntry> = {};
            let totalCount = Object.keys(nextEntries).length;
            let imported = 0;

            for (const [rawKey, rawEntry] of Object.entries(parsed.entries)) {
              if (FORBIDDEN_KEYS.has(rawKey)) continue;
              const entry = sanitizeMediaEntry(rawEntry, now);
              if (!entry) continue;

              const isNewKey = !(entry.key in nextEntries);
              if (isNewKey && totalCount >= MAX_LIBRARY_ENTRIES) continue;

              nextEntries[entry.key] = entry;
              importedEntries[entry.key] = entry;
              if (isNewKey) totalCount += 1;
              imported += 1;
            }

            const validPlayerId =
              typeof parsed.preferredPlayerId === 'string' &&
              PLAYER_BALANCERS.some((b) => b.id === parsed.preferredPlayerId)
                ? parsed.preferredPlayerId
                : get().preferredPlayerId;

            set((state) => ({
              entries: nextEntries,
              pendingDeletes: omitKeys(state.pendingDeletes, Object.keys(importedEntries)),
              preferredPlayerId: validPlayerId,
            }));

            const user = get().user;
            if (user && imported > 0) {
              const userId = user.id;
              const importedKeys = Object.keys(importedEntries);
              pushAllEntries(userId, importedEntries)
                .then(() => {
                  const state = get();
                  if (state.user?.id !== userId) return;
                  if (state.syncedUserId === userId) {
                    const nextSynced = { ...state.syncedVersions };
                    for (const [key, entry] of Object.entries(importedEntries)) {
                      if (key in state.entries && entry.updatedAt >= (nextSynced[key] ?? 0)) {
                        nextSynced[key] = entry.updatedAt;
                      }
                    }
                    set({ syncedVersions: nextSynced });
                  }
                  markKeysSyncedSuccess(importedKeys);
                })
                .catch((err) => reportCloudError(err, importedKeys));
            }

            return { imported };
          } catch {
            return { imported: 0, error: 'Не удалось разобрать JSON-файл.' };
          }
        },
      };
    },
    {
      name: 'absolute-cinema-user-store-v1',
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
