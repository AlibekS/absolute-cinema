/**
 * Коды кнопок пульта Samsung (Tizen) + обычной клавиатуры для отладки в браузере.
 * Стрелки и OK (13) Tizen отдаёт всегда; медиа- и цветные кнопки начинают
 * приходить только после tizen.tvinputdevice.registerKey() — это делает
 * оболочка из папки `tizen/`.
 */
export const TV_KEYS = {
  LEFT: 37,
  UP: 38,
  RIGHT: 39,
  DOWN: 40,
  ENTER: 13,
  BACK: 10009,
  EXIT: 10182,
  ESCAPE: 27,
  BACKSPACE: 8,
  PLAY_PAUSE: 10252,
  PLAY: 415,
  PAUSE: 19,
  STOP: 413,
  FAST_FORWARD: 417,
  REWIND: 412,
  TRACK_PREV: 10232,
  TRACK_NEXT: 10233,
  RED: 403,
  GREEN: 404,
  YELLOW: 405,
  BLUE: 406,
} as const;

export function isBackKey(event: KeyboardEvent): boolean {
  const code = event.keyCode;
  if (code === TV_KEYS.BACK || code === TV_KEYS.ESCAPE) return true;
  // Backspace = «Назад» только когда фокус не в поле ввода
  if (code === TV_KEYS.BACKSPACE) {
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName;
    return tag !== 'INPUT' && tag !== 'TEXTAREA';
  }
  return false;
}

type BackHandler = () => boolean | void;

/**
 * Стек обработчиков кнопки «Назад»: последний зарегистрированный
 * (самый «верхний» экран/модалка) обрабатывает нажатие первым.
 * Обработчик возвращает `false`, если не обработал нажатие.
 */
const backHandlers: BackHandler[] = [];

export function pushBackHandler(handler: BackHandler): () => void {
  backHandlers.push(handler);
  return () => {
    const index = backHandlers.lastIndexOf(handler);
    if (index >= 0) backHandlers.splice(index, 1);
  };
}

export function dispatchBack(): boolean {
  for (let i = backHandlers.length - 1; i >= 0; i -= 1) {
    if (backHandlers[i]() !== false) return true;
  }
  return false;
}

/** Запущены ли мы внутри Tizen-оболочки (iframe) или прямо в Tizen WebRuntime. */
export function isInsideTizenShell(): boolean {
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
}

interface TizenGlobal {
  application?: { getCurrentApplication(): { exit(): void; hide?(): void } };
}

export const SHELL_MESSAGE = {
  READY: 'ac-tv:ready',
  EXIT: 'ac-tv:exit',
} as const;

/** Сообщить оболочке, что интерфейс загрузился (снимает экран загрузки). */
export function notifyShellReady(): void {
  if (!isInsideTizenShell()) return;
  // Оболочка открыта с file:// — конкретный targetOrigin указать нельзя,
  // сообщение не содержит никаких данных.
  window.parent.postMessage({ type: SHELL_MESSAGE.READY }, '*');
}

/** Закрыть приложение на телевизоре. В обычном браузере ничего не делает. */
export function exitApp(): void {
  const tizen = (window as unknown as { tizen?: TizenGlobal }).tizen;
  if (tizen?.application) {
    tizen.application.getCurrentApplication().exit();
    return;
  }
  if (isInsideTizenShell()) {
    window.parent.postMessage({ type: SHELL_MESSAGE.EXIT }, '*');
  }
}
