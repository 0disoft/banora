import { encodeCheckpoint } from './record-import-wire.js';
import { readStudyImport } from './study-project.js';
import type { StudyOpenReply, StudyOpenRequest } from './study-open.js';

self.addEventListener('message', ({ data }: MessageEvent<StudyOpenRequest>) => {
  void Promise.resolve()
    .then(() =>
      readStudyImport(data.input, data.limits, {
        allowUnverifiedReview: data.allowUnverifiedReview,
        onPrepared(parsed, dirty) {
          self.postMessage({
            kind: 'checkpoint',
            checkpoint: encodeCheckpoint(parsed, dirty),
          } satisfies StudyOpenReply);
        },
      }),
    )
    .then(
      ({
        study: {
          project: { checkpoint: _checkpoint, ...project },
          ...study
        },
      }) => {
        const reply: StudyOpenReply = {
          kind: 'study',
          study: { ...study, project },
        };
        self.postMessage(reply);
      },
    )
    .catch(() => self.postMessage({ kind: 'invalid' } satisfies StudyOpenReply));
});
