import type { AnalysisProvider } from '@0disoft/banora/analysis';
import { EngineFileError } from './katago-host/identity.js';
import { KataGoPreflightError } from './katago-host/preflight.js';
import { startLocalKataGo } from './katago-host/process.js';
import type { LocalKataGoOptions } from './katago-host/process.js';

export class ReviewEngineError extends Error {}

export function createReviewEngine(options: LocalKataGoOptions, verify: () => unknown) {
  const deadline = 120_000;
  let active: ReturnType<typeof startLocalKataGo> | undefined;
  let health: AbortController | undefined;
  let shutdownError: ReviewEngineError | undefined;

  async function stop() {
    if (shutdownError) throw shutdownError;
    const engine = active;
    active = undefined;
    try {
      await engine?.stop();
    } catch {
      shutdownError = new ReviewEngineError('KataGo shutdown could not be confirmed.');
      throw shutdownError;
    }
  }

  async function connect(signal: AbortSignal) {
    signal.throwIfAborted();
    verify();
    if (!active || health?.signal.aborted) {
      await stop();
      signal.throwIfAborted();
      const connection = new AbortController();
      health = connection;
      const fail = (message: string) => connection.abort(new ReviewEngineError(message));
      try {
        active = startLocalKataGo({
          ...options,
          onDisconnect: () => fail('KataGo disconnected.'),
        });
        await active.check(signal);
        verify();
      } catch (error) {
        await stop();
        // check() uses bounded protocol messages; spawn or filesystem errors can carry host data.
        if (error instanceof EngineFileError) throw error;
        if (error instanceof KataGoPreflightError) throw new ReviewEngineError(error.message);
        throw new ReviewEngineError('KataGo readiness check failed.');
      }
    }
    const engine = active;
    const connection = health!;
    const provider: AnalysisProvider = {
      id: engine.provider.id,
      async analyze(request, cancellation) {
        const timer = setTimeout(() => {
          connection.abort(new ReviewEngineError('KataGo analysis timed out.'));
        }, deadline);
        try {
          return await engine.provider.analyze(request, cancellation);
        } finally {
          clearTimeout(timer);
        }
      },
    };
    return { provider, health: connection.signal };
  }

  return { connect, stop };
}
