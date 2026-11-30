import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Clapperboard,
  Compass,
  Film,
  Home,
  LogIn,
  Search,
  Shuffle,
  User,
  X,
} from 'lucide-react';
import { useDebounce } from '../hooks/useDebounce';
import { getPosterUrl, getProfileUrl, searchMedia } from '../services/tmdb';
import { useUserStore } from '../store/useUserStore';
import { formatRating, getRatingTextColor } from '../utils/rating';
import { AuthModal } from './AuthModal';
import { RandomizerModal } from './RandomizerModal';
import { ScrollToTopButton } from './ScrollToTopButton';
import { UserAvatar } from './UserAvatar';

interface LayoutProps {
  children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const openRandomizer = useUserStore((s) => s.openRandomizer);
  const openAuthModal = useUserStore((s) => s.openAuthModal);
  const user = useUserStore((s) => s.user);
  const entriesCount = useUserStore((s) => Object.keys(s.entries).length);

  const [searchInput, setSearchInput] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const debouncedQuery = useDebounce(searchInput, 350);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const { data: suggestions, isFetching: isSearching } = useQuery({
    queryKey: ['header-search', debouncedQuery],
    queryFn: () => searchMedia(debouncedQuery, 1),
    enabled: debouncedQuery.trim().length >= 2,
    staleTime: 1000 * 60 * 5,
  });

  useEffect(() => {
    setDropdownOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleNavClick = (targetPath: string) => {
    if (location.pathname === targetPath) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    setDropdownOpen(false);
    navigate(`/search?q=${encodeURIComponent(q)}`);
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
      isActive
        ? 'bg-white/10 text-white'
        : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-100'
    }`;

  const mobileTabClass = ({ isActive }: { isActive: boolean }) =>
    `flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium transition-colors touch-target ${
      isActive ? 'text-[#E53935]' : 'text-zinc-400 active:text-white'
    }`;

  const hasDropdownResults =
    Boolean(suggestions) &&
    ((suggestions?.items.length ?? 0) > 0 || (suggestions?.people.length ?? 0) > 0);

  return (
    <div className="min-h-dvh-safe flex flex-col bg-[#0B0D12] text-zinc-100">
      {/* Desktop Sticky Header (>= 768px) */}
      <header className="sticky top-0 z-30 hidden border-b border-white/[0.06] bg-[#0B0D12]/88 backdrop-blur-xl md:block">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-6 lg:px-8">
          <div className="flex items-center gap-5">
            <Link
              to="/"
              onClick={() => handleNavClick('/')}
              className="flex items-center gap-2.5 text-white transition-opacity hover:opacity-90"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E53935] text-white shadow-md shadow-[#E53935]/25">
                <Clapperboard className="h-5 w-5" />
              </span>
              <span className="font-display text-lg font-extrabold tracking-tight">
                Absolute<span className="text-[#E53935]">Cinema</span>
              </span>
            </Link>

            <nav className="flex items-center gap-1" aria-label="Основная навигация">
              <NavLink
                to="/"
                end
                onClick={() => handleNavClick('/')}
                className={navLinkClass}
              >
                <Home className="h-4 w-4" />
                <span>Главная</span>
              </NavLink>
              <NavLink
                to="/catalog"
                onClick={() => handleNavClick('/catalog')}
                className={navLinkClass}
              >
                <Compass className="h-4 w-4" />
                <span>Каталог</span>
              </NavLink>
              <NavLink
                to="/search"
                onClick={() => handleNavClick('/search')}
                className={navLinkClass}
              >
                <Search className="h-4 w-4" />
                <span>Поиск</span>
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Live Search Box with 350ms debounce dropdown */}
            <div ref={searchBoxRef} className="relative w-56 lg:w-72 xl:w-80">
              <form onSubmit={handleSearchSubmit}>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  id="desktop-live-search"
                  type="search"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setDropdownOpen(true);
                  }}
                  onFocus={() => setDropdownOpen(true)}
                  placeholder="Фильм, сериал, актёр..."
                  className="h-10 w-full rounded-xl border border-white/10 bg-[#141821] pl-9 pr-9 text-sm text-zinc-100 placeholder-zinc-500 transition-colors focus:border-[#E53935]/60 focus:outline-none"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => setSearchInput('')}
                    aria-label="Очистить поиск"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </form>

              {dropdownOpen && debouncedQuery.trim().length >= 2 && (
                <div className="absolute right-0 top-12 z-50 w-96 overflow-hidden rounded-2xl border border-white/10 bg-[#141821] shadow-2xl shadow-black/80">
                  {isSearching ? (
                    <div className="p-4 text-center text-xs text-zinc-400">Поиск...</div>
                  ) : hasDropdownResults && suggestions ? (
                    <>
                      <div className="max-h-96 divide-y divide-white/[0.06] overflow-y-auto">
                        {/* Matching People (Actors / Directors) */}
                        {suggestions.people.slice(0, 3).map((person) => {
                          const avatar = getProfileUrl(person.profilePath);
                          return (
                            <Link
                              key={`person-${person.id}`}
                              to={`/search?person=${person.id}&name=${encodeURIComponent(person.name)}`}
                              onClick={() => setDropdownOpen(false)}
                              className="flex items-center gap-3 p-2.5 transition-colors hover:bg-white/5"
                            >
                              <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full bg-[#0B0D12]">
                                {avatar ? (
                                  <img
                                    src={avatar}
                                    alt={person.name}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-zinc-500">
                                    <User className="h-4 w-4" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-zinc-100">
                                  {person.name}
                                </p>
                                <p className="truncate text-xs text-zinc-400">
                                  {person.knownForDepartment}
                                  {person.knownForTitles.length > 0
                                    ? ` · ${person.knownForTitles.slice(0, 2).join(', ')}`
                                    : ''}
                                </p>
                              </div>
                              <span className="shrink-0 rounded-md bg-white/5 px-2 py-0.5 text-[10px] font-bold uppercase text-zinc-400">
                                Персона
                              </span>
                            </Link>
                          );
                        })}

                        {/* Matching Movies & TV */}
                        {suggestions.items.slice(0, 6).map((item) => {
                          const thumb = getPosterUrl(item.posterPath, 'w342');
                          const rating = item.imdbRating ?? item.voteAverage;
                          return (
                            <Link
                              key={`${item.mediaType}-${item.id}`}
                              to={`/watch/${item.mediaType}/${item.id}`}
                              onClick={() => setDropdownOpen(false)}
                              className="flex items-center gap-3 p-2.5 transition-colors hover:bg-white/5"
                            >
                              <div className="h-14 w-10 shrink-0 overflow-hidden rounded-md bg-[#0B0D12]">
                                {thumb ? (
                                  <img
                                    src={thumb}
                                    alt={item.title}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-zinc-600">
                                    <Film className="h-4 w-4" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-zinc-100">
                                  {item.title}
                                </p>
                                <p className="truncate text-xs text-zinc-400">
                                  {item.originalTitle !== item.title ? `${item.originalTitle} · ` : ''}
                                  {item.releaseYear || '—'} ·{' '}
                                  {item.mediaType === 'tv' ? 'Сериал' : 'Фильм'}
                                </p>
                              </div>
                              {rating > 0 && (
                                <span
                                  className={`shrink-0 text-xs font-bold ${getRatingTextColor(
                                    rating
                                  )}`}
                                >
                                  {formatRating(rating)}
                                </span>
                              )}
                            </Link>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDropdownOpen(false);
                          navigate(`/search?q=${encodeURIComponent(searchInput.trim())}`);
                        }}
                        className="w-full border-t border-white/[0.06] bg-white/[0.03] px-4 py-2.5 text-center text-xs font-semibold text-[#E53935] transition-colors hover:bg-white/[0.06]"
                      >
                        Показать все результаты ({suggestions.totalResults})
                      </button>
                    </>
                  ) : (
                    <div className="p-4 text-center text-xs text-zinc-400">
                      Ничего не найдено по запросу «{debouncedQuery}»
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Randomizer trigger */}
            <button
              type="button"
              onClick={openRandomizer}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-[#141821] px-3 text-sm font-semibold text-zinc-200 transition-colors hover:border-white/20 hover:bg-[#1B2130] hover:text-white"
              title="Случайный фильм по фильтрам"
            >
              <Shuffle className="h-4 w-4 text-[#E53935]" />
              <span className="hidden xl:inline">Что посмотреть?</span>
            </button>

            {/* Auth / Profile Controls */}
            {user ? (
              <NavLink
                to="/profile"
                onClick={() => handleNavClick('/profile')}
                className={({ isActive }) =>
                  `inline-flex h-10 items-center gap-2 rounded-xl border pl-1.5 pr-3 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'border-[#E53935]/50 bg-[#E53935]/15 text-white'
                      : 'border-white/10 bg-[#141821] text-zinc-200 hover:border-white/20 hover:bg-[#1B2130]'
                  }`
                }
              >
                <UserAvatar
                  avatarId={user.avatarId}
                  avatarUrl={user.avatarUrl}
                  displayName={user.displayName}
                  size="xs"
                />
                <span className="max-w-[110px] truncate">{user.displayName}</span>
                {entriesCount > 0 && (
                  <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-bold text-zinc-200">
                    {entriesCount}
                  </span>
                )}
              </NavLink>
            ) : (
              <>
                <NavLink
                  to="/profile"
                  onClick={() => handleNavClick('/profile')}
                  className={({ isActive }) =>
                    `inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-colors ${
                      isActive
                        ? 'border-white/25 bg-white/10 text-white'
                        : 'border-white/10 bg-[#141821] text-zinc-300 hover:border-white/20 hover:bg-[#1B2130] hover:text-white'
                    }`
                  }
                >
                  <User className="h-4 w-4" />
                  <span className="hidden lg:inline">Профиль</span>
                  {entriesCount > 0 && (
                    <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-bold text-zinc-200">
                      {entriesCount}
                    </span>
                  )}
                </NavLink>

                <button
                  type="button"
                  onClick={() => openAuthModal('signin')}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#E53935] px-3.5 text-sm font-bold text-white shadow-md shadow-[#E53935]/20 transition-colors hover:bg-[#F44336]"
                >
                  <LogIn className="h-4 w-4" />
                  <span>Войти</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Compact Top Header (< 768px) */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-white/[0.06] bg-[#0B0D12]/92 px-3 py-2 backdrop-blur-xl safe-area-top md:hidden">
        <Link
          to="/"
          onClick={() => handleNavClick('/')}
          className="flex min-w-0 items-center gap-2 text-white"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E53935] text-white">
            <Clapperboard className="h-4 w-4" />
          </span>
          <span className="truncate font-display text-sm font-extrabold tracking-tight xs:text-base">
            Absolute<span className="text-[#E53935]">Cinema</span>
          </span>
        </Link>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={openRandomizer}
            aria-label="Что посмотреть?"
            title="Что посмотреть?"
            className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-white/10 bg-[#141821] px-2.5 text-xs font-semibold text-zinc-200 active:bg-[#1B2130]"
          >
            <Shuffle className="h-4 w-4 text-[#E53935]" />
            <span className="hidden xs:inline">Подбор</span>
          </button>

          {user ? (
            <Link
              to="/profile"
              onClick={() => handleNavClick('/profile')}
              aria-label={`Профиль ${user.displayName}`}
              className="flex h-11 items-center gap-1.5 rounded-xl border border-white/10 bg-[#141821] px-2 active:bg-[#1B2130]"
            >
              <UserAvatar
                avatarId={user.avatarId}
                avatarUrl={user.avatarUrl}
                displayName={user.displayName}
                size="xs"
              />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal('signin')}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-[#E53935] px-3 text-xs font-bold text-white active:bg-[#F44336]"
            >
              <LogIn className="h-4 w-4" />
              <span>Войти</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 pb-safe-nav md:pb-12">
        {children}
      </main>

      {/* Desktop Footer */}
      <footer className="hidden border-t border-white/[0.06] bg-[#090B0F] py-6 text-xs text-zinc-500 md:block">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between px-6 lg:px-8">
          <p>
            Absolute Cinema — агрегатор фильмов, сериалов и аниме. Данные: TMDb, OMDb, Kinopoisk Unofficial API.
          </p>
          <div className="flex items-center gap-4">
            <Link to="/catalog" className="hover:text-zinc-300">
              Каталог
            </Link>
            <Link to="/profile?tab=settings" className="hover:text-zinc-300">
              Настройки API
            </Link>
          </div>
        </div>
      </footer>

      {/* Mobile Fixed Bottom Navigation Bar (< 768px) */}
      <nav
        aria-label="Мобильная навигация"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-[#0E1118]/95 backdrop-blur-xl safe-area-bottom md:hidden"
      >
        <div className="flex items-center justify-around px-2">
          <NavLink
            to="/"
            end
            onClick={() => handleNavClick('/')}
            className={mobileTabClass}
          >
            <Home className="h-5 w-5" />
            <span>Главная</span>
          </NavLink>
          <NavLink
            to="/search"
            onClick={() => handleNavClick('/search')}
            className={mobileTabClass}
          >
            <Search className="h-5 w-5" />
            <span>Поиск</span>
          </NavLink>
          <NavLink
            to="/catalog"
            onClick={() => handleNavClick('/catalog')}
            className={mobileTabClass}
          >
            <Compass className="h-5 w-5" />
            <span>Каталог</span>
          </NavLink>
          <NavLink
            to="/profile"
            onClick={() => handleNavClick('/profile')}
            className={mobileTabClass}
          >
            <User className="h-5 w-5" />
            <span>Профиль</span>
          </NavLink>
        </div>
      </nav>

      {/* Floating Scroll-To-Top Button (left side) */}
      <ScrollToTopButton />

      {/* Global Modals */}
      <RandomizerModal />
      <AuthModal />
    </div>
  );
}
