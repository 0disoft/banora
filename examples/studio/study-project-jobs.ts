import {
  exportStudyProject,
  openStudyProject,
  serializeStudyProject,
  STUDY_PROJECT_LIMITS,
} from '@0disoft/banora/study-project';
import type { StudyProject } from '@0disoft/banora/study-project';

export interface PreparedTeachingFiles {
  readonly bundle: Blob;
  readonly embed: Blob;
  readonly pages: readonly { name: string; file: Blob }[];
}

export type StudyJobInputs = {
  open: ArrayBuffer;
  save: StudyProject;
  publish: StudyProject;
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
export type StudyJobReply = { ok: true; value: Output } | { ok: false };

export async function prepareStudyJob(job: StudyJob): Promise<Output> {
  const json = (text: string) => new Blob([text], { type: 'application/json' });
  if (job.kind === 'open') {
    if (job.input.byteLength > STUDY_PROJECT_LIMITS.bytes)
      throw RangeError('Study project too large');
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(job.input);
    const project = await openStudyProject(text);
    const puzzleIds = project.puzzles.map(
      (puzzle) => JSON.parse(puzzle.replace(/^\uFEFF/, '')).id as string,
    );
    return { project, puzzleIds };
  }
  const text = serializeStudyProject(job.input);
  if (job.kind === 'save') return json(serializeStudyProject(await openStudyProject(text)));
  const materials = await exportStudyProject(text);
  return {
    bundle: json(JSON.stringify(materials) + '\n'),
    embed: json(JSON.stringify(materials.embed) + '\n'),
    pages: (materials.book?.pages ?? []).map(({ name, text }) => ({
      name,
      file: new Blob([text], { type: 'image/svg+xml;charset=utf-8' }),
    })),
  };
}
