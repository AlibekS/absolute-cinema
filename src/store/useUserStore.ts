import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { PLAYER_BALANCERS } from '../config/players';
import {
  deleteMediaEntryRemote,
  fetchUserProfile,
  getSupabaseClient,
  pullUserLibrary,
  pushAllEntries,
  pushMediaEntry,
  updateUserProfile,
} from '../services/supabase';
import type { MediaItem, MediaType, UserMediaEntry, UserProfile, WatchStatus } from '../types/media';

export interface AuthUserSummary extends UserProfile {
  id: string;
  email: string;
}

export type AuthModalMode = 'signin' | 'signup' | 'magic' | 'forgot' | 'reset_password';

export function makeMediaKey(mediaType: MediaType, id: number): string {
  return `${mediaType}:${id}`;
}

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
  preferredPlayerId: string;
  preferredRuSource: string;
  preferredMirrors: Record<string, string>;
  user: AuthUserSummary | null;
  isSyncing: boolean;
  isRandomizerOpen: boolean;
  isAuthModalOpen: boolean;
  authModalMode: AuthModalMode;

  setUser: (user: AuthUserSummary | null) => void;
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
  removeEntry: (mediaType: MediaType, id: number) => void;

  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  syncWithCloud: (userId: string, fallbackProfile?: UserProfile) => Promise<void>;
  signOutCloud: () => Promise<void>;

  exportLibraryJson: () => string;
  importLibraryJson: (rawJson: string) => { imported: number; error?: string };
}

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

export const useUserStore = create<UserStoreState>()(
  persist(
    (set, get) => ({
      entries: {},
      preferredPlayerId: PLAYER_BALANCERS[0].id,
      preferredRuSource: '',
      preferredMirrors: {},
      user: null,
      isSyncing: false,
      isRandomizerOpen: false,
      isAuthModalOpen: false,
      authModalMode: 'signin',

      setUser: (user) => set({ user }),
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
        const key = makeMediaKey(media.mediaType, media.id);
        const existing = get().entries[key];
        const next = buildBaseEntry(existing, media);
        next.status = status;

        if (!next.status && !next.isFavorite && !next.personalRating && !next.voiceover) {
          get().removeEntry(media.mediaType, media.id);
          return;
        }

        set((state) => ({
          entries: { ...state.entries, [key]: next },
        }));

        const user = get().user;
        if (user) {
          void pushMediaEntry(user.id, next);
        }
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
        const key = makeMediaKey(media.mediaType, media.id);
        const existing = get().entries[key];
        const next = buildBaseEntry(existing, media);
        next.isFavorite = !next.isFavorite;

        if (!next.status && !next.isFavorite && !next.personalRating && !next.voiceover) {
          get().removeEntry(media.mediaType, media.id);
          return;
        }

        set((state) => ({
          entries: { ...state.entries, [key]: next },
        }));

        const user = get().user;
        if (user) {
          void pushMediaEntry(user.id, next);
        }
      },

      setPersonalRating: (media, rating) => {
        const key = makeMediaKey(media.mediaType, media.id);
        const existing = get().entries[key];
        const next = buildBaseEntry(existing, media);
        next.personalRating = rating;

        set((state) => ({
          entries: { ...state.entries, [key]: next },
        }));

        const user = get().user;
        if (user) {
          void pushMediaEntry(user.id, next);
        }
      },

      updateProgress: (media, progress) => {
        const key = makeMediaKey(media.mediaType, media.id);
        const existing = get().entries[key];
        const next = buildBaseEntry(existing, media);

        if (typeof progress.season === 'number') {
          next.season = Math.max(1, progress.season);
        }
        if (typeof progress.episode === 'number') {
          next.episode = Math.max(1, progress.episode);
        }
        if (typeof progress.voiceover === 'string') {
          next.voiceover = progress.voiceover;
        }
        if (progress.markWatching && !next.status) {
          next.status = 'watching';
        }

        set((state) => ({
          entries: { ...state.entries, [key]: next },
        }));

        const user = get().user;
        if (user) {
          void pushMediaEntry(user.id, next);
        }
      },

      removeEntry: (mediaType, id) => {
        const key = makeMediaKey(mediaType, id);
        set((state) => {
          const nextEntries = { ...state.entries };
          delete nextEntries[key];
          return { entries: nextEntries };
        });

        const user = get().user;
        if (user) {
          void deleteMediaEntryRemote(user.id, key);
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

        await updateUserProfile(currentUser.id, nextProfile);
      },

      syncWithCloud: async (userId, fallbackProfile) => {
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

          // 2. Merge guest local entries with cloud library (last-write-wins)
          const remoteEntries = await pullUserLibrary(userId);
          const localEntries = get().entries;
          const merged: Record<string, UserMediaEntry> = { ...remoteEntries };

          for (const [key, local] of Object.entries(localEntries)) {
            const remote = merged[key];
            if (!remote || local.updatedAt > remote.updatedAt) {
              merged[key] = local;
            }
          }

          set({ entries: merged });
          await pushAllEntries(userId, merged);
        } catch {
          // Stay operational with local data if cloud table isn't initialized yet
        } finally {
          set({ isSyncing: false });
        }
      },

      signOutCloud: async () => {
        const client = getSupabaseClient();
        if (client) {
          await client.auth.signOut();
        }
        // Clear both user session and local entries so shared PCs don't retain private lists
        set({ user: null, entries: {} });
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
            entries?: Record<string, UserMediaEntry>;
            preferredPlayerId?: string;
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

          const ALLOWED_STATUSES = new Set<WatchStatus>([
            'watching',
            'watchlist',
            'completed',
            'on_hold',
            'dropped',
          ]);
          const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
          const MAX_ENTRIES = 1500;

          const current = get().entries;
          const nextEntries: Record<string, UserMediaEntry> = { ...current };
          let imported = 0;

          for (const [rawKey, entry] of Object.entries(parsed.entries)) {
            if (Object.keys(nextEntries).length >= MAX_ENTRIES) break;
            if (FORBIDDEN_KEYS.has(rawKey) || !entry || typeof entry !== 'object') continue;
            if (
              typeof entry.id !== 'number' ||
              !Number.isInteger(entry.id) ||
              entry.id <= 0 ||
              (entry.mediaType !== 'movie' && entry.mediaType !== 'tv') ||
              typeof entry.title !== 'string' ||
              !entry.title.trim()
            ) {
              continue;
            }

            const canonicalKey = makeMediaKey(entry.mediaType, entry.id);
            const cleanStatus =
              entry.status && ALLOWED_STATUSES.has(entry.status) ? entry.status : null;
            const cleanRating =
              typeof entry.personalRating === 'number' &&
              Number.isInteger(entry.personalRating) &&
              entry.personalRating >= 1 &&
              entry.personalRating <= 10
                ? entry.personalRating
                : null;
            const cleanPoster =
              typeof entry.posterPath === 'string' &&
              entry.posterPath.length <= 250 &&
              (entry.posterPath.startsWith('/') || entry.posterPath.startsWith('https://'))
                ? entry.posterPath
                : null;

            nextEntries[canonicalKey] = {
              key: canonicalKey,
              id: entry.id,
              mediaType: entry.mediaType,
              title: entry.title.trim().slice(0, 300),
              originalTitle:
                typeof entry.originalTitle === 'string'
                  ? entry.originalTitle.trim().slice(0, 300)
                  : entry.title.trim().slice(0, 300),
              posterPath: cleanPoster,
              releaseYear:
                typeof entry.releaseYear === 'string'
                  ? entry.releaseYear.trim().slice(0, 10)
                  : '',
              status: cleanStatus,
              isFavorite: Boolean(entry.isFavorite),
              personalRating: cleanRating,
              season: Math.min(200, Math.max(1, Number(entry.season) || 1)),
              episode: Math.min(5000, Math.max(1, Number(entry.episode) || 1)),
              voiceover:
                typeof entry.voiceover === 'string'
                  ? entry.voiceover.trim().slice(0, 120)
                  : '',
              imdbRating:
                typeof entry.imdbRating === 'number' && Number.isFinite(entry.imdbRating)
                  ? entry.imdbRating
                  : null,
              kpRating:
                typeof entry.kpRating === 'number' && Number.isFinite(entry.kpRating)
                  ? entry.kpRating
                  : null,
              tmdbRating:
                typeof entry.tmdbRating === 'number' && Number.isFinite(entry.tmdbRating)
                  ? entry.tmdbRating
                  : null,
              addedAt: typeof entry.addedAt === 'number' ? entry.addedAt : Date.now(),
              updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : Date.now(),
            };
            imported += 1;
          }

          const validPlayerId =
            typeof parsed.preferredPlayerId === 'string' &&
            PLAYER_BALANCERS.some((b) => b.id === parsed.preferredPlayerId)
              ? parsed.preferredPlayerId
              : get().preferredPlayerId;

          set({
            entries: nextEntries,
            preferredPlayerId: validPlayerId,
          });

          const user = get().user;
          if (user && imported > 0) {
            void pushAllEntries(user.id, nextEntries);
          }

          return { imported };
        } catch {
          return { imported: 0, error: 'Не удалось разобрать JSON-файл.' };
        }
      },
    }),
    {
      name: 'absolute-cinema-user-store-v1',
      partialize: (state) => ({
        entries: state.entries,
        preferredPlayerId: state.preferredPlayerId,
        preferredRuSource: state.preferredRuSource,
        preferredMirrors: state.preferredMirrors,
      }),
    }
  )
);
