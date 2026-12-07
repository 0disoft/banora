import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';

export type EnginePaths = { binary: string; model: string; config: string };
type StudioArguments = {
  paths: EnginePaths;
  port: number;
  profile?: string;
  save?: string;
  directory: string;
  check: boolean;
};

const usage =
  'Usage: bun run studio:katago <engine-path> <model-path> [--config <path>] [--port <0-65535>] [--save-profile <name>] | --profile <name> [--port <0-65535>]. Either form accepts --profiles <directory> and --check.';
const namePattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/;
const schemaVersion = 'banora.local-katago-profile/v1';
const pathFor = (directory: string, name: string) =>
  resolve(directory, 'profile-' + name + '.json');

export async function readStudioArguments(
  args: readonly string[],
  defaults: { config: string; directory: string },
): Promise<StudioArguments> {
  let index = 0;
  let paths: EnginePaths | undefined;
  if (args[0] && !args[0].startsWith('--')) {
    if (!args[1] || args[1].startsWith('--')) throw Error(usage);
    paths = { binary: resolve(args[0]), model: resolve(args[1]), config: defaults.config };
    index = 2;
  }
  let port = 8239;
  let directory = defaults.directory;
  let profile: string | undefined;
  let save: string | undefined;
  const seen = new Set<string>();
  for (; index < args.length; index++) {
    const flag = args[index]!;
    if (seen.has(flag)) throw Error(usage);
    seen.add(flag);
    if (flag === '--check') continue;
    const value = args[++index];
    if (!value || value.startsWith('--')) throw Error(usage);
    if (flag === '--config' && paths) paths.config = resolve(value);
    else if (flag === '--port' && /^\d{1,5}$/.test(value) && Number(value) <= 65535)
      port = Number(value);
    else if (flag === '--profiles') directory = resolve(value);
    else if (flag === '--profile' && !paths && namePattern.test(value)) profile = value;
    else if (flag === '--save-profile' && paths && namePattern.test(value)) save = value;
    else throw Error(usage);
  }
  if (!paths && profile) {
    try {
      const file = Bun.file(pathFor(directory, profile));
      if (file.size > 32_768) throw Error();
      const value = await file.json();
      if (
        value?.schemaVersion !== schemaVersion ||
        ![value.binary, value.model, value.config].every(
          (path) =>
            typeof path === 'string' &&
            path.length <= 8192 &&
            isAbsolute(path) &&
            !path.includes('\0'),
        )
      )
        throw Error();
      paths = { binary: value.binary, model: value.model, config: value.config };
    } catch {
      throw Error('KataGo profile is missing, unreadable, or invalid.');
    }
  }
  if (!paths) throw Error(usage);
  return { paths, port, directory, profile: profile ?? save, save, check: seen.has('--check') };
}

export async function saveStudioProfile(directory: string, name: string, paths: EnginePaths) {
  if (!namePattern.test(name)) throw Error('Invalid KataGo profile name.');
  const target = pathFor(directory, name);
  const temporary = resolve(directory, '.profile-' + randomUUID() + '.tmp');
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeFile(temporary, JSON.stringify({ schemaVersion, ...paths }), {
      flag: 'wx',
      mode: 0o600,
    });
    await rename(temporary, target);
  } catch {
    throw Error('Could not save the local KataGo profile.');
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}
