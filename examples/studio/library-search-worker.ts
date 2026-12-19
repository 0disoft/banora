import {
  LibraryQuery,
  encodeLibraryFailure,
  type LibraryReply,
  type Query,
} from './library-query.js';
const search = new LibraryQuery();
const reply = (message: LibraryReply) => self.postMessage(message);
const transportError = () => reply({ transportError: true });
self.addEventListener('messageerror', transportError);
self.addEventListener('message', ({ data }: MessageEvent<Query>) => {
  void search
    .run(data, new AbortController().signal)
    .then(
      (page) => reply({ page }),
      (error) => reply(encodeLibraryFailure(error)),
    )
    .catch(transportError);
});
