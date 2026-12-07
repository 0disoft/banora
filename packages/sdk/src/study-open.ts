import type {
  CheckpointPreparation,
  RecordCheckpointPreview,
  RecordController,
} from './controller.js';
import type { CheckpointWire } from './record-import-wire.js';
import { canUseRecordWorker, controllerImports } from './record-import.js';
import { readStudyImport, STUDY_PROJECT_LIMITS } from './study-project.js';
import type { StudyProject } from './study-project.js';
import type { SgfLimits } from './sgf.js';

export type StudyOpenRequest = {
  kind: 'study';
  input: ArrayBuffer | StudyProject;
  limits: Partial<SgfLimits>;
  allowUnverifiedReview: boolean;
};
export type StudyOpenReply =
  | { kind: 'checkpoint'; checkpoint: CheckpointWire }
  | { kind: 'study'; study: StudyAttachments }
  | { kind: 'invalid' };

type StudyAttachments = Omit<PreparedStudyProject, 'preview' | 'project'> & {
  project: Omit<StudyProject, 'checkpoint'>;
};

export interface PreparedStudyProject {
  readonly project: StudyProject;
  readonly puzzleIds: readonly string[];
  readonly positionMoves: readonly number[];
  readonly reviewVerified: boolean;
  readonly preview: RecordCheckpointPreview;
}

/** Validate without changing the controller. Only the owner can apply the resulting preview. */
export async function prepareStudyProjectAsync(
  controller: RecordController,
  input: ArrayBuffer | StudyProject,
  {
    signal,
    transfer = false,
    allowUnverifiedReview = false,
  }: { signal?: AbortSignal; transfer?: boolean; allowUnverifiedReview?: boolean } = {},
): Promise<PreparedStudyProject> {
  const imports = controllerImports.get(controller);
  if (!imports) throw Error('RecordController is disposed');
  const operation = imports.signal(signal);
  operation.throwIfAborted();
  const issue = imports.checkpointIssuer();
  if (!canUseRecordWorker()) {
    const { study, parsed, replay, dirty } = await readStudyImport(input, imports.limits, {
      allowUnverifiedReview,
    });
    operation.throwIfAborted();
    const prepared = issue(parsed, replay, { dirty });
    if (!prepared.ok) throw Error('Study project preview is stale');
    return { ...study, preview: prepared.preview };
  }
  if (input instanceof ArrayBuffer && input.byteLength > STUDY_PROJECT_LIMITS.bytes)
    throw RangeError('Study project too large');
  const worker = new Worker(new URL('./study-open-worker.ts', import.meta.url), { type: 'module' });
  const finished = new AbortController();
  const decodeSignal = AbortSignal.any([operation, finished.signal]);
  let abort: (() => void) | undefined;
  let preview: Promise<CheckpointPreparation> | undefined;
  try {
    const study = await new Promise<StudyAttachments>((resolve, reject) => {
      abort = () => reject(operation.reason);
      const fail = () => reject(Error('Study project worker failed'));
      operation.addEventListener('abort', abort, { once: true });
      worker.addEventListener('message', ({ data }: MessageEvent<StudyOpenReply>) => {
        if (data.kind === 'checkpoint') {
          // Rebuild the preview in slices while the worker validates the remaining attachments.
          preview = imports.decodeCheckpoint(data.checkpoint, decodeSignal, issue);
          void preview.catch(reject);
        } else if (data.kind === 'study') resolve(data.study);
        else reject(Error('Invalid study project'));
      });
      worker.addEventListener('error', fail, { once: true });
      worker.addEventListener('messageerror', fail, { once: true });
      const owned = input instanceof ArrayBuffer && !transfer ? input.slice(0) : input;
      worker.postMessage(
        {
          kind: 'study',
          input: owned,
          limits: imports.limits,
          allowUnverifiedReview,
        } satisfies StudyOpenRequest,
        owned instanceof ArrayBuffer ? [owned] : [],
      );
    });
    const prepared = await preview;
    if (!prepared?.ok) throw Error('Study project preview is stale');
    const {
      project: { schemaVersion, title, ...content },
      ...references
    } = study;
    const project = Object.freeze({
      schemaVersion,
      title,
      checkpoint: prepared.preview.checkpoint,
      ...content,
    });
    return { ...references, project, preview: prepared.preview };
  } finally {
    finished.abort();
    if (abort) operation.removeEventListener('abort', abort);
    worker.terminate();
  }
}
