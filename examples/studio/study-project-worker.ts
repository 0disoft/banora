import { prepareStudyJob } from './study-project-jobs.js';

self.addEventListener(
  'message',
  ({ data }: MessageEvent<Parameters<typeof prepareStudyJob>[0]>) => {
    void prepareStudyJob(data).then(
      (value) => self.postMessage({ ok: true, value }),
      () => self.postMessage({ ok: false }),
    );
  },
);
