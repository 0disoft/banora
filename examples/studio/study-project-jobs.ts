import {
  exportStudySnapshot,
  openStudyProject,
  serializeStudyProject,
} from '@0disoft/banora/study-project';
import type { StudyProject } from '@0disoft/banora/study-project';
import type { CourseCheckIssue, CourseDeltaError } from '@0disoft/banora/course';
import type { CourseJobInputs, CourseJobOutputs, createCourseJobs } from './course-jobs.js';

export interface PreparedTeachingFiles {
  readonly bundle: Blob;
  readonly embed: Blob;
  readonly pages: readonly { name: string; file: Blob }[];
}

export type StudyJobInputs = CourseJobInputs & {
  save: StudyProject;
  publish: { project: StudyProject; reviewVerified: boolean };
};
export type StudyJobOutputs = CourseJobOutputs & {
  save: Blob;
  publish: PreparedTeachingFiles;
};
export type StudyJob = {
  [Kind in keyof StudyJobInputs]: { kind: Kind; input: StudyJobInputs[Kind] };
}[keyof StudyJobInputs];
type Output = StudyJobOutputs[keyof StudyJobOutputs];
export type StudyCourseIssue =
  | CourseCheckIssue
  | { code: CourseDeltaError['code']; chapter?: never };
export type StudyJobReply = { ok: true; value: Output } | { ok: false; issue?: StudyCourseIssue };

export function createStudyJobRunner() {
  let course: Promise<ReturnType<typeof createCourseJobs>> | undefined;
  async function prepareStudyJob(job: StudyJob): Promise<Output> {
    const json = (text: string) => new Blob([text], { type: 'application/json' });
    if (job.kind === 'save')
      return json(serializeStudyProject(await openStudyProject(serializeStudyProject(job.input))));
    if (job.kind !== 'publish') {
      course ??= import('./course-jobs.js').then(({ createCourseJobs }) => createCourseJobs());
      return (await course)(job);
    }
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
  return async (job: StudyJob): Promise<StudyJobReply> => {
    try {
      return { ok: true, value: await prepareStudyJob(job) };
    } catch (error) {
      if (job.kind === 'save' || job.kind === 'publish') return { ok: false };
      const { CourseDeltaError, getCourseIssue } = await import('@0disoft/banora/course');
      return {
        ok: false,
        issue: error instanceof CourseDeltaError ? { code: error.code } : getCourseIssue(error),
      };
    }
  };
}
