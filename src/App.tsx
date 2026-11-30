import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Layout } from './components/Layout';
import { CatalogPage } from './pages/CatalogPage';
import { HomePage } from './pages/HomePage';
import { ProfilePage } from './pages/ProfilePage';
import { SearchPage } from './pages/SearchPage';
import { WatchPage } from './pages/WatchPage';
import { extractFallbackProfile, getSupabaseClient } from './services/supabase';
import { useUserStore } from './store/useUserStore';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 1000 * 60 * 10,
    },
  },
});

function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname]);

  return null;
}

function cleanOAuthQueryParams() {
  const url = new URL(window.location.href);
  if (url.searchParams.has('code') || url.searchParams.has('error')) {
    url.searchParams.delete('code');
    url.searchParams.delete('error');
    url.searchParams.delete('error_description');
    const cleanSearch = url.searchParams.toString();
    const nextUrl = `${url.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${url.hash}`;
    window.history.replaceState({}, document.title, nextUrl);
  }
}

function SupabaseAuthBridge() {
  const setUser = useUserStore((s) => s.setUser);
  const syncWithCloud = useUserStore((s) => s.syncWithCloud);
  const openAuthModal = useUserStore((s) => s.openAuthModal);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    void client.auth.getSession().then(({ data }) => {
      const authUser = data.session?.user;
      if (authUser) {
        const fallback = extractFallbackProfile(authUser);
        setUser({
          id: authUser.id,
          email: authUser.email || '',
          ...fallback,
        });
        void syncWithCloud(authUser.id, fallback);
        cleanOAuthQueryParams();
      }
    });

    const { data: subscription } = client.auth.onAuthStateChange((event, session) => {
      const authUser = session?.user;

      if (event === 'PASSWORD_RECOVERY') {
        if (authUser) {
          const fallback = extractFallbackProfile(authUser);
          setUser({
            id: authUser.id,
            email: authUser.email || '',
            ...fallback,
          });
        }
        cleanOAuthQueryParams();
        openAuthModal('reset_password');
        return;
      }

      if (authUser) {
        const fallback = extractFallbackProfile(authUser);
        setUser({
          id: authUser.id,
          email: authUser.email || '',
          ...fallback,
        });
        void syncWithCloud(authUser.id, fallback);
        if (event === 'SIGNED_IN') {
          cleanOAuthQueryParams();
        }
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
      }
    });

    return () => {
      subscription.subscription.unsubscribe();
    };
  }, [setUser, syncWithCloud, openAuthModal]);

  return null;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SupabaseAuthBridge />
      <HashRouter>
        <ScrollToTop />
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/catalog" element={<CatalogPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/watch/:type/:id" element={<WatchPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </HashRouter>
    </QueryClientProvider>
  );
}

export default App;
