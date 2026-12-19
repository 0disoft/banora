import { UnavailableSourceError } from './record-library.js';
import { LibraryQuery, type Query } from './library-query.js';
const search = new LibraryQuery();
const transportError = () => self.postMessage({ transportError: true });
self.addEventListener('messageerror', transportError);
self.addEventListener('message', ({ data }: MessageEvent<Query>) => {
  void search
    .run(data, new AbortController().signal)
    .then(
      (page) => self.postMessage({ page }),
      (error) =>
        self.postMessage({
          invalid: error instanceof TypeError,
          unavailable: error instanceof UnavailableSourceError,
        }),
    )
    .catch(transportError);
});
