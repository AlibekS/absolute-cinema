import { useEffect, useState, type FormEvent } from 'react';
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Search, ShieldCheck } from 'lucide-react';

interface TvHeaderProps {
  onOpenAdGuide: () => void;
}

const NAV_ITEMS = [
  { to: '/', label: 'Главная', end: true },
  { to: '/movies', label: 'Фильмы', end: false },
  { to: '/series', label: 'Сериалы', end: false },
  { to: '/anime', label: 'Аниме', end: false },
  { to: '/my', label: 'Моё', end: false },
];

export function TvHeader({ onOpenAdGuide }: TvHeaderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const urlQuery = location.pathname === '/search' ? searchParams.get('q') ?? '' : '';
  const [query, setQuery] = useState(urlQuery);

  useEffect(() => {
    if (location.pathname === '/search') {
      setQuery(urlQuery);
    }
  }, [location.pathname, urlQuery]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed) {
      navigate(`/search?q=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/search');
    }
  };

  return (
    <header className="tv-header">
      <div className="tv-header__inner">
        <button
          type="button"
          className="tv-brand"
          onClick={() => navigate('/')}
          aria-label="Absolute Cinema TV — На главную"
        >
          <span className="tv-brand__dot" aria-hidden="true">▶</span>
          <span className="tv-brand__name">
            Absolute <b>Cinema</b>
          </span>
          <span className="tv-brand__tag">TV</span>
        </button>

        <nav className="tv-nav" aria-label="Разделы">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `tv-nav__link ${isActive ? 'is-active' : ''}`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <form className="tv-header__search" onSubmit={handleSearchSubmit} role="search">
          <input
            type="search"
            className="tv-input tv-header__search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск (пульт / голос)…"
            aria-label="Поиск фильма или сериала"
          />
          <button
            type="submit"
            className="tv-btn tv-btn--primary tv-btn--sm"
            aria-label="Найти"
          >
            <Search size={18} />
            <span className="tv-btn__text">Найти</span>
          </button>
        </form>

        <button
          type="button"
          className="tv-btn tv-btn--shield tv-btn--sm"
          onClick={onOpenAdGuide}
        >
          <ShieldCheck size={18} />
          <span className="tv-btn__text">Без рекламы</span>
        </button>
      </div>
    </header>
  );
}
