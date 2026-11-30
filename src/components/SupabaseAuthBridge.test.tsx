import { act, render } from '@testing-library/react';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type AuthCallback = (event: AuthChangeEvent, session: Session | null) => void;

let authCallback: AuthCallback | null = null;
const unsubscribe = vi.fn();

vi.mock('../services/supabase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/supabase')>();
  return {
    ...actual,
    getSupabaseClient: () => ({
      auth: {
        getSession: async () => ({ data: { session: null } }),
        onAuthStateChange: (cb: AuthCallback) => {
          authCallback = cb;
          return { data: { subscription: { unsubscribe } } };
        },
      },
    }),
  };
});

import { useUserStore } from '../store/useUserStore';
import { SupabaseAuthBridge } from './SupabaseAuthBridge';

function makeSession(id: string, name = 'Google Name'): Session {
  return {
    user: {
      id,
      email: `${id}@example.com`,
      user_metadata: { full_name: name },
      app_metadata: {},
      aud: 'authenticated',
      created_at: '',
    },
  } as unknown as Session;
}

const syncWithCloud = vi.fn(async () => {});

function emit(event: AuthChangeEvent, session: Session | null) {
  act(() => {
    authCallback?.(event, session);
  });
}

beforeEach(() => {
  authCallback = null;
  syncWithCloud.mockClear();
  useUserStore.setState(useUserStore.getInitialState(), true);
  useUserStore.setState({ syncWithCloud });
});

describe('SupabaseAuthBridge', () => {
  it('syncs the library once per user across INITIAL_SESSION, SIGNED_IN and TOKEN_REFRESHED', () => {
    render(<SupabaseAuthBridge />);
    const session = makeSession('u1');

    emit('INITIAL_SESSION', session);
    emit('SIGNED_IN', session); // supabase re-emits on tab focus / session re-validation
    emit('TOKEN_REFRESHED', session);
    emit('USER_UPDATED', session);

    expect(syncWithCloud).toHaveBeenCalledTimes(1);
    expect(syncWithCloud).toHaveBeenCalledWith('u1', expect.objectContaining({ displayName: 'Google Name' }));
  });

  it('does not overwrite the profile loaded from the cloud on token refresh', () => {
    render(<SupabaseAuthBridge />);
    const session = makeSession('u1');
    emit('INITIAL_SESSION', session);

    // Profile from public.profiles (custom nickname) replaced the auth metadata
    act(() => {
      useUserStore.setState((s) => ({ user: s.user && { ...s.user, displayName: 'Мой ник' } }));
    });
    emit('TOKEN_REFRESHED', session);

    expect(useUserStore.getState().user?.displayName).toBe('Мой ник');
  });

  it('syncs again for a different user after sign-out', () => {
    render(<SupabaseAuthBridge />);
    emit('INITIAL_SESSION', makeSession('u1'));
    emit('SIGNED_OUT', null);
    expect(useUserStore.getState().user).toBeNull();

    emit('SIGNED_IN', makeSession('u2', 'Second'));
    expect(syncWithCloud).toHaveBeenCalledTimes(2);
    expect(useUserStore.getState().user).toMatchObject({ id: 'u2', displayName: 'Second' });
  });

  it('opens the reset-password dialog on PASSWORD_RECOVERY without syncing', () => {
    render(<SupabaseAuthBridge />);
    emit('PASSWORD_RECOVERY', makeSession('u1'));
    expect(useUserStore.getState()).toMatchObject({
      isAuthModalOpen: true,
      authModalMode: 'reset_password',
    });
    expect(syncWithCloud).not.toHaveBeenCalled();
  });

  it('wipes local entries and sync metadata on SIGNED_OUT (cross-tab privacy)', () => {
    render(<SupabaseAuthBridge />);
    emit('INITIAL_SESSION', makeSession('u1'));
    act(() => {
      useUserStore.setState({
        entries: {
          'movie:1': {
            key: 'movie:1',
            id: 1,
            mediaType: 'movie',
            title: 'Private',
            originalTitle: 'Private',
            posterPath: null,
            releaseYear: '2024',
            status: 'watching',
            isFavorite: false,
            personalRating: null,
            season: 1,
            episode: 1,
            voiceover: '',
            addedAt: 1,
            updatedAt: 1,
          },
        },
        syncedVersions: { 'movie:1': 1 },
        syncedUserId: 'u1',
      });
    });

    emit('SIGNED_OUT', null);

    expect(useUserStore.getState()).toMatchObject({
      user: null,
      entries: {},
      pendingDeletes: {},
      syncedVersions: {},
      syncedUserId: null,
    });
  });

  it('retries sync on a subsequent auth event if the initial sync ended with an error', async () => {
    syncWithCloud.mockImplementationOnce(async () => {
      useUserStore.setState({ syncError: 'Не удалось синхронизировать с облаком: offline' });
    });

    render(<SupabaseAuthBridge />);
    const session = makeSession('u1');
    emit('INITIAL_SESSION', session);
    await act(async () => {
      await Promise.resolve();
    });

    emit('SIGNED_IN', session);
    expect(syncWithCloud).toHaveBeenCalledTimes(2);
  });

  it('unsubscribes on unmount', () => {
    const { unmount } = render(<SupabaseAuthBridge />);
    unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });
});
