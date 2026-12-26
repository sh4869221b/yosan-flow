export function createHistoryId(): string {
  return globalThis.crypto.randomUUID();
}
