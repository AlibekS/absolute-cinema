import { useEffect, useRef } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { useBackHandler } from '../hooks';

interface AdBlockGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AdBlockGuideModal({ isOpen, onClose }: AdBlockGuideModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useBackHandler(() => {
    onClose();
    return true;
  }, isOpen);

  useEffect(() => {
    if (!isOpen) return undefined;
    const previous = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => closeBtnRef.current?.focus(), 0);
    return () => {
      window.clearTimeout(timer);
      if (previous && typeof previous.focus === 'function') {
        previous.focus();
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="tv-modal-backdrop"
      data-tv-modal="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ad-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tv-modal tv-modal--wide">
        <div className="tv-modal__header">
          <div className="tv-modal__title-row">
            <ShieldCheck size={28} className="tv-icon--accent" />
            <h2 id="ad-guide-title" className="tv-modal__title">
              Защита от рекламы на ТВ
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="tv-btn tv-btn--sm"
            onClick={onClose}
            aria-label="Закрыть памятку"
          >
            <X size={20} />
            <span className="tv-btn__text">Закрыть</span>
          </button>
        </div>

        <div className="tv-guide-callout">
          <strong>1. Всплывающие окна, новые вкладки и баннеры уже заблокированы:</strong>{' '}
          плеер на <code>/tv</code> запускается в строгой песочнице без разрешений на попапы и
          редиректы, а спамные зеркала (Turbo, 2Embed, VidSrc) полностью исключены.
        </div>

        <div className="tv-guide-section">
          <h3>2. Как убрать видео-ролики ставок внутри самого видео (за 30 секунд)</h3>
          <p className="tv-guide-note">
            Бесплатные балансеры вшивают прероллы прямо внутрь своего видео-плеера. Чтобы полностью
            вырезать их на всём телевизоре без расширений, пропишите бесплатный{' '}
            <strong>AdGuard DNS</strong>:
          </p>

          <div className="tv-dns-pill">
            DNS-сервер: <strong>94.140.14.14</strong>
            <span className="tv-dns-pill__sub">(резервный: 94.140.15.15)</span>
          </div>

          <div className="tv-guide-cols">
            <div className="tv-guide-card">
              <h4>Samsung (Tizen)</h4>
              <ol>
                <li>Откройте <strong>Настройки → Общие → Сеть</strong> (или просто <strong>Сеть</strong>).</li>
                <li>Выберите <strong>Состояние сети → Настройки IP</strong>.</li>
                <li>Пункт <strong>Настройка DNS</strong> → выберите <strong>Ввести вручную</strong>.</li>
                <li>Укажите <strong>94.140.14.14</strong> → нажмите <strong>ОК</strong>.</li>
              </ol>
            </div>

            <div className="tv-guide-card">
              <h4>LG (webOS)</h4>
              <ol>
                <li>Нажмите <strong>⚙ (Настройки) → Все настройки → Сеть</strong>.</li>
                <li>Откройте <strong>Подключение к Wi‑Fi</strong> (или проводной сети) → <strong>Дополнительно / Изменить</strong>.</li>
                <li>Отключите галочку <strong>Автоматически</strong>.</li>
                <li>В поле <strong>DNS-сервер</strong> введите <strong>94.140.14.14</strong> → <strong>Подключить</strong>.</li>
              </ol>
            </div>
          </div>

          <p className="tv-guide-tip">
            После смены DNS перезапустите браузер на ТВ — видео-реклама внутри балансеров исчезнет.
          </p>
        </div>

        <div className="tv-modal__actions">
          <button
            type="button"
            className="tv-btn tv-btn--primary"
            onClick={onClose}
          >
            Понятно
          </button>
        </div>
      </div>
    </div>
  );
}
