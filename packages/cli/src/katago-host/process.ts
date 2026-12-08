import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams, SpawnOptionsWithoutStdio } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import { KataGoProvider } from '@0disoft/banora/katago';
import type { KataGoPerspective } from '@0disoft/banora/katago';
import { stopEngineProcess } from './shutdown.js';
import { EngineWriter } from './writer.js';
import { checkKataGo, KataGoPreflightError } from './preflight.js';

export interface KataGoProcessOptions {
  readonly binary: string;
  readonly model: string;
  readonly config: string;
  readonly cwd: string;
  readonly onStdinLine?: (line: string) => void;
  readonly onStdoutLine?: (line: string) => void;
  readonly onStderr?: (text: string) => void;
  readonly onDisconnect?: () => void;
}

export interface LocalKataGoOptions extends KataGoProcessOptions {
  readonly perspective: KataGoPerspective;
}

interface ProcessRuntime {
  spawn?: (
    command: string,
    args: readonly string[],
    options: SpawnOptionsWithoutStdio,
  ) => ChildProcessWithoutNullStreams;
  graceMs?: number;
  confirmationMs?: number;
}

/** Host-owned process, ordered writes, bounded stdout framing and confirmed shutdown. */
export function startKataGoProcess(options: KataGoProcessOptions, runtime: ProcessRuntime = {}) {
  if (
    ![options.binary, options.model, options.config, options.cwd].every(
      (value) => typeof value === 'string' && value.length > 0,
    )
  ) {
    throw TypeError('Supply engine/model/config/working paths');
  }
  const child = (runtime.spawn ?? spawn)(
    options.binary,
    ['analysis', '-model', options.model, '-config', options.config],
    {
      cwd: options.cwd,
      shell: false,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
  const decoder = new StringDecoder('utf8');
  const maxLine = 1_048_576;
  let buffer = '';
  let unavailable = false;
  let closing = false;
  let stopPromise: Promise<void> | undefined;
  let processClosed = false;
  const writer = new EngineWriter(
    (line) =>
      new Promise<void>((resolve, reject) => {
        if (unavailable || closing) {
          reject(new Error('Engine is closed'));
          return;
        }
        options.onStdinLine?.(line);
        child.stdin.write(line + '\n', 'utf8', (error) => (error ? reject(error) : resolve()));
      }),
    disconnect,
  );
  function disconnect(): void {
    if (unavailable) return;
    unavailable = true;
    writer.close();
    buffer = '';
    try {
      options.onDisconnect?.();
    } catch {
      // A host notification must not prevent process cleanup.
    }
    if (!processClosed)
      void stop().catch(() => {
        console.error('KataGo engine shutdown could not be confirmed.');
      });
  }
  function frame(text: string): void {
    buffer += text;
    let newline: number;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).replace(/\r$/, '');
      buffer = buffer.slice(newline + 1);
      if (line.length > maxLine) throw Error('Engine stdout line exceeds the limit');
      options.onStdoutLine?.(line);
    }
    if (buffer.length > maxLine + 1) throw Error('Engine stdout framing exceeds the limit');
  }
  child.stdout.on('data', (chunk: Buffer) => {
    try {
      frame(decoder.write(chunk));
    } catch {
      buffer = '';
      disconnect();
    }
  });
  child.stdout.once('end', () => {
    try {
      frame(decoder.end());
    } catch {
      /* EOF fails any pending work below. */
    }
    buffer = '';
    disconnect();
  });
  child.stderr.on('data', (chunk: Buffer) => {
    // Engine logs never enter receiveLine or the SDK's public error messages.
    try {
      options.onStderr?.(chunk.toString('utf8'));
    } catch {
      /* Host diagnostics are optional. */
    }
  });
  child.once('error', disconnect);
  child.stdin.on('error', disconnect);
  child.stdout.once('error', disconnect);
  child.stderr.once('error', disconnect);
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
    child.once('close', (code, signal) => {
      processClosed = true;
      disconnect();
      resolve({ code, signal });
    });
  });

  function stop(): Promise<void> {
    if (!stopPromise) {
      // Establish the single shutdown lease before disposal can call host code again.
      stopPromise = Promise.resolve().then(async () => {
        try {
          await stopEngineProcess(
            child,
            exited,
            writer.idle(),
            () => {
              closing = true;
              writer.close();
            },
            runtime.graceMs,
            runtime.confirmationMs,
          );
        } finally {
          closing = true;
          writer.close();
          buffer = '';
        }
      });
    }
    return stopPromise;
  }

  function sendLine(line: string) {
    if (unavailable || closing || stopPromise) return Promise.reject(new Error('Engine is closed'));
    return writer.sendLine(line);
  }
  return Object.freeze({ sendLine, exited, stop });
}

/** In-process host bridge for headless SDK consumers. */
export function startLocalKataGo(options: LocalKataGoOptions, runtime: ProcessRuntime = {}) {
  if (!['black', 'white', 'to-play'].includes(options.perspective))
    throw TypeError('Supply a reporting perspective');
  let probe: { reply(line: string): void; disconnect(): void } | undefined;
  let checking = false;
  const engine = startKataGoProcess(
    {
      ...options,
      onStdoutLine(line) {
        options.onStdoutLine?.(line);
        if (probe) {
          let during = false;
          try {
            during = JSON.parse(line)?.isDuringSearch === true;
          } catch {
            // Let the shared preflight report a malformed response.
          }
          if (!during) probe.reply(line);
          return;
        }
        provider.receiveLine(line);
      },
      onDisconnect() {
        probe?.disconnect();
        provider.fail();
        options.onDisconnect?.();
      },
    },
    runtime,
  );
  const provider = new KataGoProvider(engine, { perspective: options.perspective });
  return Object.freeze({
    provider,
    exited: engine.exited,
    async check(signal?: AbortSignal, timeoutMs?: number) {
      if (checking) throw new KataGoPreflightError('KataGo preflight is already running.');
      checking = true;
      try {
        await checkKataGo(
          (line) =>
            new Promise<string>((reply, reject) => {
              probe = {
                reply,
                disconnect: () =>
                  reject(new KataGoPreflightError('KataGo preflight disconnected.')),
              };
              void engine.sendLine(line).catch(reject);
            }),
          signal,
          timeoutMs,
        );
      } finally {
        probe = undefined;
        checking = false;
      }
    },
    stop() {
      provider.dispose();
      return engine.stop();
    },
  });
}
