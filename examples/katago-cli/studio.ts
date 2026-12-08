import { mkdir, realpath } from 'node:fs/promises';
import { createReadStream, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { resolve, sep } from 'node:path';
import type { ServerWebSocket } from 'bun';
import type { AnalysisEngineIdentity } from '@0disoft/banora/analysis';
import { startKataGoProcess } from './process.js';
import type { KataGoProcessOptions } from './process.js';
import { checkStudioKataGo } from './studio-preflight.js';
import { readStudioArguments, saveStudioProfile } from './studio-profiles.js';

const ENDPOINT = '/__banora/katago';
const MAX_LINE = 1_048_576;
const MAX_PENDING = 2;
const MAX_VISITS = 256;
const REQUEST_DEADLINE_MS = 120_000;
const QUERY_ID = /^(?:batch|review|probe|measure)-[0-9]+-[0-9]+$/;
const QUERY_FIELDS = new Set([
  'id',
  'boardXSize',
  'boardYSize',
  'rules',
  'komi',
  'initialStones',
  'initialPlayer',
  'moves',
  'analyzeTurns',
  'maxVisits',
  'analysisPVLen',
  'allowMoves',
  'includeOwnership',
  'overrideSettings',
  'whiteHandicapBonus',
]);

function validMoveRestriction(value: unknown): boolean {
  if (!Array.isArray(value) || value.length !== 1) return false;
  const rule = value[0];
  return (
    !!rule &&
    Object.keys(rule).length === 3 &&
    (rule.player === 'B' || rule.player === 'W') &&
    rule.untilDepth === 1 &&
    Array.isArray(rule.moves) &&
    rule.moves.length === 1 &&
    typeof rule.moves[0] === 'string' &&
    /^(?:[A-HJ-Z]{1,2}[1-9][0-9]?|pass)$/.test(rule.moves[0])
  );
}

type LaunchOptions = Pick<KataGoProcessOptions, 'binary' | 'model' | 'config' | 'cwd'>;
type Client = ServerWebSocket<undefined>;
type EngineFile = 'executable' | 'model' | 'configuration';
class EngineFileError extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

export function serveLocalStudio(
  directory: string,
  options: LaunchOptions,
  start = startKataGoProcess,
  provenance?: () => AnalysisEngineIdentity,
  port = 0,
  profile?: string,
) {
  const pending = new Map<string, { turn: number; timer: ReturnType<typeof setTimeout> }>();
  let connection: Client | undefined;
  let engine: ReturnType<typeof startKataGoProcess> | undefined;
  let closing: Promise<void> | undefined;
  const server = Bun.serve<undefined>({
    hostname: '127.0.0.1',
    port,
    async fetch(request, listener) {
      const address = `127.0.0.1:${listener.port}`;
      if (request.headers.get('host') !== address) return new Response(null, { status: 403 });
      const path = new URL(request.url).pathname;
      if (path === ENDPOINT) {
        if (request.method !== 'GET' || request.headers.get('origin') !== `http://${address}`)
          return new Response(null, { status: 403 });
        if (connection || closing) return new Response(null, { status: 409 });
        if (listener.upgrade(request, { data: undefined })) return;
        return new Response(null, { status: 426 });
      }
      if (request.method !== 'GET' && request.method !== 'HEAD')
        return new Response(null, { status: 405 });
      if (path === '/') return Response.redirect(`http://${address}/studio/?katago=local`);
      const name = path.endsWith('/') ? path + 'index.html' : path;
      if (!/^\/(?:studio\/index\.html|assets\/[\w./-]+)$/.test(name))
        return new Response(null, { status: 404 });
      let absolute: string;
      try {
        absolute = await realpath(resolve(directory, '.' + name));
      } catch {
        return new Response(null, { status: 404 });
      }
      if (!absolute.startsWith(directory + sep)) return new Response(null, { status: 404 });
      const file = Bun.file(absolute);
      if (!(await file.exists())) return new Response(null, { status: 404 });
      return new Response(request.method === 'HEAD' ? null : file, {
        headers: {
          'content-type': file.type,
          'x-content-type-options': 'nosniff',
          'cross-origin-resource-policy': 'same-origin',
        },
      });
    },
    websocket: {
      maxPayloadLength: MAX_LINE,
      backpressureLimit: 4 * MAX_LINE,
      closeOnBackpressureLimit: true,
      idleTimeout: 0,
      open(socket) {
        if (connection || closing) {
          socket.close(1013, 'Engine busy');
          return;
        }
        connection = socket;
      },
      message(socket, data) {
        if (connection !== socket || closing) return;
        try {
          if (typeof data !== 'string' || !data.length || /[\r\n]/.test(data))
            throw Error('Invalid framing');
          const request = JSON.parse(data);
          if (!request || typeof request.id !== 'string') throw Error('Invalid command');
          if (
            request.action === 'identify' &&
            request.id === 'banora-review-identity' &&
            Object.keys(request).length === 2
          ) {
            try {
              socket.send(
                JSON.stringify({
                  type: 'banora.review-engine/v1',
                  engine: provenance?.() ?? null,
                  profile,
                }),
              );
            } catch (error) {
              socket.close(
                1011,
                error instanceof EngineFileError ? error.reason : 'Engine files changed',
              );
            }
            return;
          }
          if (request.action === 'terminate') {
            const target = pending.get(request.terminateId);
            if (!target) return;
            if (!/^banora-katago-action-[0-9]+-[0-9]+$/.test(request.id))
              throw Error('Invalid action');
            forget(request.terminateId);
            const line = JSON.stringify({
              id: request.id,
              action: 'terminate',
              terminateId: request.terminateId,
              turnNumbers: [target.turn],
            });
            void engine?.sendLine(line).catch(() => socket.close(1011, 'Engine unavailable'));
            return;
          }
          if (
            !QUERY_ID.test(request.id) ||
            Object.keys(request).some((key) => !QUERY_FIELDS.has(key)) ||
            pending.has(request.id) ||
            pending.size >= MAX_PENDING ||
            !Array.isArray(request.moves) ||
            !Array.isArray(request.analyzeTurns) ||
            request.analyzeTurns.length !== 1 ||
            request.analyzeTurns[0] !== request.moves.length ||
            !Number.isInteger(request.maxVisits) ||
            request.maxVisits < 1 ||
            request.maxVisits >
              (request.id.startsWith('probe-')
                ? 4
                : request.id.startsWith('measure-')
                  ? 64
                  : MAX_VISITS) ||
            (request.id.startsWith('measure-')
              ? request.includeOwnership !== false || !validMoveRestriction(request.allowMoves)
              : request.allowMoves !== undefined)
          )
            throw Error('Unsupported query');
          if (!engine) {
            try {
              provenance?.();
              engine = start({
                ...options,
                onStdoutLine(line) {
                  const reply = JSON.parse(line);
                  if (!pending.has(reply?.id) || reply.isDuringSearch === true) return;
                  forget(reply.id);
                  if (socket.send(line) === 0) socket.close(1011, 'Response delivery failed');
                },
                onDisconnect: () => socket.close(1011, 'Engine unavailable'),
              });
            } catch (error) {
              socket.close(
                1011,
                error instanceof EngineFileError ? error.reason : 'Engine unavailable',
              );
              return;
            }
          }
          pending.set(request.id, {
            turn: request.moves.length,
            timer: setTimeout(() => socket.close(1011, 'Engine timed out'), REQUEST_DEADLINE_MS),
          });
          void engine
            .sendLine(
              JSON.stringify({
                ...request,
                overrideSettings: { ignorePreRootHistory: false },
              }),
            )
            .catch(() => socket.close(1011, 'Engine unavailable'));
        } catch {
          socket.close(1008, 'Unsupported KataGo command');
        }
      },
      close(socket) {
        if (connection === socket) void disconnect();
      },
    },
  });
  function forget(id: string): boolean {
    const entry = pending.get(id);
    if (!entry) return false;
    clearTimeout(entry.timer);
    return pending.delete(id);
  }
  function disconnect(): Promise<void> {
    if (closing) return closing;
    connection = undefined;
    for (const id of pending.keys()) forget(id);
    const active = engine;
    engine = undefined;
    if (!active) return Promise.resolve();
    closing = active
      .stop()
      .catch(() => {
        console.error('KataGo engine shutdown could not be confirmed.');
        void server.stop(true);
      })
      .finally(() => {
        closing = undefined;
      });
    return closing;
  }
  return {
    url: `http://127.0.0.1:${server.port}/studio/?katago=local`,
    async stop() {
      const stopped = server.stop(true);
      await disconnect();
      await stopped;
    },
  };
}

async function fileIdentity(path: string, label: EngineFile) {
  const revision = () => {
    const file = statSync(path, { bigint: true });
    if (!file.isFile()) throw Error();
    return [file.dev, file.ino, file.size, file.mtimeNs, file.ctimeNs].join(':');
  };
  try {
    const initial = revision();
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(path)) hash.update(chunk);
    const verify = () => {
      try {
        if (revision() === initial) return;
      } catch {
        // A file removed after startup also invalidates its engine identity.
      }
      throw new EngineFileError('Engine files changed');
    };
    verify();
    return { digest: hash.digest('hex'), verify };
  } catch {
    throw new EngineFileError(`Engine ${label} unavailable`);
  }
}

if (import.meta.main) {
  try {
    const root = resolve(import.meta.dirname, '../..');
    const cwd = resolve(root, '.tmp/studio-katago');
    const {
      paths,
      port,
      directory: profiles,
      profile,
      save,
      check,
    } = await readStudioArguments(process.argv.slice(2), {
      config: resolve(import.meta.dirname, 'analysis.cfg'),
      directory: resolve(homedir(), '.banora', 'katago-profiles'),
    });
    const { binary, model, config } = paths;
    await mkdir(cwd, { recursive: true });
    const directory = await realpath(resolve(root, 'dist/examples'));
    const files = await Promise.allSettled([
      fileIdentity(binary, 'executable'),
      fileIdentity(model, 'model'),
      fileIdentity(config, 'configuration'),
    ]);
    const unavailable = files.find((file) => file.status === 'rejected');
    if (unavailable && (save || check)) throw unavailable.reason;
    if (unavailable) console.error(unavailable.reason.message);
    if (save && !check) await saveStudioProfile(profiles, save, paths);
    const launch = serveLocalStudio(
      directory,
      { binary, model, cwd, config },
      startKataGoProcess,
      () => {
        const [binaryFile, modelFile, configFile] = files.map((file) => {
          if (file.status === 'rejected') throw file.reason;
          file.value.verify();
          return file.value.digest;
        });
        return {
          engine: 'KataGo',
          executableSha256: binaryFile!,
          modelSha256: modelFile!,
          configSha256: configFile!,
        };
      },
      check ? 0 : port,
      profile,
    );
    if (check) {
      try {
        await checkStudioKataGo(launch.url);
        if (save) await saveStudioProfile(profiles, save, paths);
        console.log(JSON.stringify({ ok: true, profile: profile ?? null, maxVisits: 4 }));
      } finally {
        await launch.stop();
      }
    } else {
      console.log(launch.url);
      const stop = () => {
        void launch.stop().catch(() => {
          process.exitCode = 1;
        });
      };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Studio could not start.');
    process.exitCode = 1;
  }
}
