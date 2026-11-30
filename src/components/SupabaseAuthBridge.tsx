import { useEffect } from 'react';
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { extractFallbackProfile, getSupabaseClient } from '../services/supabase';
import { useUserStore } from '../store/useUserStore';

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

/**
 * Keeps the store's user in step with the Supabase session.
 *
 * supabase-js emits INITIAL_SESSION on subscribe, SIGNED_IN on every sign-in and on
 * session re-validation (e.g. tab focus), and TOKEN_REFRESHED roughly every hour.
 * The cloud library is synced once per signed-in user per page load; later events for
 * the same user must neither re-sync the whole library nor overwrite the profile that
 * was loaded from public.profiles with the auth metadata fallback.
 */
export function SupabaseAuthBridge() {
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    let syncedUserId: string | null = null;

    const applyAuthUser = (authUser: User) => {
      const { user, setUser } = useUserStore.getState();
      if (user && user.id === authUser.id) {
        if (authUser.email && authUser.email !== user.email) {
          setUser({ ...user, email: authUser.email });
        }
        return;
      }
      setUser({
        id: authUser.id,
        email: authUser.email || '',
        ...extractFallbackProfile(authUser),
      });
    };

    const handleAuthChange = (event: AuthChangeEvent, session: Session | null) => {
      const authUser = session?.user;
      const store = useUserStore.getState();

      if (event === 'PASSWORD_RECOVERY') {
        if (authUser) {
          applyAuthUser(authUser);
        }
        cleanOAuthQueryParams();
        store.openAuthModal('reset_password');
        return;
      }

      if (event === 'SIGNED_OUT') {
        syncedUserId = null;
        store.clearSessionLocal();
        return;
      }

      if (!authUser) return;

      applyAuthUser(authUser);

      if (syncedUserId !== authUser.id) {
        syncedUserId = authUser.id;
        void useUserStore
          .getState()
          .syncWithCloud(authUser.id, extractFallbackProfile(authUser))
          .then(() => {
            // If initial sync failed (e.g. offline launch), allow automatic retry on next auth event
            if (useUserStore.getState().syncError && syncedUserId === authUser.id) {
              syncedUserId = null;
            }
          });
      }

      if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN') {
        cleanOAuthQueryParams();
      }
    };

    const { data: subscription } = client.auth.onAuthStateChange(handleAuthChange);

    return () => {
      subscription.subscription.unsubscribe();
    };
  }, []);

  return null;
}
