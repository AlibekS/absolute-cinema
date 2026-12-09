import { useEffect, useState } from 'react';
import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdBlockGuideModal } from './components/AdBlockGuideModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { TvHeader } from './components/TvHeader';
import { useGoBack } from './hooks';
import {
  dispatchBack,
  exitApp,
  isBackKey,
  isInsideTizenShell,
  notifyShellReady,
} from './platform/keys';
import { installSpatialNavigation } from './spatialNav';
import { ensureCloudAuthInitialized, hasStoredSupabaseSession } from './tvStore';
import { TvCatalogPage } from './pages/TvCatalogPage';
import { TvHomePage } from './pages/TvHomePage';
import { TvLibraryPage } from './pages/TvLibraryPage';
import { TvSearchPage } from './pages/TvSearchPage';
import { TvWatchPage } from './pages/TvWatchPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 1000 * 60 * 10,
    },
  },
});

function WatchRoute({ onOpenAdGuide }: { onOpenAdGuide: () => void }) {
  const { type, id } = useParams();
  return <TvWatchPage key={`${type}-${id}`} onOpenAdGuide={onOpenAdGuide} />;
}

function LegacyWatchRedirect() {
  const { type, id } = useParams();
  const location = useLocation();
  const safeType = type === 'tv' ? 'tv' : 'movie';
  return <Navigate to={`/watch/${safeType}/${id}${location.search}`} replace />;
}

function TvShell() {
  const location = useLocation();
  const goBack = useGoBack();
  const [adGuideOpen, setAdGuideOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);

  useEffect(() => {
    const cleanupSpatial = installSpatialNavigation();
    notifyShellReady();

    let cloudTimer: number | null = null;
    if (hasStoredSupabaseSession()) {
      cloudTimer = window.setTimeout(() => {
        void ensureCloudAuthInitialized();
      }, 800);
    }

    return () => {
      cleanupSpatial();
      if (cloudTimer !== null) {
        window.clearTimeout(cloudTimer);
      }
    };
  }, []);

  useEffect(() => {
    setExitOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isBackKey(event)) return;
      if (dispatchBack()) {
        event.preventDefault();
        return;
      }
      if (location.pathname !== '/') {
        event.preventDefault();
        goBack();
      } else if (isInsideTizenShell()) {
        event.preventDefault();
        setExitOpen(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [location.pathname, goBack]);

  return (
    <div className="tv-app">
      <TvHeader onOpenAdGuide={() => setAdGuideOpen(true)} />

      <div className="tv-main">
        <Routes>
          <Route path="/" element={<TvHomePage />} />
          <Route path="/movies" element={<TvCatalogPage key="movies" section="movies" />} />
          <Route path="/series" element={<TvCatalogPage key="series" section="series" />} />
          <Route path="/anime" element={<TvCatalogPage key="anime" section="anime" />} />
          <Route path="/search" element={<TvSearchPage />} />
          <Route path="/my" element={<TvLibraryPage />} />
          <Route
            path="/watch/:type/:id"
            element={<WatchRoute onOpenAdGuide={() => setAdGuideOpen(true)} />}
          />
          <Route path="/title/:type/:id" element={<LegacyWatchRedirect />} />
          <Route path="/play/:type/:id" element={<LegacyWatchRedirect />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>

      <AdBlockGuideModal
        isOpen={adGuideOpen}
        onClose={() => setAdGuideOpen(false)}
      />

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
      <HashRouter>
        <TvShell />
      </HashRouter>
    </QueryClientProvider>
  );
}
