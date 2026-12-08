import { createStudyJobRunner } from './study-project-jobs.js';

const prepareStudyJob = createStudyJobRunner();

self.addEventListener(
  'message',
  ({ data }: MessageEvent<Parameters<typeof prepareStudyJob>[0]>) => {
    void prepareStudyJob(data).then(
      (value) => self.postMessage({ ok: true, value }),
      () => self.postMessage({ ok: false }),
    );
  },
);
