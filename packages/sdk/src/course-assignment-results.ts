import { resultSession } from './course-results-session.js';
import { coursePublicationScope } from './course-publication.js';
import type { CoursePublication } from './course-publication.js';
import { checkLearners, courseResultPuzzles, readSubmission } from './course-results.js';
import type { CourseResultLearner } from './course-results.js';
import { mergeCourseProgress, progressKey, progressSummary } from './course-progress.js';
import type { PuzzleProgress } from './course-progress.js';
import type { CourseLearning, CourseLesson } from './course.js';
import { COURSE_PACKAGE_LIMITS } from './course-package.js';

export const COURSE_ASSIGNMENT_LIMITS = Object.freeze({
  assignments: 8,
  courseBytes: 2 * COURSE_PACKAGE_LIMITS.fileBytes,
});

type AssignmentStatus = 'historical' | 'other-publication' | 'invalid' | 'limit';
type AssignmentSubmission =
  | { readonly status: 'accepted'; readonly assignment: number }
  | { readonly status: AssignmentStatus };
type AssignmentCell = {
  readonly puzzle: number;
  readonly correct: number;
  readonly incorrect: number;
  readonly hints: number;
};

export interface CourseAssignmentReport {
  readonly schemaVersion: 'banora.assignment-results/v1';
  readonly assignments: readonly {
    readonly publication: CoursePublication;
    readonly title: string;
    readonly puzzles: ReturnType<typeof courseResultPuzzles>;
  }[];
  readonly learners: readonly {
    readonly id: string;
    readonly submissions: readonly AssignmentSubmission[];
    /** Sparse per-assignment rows, in the same order as assignments. */
    readonly results: readonly (readonly AssignmentCell[])[];
  }[];
  readonly comparisons: readonly {
    readonly courseId: string;
    readonly chapter: string;
    readonly puzzle: string;
    readonly grading: readonly {
      readonly fingerprint: string;
      readonly entries: readonly { readonly assignment: number; readonly puzzle: number }[];
    }[];
  }[];
}

type AssignmentOutput = { readonly lesson: CourseLesson; readonly learning: CourseLearning };

export async function collectAssignmentResults(
  outputs: readonly AssignmentOutput[],
  learners: readonly CourseResultLearner[],
  read = readSubmission,
): Promise<CourseAssignmentReport> {
  return prepareAssignmentCollector(outputs)(learners, read);
}

export function assignmentResultsSession(outputs: readonly AssignmentOutput[]) {
  const collect = prepareAssignmentCollector(outputs);
  return resultSession<CourseAssignmentReport>(collect, (report) => ({
    ...structuredClone({ ...report, learners: [] }),
    learners: report.learners.map((row) => ({
      id: row.id,
      submissions: row.submissions.map((entry) => ({ ...entry })),
      results: row.results.map((cells) => cells.map((cell) => ({ ...cell }))),
    })),
  }));
}

function prepareAssignmentCollector(outputs: readonly AssignmentOutput[]) {
  const assignments = outputs.map(({ lesson, learning }) => {
    if (!learning.publication?.assignmentId)
      throw new TypeError('Each course must identify a published assignment');
    return {
      publication: learning.publication,
      title: lesson.title,
      puzzles: courseResultPuzzles(lesson, learning),
    };
  });
  const scopes = new Map(
    assignments.map(({ publication }, index) => [coursePublicationScope(publication), index]),
  );
  if (scopes.size !== assignments.length) throw new TypeError('Duplicate published assignment');
  const historicalScopes = new Set(
    outputs.flatMap(({ lesson, learning }) => [
      'edition:' + lesson.version,
      ...(learning.lineage ? [learning.lineage] : []),
    ]),
  );
  const selections = assignments.map(
    ({ puzzles }) => new Map(puzzles.map((puzzle, index) => [progressKey(puzzle), index])),
  );

  type Comparison = CourseAssignmentReport['comparisons'][number];
  type Entry = Comparison['grading'][number]['entries'][number];
  const groups = new Map<
    string,
    { courseId: string; chapter: string; puzzle: string; grading: Map<string, Entry[]> }
  >();
  assignments.forEach(({ publication: { courseId }, puzzles }, assignment) => {
    puzzles.forEach(({ chapter, puzzle, fingerprint }, index) => {
      const key = JSON.stringify([courseId, chapter, puzzle]);
      let group = groups.get(key);
      if (!group) {
        group = { courseId, chapter, puzzle, grading: new Map() };
        groups.set(key, group);
      }
      let entries = group.grading.get(fingerprint);
      if (!entries) group.grading.set(fingerprint, (entries = []));
      entries.push({ assignment, puzzle: index });
    });
  });
  const comparisons = Array.from(groups.values(), ({ grading, ...group }) => ({
    ...group,
    grading: Array.from(grading, ([fingerprint, entries]) => ({ fingerprint, entries })),
  }));
  return async (
    learners: readonly CourseResultLearner[],
    read = readSubmission,
  ): Promise<CourseAssignmentReport> => {
    checkLearners(learners);
    const rows: CourseAssignmentReport['learners'][number][] = [];
    for (const learner of learners) {
      const items: (readonly PuzzleProgress[])[] = assignments.map(() => []);
      const submissions: AssignmentSubmission[] = [];
      for (const file of learner.submissions) {
        try {
          const incoming = await read(file);
          const assignment = incoming.publication ? scopes.get(incoming.course) : undefined;
          if (assignment === undefined) {
            submissions.push({
              status:
                !incoming.publication && historicalScopes.has(incoming.course)
                  ? 'historical'
                  : 'other-publication',
            });
            continue;
          }
          const selected = selections[assignment]!;
          const matched = incoming.items.filter((item) => selected.has(progressKey(item)));
          const previous = items[assignment]!;
          items[assignment] = previous.length ? mergeCourseProgress(previous, matched) : matched;
          submissions.push({ status: 'accepted', assignment });
        } catch (error) {
          submissions.push({ status: error instanceof RangeError ? 'limit' : 'invalid' });
        }
      }
      const results = items.map((rows, assignment) => {
        const selected = selections[assignment]!;
        const cells: AssignmentCell[] = [];
        for (const row of rows) {
          const { correct, incorrect, hints } = progressSummary(row);
          if (correct || incorrect || hints)
            cells.push({ puzzle: selected.get(progressKey(row))!, correct, incorrect, hints });
        }
        return cells.sort((left, right) => left.puzzle - right.puzzle);
      });
      rows.push({ id: learner.id, submissions, results });
    }
    return {
      schemaVersion: 'banora.assignment-results/v1',
      assignments,
      learners: rows,
      comparisons,
    };
  };
}
