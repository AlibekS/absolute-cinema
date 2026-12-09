/**
 * Запоминает, какая карточка была в фокусе на экране (по ключу записи истории),
 * чтобы после «Назад» вернуть фокус на неё, а не на логотип в шапке.
 */
const MAX_REMEMBERED = 30;
const remembered = new Map<string, string>();

export function rememberFocusedCard(locationKey: string, cardKey: string): void {
  remembered.delete(locationKey);
  remembered.set(locationKey, cardKey);
  if (remembered.size > MAX_REMEMBERED) {
    const oldest = remembered.keys().next().value;
    if (oldest !== undefined) remembered.delete(oldest);
  }
}

export function peekRememberedCard(locationKey: string): string | undefined {
  return remembered.get(locationKey);
}

export function forgetRememberedCard(locationKey: string): void {
  remembered.delete(locationKey);
}
