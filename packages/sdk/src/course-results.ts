import { isCourseLineage } from './course-lineage.js';
import { coursePublicationScope } from './course-publication.js';
import type { CoursePublication } from './course-publication.js';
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

export type CourseSubmissionStatus =
  | 'accepted'
  | 'historical'
  | 'other-assignment'
  | 'other-edition'
  | 'other-course'
  | 'invalid'
  | 'limit';
export type CoursePuzzleResultStatus = 'matched' | 'changed' | 'unattempted';

interface LessonPuzzle {
  readonly chapter: string;
  readonly puzzle: string;
  readonly fingerprint: string;
}

export interface CourseResultsReport {
  readonly schemaVersion: 'banora.course-results/v1' | 'banora.course-results/v2';
  readonly course: {
    readonly title: string;
    readonly scope: string;
    readonly edition: string;
    readonly publication?: CoursePublication;
  };
  readonly puzzles: readonly (LessonPuzzle & {
    readonly chapterTitle: string;
    readonly title: string;
  })[];
  readonly learners: readonly {
    readonly id: string;
    readonly submissions: readonly CourseSubmissionStatus[];
    readonly removed: number;
    readonly historical?: {
      readonly items: number;
      readonly correct: number;
      readonly incorrect: number;
      readonly hints: number;
    };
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

export function checkLearners(learners: readonly CourseResultLearner[]) {
  if (!Array.isArray(learners) || learners.length > COURSE_RESULTS_LIMITS.learners)
    throw new RangeError('Too many course learners');
  const ids = new Set<string>();
  let bytes = 0;
  let buffer: Uint8Array | undefined;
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
      if (typeof submission !== 'string') bytes += submission.size;
      else {
        // Even files reported as "limit" count toward the roster's UTF-8 budget.
        if (submission.length > COURSE_RESULTS_LIMITS.bytes - bytes)
          throw new RangeError('Course submissions are too large');
        buffer ??= new Uint8Array(64 * 1024);
        for (let offset = 0; offset < submission.length && bytes <= COURSE_RESULTS_LIMITS.bytes;) {
          // One extra code unit keeps a surrogate pair at the buffer boundary intact.
          const { read, written } = utf8.encodeInto(
            submission.slice(offset, offset + buffer.length + 1),
            buffer,
          );
          offset += read;
          bytes += written;
        }
      }
      if (bytes > COURSE_RESULTS_LIMITS.bytes)
        throw new RangeError('Course submissions are too large');
    }
  }
}

export async function readSubmission(submission: string | Blob) {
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

export function courseResultPuzzles(
  lesson: CourseLesson,
  learning: CourseLearning,
): CourseResultsReport['puzzles'] {
  return lesson.chapters.flatMap((chapter, index) =>
    chapter.puzzles.map((puzzle, at) => ({
      chapter: chapter.id,
      chapterTitle: chapter.title,
      puzzle: puzzle.id,
      title: puzzle.title,
      fingerprint: learning.fingerprints[index]![at]!,
    })),
  );
}

export async function collectCourseResults(
  lesson: CourseLesson,
  learning: CourseLearning,
  learners: readonly CourseResultLearner[],
  read = readSubmission,
): Promise<CourseResultsReport> {
  checkLearners(learners);
  const publication = learning.publication;
  const legacyEdition = 'edition:' + lesson.version;
  const scope = publication
    ? coursePublicationScope(publication)
    : (learning.lineage ?? legacyEdition);
  const puzzles = courseResultPuzzles(lesson, learning);
  const selected = new Set(puzzles.map(puzzleId));
  const selectedKeys = new Set(puzzles.map(progressKey));
  const rows = [];
  for (const learner of learners) {
    let items: readonly PuzzleProgress[] = [];
    let historical: readonly PuzzleProgress[] = [];
    const submissions: CourseSubmissionStatus[] = [];
    for (const submission of learner.submissions) {
      try {
        const incoming = await read(submission);
        const submitted = incoming.publication;
        if (incoming.course === scope && Boolean(submitted) === Boolean(publication)) {
          const selectedItems = publication
            ? incoming.items.filter((item) => selectedKeys.has(progressKey(item)))
            : incoming.items;
          items = mergeCourseProgress(items, selectedItems);
          submissions.push('accepted');
        } else if (
          publication &&
          !submitted &&
          (incoming.course === learning.lineage || incoming.course === legacyEdition)
        ) {
          historical = mergeCourseProgress(historical, incoming.items);
          submissions.push('historical');
        } else if (publication && submitted?.courseId === publication.courseId) {
          submissions.push(
            submitted.editionId !== publication.editionId ? 'other-edition' : 'other-assignment',
          );
        } else {
          submissions.push(
            submitted || isCourseLineage(incoming.course) || editionScope.test(incoming.course)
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
    const historicalTotals = historical.reduce(
      (sum, item) => {
        const attempts = totals(item);
        return {
          items: sum.items + 1,
          correct: sum.correct + attempts.correct,
          incorrect: sum.incorrect + attempts.incorrect,
          hints: sum.hints + attempts.hints,
        };
      },
      { items: 0, correct: 0, incorrect: 0, hints: 0 },
    );
    rows.push({
      id: learner.id,
      submissions,
      removed,
      results,
      ...(publication && { historical: historicalTotals }),
    });
  }
  return {
    schemaVersion: publication ? 'banora.course-results/v2' : 'banora.course-results/v1',
    course: {
      title: lesson.title,
      scope,
      edition: publication?.editionId ?? lesson.version,
      ...(publication && { publication }),
    },
    puzzles,
    learners: rows,
  };
}
