import { createStudyJobRunner } from './study-project-jobs.js';

const prepareStudyJob = createStudyJobRunner();

self.addEventListener(
  'message',
  ({ data }: MessageEvent<Parameters<typeof prepareStudyJob>[0]>) => {
    void prepareStudyJob(data).then(
      (reply) => self.postMessage(reply),
      () => self.postMessage({ ok: false }),
    );
  },
);
