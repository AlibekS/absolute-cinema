import { useState, type FormEvent } from 'react';
import { TurnstileWidget } from '../../components/TurnstileWidget';
import { getEffectiveApiKeys, hasSupabaseConfig } from '../../config/api';
import { isInsideTizenShell } from '../platform/keys';
import {
  ensureCloudAuthInitialized,
  loadSupabaseService,
  useTvStore,
} from '../tvStore';

interface TvAuthPanelProps {
  onSuccess?: () => void;
  onCancel?: () => void;
}

export function TvAuthPanel({ onSuccess, onCancel }: TvAuthPanelProps) {
  const setUser = useTvStore((s) => s.setUser);
  const syncWithCloud = useTvStore((s) => s.syncWithCloud);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const turnstileSiteKey = getEffectiveApiKeys().turnstileSiteKey;
  const requiresCaptcha = Boolean(turnstileSiteKey);
  // В Tizen-оболочке интерфейс открыт во фрейме, а страница входа Google
  // запрещает показ во фрейме — кнопка всё равно не сработает.
  const canUseGoogle = !isInsideTizenShell();

  if (!hasSupabaseConfig()) {
    return (
      <div className="tv-auth-card">
        <p className="tv-muted">
          Облачная синхронизация не настроена в сборке — ваши списки сохраняются локально на этом
          телевизоре.
        </p>
        {onCancel && (
          <button type="button" className="tv-btn tv-btn--sm" onClick={onCancel}>
            Закрыть
          </button>
        )}
      </div>
    );
  }

  const handleEmailSignIn = async (e: FormEvent) => {
    e.preventDefault();
    if (requiresCaptcha && !captchaToken) {
      setError('Дождитесь завершения проверки защиты от ботов.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const supa = await loadSupabaseService();
      await ensureCloudAuthInitialized();
      const client = supa.getSupabaseClient();
      if (!client) {
        throw new Error('Сервис авторизации недоступен.');
      }

      const cleanEmail = email.trim();
      const { data, error: signInError } = await client.auth.signInWithPassword({
        email: cleanEmail,
        password,
        options: captchaToken ? { captchaToken } : undefined,
      });
      if (signInError) {
        throw new Error(supa.translateAuthError(signInError.message));
      }

      if (data.user) {
        const fallback = supa.extractFallbackProfile(data.user);
        setUser({
          id: data.user.id,
          email: data.user.email || cleanEmail,
          ...fallback,
        });
        await syncWithCloud(data.user.id, fallback);
      }
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось войти.');
      setCaptchaToken(null);
      setTurnstileResetKey((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setError(null);
    try {
      const supa = await loadSupabaseService();
      await ensureCloudAuthInitialized();
      const client = supa.getSupabaseClient();
      if (!client) {
        throw new Error('Сервис авторизации недоступен.');
      }
      const { error: oauthError } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: supa.getAuthRedirectUrl(),
        },
      });
      if (oauthError) {
        throw new Error(supa.translateAuthError(oauthError.message));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось войти через Google.');
      setGoogleLoading(false);
    }
  };

  return (
    <div className="tv-auth-card">
      <div className="tv-auth-card__head">
        <h3>Вход для синхронизации с телефоном и ПК</h3>
        {onCancel && (
          <button type="button" className="tv-btn tv-btn--sm" onClick={onCancel}>
            Скрыть
          </button>
        )}
      </div>

      {error && <div className="tv-alert tv-alert--error">{error}</div>}

      <form className="tv-auth-form" onSubmit={handleEmailSignIn}>
        <label className="tv-field">
          <span>Email</span>
          <input
            type="email"
            className="tv-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            placeholder="name@example.com"
          />
        </label>

        <label className="tv-field">
          <span>Пароль</span>
          <input
            type="password"
            className="tv-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            placeholder="••••••••"
          />
        </label>

        {requiresCaptcha && (
          <div className="tv-auth-captcha">
            <TurnstileWidget
              siteKey={turnstileSiteKey}
              resetKey={turnstileResetKey}
              onToken={setCaptchaToken}
            />
          </div>
        )}

        <div className="tv-auth-actions">
          <button
            type="submit"
            className="tv-btn tv-btn--primary"
            disabled={loading || googleLoading}
          >
            {loading ? 'Входим…' : 'Войти по Email'}
          </button>
          {canUseGoogle && (
            <button
              type="button"
              className="tv-btn"
              disabled={loading || googleLoading}
              onClick={handleGoogleSignIn}
            >
              {googleLoading ? 'Переход в Google…' : 'Войти через Google'}
            </button>
          )}
        </div>
        {!canUseGoogle && (
          <p className="tv-muted tv-auth-note">
            Вход через Google в приложении для Samsung недоступен — используйте email и пароль.
          </p>
        )}
      </form>
    </div>
  );
}
