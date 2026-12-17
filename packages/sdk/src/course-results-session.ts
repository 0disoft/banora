import { checkLearners, readSubmission } from './course-results.js';
import type { CourseResultLearner, CourseResultsReport } from './course-results.js';
import type { CourseAssignmentReport } from './course-assignment-results.js';

type Report = CourseResultsReport | CourseAssignmentReport;
type FileInput = string | Blob;
type Parsed = Awaited<ReturnType<typeof readSubmission>>;

export interface CourseResultsSession<T extends Report> {
  /** Supply the complete current roster, preserving the original Blob references. */
  update(learners: readonly CourseResultLearner[]): Promise<T>;
  /** Forget all learners and files, including pending updates. */
  clear(): void;
}

export function resultSession<T extends Report>(
  collect: (learners: readonly CourseResultLearner[], read: typeof readSubmission) => Promise<T>,
  copy: (report: T) => T = structuredClone,
): CourseResultsSession<T> {
  type Entry = { files: readonly FileInput[]; row: Report['learners'][number] };
  let rows = new Map<string, Entry>();
  let files = new Map<FileInput, Parsed>();
  let template: T | undefined;
  let generation = 0;
  return {
    clear() {
      generation++;
      rows.clear();
      files.clear();
    },
    async update(input) {
      checkLearners(input);
      const roster = input.map(({ id, submissions }) => ({ id, submissions: [...submissions] }));
      const token = ++generation;
      const next = new Map<string, Entry>();
      const retained = new Map<FileInput, Parsed>();
      const changed: CourseResultLearner[] = [];
      for (const learner of roster) {
        const old = rows.get(learner.id);
        if (
          old &&
          old.files.length === learner.submissions.length &&
          // Another read of the same Blob can succeed after this row failed.
          old.row.submissions.every((entry) => {
            const status = typeof entry === 'string' ? entry : entry.status;
            return status !== 'invalid' && status !== 'limit';
          }) &&
          learner.submissions.every((f, i) => f === old.files[i] && files.has(f))
        )
          next.set(learner.id, old);
        else changed.push(learner);
        for (const file of learner.submissions) {
          const parsed = files.get(file);
          if (parsed) retained.set(file, parsed);
        }
      }
      // Rebuild changed learners from scratch so removing a replica can lower its maxima.
      // A failed file is retried on the next update, including transient read errors.
      const report =
        changed.length || !template
          ? await collect(changed, async (file) => {
              const parsed = retained.get(file) ?? (await readSubmission(file));
              retained.set(file, parsed);
              return parsed;
            })
          : template;
      if (token !== generation) throw new Error('Course results update superseded');
      for (const [index, learner] of changed.entries()) {
        next.set(learner.id, { files: learner.submissions, row: report.learners[index]! });
      }
      const result = copy({
        ...report,
        learners: roster.map(({ id }) => next.get(id)!.row),
      }) as T;
      template = { ...report, learners: [] };
      rows = next;
      files = retained;
      return result;
    },
  };
}
