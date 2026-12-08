export const KATAGO_PROBE_ID = 'probe-0-1';
export const KATAGO_PROBE_VISITS = 4;
export class KataGoPreflightError extends Error {}
const query = JSON.stringify({
  id: KATAGO_PROBE_ID,
  boardXSize: 9,
  boardYSize: 9,
  rules: 'japanese',
  komi: 6.5,
  initialStones: [],
  moves: [],
  analyzeTurns: [0],
  maxVisits: KATAGO_PROBE_VISITS,
  analysisPVLen: 2,
  includeOwnership: false,
  overrideSettings: { ignorePreRootHistory: false },
});

/** The stdio and WebSocket hosts use the same bounded query and final-result check. */
export async function checkKataGo(
  exchange: (line: string, signal: AbortSignal) => Promise<string>,
  signal?: AbortSignal,
  timeoutMs = 20_000,
) {
  const listeners = new AbortController();
  const timeout = setTimeout(
    () => listeners.abort(new KataGoPreflightError('KataGo preflight timed out.')),
    timeoutMs,
  );
  const stop = signal ? AbortSignal.any([signal, listeners.signal]) : listeners.signal;
  const cancelled = Promise.withResolvers<never>();
  const cancel = () => cancelled.reject(stop.reason);
  try {
    stop.throwIfAborted();
    stop.addEventListener('abort', cancel, { once: true });
    const data = await Promise.race([
      cancelled.promise,
      Promise.resolve().then(() => {
        stop.throwIfAborted();
        return exchange(query, stop);
      }),
    ]);
    let result;
    try {
      result = JSON.parse(data);
    } catch {
      throw new KataGoPreflightError('KataGo returned an invalid preflight result.');
    }
    if (
      result?.id === KATAGO_PROBE_ID &&
      result.turnNumber === 0 &&
      result.isDuringSearch !== true &&
      result.warning === undefined &&
      result.error === undefined &&
      result.rootInfo?.currentPlayer === 'B' &&
      Number.isFinite(result.rootInfo.winrate) &&
      result.rootInfo.winrate >= 0 &&
      result.rootInfo.winrate <= 1 &&
      Number.isFinite(result.rootInfo.scoreLead)
    )
      return;
  } finally {
    clearTimeout(timeout);
    stop.removeEventListener('abort', cancel);
    listeners.abort();
  }
  throw new KataGoPreflightError('KataGo returned an invalid preflight result.');
}
