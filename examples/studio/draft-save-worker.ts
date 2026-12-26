import { DraftError, DraftStore } from './draft-store.js';
import type { DraftSaveRequest } from './draft-save-client.js';

self.addEventListener('message', ({ data }: MessageEvent<DraftSaveRequest>) => {
  const store = new DraftStore();
  void store
    .save(data.draft, data.expectedRevision, data.study, data.history)
    .then(
      () => self.postMessage(null),
      (error: unknown) => self.postMessage(error instanceof DraftError ? error.code : 'failed'),
    )
    .finally(() => store.close());
});
