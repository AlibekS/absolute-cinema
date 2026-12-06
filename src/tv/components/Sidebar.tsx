import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  FocusContext,
  setFocus,
  useFocusable,
} from '@noriginmedia/norigin-spatial-navigation';
import { Bookmark, Clapperboard, Home, Search, Sparkles, Tv } from 'lucide-react';

export interface SidebarItem {
  id: string;
  path: string;
  label: string;
  icon: ReactNode;
}

const ICON_SIZE = 30;

export const SIDEBAR_ITEMS: SidebarItem[] = [
  { id: 'search', path: '/search', label: 'Поиск', icon: <Search size={ICON_SIZE} /> },
  { id: 'home', path: '/', label: 'Главная', icon: <Home size={ICON_SIZE} /> },
  { id: 'movies', path: '/movies', label: 'Фильмы', icon: <Clapperboard size={ICON_SIZE} /> },
  { id: 'series', path: '/series', label: 'Сериалы', icon: <Tv size={ICON_SIZE} /> },
  { id: 'anime', path: '/anime', label: 'Аниме', icon: <Sparkles size={ICON_SIZE} /> },
  { id: 'my', path: '/my', label: 'Моё', icon: <Bookmark size={ICON_SIZE} /> },
];

export function getActiveSidebarId(pathname: string): string {
  const match = SIDEBAR_ITEMS.find((item) =>
    item.path === '/' ? pathname === '/' : pathname.indexOf(item.path) === 0
  );
  return match ? match.id : 'home';
}

export const sidebarItemKey = (id: string) => `SIDEBAR-${id}`;

/** Передать фокус в основное содержимое экрана. */
export function focusContent(): void {
  setFocus('CONTENT');
}

function SidebarButton({ item, active }: { item: SidebarItem; active: boolean }) {
  const navigate = useNavigate();
  const select = () => {
    if (!active) {
      // Разделы меню не копятся в истории: «Назад» из раздела ведёт на главную
      navigate(item.path, { replace: item.path !== '/' });
    }
    window.setTimeout(focusContent, 0);
  };

  const { ref, focused } = useFocusable<object, HTMLDivElement>({
    focusKey: sidebarItemKey(item.id),
    onEnterPress: select,
    onArrowPress: (direction) => {
      if (direction === 'right') {
        focusContent();
        return false;
      }
      return true;
    },
  });

  return (
    <div
      ref={ref}
      className={`tv-nav__item ${focused ? 'is-focused' : ''} ${active ? 'is-active' : ''}`}
      onClick={select}
    >
      <span className="tv-nav__icon">{item.icon}</span>
      <span className="tv-nav__label">{item.label}</span>
    </div>
  );
}

export function Sidebar() {
  const { pathname } = useLocation();
  const activeId = getActiveSidebarId(pathname);

  const { ref, focusKey, hasFocusedChild } = useFocusable<object, HTMLElement>({
    focusKey: 'SIDEBAR',
    trackChildren: true,
    saveLastFocusedChild: false,
    preferredChildFocusKey: sidebarItemKey(activeId),
    isFocusBoundary: true,
    focusBoundaryDirections: ['up', 'down', 'left'],
  });

  return (
    <FocusContext.Provider value={focusKey}>
      <nav ref={ref} className={`tv-nav ${hasFocusedChild ? 'is-expanded' : ''}`}>
        <div className="tv-nav__logo">
          <span className="tv-nav__logo-mark">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
            </svg>
          </span>
          <span className="tv-nav__logo-text">
            Absolute<b>Cinema</b>
          </span>
        </div>
        <div className="tv-nav__items">
          {SIDEBAR_ITEMS.map((item) => (
            <SidebarButton key={item.id} item={item} active={item.id === activeId} />
          ))}
        </div>
      </nav>
    </FocusContext.Provider>
  );
}
