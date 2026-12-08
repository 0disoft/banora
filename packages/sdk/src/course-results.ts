import { isCourseLineage } from './course-lineage.js';
import {
  COURSE_ARCHIVE_LIMITS,
  mergeCourseProgress,
  parseCourseProgress,
  progressKey,
  progressSummary,
} from './course-progress.js';
import type { PuzzleProgress } from './course-progress.js';
import type { CourseLearning, CourseLesson } from './course.js';

export const COURSE_RESULTS_LIMITS = Object.freeze({
  learners: 32,
  submissions: 256,
  perLearner: 8,
  bytes: 64 * 1024 * 1024,
  learnerId: 80,
});

export interface CourseResultLearner {
  /** Teacher-assigned label. Backups carry no verified identity. */
  readonly id: string;
  readonly submissions: readonly (string | Blob)[];
}

export type CourseSubmissionStatus = 'accepted' | 'other-course' | 'invalid' | 'limit';
export type CoursePuzzleResultStatus = 'matched' | 'changed' | 'unattempted';

interface LessonPuzzle {
  readonly chapter: string;
  readonly puzzle: string;
  readonly fingerprint: string;
}

export interface CourseResultsReport {
  readonly schemaVersion: 'banora.course-results/v1';
  readonly course: { readonly title: string; readonly scope: string; readonly edition: string };
  readonly puzzles: readonly (LessonPuzzle & {
    readonly chapterTitle: string;
    readonly title: string;
  })[];
  readonly learners: readonly {
    readonly id: string;
    readonly submissions: readonly CourseSubmissionStatus[];
    readonly removed: number;
    readonly results: readonly {
      readonly status: CoursePuzzleResultStatus;
      readonly correct: number;
      readonly incorrect: number;
      readonly hints: number;
    }[];
  }[];
}

export function isCourseLearnerId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value === value.trim() &&
    value.length > 0 &&
    value.length <= COURSE_RESULTS_LIMITS.learnerId &&
    // oxlint-disable-next-line eslint/no-control-regex -- Reports use single-line learner labels.
    !/[\u0000-\u001f\u007f-\u009f]/.test(value)
  );
}

const utf8 = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const editionScope = /^edition:[a-f0-9]{64}$/;
const puzzleId = ({ chapter, puzzle }: LessonPuzzle) => chapter + '/' + puzzle;

function checkLearners(learners: readonly CourseResultLearner[]) {
  if (!Array.isArray(learners) || learners.length > COURSE_RESULTS_LIMITS.learners)
    throw new RangeError('Too many course learners');
  const ids = new Set<string>();
  let bytes = 0;
  for (const learner of learners) {
    if (
      !isCourseLearnerId(learner?.id) ||
      ids.has(learner.id) ||
      !Array.isArray(learner.submissions)
    )
      throw new TypeError('Invalid or duplicate course learner');
    if (learner.submissions.length > COURSE_RESULTS_LIMITS.perLearner)
      throw new RangeError('Too many course submissions for a learner');
    ids.add(learner.id);
    for (const submission of learner.submissions as CourseResultLearner['submissions']) {
      if (typeof submission !== 'string' && !(submission instanceof Blob))
        throw new TypeError('Expected a lesson progress file');
      bytes +=
        typeof submission === 'string'
          ? submission.length > COURSE_ARCHIVE_LIMITS.bytes
            ? submission.length
            : utf8.encode(submission).byteLength
          : submission.size;
      if (bytes > COURSE_RESULTS_LIMITS.bytes)
        throw new RangeError('Course submissions are too large');
    }
  }
}

async function readSubmission(submission: string | Blob) {
  if (
    (typeof submission === 'string' ? submission.length : submission.size) >
    COURSE_ARCHIVE_LIMITS.bytes
  )
    throw new RangeError('Course submission is too large');
  return parseCourseProgress(
    typeof submission === 'string' ? submission : decoder.decode(await submission.arrayBuffer()),
  );
}

const totals = (item?: PuzzleProgress) => {
  const { correct, incorrect, hints } = progressSummary(item);
  return { correct, incorrect, hints };
};

export async function collectCourseResults(
  lesson: CourseLesson,
  learning: CourseLearning,
  learners: readonly CourseResultLearner[],
): Promise<CourseResultsReport> {
  checkLearners(learners);
  const scope = learning.lineage ?? 'edition:' + lesson.version;
  const puzzles = lesson.chapters.flatMap((chapter, index) =>
    chapter.puzzles.map((puzzle, at) => ({
      chapter: chapter.id,
      chapterTitle: chapter.title,
      puzzle: puzzle.id,
      title: puzzle.title,
      fingerprint: learning.fingerprints[index]![at]!,
    })),
  );
  const selected = new Set(puzzles.map(puzzleId));
  const rows = [];
  for (const learner of learners) {
    let items: readonly PuzzleProgress[] = [];
    const submissions: CourseSubmissionStatus[] = [];
    for (const submission of learner.submissions) {
      try {
        const incoming = await readSubmission(submission);
        if (incoming.course === scope) {
          items = mergeCourseProgress(items, incoming.items);
          submissions.push('accepted');
        } else {
          submissions.push(
            isCourseLineage(incoming.course) || editionScope.test(incoming.course)
              ? 'other-course'
              : 'invalid',
          );
        }
      } catch (error) {
        submissions.push(error instanceof RangeError ? 'limit' : 'invalid');
      }
    }
    const current = new Map<string, ReturnType<typeof totals>>();
    const history = new Set<string>();
    for (const item of items) {
      const result = totals(item);
      if (!result.correct && !result.incorrect && !result.hints) continue;
      current.set(progressKey(item), result);
      history.add(puzzleId(item));
    }
    const results = puzzles.map((key) => {
      const attempts = current.get(progressKey(key));
      const status: CoursePuzzleResultStatus = attempts
        ? 'matched'
        : history.has(puzzleId(key))
          ? 'changed'
          : 'unattempted';
      return { status, ...(attempts ?? totals()) };
    });
    const removed = [...history].filter((id) => !selected.has(id)).length;
    rows.push({ id: learner.id, submissions, removed, results });
  }
  return {
    schemaVersion: 'banora.course-results/v1',
    course: { title: lesson.title, scope, edition: lesson.version },
    puzzles,
    learners: rows,
  };
}
