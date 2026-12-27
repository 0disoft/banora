import {
  ENDPOINT,
  MAX_LINE,
  MAX_BUFFER,
  MAX_PENDING,
  IDENTITY_REQUEST,
  IDENTITY_PREFIX,
} from '../katago-cli/studio-protocol.js';
import { KataGoProvider } from '@0disoft/banora/katago';
import {
  AnalysisError,
  createAnalysisContext,
  normalizeAnalysisResult,
  parseAnalysisEngineIdentity,
} from '@0disoft/banora/analysis';
import type {
  AnalysisEngineIdentity,
  AnalysisRequest,
  AnalysisSettings,
} from '@0disoft/banora/analysis';
import type { ControllerState } from '@0disoft/banora/controller';
import type { KataGoDiagnostic } from './katago-diagnostics.js';

type ConnectionState = 'idle' | 'connecting' | 'connected' | 'unavailable';
type ConnectionFailure =
  | 'launcher'
  | 'engine'
  | 'executable'
  | 'model'
  | 'config'
  | 'changed'
  | 'timeout';
const fileFailures = new Map<string, ConnectionFailure>([
  ['Engine executable unavailable', 'executable'],
  ['Engine model unavailable', 'model'],
  ['Engine configuration unavailable', 'config'],
  ['Engine files changed', 'changed'],
]);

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
    profile?: string;
  };
  #state: ConnectionState = 'idle';
  #failure: ConnectionFailure = 'launcher';
  #probe = 0;
  readonly #listeners = new Set<() => void>();

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  get state() {
    return this.#state;
  }

  get failure() {
    return this.#failure;
  }

  get profile() {
    return this.#session?.profile;
  }

  connect(): Promise<KataGoProvider> {
    if (this.#session) return this.#session.ready;
    this.#failure = 'launcher';
    if (location.protocol !== 'http:' || location.hostname !== '127.0.0.1') {
      this.#setState('unavailable');
      return Promise.reject(new Error('Local Studio launcher is required'));
    }
    const socket = new WebSocket(`ws://${location.host}${ENDPOINT}`);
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
      { id: 'studio-local-batch', perspective: 'black', maxPending: MAX_PENDING },
    );
    const failed = (event?: Event) => {
      if (this.#session?.socket !== socket) return;
      const reason = event instanceof CloseEvent ? fileFailures.get(event.reason) : undefined;
      this.#failure = reason ?? (this.#state === 'connected' ? 'engine' : 'launcher');
      this.#close('unavailable');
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
      } else if (data.startsWith(IDENTITY_PREFIX)) {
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

  async identify(signal?: AbortSignal): Promise<AnalysisEngineIdentity | undefined> {
    signal?.throwIfAborted();
    const provider = await this.connect();
    // The socket and any in-flight identity request may belong to another task too.
    signal?.throwIfAborted();
    const session = this.#session;
    if (!session || session.provider !== provider) throw Error('Local KataGo connection closed');
    return (session.identity ??= new Promise<AnalysisEngineIdentity | undefined>(
      (resolve, reject) => {
        const timer = setTimeout(() => {
          if (this.#session !== session) return;
          // Identity replies have no request ID. Retire the socket before accepting a retry.
          this.#failure = 'timeout';
          this.#close('unavailable');
        }, 5_000);
        session.readIdentity = (data) => {
          clearTimeout(timer);
          session.readIdentity = undefined;
          try {
            if (!data) throw Error('Local KataGo identity unavailable');
            const response = JSON.parse(data);
            const identity =
              response.engine === null ? undefined : parseAnalysisEngineIdentity(response.engine);
            session.profile =
              typeof response.profile === 'string' &&
              /^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(response.profile)
                ? response.profile
                : undefined;
            this.#setState(this.#state);
            resolve(identity);
          } catch {
            if (data) this.#failure = 'engine';
            reject(Error('Local KataGo identity unavailable'));
          }
        };
        try {
          session.socket.send(JSON.stringify(IDENTITY_REQUEST));
        } catch {
          session.readIdentity();
        }
      },
    ).finally(() => {
      session.identity = undefined;
    }));
  }

  async probe(
    snapshot: ControllerState,
    settings: AnalysisSettings,
    signal: AbortSignal,
  ): Promise<KataGoDiagnostic> {
    const deadline = AbortSignal.timeout(15_000);
    const cancellation = AbortSignal.any([signal, deadline]);
    const context = createAnalysisContext(snapshot, settings);
    if (!context.ok) return 'unsupported';
    let provider: KataGoProvider;
    try {
      cancellation.throwIfAborted();
      provider = await this.connect();
      if (!(await this.identify(cancellation))) return 'launcher';
    } catch {
      return deadline.aborted ? 'timeout' : this.#failure;
    }
    const request: AnalysisRequest = {
      id: `probe-0-${++this.#probe}`,
      providerId: provider.id,
      context: context.value,
      limits: { maxVisits: 4, maxPvLength: 2, includeOwnership: false },
    };
    try {
      cancellation.throwIfAborted();
      const result = await provider.analyze(request, {
        get cancelled() {
          return cancellation.aborted;
        },
        onCancel(listener) {
          cancellation.addEventListener('abort', listener, { once: true });
          return () => cancellation.removeEventListener('abort', listener);
        },
      });
      return normalizeAnalysisResult(request, result).ok ? 'ready' : 'engine';
    } catch (error) {
      if (deadline.aborted) return 'timeout';
      if (
        error instanceof AnalysisError &&
        (error.reason === 'unsupported' || error.reason === 'unsupported-history')
      )
        return 'unsupported';
      return this.#state === 'unavailable' ? this.#failure : 'engine';
    }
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
