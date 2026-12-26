import type { DocumentCheckpoint } from '@0disoft/banora/automation';
import { DraftError } from './draft-store.js';
import type { DraftErrorCode, DraftStore, StudioDraft, StudyDraftSnapshot } from './draft-store.js';

export interface DraftSaveRequest {
  draft: StudioDraft;
  expectedRevision: number;
  study?: StudyDraftSnapshot;
  history?: DocumentCheckpoint;
}

/** Keep the first large attachment write off the UI thread. Later metadata writes reuse it. */
export function draftAutosavePort(store: DraftStore): Pick<DraftStore, 'save'> {
  const savedAttachments = new WeakSet<StudyDraftSnapshot['puzzles']>();
  return {
    async save(draft, expectedRevision, study, history) {
      if (
        typeof Worker === 'undefined' ||
        (!history &&
          (!study ||
            savedAttachments.has(study.puzzles) ||
            (study.review?.archive.length ?? 0) < 1024 * 1024))
      )
        return store.save(draft, expectedRevision, study, history);

      let worker: Worker;
      try {
        worker = new Worker(new URL('./draft-save-worker.ts', import.meta.url), { type: 'module' });
      } catch {
        return store.save(draft, expectedRevision, study, history);
      }
      try {
        await writeDraft(worker, { draft, expectedRevision, study, history });
        if (study) savedAttachments.add(study.puzzles);
      } finally {
        worker.terminate();
      }
    },
  };
}

function writeDraft(worker: Worker, request: DraftSaveRequest): Promise<void> {
  return new Promise((resolve, reject) => {
    const fail = (code: DraftErrorCode) => {
      clearTimeout(timer);
      reject(new DraftError(code));
    };
    const timer = setTimeout(() => fail('timeout'), 20_000);
    worker.addEventListener(
      'message',
      ({ data }: MessageEvent<DraftErrorCode | null>) => {
        clearTimeout(timer);
        if (data) fail(data);
        else resolve();
      },
      { once: true },
    );
    worker.addEventListener('error', () => fail('failed'), { once: true });
    worker.addEventListener('messageerror', () => fail('failed'), { once: true });
    try {
      worker.postMessage(request);
    } catch {
      fail('failed');
    }
  });
}
