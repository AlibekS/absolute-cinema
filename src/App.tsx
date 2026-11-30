import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Layout } from './components/Layout';
import { CatalogPage } from './pages/CatalogPage';
import { HomePage } from './pages/HomePage';
import { ProfilePage } from './pages/ProfilePage';
import { SearchPage } from './pages/SearchPage';
import { WatchPage } from './pages/WatchPage';
import { getSupabaseClient } from './services/supabase';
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

function SupabaseAuthBridge() {
  const setUser = useUserStore((s) => s.setUser);
  const syncWithCloud = useUserStore((s) => s.syncWithCloud);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    void client.auth.getSession().then(({ data }) => {
      const authUser = data.session?.user;
      if (authUser?.email) {
        setUser({ id: authUser.id, email: authUser.email });
        void syncWithCloud(authUser.id);
      }
    });

    const { data: subscription } = client.auth.onAuthStateChange((_event, session) => {
      const authUser = session?.user;
      if (authUser?.email) {
        setUser({ id: authUser.id, email: authUser.email });
        void syncWithCloud(authUser.id);
      } else {
        setUser(null);
      }
    });

    return () => {
      subscription.subscription.unsubscribe();
    };
  }, [setUser, syncWithCloud]);

  return null;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SupabaseAuthBridge />
      <HashRouter>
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
