import { LibraryQuery, type Query } from './library-query.js';
const search = new LibraryQuery();
self.addEventListener('message', ({ data }: MessageEvent<Query>) => {
  void search.run(data, new AbortController().signal).then(
    (page) => self.postMessage({ page }),
    (error) => self.postMessage({ invalid: error instanceof TypeError }),
  );
});
