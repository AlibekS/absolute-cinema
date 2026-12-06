import { useEffect, useRef, useState } from 'react';
import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setFocus } from '@noriginmedia/norigin-spatial-navigation';
import { SupabaseAuthBridge } from '../components/SupabaseAuthBridge';
import { ConfirmDialog } from './components/ConfirmDialog';
import { FocusGroup } from './components/Focusables';
import { Sidebar, sidebarItemKey } from './components/Sidebar';
import { isFocusInSidebar, keepSidebarFocusOnNextScreen, useGoBack } from './hooks';
import { dispatchBack, exitApp, isBackKey, notifyShellReady } from './platform/keys';
import { TvCatalogPage } from './pages/TvCatalogPage';
import { TvDetailsPage } from './pages/TvDetailsPage';
import { TvHomePage } from './pages/TvHomePage';
import { TvLibraryPage } from './pages/TvLibraryPage';
import { TvPlayerPage } from './pages/TvPlayerPage';
import { TvSearchPage } from './pages/TvSearchPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 1000 * 60 * 10,
    },
  },
});

/** Новый тайтл = новый экземпляр страницы (сбрасываем выбранный сезон, трейлер и т.д.). */
function DetailsRoute() {
  const { type, id } = useParams();
  return <TvDetailsPage key={`${type}-${id}`} />;
}

function PlayerRoute() {
  const { type, id } = useParams();
  return <TvPlayerPage key={`${type}-${id}`} />;
}

function isFullscreenRoute(pathname: string): boolean {
  return pathname.indexOf('/title/') === 0 || pathname.indexOf('/play/') === 0;
}

function TvShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const goBack = useGoBack();
  const [exitOpen, setExitOpen] = useState(false);
  const showSidebar = !isFullscreenRoute(location.pathname);

  // Поведение «Назад», когда ни один экран/модалка его не перехватили
  const fallbackRef = useRef<() => void>(() => undefined);
  fallbackRef.current = () => {
    if (!showSidebar) {
      goBack();
    } else if (!isFocusInSidebar()) {
      setFocus('SIDEBAR');
    } else if (location.pathname !== '/') {
      keepSidebarFocusOnNextScreen();
      navigate('/', { replace: true });
      window.setTimeout(() => setFocus(sidebarItemKey('home')), 0);
    } else {
      setExitOpen(true);
    }
  };

  // Диалог выхода не должен «переезжать» на другой экран
  useEffect(() => {
    setExitOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isBackKey(event)) return;
      event.preventDefault();
      if (!dispatchBack()) fallbackRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    notifyShellReady();
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className={`tv-app ${showSidebar ? 'has-sidebar' : ''}`}>
      {showSidebar && <Sidebar />}
      <FocusGroup focusKey="CONTENT" className="tv-content">
        <Routes>
          <Route path="/" element={<TvHomePage />} />
          <Route path="/movies" element={<TvCatalogPage key="movies" section="movies" />} />
          <Route path="/series" element={<TvCatalogPage key="series" section="series" />} />
          <Route path="/anime" element={<TvCatalogPage key="anime" section="anime" />} />
          <Route path="/search" element={<TvSearchPage />} />
          <Route path="/my" element={<TvLibraryPage />} />
          <Route path="/title/:type/:id" element={<DetailsRoute />} />
          <Route path="/play/:type/:id" element={<PlayerRoute />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </FocusGroup>

      {exitOpen && (
        <ConfirmDialog
          title="Выйти из Absolute Cinema?"
          confirmLabel="Выйти"
          cancelLabel="Остаться"
          onConfirm={() => {
            setExitOpen(false);
            exitApp();
          }}
          onCancel={() => setExitOpen(false)}
        />
      )}
    </div>
  );
}

export function TvApp() {
  return (
    <QueryClientProvider client={queryClient}>
      <SupabaseAuthBridge />
      <HashRouter>
        <TvShell />
      </HashRouter>
    </QueryClientProvider>
  );
}
