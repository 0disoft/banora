import { KataGoProvider } from '@0disoft/banora/katago';
import { parseAnalysisEngineIdentity } from '@0disoft/banora/analysis';
import type { AnalysisEngineIdentity } from '@0disoft/banora/analysis';

type ConnectionState = 'idle' | 'connecting' | 'connected' | 'unavailable';
const MAX_LINE = 1_048_576;
const MAX_BUFFER = 4 * MAX_LINE;

/** The explicit Studio transport. The SDK still owns response matching and cancellation. */
export class StudioKataGoConnection {
  #session?: {
    socket: WebSocket;
    provider: KataGoProvider;
    ready: Promise<KataGoProvider>;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
    identity?: Promise<AnalysisEngineIdentity | undefined>;
    readIdentity?: (data?: string) => void;
  };
  #state: ConnectionState = 'idle';
  readonly #listeners = new Set<() => void>();

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  get state() {
    return this.#state;
  }

  connect(): Promise<KataGoProvider> {
    if (this.#session) return this.#session.ready;
    if (location.protocol !== 'http:' || location.hostname !== '127.0.0.1') {
      this.#setState('unavailable');
      return Promise.reject(new Error('Local Studio launcher is required'));
    }
    const socket = new WebSocket(`ws://${location.host}/__banora/katago`);
    let resolve!: (provider: KataGoProvider) => void;
    let reject!: (error: Error) => void;
    const ready = new Promise<KataGoProvider>((accept, refuse) => {
      resolve = accept;
      reject = refuse;
    });
    const provider = new KataGoProvider(
      {
        sendLine(line) {
          if (
            socket.readyState !== WebSocket.OPEN ||
            socket.bufferedAmount + line.length * 3 > MAX_BUFFER
          )
            throw Error('Local KataGo transport cannot accept another message');
          socket.send(line);
        },
      },
      { id: 'studio-local-batch', perspective: 'black', maxPending: 2 },
    );
    const failed = () => {
      if (this.#session?.socket === socket) this.#close('unavailable');
    };
    this.#session = {
      socket,
      provider,
      ready,
      reject,
      timer: setTimeout(failed, 5_000),
    };
    socket.addEventListener('open', () => {
      if (this.#session?.socket !== socket) return;
      clearTimeout(this.#session.timer);
      this.#setState('connected');
      resolve(provider);
    });
    socket.addEventListener('message', ({ data }) => {
      if (this.#session?.socket !== socket) return;
      if (typeof data !== 'string' || data.length > MAX_LINE) {
        failed();
      } else if (data.startsWith('{"type":"banora.review-engine/v1",')) {
        this.#session.readIdentity?.(data);
      } else provider.receiveLine(data);
    });
    socket.addEventListener('error', failed);
    socket.addEventListener('close', failed);
    this.#setState('connecting');
    return ready;
  }

  disconnect(): void {
    this.#close('idle');
  }

  async identify(): Promise<AnalysisEngineIdentity | undefined> {
    const provider = await this.connect();
    const session = this.#session;
    if (!session || session.provider !== provider) throw Error('Local KataGo connection closed');
    return (session.identity ??= new Promise((resolve, reject) => {
      const timer = setTimeout(() => session.readIdentity?.(), 5_000);
      session.readIdentity = (data) => {
        clearTimeout(timer);
        session.readIdentity = undefined;
        try {
          if (!data) throw Error('Local KataGo identity unavailable');
          const response = JSON.parse(data);
          resolve(
            response.engine === null ? undefined : parseAnalysisEngineIdentity(response.engine),
          );
        } catch {
          reject(Error('Local KataGo identity unavailable'));
        }
      };
      try {
        session.socket.send('{"id":"banora-review-identity","action":"identify"}');
      } catch {
        session.readIdentity();
      }
    }));
  }

  #setState(state: ConnectionState) {
    this.#state = state;
    for (const listener of this.#listeners) listener();
  }

  #close(state: ConnectionState) {
    const session = this.#session;
    this.#session = undefined;
    if (session) {
      clearTimeout(session.timer);
      session.readIdentity?.();
      session.reject(new Error('Local KataGo connection closed'));
      session.provider.fail();
      session.provider.dispose();
      session.socket.close();
    }
    this.#setState(state);
  }
}
