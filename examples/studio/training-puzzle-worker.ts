import { teachingPuzzle } from './training-puzzle.js';
import { verifySource } from './training-database.js';
import type { TrainingBundle } from './training-store.js';

self.addEventListener('message', ({ data }: MessageEvent<TrainingBundle>) => {
  void (async () => {
    const [item] = data.items;
    if (!item) throw Error();
    const sgf = await verifySource(item, data.blobs.get(item.digest)!);
    self.postMessage(teachingPuzzle(item, sgf) ?? null);
  })().catch(() => self.postMessage(false));
});
