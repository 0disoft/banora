import { UnavailableSourceError } from './record-library.js';
import { LibraryQuery, type Query, type LibraryPage } from './library-query.js';

// Serialize paging and initial requests in each lane. Termination also interrupts synchronous replay.
export class LibraryLane {
  private worker?: Worker;
  private local?: LibraryQuery;
  private pending = Promise.resolve();
  private reject?: (reason: Error) => void;
  stop() {
    this.worker?.terminate();
    this.worker = undefined;
    this.local = undefined;
    this.reject?.(Error('Stopped'));
    this.reject = undefined;
  }
  run(query: Query, signal: AbortSignal) {
    const abort = () => this.stop();
    signal.throwIfAborted();
    signal.addEventListener('abort', abort, { once: true });
    const result = this.pending.then(async () => {
      signal.throwIfAborted();
      if (!this.local) {
        try {
          this.worker ??= new Worker(new URL('./library-search-worker.ts', import.meta.url), {
            type: 'module',
          });
        } catch {
          this.local = new LibraryQuery();
        }
      }
      const worker = this.worker;
      if (!worker) return (this.local ??= new LibraryQuery()).run(query, signal);
      return new Promise<LibraryPage>((resolve, reject) => {
        const detach = () => {
          worker.onmessage = null;
          worker.onerror = null;
          worker.removeEventListener('messageerror', fallback);
          this.reject = undefined;
        };
        const fallback = () => {
          if (this.worker !== worker || signal.aborted) return;
          detach();
          this.stop();
          const local = (this.local = new LibraryQuery());
          resolve(local.run(query, signal));
        };
        this.reject = (error) => {
          detach();
          reject(error);
        };
        worker.onmessage = ({ data }) => {
          if (data?.transportError) return fallback();
          detach();
          if (data?.page) resolve(data.page);
          else if (data?.unavailable) reject(new UnavailableSourceError());
          else reject(data?.invalid ? new TypeError() : Error('Library search failed'));
        };
        worker.onerror = (event) => {
          event.preventDefault();
          fallback();
        };
        worker.addEventListener('messageerror', fallback);
        try {
          worker.postMessage(query);
        } catch {
          fallback();
        }
      });
    });
    this.pending = result
      .finally(() => signal.removeEventListener('abort', abort))
      .then(
        () => {},
        () => {},
      );
    return result;
  }
}
