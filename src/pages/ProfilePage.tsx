import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Cloud,
  Database,
  Download,
  Edit3,
  Film,
  Heart,
  KeyRound,
  LogIn,
  LogOut,
  Play,
  PlayCircle,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Star,
  Subtitles,
  Trash2,
  Tv,
  Upload,
  User as UserIcon,
  Volume2,
} from 'lucide-react';
import { UserAvatar } from '../components/UserAvatar';
import { hasSupabaseConfig } from '../config/api';
import { AVATAR_PRESETS } from '../config/avatars';
import { WATCH_STATUS_META, WATCH_STATUS_ORDER } from '../config/genres';
import { PLAYER_BALANCERS } from '../config/players';
import { clearFranchiseCache } from '../services/franchise';
import { clearRatingsCache } from '../services/ratings';
import { clearRuAvailabilityCache } from '../services/ruPlayers';
import {
  getAuthRedirectUrl,
  getSupabaseClient,
  translateAuthError,
} from '../services/supabase';
import { getPosterUrl } from '../services/tmdb';
import { useUserStore } from '../store/useUserStore';
import type { WatchStatus } from '../types/media';

type ProfileTab = WatchStatus | 'favorites' | 'settings';

const PROFILE_TABS: readonly ProfileTab[] = [...WATCH_STATUS_ORDER, 'favorites', 'settings'];

export function parseProfileTab(raw: string | null): ProfileTab | null {
  return raw && (PROFILE_TABS as readonly string[]).includes(raw) ? (raw as ProfileTab) : null;
}

export function ProfilePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const entries = useUserStore((s) => s.entries);
  const user = useUserStore((s) => s.user);
  const isSyncing = useUserStore((s) => s.isSyncing);
  const syncError = useUserStore((s) => s.syncError);
  const preferredPlayerId = useUserStore((s) => s.preferredPlayerId);
  const setPreferredPlayerId = useUserStore((s) => s.setPreferredPlayerId);
  const syncWithCloud = useUserStore((s) => s.syncWithCloud);
  const signOutCloud = useUserStore((s) => s.signOutCloud);
  const updateProfile = useUserStore((s) => s.updateProfile);
  const openAuthModal = useUserStore((s) => s.openAuthModal);
  const removeEntry = useUserStore((s) => s.removeEntry);
  const setMediaStatus = useUserStore((s) => s.setMediaStatus);
  const exportLibraryJson = useUserStore((s) => s.exportLibraryJson);
  const importLibraryJson = useUserStore((s) => s.importLibraryJson);

  const initialTab = parseProfileTab(searchParams.get('tab')) ?? 'watching';
  const [activeTab, setActiveTab] = useState<ProfileTab>(initialTab);
  const [listSearch, setListSearch] = useState('');
  const [listSort, setListSort] = useState<'updated' | 'added' | 'rating' | 'title'>('updated');

  // Profile editor state
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState(user?.displayName ?? '');
  const [draftAvatarId, setDraftAvatarId] = useState(user?.avatarId ?? 'clapper');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileToast, setProfileToast] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  // Settings feedback state
  const [cacheToast, setCacheToast] = useState<string | null>(null);
  const [settingsToast, setSettingsToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const rawTab = searchParams.get('tab');
    const targetTab = rawTab === null ? 'watching' : parseProfileTab(rawTab);
    if (targetTab && targetTab !== activeTab) {
      setActiveTab(targetTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    if (user) {
      setDraftName(user.displayName);
      setDraftAvatarId(user.avatarId);
    } else {
      setIsEditingProfile(false);
    }
  }, [user]);

  const handleTabSelect = (tab: ProfileTab) => {
    setActiveTab(tab);
    setSearchParams(tab === 'watching' ? {} : { tab }, { replace: true });
  };

  const allEntries = useMemo(() => Object.values(entries), [entries]);

  const stats = useMemo(() => {
    const completedMovies = allEntries.filter(
      (e) => e.status === 'completed' && e.mediaType === 'movie'
    ).length;
    const completedSeries = allEntries.filter(
      (e) => e.status === 'completed' && e.mediaType === 'tv'
    ).length;
    const favoritesCount = allEntries.filter((e) => e.isFavorite).length;
    const rated = allEntries.filter(
      (e) => typeof e.personalRating === 'number' && e.personalRating > 0
    );
    const avgRating =
      rated.length > 0
        ? (
            rated.reduce((sum, e) => sum + (e.personalRating ?? 0), 0) / rated.length
          ).toFixed(1)
        : '—';

    return { completedMovies, completedSeries, favoritesCount, avgRating, total: allEntries.length };
  }, [allEntries]);

  const tabCounts = useMemo(() => {
    const counts: Record<WatchStatus | 'favorites', number> = {
      watching: 0,
      watchlist: 0,
      completed: 0,
      on_hold: 0,
      dropped: 0,
      favorites: 0,
    };
    for (const e of allEntries) {
      if (e.status) counts[e.status] += 1;
      if (e.isFavorite) counts.favorites += 1;
    }
    return counts;
  }, [allEntries]);

  const filteredEntries = useMemo(() => {
    if (activeTab === 'settings') return [];

    let list =
      activeTab === 'favorites'
        ? allEntries.filter((e) => e.isFavorite)
        : allEntries.filter((e) => e.status === activeTab);

    if (listSearch.trim()) {
      const q = listSearch.trim().toLowerCase();
      list = list.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.originalTitle.toLowerCase().includes(q) ||
          e.voiceover.toLowerCase().includes(q)
      );
    }

    return [...list].sort((a, b) => {
      if (listSort === 'rating') {
        return (b.personalRating ?? 0) - (a.personalRating ?? 0);
      }
      if (listSort === 'added') {
        return b.addedAt - a.addedAt;
      }
      if (listSort === 'title') {
        return a.title.localeCompare(b.title, 'ru');
      }
      return b.updatedAt - a.updatedAt;
    });
  }, [allEntries, activeTab, listSearch, listSort]);

  const handleQuickGoogleSignIn = async () => {
    const client = getSupabaseClient();
    if (!client) {
      openAuthModal('signin');
      return;
    }
    setGoogleBusy(true);
    setGoogleError(null);
    try {
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: getAuthRedirectUrl() },
      });
      if (error) throw error;
    } catch (err) {
      setGoogleError(
        translateAuthError(err instanceof Error ? err.message : 'Ошибка входа через Google.')
      );
      setGoogleBusy(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    setProfileToast(null);
    try {
      const trimmedName = draftName.trim() || user.email.split('@')[0] || 'Киноман';
      await updateProfile({
        displayName: trimmedName,
        avatarId: draftAvatarId,
      });
      setIsEditingProfile(false);
      setProfileToast('Профиль обновлён и синхронизирован.');
      window.setTimeout(() => setProfileToast(null), 2600);
    } catch {
      setProfileToast('Не удалось сохранить в облако. Проверьте, что выполнен supabase/schema.sql.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleExportJson = () => {
    const json = exportLibraryJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `absolute-cinema-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setSettingsToast('База списков экспортирована в JSON.');
    window.setTimeout(() => setSettingsToast(null), 2500);
  };

  const handleImportJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importLibraryJson(text);
    if (res.error) {
      setSettingsToast(`Ошибка: ${res.error}`);
    } else {
      setSettingsToast(`Успешно импортировано тайтлов: ${res.imported}`);
    }
    e.target.value = '';
    window.setTimeout(() => setSettingsToast(null), 3500);
  };

  const handleClearRatingsCache = () => {
    clearRatingsCache();
    clearFranchiseCache();
    clearRuAvailabilityCache();
    void queryClient.invalidateQueries({ queryKey: ['external-ratings'] });
    void queryClient.invalidateQueries({ queryKey: ['franchise-watch-order'] });
    setCacheToast('Кэш рейтингов и порядка просмотра франшиз очищен.');
    window.setTimeout(() => setCacheToast(null), 2500);
  };

  const supabaseConfigured = hasSupabaseConfig();

  return (
    <div className="space-y-6 px-4 py-5 sm:px-6 lg:px-8">
      {/* Guest Sign-In Banner */}
      {!user && (
        <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#191F2E] via-[#141821] to-[#11151E] p-4 sm:p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E53935]/15 text-[#E53935]">
                <Cloud className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-extrabold text-white sm:text-lg">
                  Синхронизируйте списки между ПК и смартфоном
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400 sm:text-sm">
                  {supabaseConfigured
                    ? 'Войдите через Google или Email, чтобы сохранить закладки, оценки и историю серий в облаке. Ваши текущие локальные списки автоматически объединятся с аккаунтом.'
                    : 'Сейчас вы в гостевом режиме (данные хранятся в этом браузере). Подключите Supabase в GitHub Secrets или используйте экспорт в JSON для переноса на телефон.'}
                </p>
              </div>
            </div>

            {supabaseConfigured && (
              <div className="flex flex-col gap-2 xs:flex-row sm:shrink-0">
                <button
                  type="button"
                  onClick={() => openAuthModal('signin')}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#E53935] px-4 text-sm font-bold text-white shadow-md shadow-[#E53935]/20 transition-colors hover:bg-[#F44336]"
                >
                  <LogIn className="h-4 w-4" />
                  <span>Войти / Регистрация</span>
                </button>
                <button
                  type="button"
                  onClick={handleQuickGoogleSignIn}
                  disabled={googleBusy}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white px-4 text-sm font-bold text-zinc-900 transition-colors hover:bg-zinc-100 disabled:opacity-60"
                >
                  <span>{googleBusy ? 'Загрузка...' : 'Войти через Google'}</span>
                </button>
              </div>
            )}
          </div>
          {googleError && (
            <p className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {googleError}
            </p>
          )}
        </div>
      )}

      {/* Profile Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3.5 min-w-0">
          {user ? (
            <UserAvatar
              avatarId={user.avatarId}
              avatarUrl={user.avatarUrl}
              displayName={user.displayName}
              size="lg"
            />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-[#141821] text-[#E53935]">
              <UserIcon className="h-7 w-7" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl font-extrabold text-white sm:text-3xl">
              {user ? user.displayName : 'Гостевой профиль'}
            </h1>
            <p className="truncate text-xs text-zinc-400 sm:text-sm">
              {user
                ? `${user.email} · ${
                    syncError ? 'есть несинхронизированные изменения' : 'облачная синхронизация активна'
                  }`
                : 'Локальный режим · данные сохраняются в браузере'}
            </p>
            {user && syncError && (
              <p role="alert" className="mt-1 text-xs text-amber-300">
                {syncError} Нажмите «Синхронизировать», чтобы повторить.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user && (
            <>
              <button
                type="button"
                onClick={() => setIsEditingProfile((prev) => !prev)}
                className={`inline-flex h-11 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
                  isEditingProfile
                    ? 'border-[#E53935] bg-[#E53935]/15 text-white'
                    : 'border-white/10 bg-[#141821] text-zinc-200 hover:border-white/20'
                }`}
              >
                <Edit3 className="h-4 w-4" />
                <span>Редактировать</span>
              </button>
              <button
                type="button"
                onClick={() => void syncWithCloud(user.id)}
                disabled={isSyncing}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-[#141821] px-3.5 text-xs font-semibold text-zinc-200 hover:border-white/20"
              >
                <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
                <span className="hidden xs:inline">Синхронизировать</span>
              </button>
              <button
                type="button"
                onClick={() => void signOutCloud()}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
              >
                <LogOut className="h-4 w-4" />
                <span>Выйти</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => handleTabSelect('settings')}
            className={`inline-flex h-11 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
              activeTab === 'settings'
                ? 'border-[#E53935] bg-[#E53935] text-white'
                : 'border-white/10 bg-[#141821] text-zinc-200 hover:border-white/20'
            }`}
          >
            <Settings className="h-4 w-4" />
            <span>Настройки</span>
          </button>
        </div>
      </div>

      {profileToast && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-200">
          {profileToast}
        </div>
      )}

      {/* Inline Profile Editor (Nickname + 8 Cinema Avatar Presets / Google Photo) */}
      {user && isEditingProfile && (
        <form
          onSubmit={handleSaveProfile}
          className="cinema-surface space-y-5 rounded-2xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Настройка профиля
              </h2>
              <p className="text-xs text-zinc-400">
                Выберите отображаемое имя и аватарку — изменения синхронизируются на всех устройствах
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
            <div className="md:col-span-5">
              <label
                htmlFor="profile-display-name"
                className="mb-1.5 block text-xs font-semibold text-zinc-300"
              >
                Никнейм
              </label>
              <input
                id="profile-display-name"
                type="text"
                required
                maxLength={32}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Ваш никнейм"
                className="h-11 w-full rounded-xl border border-white/10 bg-[#0B0D12] px-3.5 text-sm text-white placeholder-zinc-500 focus:border-[#E53935] focus:outline-none"
              />
            </div>

            <div className="md:col-span-7">
              <p className="mb-2 text-xs font-semibold text-zinc-300">Аватарка</p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                {user.avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setDraftAvatarId('google')}
                    className={`flex flex-col items-center gap-1.5 rounded-xl border p-2 transition-colors ${
                      draftAvatarId === 'google'
                        ? 'border-[#E53935] bg-[#E53935]/15'
                        : 'border-white/10 bg-[#0B0D12] hover:border-white/25'
                    }`}
                  >
                    <UserAvatar
                      avatarId="google"
                      avatarUrl={user.avatarUrl}
                      displayName={draftName}
                      size="sm"
                    />
                    <span className="truncate text-[10px] font-medium text-zinc-300">
                      Google
                    </span>
                  </button>
                )}

                {AVATAR_PRESETS.map((preset) => {
                  const selected = draftAvatarId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setDraftAvatarId(preset.id)}
                      className={`flex flex-col items-center gap-1.5 rounded-xl border p-2 transition-colors ${
                        selected
                          ? 'border-[#E53935] bg-[#E53935]/15'
                          : 'border-white/10 bg-[#0B0D12] hover:border-white/25'
                      }`}
                    >
                      <UserAvatar avatarId={preset.id} size="sm" />
                      <span className="w-full truncate text-center text-[10px] font-medium text-zinc-300">
                        {preset.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#E53935] px-5 text-sm font-bold text-white hover:bg-[#F44336] disabled:opacity-60"
            >
              <Check className="h-4 w-4" />
              <span>{savingProfile ? 'Сохранение...' : 'Сохранить профиль'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftName(user.displayName);
                setDraftAvatarId(user.avatarId);
                setIsEditingProfile(false);
              }}
              className="h-11 rounded-xl border border-white/10 bg-[#0B0D12] px-4 text-xs font-semibold text-zinc-300 hover:border-white/25 hover:text-white"
            >
              Отмена
            </button>
          </div>
        </form>
      )}

      {/* Stats Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="cinema-surface rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Film className="h-4 w-4 shrink-0 text-emerald-400" />
            <span className="truncate">Просмотрено фильмов</span>
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-white">
            {stats.completedMovies}
          </p>
        </div>
        <div className="cinema-surface rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Tv className="h-4 w-4 shrink-0 text-sky-400" />
            <span className="truncate">Просмотрено сериалов</span>
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-white">
            {stats.completedSeries}
          </p>
        </div>
        <div className="cinema-surface rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Heart className="h-4 w-4 shrink-0 text-rose-400" />
            <span className="truncate">В избранном</span>
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-white">
            {stats.favoritesCount}
          </p>
        </div>
        <div className="cinema-surface rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Star className="h-4 w-4 shrink-0 text-[#F5C518]" />
            <span className="truncate">Средняя оценка</span>
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-white">
            {stats.avgRating}
          </p>
        </div>
      </div>

      {/* Tabs Strip */}
      <div className="carousel-scroll flex gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: 'watching', label: 'Смотрю', count: tabCounts.watching },
            { id: 'watchlist', label: 'Лист ожидания', count: tabCounts.watchlist },
            { id: 'completed', label: 'Просмотрено', count: tabCounts.completed },
            { id: 'favorites', label: 'Избранное', count: tabCounts.favorites },
            { id: 'on_hold', label: 'Отложено', count: tabCounts.on_hold },
            { id: 'dropped', label: 'Брошено', count: tabCounts.dropped },
            { id: 'settings', label: 'Настройки', count: null },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabSelect(tab.id)}
              className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors ${
                active
                  ? 'border-[#E53935] bg-[#E53935] text-white'
                  : 'border-white/10 bg-[#141821] text-zinc-300 hover:border-white/20 hover:text-white'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                    active ? 'bg-black/25 text-white' : 'bg-white/5 text-zinc-400'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content: Lists OR Settings */}
      {activeTab === 'settings' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Player & Cache Settings */}
          <div className="cinema-surface flex flex-col justify-between gap-5 rounded-2xl p-5">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <PlayCircle className="h-5 w-5 text-[#E53935]" />
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Плеер и кэш
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Выберите источник, который будет открываться по умолчанию
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {PLAYER_BALANCERS.map((balancer) => {
                  const isActive = preferredPlayerId === balancer.id;
                  return (
                    <button
                      key={balancer.id}
                      type="button"
                      onClick={() => setPreferredPlayerId(balancer.id)}
                      className={`flex min-h-[56px] w-full items-start justify-between gap-3 rounded-xl border p-3 text-left transition-colors ${
                        isActive
                          ? 'border-[#E53935]/70 bg-[#E53935]/12 text-white'
                          : 'border-white/10 bg-[#0B0D12] text-zinc-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {balancer.id.includes('orig') ? (
                          <Subtitles
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              isActive ? 'text-[#E53935]' : 'text-zinc-400'
                            }`}
                          />
                        ) : (
                          <Volume2
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              isActive ? 'text-[#E53935]' : 'text-zinc-400'
                            }`}
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold">{balancer.label}</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                isActive
                                  ? 'bg-[#E53935] text-white'
                                  : 'bg-white/5 text-zinc-400'
                              }`}
                            >
                              {balancer.badge}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-zinc-400 line-clamp-2">
                            {balancer.description}
                          </p>
                        </div>
                      </div>
                      {isActive && (
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#E53935]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-white/[0.07] pt-4">
              <p className="text-xs leading-relaxed text-zinc-400">
                Оценки IMDb и Кинопоиска кэшируются в браузере на 7 дней для быстрой загрузки.
                Если рейтинг фильма обновился — очистите кэш.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleClearRatingsCache}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-[#0B0D12] px-4 text-xs font-semibold text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                >
                  <RefreshCw className="h-4 w-4 text-sky-400" />
                  <span>Очистить кэш рейтингов</span>
                </button>
              </div>

              {cacheToast && (
                <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200">
                  {cacheToast}
                </div>
              )}
            </div>
          </div>

          {/* Backup JSON + Cloud Account Status */}
          <div className="space-y-6">
            {/* JSON Export / Import */}
            <div className="cinema-surface rounded-2xl p-5">
              <div className="flex items-center gap-2.5">
                <Database className="h-5 w-5 text-sky-400" />
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Резервная копия (JSON)
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Переносите списки, оценки и прогресс между устройствами без аккаунта
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-[#0B0D12] px-4 text-sm font-semibold text-zinc-200 hover:border-white/25 hover:text-white"
                >
                  <Download className="h-4 w-4 text-emerald-400" />
                  <span>Экспорт базы в JSON</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-[#0B0D12] px-4 text-sm font-semibold text-zinc-200 hover:border-white/25 hover:text-white"
                >
                  <Upload className="h-4 w-4 text-sky-400" />
                  <span>Импорт из JSON</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportJson}
                  className="hidden"
                />
              </div>

              {settingsToast && (
                <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200">
                  {settingsToast}
                </div>
              )}
            </div>

            {/* Supabase Account Security & Sync Card */}
            <div className="cinema-surface rounded-2xl p-5">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Облачный аккаунт и безопасность
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Supabase Auth (Email, Magic Link, Google OAuth)
                  </p>
                </div>
              </div>

              {!supabaseConfigured ? (
                <div className="mt-4 rounded-xl border border-white/10 bg-[#0B0D12] p-3.5 text-xs leading-relaxed text-zinc-400">
                  Supabase не подключён в переменных окружения (
                  <code className="text-zinc-200">VITE_SUPABASE_URL</code> и{' '}
                  <code className="text-zinc-200">VITE_SUPABASE_ANON_KEY</code>). Приложение
                  работает в гостевом режиме с сохранением в{' '}
                  <code className="text-zinc-200">localStorage</code> и экспортом в JSON.
                </div>
              ) : user ? (
                <div className="mt-4 space-y-3">
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs leading-relaxed text-emerald-200">
                    Вы вошли как <span className="font-bold">{user.displayName}</span> (
                    {user.email}). Все списки и оценки автоматически синхронизируются с облаком. При
                    выходе локальный кэш этого браузера очищается ради приватности.
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => openAuthModal('reset_password')}
                      className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-[#0B0D12] px-4 text-xs font-semibold text-zinc-200 hover:border-white/25 hover:text-white"
                    >
                      <KeyRound className="h-4 w-4 text-amber-400" />
                      <span>Сменить пароль</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void signOutCloud()}
                      className="inline-flex h-11 items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                    >
                      <LogOut className="h-4 w-4" />
                      <span>Выйти из аккаунта</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => openAuthModal('signin')}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#E53935] px-4 text-sm font-bold text-white hover:bg-[#F44336]"
                  >
                    <LogIn className="h-4 w-4" />
                    <span>Войти / Регистрация</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthModal('forgot')}
                    className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-[#0B0D12] px-4 text-xs font-semibold text-zinc-300 hover:border-white/25 hover:text-white"
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>Восстановить пароль</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Search & Sort inside personal list */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="search"
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                placeholder="Поиск по списку или озвучке..."
                className="h-11 w-full rounded-xl border border-white/10 bg-[#141821] pl-9 pr-3 text-sm text-white placeholder-zinc-500 focus:border-[#E53935] focus:outline-none"
              />
            </div>

            <select
              aria-label="Сортировка списка"
              value={listSort}
              onChange={(e) =>
                setListSort(e.target.value as 'updated' | 'added' | 'rating' | 'title')
              }
              className="h-11 rounded-xl border border-white/10 bg-[#141821] px-3 text-xs font-semibold text-zinc-200 focus:border-[#E53935] focus:outline-none sm:text-sm"
            >
              <option value="updated">По последнему обновлению</option>
              <option value="added">По дате добавления</option>
              <option value="rating">По личной оценке</option>
              <option value="title">По названию</option>
            </select>
          </div>

          {filteredEntries.length === 0 ? (
            <div className="cinema-surface rounded-2xl px-4 py-14 text-center">
              <p className="font-display text-lg font-bold text-white">
                В этом списке пока пусто
              </p>
              <p className="mt-1 text-sm text-zinc-400">
                {activeTab === 'watching'
                  ? 'Начните смотреть любой фильм или сериал — он автоматически появится здесь с сохранённым сезоном и серией.'
                  : 'Добавляйте фильмы и сериалы со страницы просмотра или кнопкой «+» на карточках.'}
              </p>
              <Link
                to="/catalog"
                className="mt-4 inline-flex h-11 items-center rounded-xl bg-[#E53935] px-5 text-sm font-bold text-white hover:bg-[#F44336]"
              >
                Открыть каталог
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredEntries.map((item) => {
                const poster = getPosterUrl(item.posterPath, 'w342');
                const isWatchingItem = item.status === 'watching';
                const watchHref = isWatchingItem
                  ? `/watch/${item.mediaType}/${item.id}?resume=1`
                  : `/watch/${item.mediaType}/${item.id}`;
                const itemPayload = {
                  id: item.id,
                  mediaType: item.mediaType,
                  title: item.title,
                  originalTitle: item.originalTitle,
                  posterPath: item.posterPath,
                  releaseYear: item.releaseYear,
                };
                return (
                  <div
                    key={item.key}
                    className="cinema-card flex gap-3.5 rounded-2xl p-3 transition-colors hover:border-white/15"
                  >
                    <Link
                      to={watchHref}
                      className="h-28 w-20 shrink-0 overflow-hidden rounded-xl bg-[#0B0D12]"
                    >
                      {poster ? (
                        <img
                          src={poster}
                          alt={item.title}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-zinc-600">
                          <Film className="h-5 w-5" />
                        </div>
                      )}
                    </Link>

                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            to={watchHref}
                            className="line-clamp-1 font-display text-sm font-bold text-white hover:text-[#E53935] sm:text-base"
                          >
                            {item.title}
                          </Link>
                          {item.personalRating && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#F5C518]/15 px-1.5 py-0.5 text-xs font-bold text-[#F5C518]">
                              <Star className="h-3 w-3 fill-current" />
                              {item.personalRating}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-400">
                          {item.releaseYear || '—'} ·{' '}
                          {item.mediaType === 'tv' ? 'Сериал' : 'Фильм'}
                        </p>
                        {(item.mediaType === 'tv' || item.voiceover) && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {item.mediaType === 'tv' && (
                              <span className="inline-flex items-center rounded-md border border-[#E53935]/35 bg-[#E53935]/15 px-2 py-0.5 text-[11px] font-bold text-[#ff8a80]">
                                Сезон {item.season} · Серия {item.episode}
                              </span>
                            )}
                            {item.voiceover && (
                              <span className="max-w-[180px] truncate rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
                                {item.voiceover}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                        {isWatchingItem ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link
                              to={watchHref}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#E53935] px-3 text-xs font-bold text-white transition-colors hover:bg-[#F44336]"
                            >
                              <Play className="h-3.5 w-3.5 fill-current" />
                              <span>Продолжить</span>
                            </Link>
                            <button
                              type="button"
                              onClick={() => setMediaStatus(itemPayload, 'completed')}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>Закончил просмотр</span>
                            </button>
                          </div>
                        ) : null}

                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`Статус для ${item.title}`}
                            value={item.status ?? ''}
                            onChange={(e) =>
                              setMediaStatus(
                                itemPayload,
                                (e.target.value as WatchStatus) || null
                              )
                            }
                            className="h-9 rounded-lg border border-white/10 bg-[#0B0D12] px-2.5 text-xs font-medium text-zinc-200 focus:border-[#E53935] focus:outline-none"
                          >
                            <option value="">Без статуса</option>
                            {WATCH_STATUS_ORDER.map((st) => (
                              <option key={st} value={st}>
                                {WATCH_STATUS_META[st].label}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => removeEntry(item.mediaType, item.id)}
                            title="Удалить из списков"
                            aria-label={`Удалить ${item.title} из списков`}
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#0B0D12] text-zinc-400 transition-colors hover:border-rose-500/40 hover:text-rose-300"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
