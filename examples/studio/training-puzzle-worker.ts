import { teachingPuzzles } from './training-puzzle.js';
self.addEventListener(
  'message',
  ({ data }: MessageEvent<Parameters<typeof teachingPuzzles>[0]>) => {
    void teachingPuzzles(data)
      .then((results) => self.postMessage(results))
      .catch(() => self.postMessage(data.items.map(() => ({ kind: 'failed' }))));
  },
);
