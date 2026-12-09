/**
 * fetch с жёстким таймаутом. Промис отклоняется по таймеру даже там,
 * где fetch не умеет прерываться через AbortSignal (старые браузеры ТВ).
 */
export function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = 7000
): Promise<Response> {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;

  return new Promise<Response>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      controller?.abort();
      reject(new Error(`Request timed out after ${timeoutMs} ms`));
    }, timeoutMs);

    fetch(input, controller ? { ...init, signal: controller.signal } : init).then(
      (response) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(response);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}
