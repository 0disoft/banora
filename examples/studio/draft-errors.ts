export type DraftErrorCode =
  | 'unavailable'
  | 'blocked'
  | 'quota'
  | 'full'
  | 'conflict'
  | 'invalid'
  | 'timeout'
  | 'failed';

export class DraftError extends Error {
  constructor(readonly code: DraftErrorCode) {
    super(`Draft storage: ${code}.`);
  }
}

export function storageError(error: unknown): DraftError {
  if (error instanceof DraftError) return error;
  const name = error && typeof error === 'object' && 'name' in error ? error.name : '';
  return new DraftError(
    name === 'QuotaExceededError' ? 'quota' : name === 'SecurityError' ? 'unavailable' : 'failed',
  );
}

export function guarded(fail: (error: DraftError) => void, action: () => void): () => void {
  return () => {
    try {
      action();
    } catch (error) {
      fail(storageError(error));
    }
  };
}
