/**
 * Полифиллы для старых браузеров телевизоров.
 *
 * AbortController появился только в Chromium 66. На LG webOS 4.x (Chromium 53) и
 * Samsung Tizen 4–5.0 (Chromium 56–63) его нет, а React Query 5 создаёт его при
 * каждом запросе — без полифилла на таких ТВ не загружается ни одна подборка.
 * core-js этот DOM API не покрывает, поэтому ставим свой минимальный вариант.
 */

type AbortListener = (event: Event) => void;

interface PolyfillTarget {
  AbortController?: unknown;
  AbortSignal?: unknown;
  fetch?: typeof fetch;
}

function createAbortError(): Error {
  try {
    return new DOMException('The operation was aborted.', 'AbortError');
  } catch {
    const err = new Error('The operation was aborted.');
    err.name = 'AbortError';
    return err;
  }
}

function createAbortEvent(): Event {
  try {
    return new Event('abort');
  } catch {
    const ev = document.createEvent('Event');
    ev.initEvent('abort', false, false);
    return ev;
  }
}

export class AbortSignalPolyfill {
  aborted = false;
  reason: unknown = undefined;
  onabort: AbortListener | null = null;
  private listeners: Array<{ fn: AbortListener; once: boolean }> = [];

  addEventListener(
    type: string,
    fn: AbortListener | null,
    options?: boolean | { once?: boolean }
  ): void {
    if (type !== 'abort' || typeof fn !== 'function') return;
    for (let i = 0; i < this.listeners.length; i += 1) {
      if (this.listeners[i].fn === fn) return;
    }
    const once = Boolean(options && typeof options === 'object' && options.once);
    this.listeners.push({ fn, once });
  }

  removeEventListener(type: string, fn: AbortListener | null): void {
    if (type !== 'abort') return;
    this.listeners = this.listeners.filter((l) => l.fn !== fn);
  }

  dispatchEvent(event: Event): boolean {
    if (event.type !== 'abort') return true;
    if (typeof this.onabort === 'function') {
      try {
        this.onabort.call(this, event);
      } catch {
        // ошибка в обработчике не должна ломать остальных подписчиков
      }
    }
    const snapshot = this.listeners.slice();
    this.listeners = this.listeners.filter((l) => !l.once);
    for (let i = 0; i < snapshot.length; i += 1) {
      try {
        snapshot[i].fn.call(this, event);
      } catch {
        // ignore
      }
    }
    return true;
  }

  throwIfAborted(): void {
    if (this.aborted) throw this.reason;
  }
}

export class AbortControllerPolyfill {
  readonly signal = new AbortSignalPolyfill();

  abort(reason?: unknown): void {
    if (this.signal.aborted) return;
    this.signal.aborted = true;
    this.signal.reason = reason === undefined ? createAbortError() : reason;
    this.signal.dispatchEvent(createAbortEvent());
  }
}

/**
 * Ставит AbortController/AbortSignal, если их нет, и оборачивает fetch так,
 * чтобы abort() действительно прерывал ожидание ответа (старый fetch игнорирует signal).
 * Возвращает true, если полифилл был установлен.
 */
export function installAbortControllerPolyfill(target: PolyfillTarget): boolean {
  if (typeof target.AbortController === 'function') return false;

  target.AbortController = AbortControllerPolyfill;
  target.AbortSignal = AbortSignalPolyfill;

  const nativeFetch = target.fetch;
  if (typeof nativeFetch === 'function') {
    const wrappedFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const signal = init?.signal as unknown as AbortSignalPolyfill | null | undefined;
      if (!signal || !(signal instanceof AbortSignalPolyfill)) {
        return nativeFetch.call(target, input, init);
      }
      if (signal.aborted) {
        return Promise.reject(signal.reason);
      }

      const rest: RequestInit = { ...init };
      delete rest.signal;

      return new Promise<Response>((resolve, reject) => {
        const onAbort = () => reject(signal.reason);
        signal.addEventListener('abort', onAbort, { once: true });
        nativeFetch.call(target, input, rest).then(
          (response) => {
            signal.removeEventListener('abort', onAbort);
            resolve(response);
          },
          (error: unknown) => {
            signal.removeEventListener('abort', onAbort);
            reject(error);
          }
        );
      });
    };
    target.fetch = wrappedFetch as typeof fetch;
  }

  return true;
}

if (typeof window !== 'undefined') {
  installAbortControllerPolyfill(window as unknown as PolyfillTarget);
}
