import { useState } from 'react';
import { Info, X } from 'lucide-react';
import { hasTmdbApiKey } from '../config/api';

export function DemoModeBanner() {
  const [dismissed, setDismissed] = useState(false);

  if (hasTmdbApiKey() || dismissed) return null;

  return (
    <div className="mx-4 mt-4 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm text-amber-100 sm:mx-6 lg:mx-8">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <p className="font-medium text-amber-100">
              Демо-режим каталога
            </p>
            <p className="mt-0.5 text-xs text-amber-200/80">
              Показана встроенная подборка фильмов, сериалов и аниме. Полный каталог TMDb
              подключается администратором через переменную окружения{' '}
              <code className="text-amber-200">VITE_TMDB_API_KEY</code>.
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
