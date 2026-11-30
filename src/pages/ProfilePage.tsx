import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Database,
  Download,
  Film,
  Heart,
  Key,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  Search,
  Settings,
  Star,
  Trash2,
  Tv,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import {
  getStoredApiKeys,
  hasSupabaseConfig,
  saveStoredApiKeys,
} from '../config/api';
import { WATCH_STATUS_META, WATCH_STATUS_ORDER } from '../config/genres';
import { clearRatingsCache } from '../services/ratings';
import { getSupabaseClient } from '../services/supabase';
import { getPosterUrl } from '../services/tmdb';
import { useUserStore } from '../store/useUserStore';
import type { CustomApiKeys, WatchStatus } from '../types/media';

type ProfileTab = WatchStatus | 'favorites' | 'settings';

export function ProfilePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const entries = useUserStore((s) => s.entries);
  const user = useUserStore((s) => s.user);
  const isSyncing = useUserStore((s) => s.isSyncing);
  const syncWithCloud = useUserStore((s) => s.syncWithCloud);
  const signOutCloud = useUserStore((s) => s.signOutCloud);
  const removeEntry = useUserStore((s) => s.removeEntry);
  const setMediaStatus = useUserStore((s) => s.setMediaStatus);
  const exportLibraryJson = useUserStore((s) => s.exportLibraryJson);
  const importLibraryJson = useUserStore((s) => s.importLibraryJson);

  const initialTab = (searchParams.get('tab') as ProfileTab) || 'watching';
  const [activeTab, setActiveTab] = useState<ProfileTab>(initialTab);
  const [listSearch, setListSearch] = useState('');
  const [listSort, setListSort] = useState<'updated' | 'added' | 'rating' | 'title'>('updated');

  // Auth form state
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'magic'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Settings form state
  const [apiKeys, setApiKeys] = useState<CustomApiKeys>(() => getStoredApiKeys());
  const [settingsToast, setSettingsToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const paramTab = searchParams.get('tab') as ProfileTab | null;
    if (paramTab && paramTab !== activeTab) {
      setActiveTab(paramTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleTabSelect = (tab: ProfileTab) => {
    setActiveTab(tab);
    setSearchParams(tab === 'watching' ? {} : { tab }, { replace: true });
  };

  const allEntries = useMemo(() => Object.values(entries), [entries]);

  // Statistics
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

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) return;

    setAuthLoading(true);
    setAuthError(null);
    setAuthMessage(null);

    try {
      if (authMode === 'magic') {
        const { error } = await client.auth.signInWithOtp({
          email: email.trim(),
          options: { emailRedirectTo: window.location.origin + window.location.pathname },
        });
        if (error) throw error;
        setAuthMessage('Ссылка для входа (Magic Link) отправлена на ваш Email.');
      } else if (authMode === 'signup') {
        const { error } = await client.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        setAuthMessage('Аккаунт создан! Проверьте почту для подтверждения (если включено).');
      } else {
        const { data, error } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        if (data.user) {
          await syncWithCloud(data.user.id);
        }
        setAuthMessage('Вход выполнен, списки синхронизированы.');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Ошибка авторизации.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSaveApiKeys = (e: FormEvent) => {
    e.preventDefault();
    saveStoredApiKeys(apiKeys);
    void queryClient.invalidateQueries();
    setSettingsToast('API-ключи сохранены. Каталог обновлён.');
    window.setTimeout(() => setSettingsToast(null), 2800);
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
    void queryClient.invalidateQueries({ queryKey: ['external-ratings'] });
    setSettingsToast('Кэш рейтингов IMDb/КП очищен.');
    window.setTimeout(() => setSettingsToast(null), 2500);
  };

  const supabaseConfigured = hasSupabaseConfig();

  return (
    <div className="space-y-6 px-4 py-5 sm:px-6 lg:px-8">
      {/* Header + Stats */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-[#141821] text-[#E53935]">
            <UserIcon className="h-7 w-7" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
              {user ? user.email.split('@')[0] : 'Личный кабинет'}
            </h1>
            <p className="text-xs text-zinc-400 sm:text-sm">
              {user
                ? `Облачная синхронизация Supabase (${user.email})`
                : 'Гостевой режим · данные сохраняются локально в браузере'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user && (
            <>
              <button
                type="button"
                onClick={() => void syncWithCloud(user.id)}
                disabled={isSyncing}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-[#141821] px-4 text-xs font-semibold text-zinc-200 hover:border-white/20"
              >
                <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>Синхронизировать</span>
              </button>
              <button
                type="button"
                onClick={() => void signOutCloud()}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
              >
                <LogOut className="h-4 w-4" />
                <span>Выйти</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => handleTabSelect('settings')}
            className={`inline-flex h-11 items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-colors ${
              activeTab === 'settings'
                ? 'border-[#E53935] bg-[#E53935] text-white'
                : 'border-white/10 bg-[#141821] text-zinc-200 hover:border-white/20'
            }`}
          >
            <Settings className="h-4 w-4" />
            <span>Настройки и API</span>
          </button>
        </div>
      </div>

      {/* Stats Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="cinema-surface rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Film className="h-4 w-4 text-emerald-400" />
            <span>Просмотрено фильмов</span>
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-white">
            {stats.completedMovies}
          </p>
        </div>
        <div className="cinema-surface rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Tv className="h-4 w-4 text-sky-400" />
            <span>Просмотрено сериалов</span>
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-white">
            {stats.completedSeries}
          </p>
        </div>
        <div className="cinema-surface rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Heart className="h-4 w-4 text-rose-400" />
            <span>В избранном</span>
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-white">
            {stats.favoritesCount}
          </p>
        </div>
        <div className="cinema-surface rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Star className="h-4 w-4 text-[#F5C518]" />
            <span>Средняя оценка</span>
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-white">
            {stats.avgRating}
          </p>
        </div>
      </div>

      {/* Tabs Strip */}
      <div className="flex gap-2 overflow-x-auto pb-1">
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
          {/* Custom API Keys */}
          <form onSubmit={handleSaveApiKeys} className="cinema-surface rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <Key className="h-5 w-5 text-[#E53935]" />
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Пользовательские API-ключи
                </h2>
                <p className="text-xs text-zinc-400">
                  Сохраняются локально в браузере (перекрывают ключи по умолчанию)
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="key-tmdb" className="mb-1 block text-xs font-semibold text-zinc-300">
                TMDb API Key (v3)
              </label>
              <input
                id="key-tmdb"
                type="password"
                value={apiKeys.tmdbApiKey}
                onChange={(e) => setApiKeys({ ...apiKeys, tmdbApiKey: e.target.value })}
                placeholder="Вставьте ключ TMDb v3..."
                className="h-11 w-full rounded-xl border border-white/10 bg-[#0B0D12] px-3 text-sm text-white placeholder-zinc-500 focus:border-[#E53935] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="key-omdb" className="mb-1 block text-xs font-semibold text-zinc-300">
                OMDb API Key (рейтинги IMDb)
              </label>
              <input
                id="key-omdb"
                type="password"
                value={apiKeys.omdbApiKey}
                onChange={(e) => setApiKeys({ ...apiKeys, omdbApiKey: e.target.value })}
                placeholder="Вставьте ключ OMDb..."
                className="h-11 w-full rounded-xl border border-white/10 bg-[#0B0D12] px-3 text-sm text-white placeholder-zinc-500 focus:border-[#E53935] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="key-kp" className="mb-1 block text-xs font-semibold text-zinc-300">
                Kinopoisk Unofficial API Key (рейтинги КП и kp_id)
              </label>
              <input
                id="key-kp"
                type="password"
                value={apiKeys.kpApiKey}
                onChange={(e) => setApiKeys({ ...apiKeys, kpApiKey: e.target.value })}
                placeholder="Вставьте X-API-KEY Кинопоиска..."
                className="h-11 w-full rounded-xl border border-white/10 bg-[#0B0D12] px-3 text-sm text-white placeholder-zinc-500 focus:border-[#E53935] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="submit"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#E53935] px-5 text-sm font-bold text-white hover:bg-[#F44336]"
              >
                <Check className="h-4 w-4" />
                <span>Сохранить ключи</span>
              </button>
              <button
                type="button"
                onClick={handleClearRatingsCache}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-[#0B0D12] px-4 text-xs font-semibold text-zinc-300 hover:border-white/20 hover:text-white"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Очистить кэш рейтингов</span>
              </button>
            </div>
          </form>

          {/* Backup JSON + Supabase Cloud Sync */}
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

            {/* Supabase Auth Card */}
            <div className="cinema-surface rounded-2xl p-5">
              <div className="flex items-center gap-2.5">
                <LogIn className="h-5 w-5 text-amber-400" />
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Облачный аккаунт (Supabase)
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Автоматическая синхронизация списков между ПК и смартфоном
                  </p>
                </div>
              </div>

              {!supabaseConfigured ? (
                <div className="mt-4 rounded-xl border border-white/10 bg-[#0B0D12] p-3.5 text-xs leading-relaxed text-zinc-400">
                  Supabase не подключён в переменных окружения (
                  <code className="text-zinc-200">VITE_SUPABASE_URL</code> и{' '}
                  <code className="text-zinc-200">VITE_SUPABASE_ANON_KEY</code>). Приложение
                  полностью работает в гостевом офлайн-режиме с сохранением в{' '}
                  <code className="text-zinc-200">localStorage</code> и экспортом в JSON.
                </div>
              ) : user ? (
                <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
                  Вы вошли как <span className="font-bold">{user.email}</span>. Все изменения
                  списков синхронизируются автоматически.
                </div>
              ) : (
                <form onSubmit={handleAuthSubmit} className="mt-4 space-y-3">
                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: 'signin', label: 'Вход' },
                        { id: 'signup', label: 'Регистрация' },
                        { id: 'magic', label: 'Magic Link' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setAuthMode(m.id)}
                        className={`h-9 flex-1 rounded-lg border text-xs font-semibold ${
                          authMode === m.id
                            ? 'border-[#E53935] bg-[#E53935]/20 text-white'
                            : 'border-white/10 bg-[#0B0D12] text-zinc-400'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email"
                    className="h-11 w-full rounded-xl border border-white/10 bg-[#0B0D12] px-3 text-sm text-white placeholder-zinc-500 focus:border-[#E53935] focus:outline-none"
                  />

                  {authMode !== 'magic' && (
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Пароль (минимум 6 символов)"
                      className="h-11 w-full rounded-xl border border-white/10 bg-[#0B0D12] px-3 text-sm text-white placeholder-zinc-500 focus:border-[#E53935] focus:outline-none"
                    />
                  )}

                  {authError && (
                    <p className="text-xs text-rose-400">{authError}</p>
                  )}
                  {authMessage && (
                    <p className="text-xs text-emerald-300">{authMessage}</p>
                  )}

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#E53935] text-sm font-bold text-white hover:bg-[#F44336] disabled:opacity-60"
                  >
                    <Mail className="h-4 w-4" />
                    <span>
                      {authMode === 'magic'
                        ? 'Отправить Magic Link'
                        : authMode === 'signup'
                        ? 'Создать аккаунт'
                        : 'Войти'}
                    </span>
                  </button>
                </form>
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
            <div className="cinema-surface rounded-2xl py-14 text-center">
              <p className="font-display text-lg font-bold text-white">
                В этом списке пока пусто
              </p>
              <p className="mt-1 text-sm text-zinc-400">
                Добавляйте фильмы и сериалы со страницы просмотра или кнопкой «+» на карточках.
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
                return (
                  <div
                    key={item.key}
                    className="cinema-card flex gap-3.5 rounded-2xl p-3 transition-colors hover:border-white/15"
                  >
                    <Link
                      to={`/watch/${item.mediaType}/${item.id}`}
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
                            to={`/watch/${item.mediaType}/${item.id}`}
                            className="font-display text-sm font-bold text-white hover:text-[#E53935] line-clamp-1 sm:text-base"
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
                          {item.mediaType === 'tv'
                            ? `Сериал · S${item.season} E${item.episode}`
                            : 'Фильм'}
                          {item.voiceover ? ` · ${item.voiceover}` : ''}
                        </p>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <select
                          aria-label={`Статус для ${item.title}`}
                          value={item.status ?? ''}
                          onChange={(e) =>
                            setMediaStatus(
                              {
                                id: item.id,
                                mediaType: item.mediaType,
                                title: item.title,
                                originalTitle: item.originalTitle,
                                posterPath: item.posterPath,
                                releaseYear: item.releaseYear,
                              },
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
                          aria-label={`Удалить ${item.title} из списков`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#0B0D12] text-zinc-400 transition-colors hover:border-rose-500/40 hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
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
