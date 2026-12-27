import { encodeTraining, decodeTraining } from './training-file.js';
import type { TrainingBundle } from './training-store.js';

self.addEventListener('message', ({ data }: MessageEvent<Blob | TrainingBundle>) => {
  const operation = data instanceof Blob ? decodeTraining(data) : encodeTraining(data);
  void operation.then(
    (value) => self.postMessage(value),
    () => self.postMessage(null),
  );
});
