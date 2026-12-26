import { ENDPOINT } from './studio-protocol.js';
import { checkKataGo } from '../../packages/cli/src/katago-host/preflight.js';

// Bun's client supports handshake headers in addition to the browser constructor signature.
const LocalWebSocket = WebSocket as unknown as new (
  url: string,
  options: { headers: { Origin: string } },
) => WebSocket;

/** Exercise Studio's loopback transport with the shared readiness query. */
export async function checkStudioKataGo(address: string): Promise<void> {
  const { origin } = new URL(address);
  const socket = new LocalWebSocket(origin.replace('http:', 'ws:') + ENDPOINT, {
    headers: { Origin: origin },
  });
  try {
    await checkKataGo(
      (line, signal) =>
        new Promise<string>((resolve, reject) => {
          const options = { signal };
          socket.addEventListener('open', () => socket.send(line), options);
          socket.addEventListener('message', ({ data }) => resolve(data), options);
          socket.addEventListener(
            'error',
            () => reject(Error('KataGo preflight connection failed.')),
            options,
          );
          socket.addEventListener(
            'close',
            ({ reason }) => reject(Error(reason || 'KataGo preflight disconnected.')),
            options,
          );
        }),
    );
  } finally {
    socket.close();
  }
}
