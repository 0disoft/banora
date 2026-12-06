import { KataGoProvider } from '@0disoft/banora/katago';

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
  };
  #state: ConnectionState = 'idle';

  constructor(private readonly changed: (state: ConnectionState) => void) {}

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
      if (typeof data === 'string' && data.length <= MAX_LINE) provider.receiveLine(data);
      else failed();
    });
    socket.addEventListener('error', failed);
    socket.addEventListener('close', failed);
    this.#setState('connecting');
    return ready;
  }

  disconnect(): void {
    this.#close('idle');
  }

  #setState(state: ConnectionState) {
    this.#state = state;
    this.changed(state);
  }

  #close(state: ConnectionState) {
    const session = this.#session;
    this.#session = undefined;
    if (session) {
      clearTimeout(session.timer);
      session.reject(new Error('Local KataGo connection closed'));
      session.provider.fail();
      session.provider.dispose();
      session.socket.close();
    }
    this.#setState(state);
  }
}
