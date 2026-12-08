import { createHash } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import type { AnalysisEngineIdentity } from '@0disoft/banora/analysis';

export type EnginePaths = { binary: string; model: string; config: string };
type EngineFile = 'executable' | 'model' | 'configuration';

export class EngineFileError extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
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

/** Hash once, then recheck the revisions at the host's launch and save boundaries. */
export async function inspectKataGoFiles({ binary, model, config }: EnginePaths) {
  const files = await Promise.allSettled([
    fileIdentity(binary, 'executable'),
    fileIdentity(model, 'model'),
    fileIdentity(config, 'configuration'),
  ]);
  const failure = files.find((file) => file.status === 'rejected');
  return {
    failure: failure?.reason as EngineFileError | undefined,
    identity(): AnalysisEngineIdentity {
      const [executableSha256, modelSha256, configSha256] = files.map((file) => {
        if (file.status === 'rejected') throw file.reason;
        file.value.verify();
        return file.value.digest;
      });
      return {
        engine: 'KataGo',
        executableSha256: executableSha256!,
        modelSha256: modelSha256!,
        configSha256: configSha256!,
      };
    },
  };
}
