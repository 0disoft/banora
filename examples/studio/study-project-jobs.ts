import {
  exportStudySnapshot,
  openStudyProject,
  serializeStudyProject,
  STUDY_PROJECT_LIMITS,
} from '@0disoft/banora/study-project';
import type { StudyProject } from '@0disoft/banora/study-project';
import type { RecordCheckpoint } from '@0disoft/banora/checkpoint';

export interface PreparedTeachingFiles {
  readonly bundle: Blob;
  readonly embed: Blob;
  readonly pages: readonly { name: string; file: Blob }[];
}

export type StudyJobInputs = {
  open: ArrayBuffer;
  save: StudyProject;
  publish: { project: StudyProject; reviewVerified: boolean };
};
export type StudyJobOutputs = {
  open: { project: StudyProject; puzzleIds: readonly string[] };
  save: Blob;
  publish: PreparedTeachingFiles;
};
export type StudyJob = {
  [Kind in keyof StudyJobInputs]: { kind: Kind; input: StudyJobInputs[Kind] };
}[keyof StudyJobInputs];
type Output = StudyJobOutputs[keyof StudyJobOutputs];
export type StudyJobReply =
  | { ok: true; value: Output }
  | { ok: false }
  | { checkpoint: RecordCheckpoint };

export async function prepareStudyJob(
  job: StudyJob,
  onCheckpoint?: (checkpoint: RecordCheckpoint) => void,
): Promise<Output> {
  const json = (text: string) => new Blob([text], { type: 'application/json' });
  if (job.kind === 'open') {
    if (job.input.byteLength > STUDY_PROJECT_LIMITS.bytes)
      throw RangeError('Study project too large');
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(job.input);
    const project = await openStudyProject(text, { onCheckpoint });
    const puzzleIds = project.puzzles.map(
      (puzzle) => JSON.parse(puzzle.replace(/^\uFEFF/, '')).id as string,
    );
    return { project, puzzleIds };
  }
  if (job.kind === 'save')
    return json(serializeStudyProject(await openStudyProject(serializeStudyProject(job.input))));
  const { project, reviewVerified } = job.input;
  // A validated archive still counts toward the project limit, but isn't in the materials.
  if (reviewVerified) serializeStudyProject(project);
  const materials = await exportStudySnapshot(
    reviewVerified ? { ...project, review: undefined } : project,
  );
  return {
    bundle: json(JSON.stringify(materials) + '\n'),
    embed: json(JSON.stringify(materials.embed) + '\n'),
    pages: (materials.book?.pages ?? []).map(({ name, text }) => ({
      name,
      file: new Blob([text], { type: 'image/svg+xml;charset=utf-8' }),
    })),
  };
}
