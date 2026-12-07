// Bun's client supports handshake headers in addition to the browser constructor signature.
const LocalWebSocket = WebSocket as unknown as new (
  url: string,
  options: { headers: { Origin: string } },
) => WebSocket;

/** Exercise the same loopback transport, file checks and lazy process launch as Studio. */
export async function checkStudioKataGo(address: string): Promise<void> {
  const url = new URL(address);
  const socket = new LocalWebSocket(url.origin.replace('http:', 'ws:') + '/__banora/katago', {
    headers: { Origin: url.origin },
  });
  try {
    await new Promise<void>((accept, reject) => {
      const listeners = new AbortController();
      const event = { signal: listeners.signal };
      const finish = (error?: string) => {
        listeners.abort();
        clearTimeout(timer);
        if (error) reject(Error(error));
        else accept();
      };
      const timer = setTimeout(() => finish('KataGo preflight timed out.'), 20_000);
      socket.addEventListener(
        'open',
        () => {
          socket.send(
            JSON.stringify({
              id: 'probe-0-1',
              boardXSize: 9,
              boardYSize: 9,
              rules: 'japanese',
              komi: 6.5,
              initialStones: [],
              moves: [],
              analyzeTurns: [0],
              maxVisits: 4,
              analysisPVLen: 2,
              includeOwnership: false,
            }),
          );
        },
        event,
      );
      socket.addEventListener(
        'message',
        ({ data }) => {
          try {
            const reply = JSON.parse(data);
            if (
              reply.id === 'probe-0-1' &&
              reply.turnNumber === 0 &&
              reply.rootInfo?.currentPlayer === 'B' &&
              Number.isFinite(reply.rootInfo.winrate) &&
              Number.isFinite(reply.rootInfo.scoreLead)
            )
              finish();
            else finish('KataGo returned an invalid preflight result.');
          } catch {
            finish('KataGo returned an invalid preflight result.');
          }
        },
        event,
      );
      socket.addEventListener('error', () => finish('KataGo preflight connection failed.'), event);
      socket.addEventListener(
        'close',
        ({ reason }) => finish(reason || 'KataGo preflight disconnected.'),
        event,
      );
    });
  } finally {
    socket.close();
  }
}
