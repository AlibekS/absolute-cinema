/**
 * Команды встроенным плеерам балансеров через postMessage.
 *
 * Плеер в iframe — чужой сайт, поэтому нажатия пульта до него не доходят,
 * пока фокус у нашей страницы. Kodik и плееры на PlayerJS (большинство
 * RU-балансеров) понимают команды через postMessage — отправляем оба формата,
 * лишний плеер просто проигнорирует.
 */
export type PlayerCommand =
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'seek'; seconds: number };

function post(target: Window, message: unknown): void {
  try {
    // Плеер может перейти на другой домен (зеркало), поэтому targetOrigin = '*';
    // сообщения не содержат никаких данных пользователя.
    target.postMessage(message, '*');
  } catch {
    // окно плеера уже закрыто — игнорируем
  }
}

export function sendPlayerCommand(target: Window | null | undefined, command: PlayerCommand): void {
  if (!target) return;

  switch (command.type) {
    case 'play':
      post(target, { key: 'kodik_player_api', value: { method: 'play' } });
      post(target, { api: 'play' });
      break;
    case 'pause':
      post(target, { key: 'kodik_player_api', value: { method: 'pause' } });
      post(target, { api: 'pause' });
      break;
    case 'seek': {
      const seconds = Math.max(0, Math.floor(command.seconds));
      post(target, { key: 'kodik_player_api', value: { method: 'seek', seconds } });
      post(target, { api: 'seek', set: seconds });
      break;
    }
    default:
      break;
  }
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}
