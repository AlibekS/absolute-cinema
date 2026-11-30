import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Key, X } from 'lucide-react';
import { hasTmdbApiKey } from '../config/api';

export function DemoModeBanner() {
  const [dismissed, setDismissed] = useState(false);

  if (hasTmdbApiKey() || dismissed) return null;

  return (
    <div className="mx-4 mt-4 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm text-amber-100 sm:mx-6 lg:mx-8">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Key className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <p className="font-medium text-amber-100">
              Демо-режим: API-ключ TMDb не задан
            </p>
            <p className="mt-0.5 text-xs text-amber-200/80">
              Показана встроенная подборка фильмов, сериалов и аниме. Чтобы открыть полный каталог и живой поиск по всей базе TMDb, добавьте бесплатный ключ в{' '}
              <Link
                to="/profile?tab=settings"
                className="font-semibold text-amber-300 underline decoration-amber-300/60 underline-offset-2 hover:text-white"
              >
                настройках профиля
              </Link>
              .
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Скрыть уведомление"
          className="rounded-lg p-1 text-amber-200/70 transition-colors hover:bg-amber-500/20 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
