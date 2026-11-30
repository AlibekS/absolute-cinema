import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import { getEffectiveApiKeys, hasSupabaseConfig } from '../config/api';
import {
  extractFallbackProfile,
  getAuthRedirectUrl,
  getSupabaseClient,
  translateAuthError,
} from '../services/supabase';
import { useUserStore } from '../store/useUserStore';
import { TurnstileWidget } from './TurnstileWidget';

function GoogleLogo() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function AuthModal() {
  const isOpen = useUserStore((s) => s.isAuthModalOpen);
  const mode = useUserStore((s) => s.authModalMode);
  const close = useUserStore((s) => s.closeAuthModal);
  const setMode = useUserStore((s) => s.setAuthModalMode);
  const setUser = useUserStore((s) => s.setUser);
  const syncWithCloud = useUserStore((s) => s.syncWithCloud);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const turnstileSiteKey = getEffectiveApiKeys().turnstileSiteKey;
  const requiresCaptcha = Boolean(turnstileSiteKey) && mode !== 'reset_password';

  useEffect(() => {
    setError(null);
    setSuccess(null);
    setCaptchaToken(null);
    setTurnstileResetKey((n) => n + 1);
  }, [mode, isOpen]);

  const handleClose = useCallback(() => {
    const state = useUserStore.getState();
    if (mode === 'reset_password' && state.user && state.syncedUserId !== state.user.id) {
      void syncWithCloud(state.user.id);
    }
    close();
  }, [mode, close, syncWithCloud]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  const supabaseConfigured = hasSupabaseConfig();

  const handleGoogleSignIn = async () => {
    const client = getSupabaseClient();
    if (!client) return;

    setGoogleLoading(true);
    setError(null);
    try {
      const { error: oauthError } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: getAuthRedirectUrl(),
        },
      });
      if (oauthError) throw oauthError;
    } catch (err) {
      setError(
        translateAuthError(err instanceof Error ? err.message : 'Не удалось войти через Google.')
      );
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) return;

    if (requiresCaptcha && !captchaToken) {
      setError('Пожалуйста, дождитесь завершения проверки защиты от ботов.');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    const tokenForRequest = captchaToken ?? undefined;

    try {
      const cleanEmail = email.trim();

      if (mode === 'signin') {
        const { data, error: signInError } = await client.auth.signInWithPassword({
          email: cleanEmail,
          password,
          options: tokenForRequest ? { captchaToken: tokenForRequest } : undefined,
        });
        if (signInError) throw signInError;
        if (data.user) {
          // SupabaseAuthBridge has usually handled SIGNED_IN already; syncWithCloud
          // shares the in-flight sync instead of starting a second one.
          const fallback = extractFallbackProfile(data.user);
          if (useUserStore.getState().user?.id !== data.user.id) {
            setUser({
              id: data.user.id,
              email: data.user.email || cleanEmail,
              ...fallback,
            });
          }
          await syncWithCloud(data.user.id, fallback);
        }
        close();
        return;
      }

      if (mode === 'signup') {
        if (password.length < 6) {
          throw new Error('Пароль должен содержать минимум 6 символов.');
        }
        if (password !== confirmPassword) {
          throw new Error('Пароли не совпадают.');
        }

        const nickname = (displayName.trim() || cleanEmail.split('@')[0]).slice(0, 40);
        const { data, error: signUpError } = await client.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: getAuthRedirectUrl(),
            data: {
              display_name: nickname,
            },
            ...(tokenForRequest ? { captchaToken: tokenForRequest } : {}),
          },
        });
        if (signUpError) throw signUpError;

        if (data.session && data.user) {
          const fallback = {
            displayName: nickname,
            avatarId: 'clapper',
            avatarUrl: null,
          };
          if (useUserStore.getState().user?.id !== data.user.id) {
            setUser({
              id: data.user.id,
              email: data.user.email || cleanEmail,
              ...fallback,
            });
          }
          await syncWithCloud(data.user.id, fallback);
          close();
          return;
        }

        setSuccess(
          'Аккаунт создан! Мы отправили письмо для подтверждения на вашу почту. Перейдите по ссылке из письма, чтобы войти.'
        );
        return;
      }

      if (mode === 'magic') {
        const { error: otpError } = await client.auth.signInWithOtp({
          email: cleanEmail,
          options: {
            emailRedirectTo: getAuthRedirectUrl(),
            ...(tokenForRequest ? { captchaToken: tokenForRequest } : {}),
          },
        });
        if (otpError) throw otpError;
        setSuccess(
          'Ссылка для быстрого входа (Magic Link) отправлена на ваш Email. Откройте письмо и нажмите на ссылку.'
        );
        return;
      }

      if (mode === 'forgot') {
        const { error: resetError } = await client.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: getAuthRedirectUrl(),
          ...(tokenForRequest ? { captchaToken: tokenForRequest } : {}),
        });
        if (resetError) throw resetError;
        setSuccess(
          'Письмо для сброса пароля отправлено! Перейдите по ссылке из письма, и здесь сразу откроется форма для нового пароля.'
        );
        return;
      }

      if (mode === 'reset_password') {
        if (password.length < 6) {
          throw new Error('Новый пароль должен содержать минимум 6 символов.');
        }
        if (password !== confirmPassword) {
          throw new Error('Пароли не совпадают.');
        }

        const { error: updateError } = await client.auth.updateUser({ password });
        if (updateError) throw updateError;

        setPassword('');
        setConfirmPassword('');
        setSuccess('Пароль успешно обновлён! Теперь вы можете пользоваться аккаунтом.');
        window.setTimeout(() => {
          close();
        }, 1400);
      }
    } catch (err) {
      setError(translateAuthError(err instanceof Error ? err.message : 'Произошла ошибка.'));
    } finally {
      setLoading(false);
      if (requiresCaptcha) {
        setCaptchaToken(null);
        setTurnstileResetKey((n) => n + 1);
      }
    }
  };

  const titleByMode = {
    signin: 'Вход в аккаунт',
    signup: 'Создать профиль',
    magic: 'Вход без пароля',
    forgot: 'Восстановление пароля',
    reset_password: 'Новый пароль',
  }[mode];

  const subtitleByMode = {
    signin: 'Синхронизируйте списки, оценки и прогресс между ПК и смартфоном',
    signup: 'Бесплатный аккаунт для хранения закладок и истории просмотра',
    magic: 'Пришлём одноразовую ссылку на вашу почту',
    forgot: 'Введите Email — отправим ссылку для смены пароля',
    reset_password: 'Придумайте надёжный пароль для вашего аккаунта',
  }[mode];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div
        className="relative max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-[#141821] p-5 shadow-2xl safe-area-bottom sm:max-w-md sm:rounded-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {(mode === 'forgot' || mode === 'magic') && (
              <button
                type="button"
                onClick={() => setMode('signin')}
                className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-zinc-400 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Назад ко входу</span>
              </button>
            )}
            <h2 id="auth-modal-title" className="font-display text-xl font-extrabold text-white">
              {titleByMode}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">{subtitleByMode}</p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Закрыть окно входа"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!supabaseConfigured ? (
          <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
            <p className="font-bold text-amber-200">Облачные аккаунты ещё не подключены</p>
            <p className="mt-1 text-amber-100/85">
              Чтобы включить регистрацию, вход через Google и синхронизацию со смартфоном, добавьте
              секреты <code className="text-white">VITE_SUPABASE_URL</code> и{' '}
              <code className="text-white">VITE_SUPABASE_ANON_KEY</code> в настройках GitHub Actions
              и пересоберите сайт.
            </p>
          </div>
        ) : (
          <>
            {/* Sign In / Sign Up Switcher */}
            {(mode === 'signin' || mode === 'signup') && (
              <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-xl bg-[#0B0D12] p-1">
                <button
                  type="button"
                  onClick={() => setMode('signin')}
                  className={`h-10 rounded-lg text-sm font-semibold transition-colors ${
                    mode === 'signin'
                      ? 'bg-[#1B2130] text-white shadow'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Вход
                </button>
                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className={`h-10 rounded-lg text-sm font-semibold transition-colors ${
                    mode === 'signup'
                      ? 'bg-[#1B2130] text-white shadow'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Регистрация
                </button>
              </div>
            )}

            {/* Google OAuth Button */}
            {(mode === 'signin' || mode === 'signup') && (
              <>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={googleLoading || loading}
                  className="mt-4 flex h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-white px-4 text-sm font-bold text-zinc-900 transition-colors hover:bg-zinc-100 disabled:opacity-60"
                >
                  <GoogleLogo />
                  <span>
                    {googleLoading
                      ? 'Перенаправление в Google...'
                      : mode === 'signup'
                      ? 'Продолжить с Google'
                      : 'Войти через Google'}
                  </span>
                </button>

                <div className="my-4 flex items-center gap-3">
                  <div className="h-px flex-1 bg-white/10" />
                  <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    или по почте
                  </span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>
              </>
            )}

            {/* Main Form */}
            <form onSubmit={handleSubmit} className="mt-3 space-y-3.5">
              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-nickname"
                    className="mb-1 block text-xs font-semibold text-zinc-300"
                  >
                    Никнейм
                  </label>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      id="auth-nickname"
                      type="text"
                      maxLength={32}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Как вас называть?"
                      className="h-12 w-full rounded-xl border border-white/10 bg-[#0B0D12] pl-10 pr-3.5 text-sm text-white placeholder-zinc-500 focus:border-[#E53935] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {mode !== 'reset_password' && (
                <div>
                  <label
                    htmlFor="auth-email"
                    className="mb-1 block text-xs font-semibold text-zinc-300"
                  >
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@gmail.com"
                      className="h-12 w-full rounded-xl border border-white/10 bg-[#0B0D12] pl-10 pr-3.5 text-sm text-white placeholder-zinc-500 focus:border-[#E53935] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {(mode === 'signin' || mode === 'signup' || mode === 'reset_password') && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="auth-password"
                      className="text-xs font-semibold text-zinc-300"
                    >
                      {mode === 'reset_password' ? 'Новый пароль' : 'Пароль'}
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => setMode('forgot')}
                        className="text-xs font-semibold text-[#E53935] hover:underline"
                      >
                        Забыли пароль?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={6}
                      autoComplete={
                        mode === 'signin' ? 'current-password' : 'new-password'
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Минимум 6 символов"
                      className="h-12 w-full rounded-xl border border-white/10 bg-[#0B0D12] pl-10 pr-3.5 text-sm text-white placeholder-zinc-500 focus:border-[#E53935] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {(mode === 'signup' || mode === 'reset_password') && (
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="mb-1 block text-xs font-semibold text-zinc-300"
                  >
                    Повторите пароль
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      id="auth-confirm-password"
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Повторите пароль"
                      className="h-12 w-full rounded-xl border border-white/10 bg-[#0B0D12] pl-10 pr-3.5 text-sm text-white placeholder-zinc-500 focus:border-[#E53935] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {requiresCaptcha && (
                <TurnstileWidget
                  siteKey={turnstileSiteKey}
                  resetKey={turnstileResetKey}
                  onToken={setCaptchaToken}
                />
              )}

              {error && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs leading-relaxed text-rose-200">
                  {error}
                </div>
              )}

              {success && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs leading-relaxed text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{success}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || googleLoading || (requiresCaptcha && !captchaToken)}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#E53935] text-sm font-bold text-white shadow-lg shadow-[#E53935]/20 transition-colors hover:bg-[#F44336] disabled:opacity-60"
              >
                {loading ? (
                  <span>Подождите...</span>
                ) : mode === 'signin' ? (
                  <span>Войти</span>
                ) : mode === 'signup' ? (
                  <span>Зарегистрироваться</span>
                ) : mode === 'magic' ? (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Отправить ссылку для входа</span>
                  </>
                ) : mode === 'forgot' ? (
                  <span>Отправить ссылку сброса</span>
                ) : (
                  <span>Сохранить новый пароль</span>
                )}
              </button>

              {mode === 'signin' && (
                <button
                  type="button"
                  onClick={() => setMode('magic')}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#0B0D12] text-xs font-semibold text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  <span>Войти без пароля (Magic Link)</span>
                </button>
              )}
            </form>
          </>
        )}
      </div>
    </div>
  );
}
