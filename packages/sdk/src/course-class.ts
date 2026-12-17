import type { CourseResultsReport } from './course-results.js';
import type { CourseAssignmentReport } from './course-assignment-results.js';
import type { CoursePublication } from './course-publication.js';

interface Counts {
  readonly correct: number;
  readonly incorrect: number;
  readonly hints: number;
}
type Puzzle = CourseResultsReport['puzzles'][number];

export interface CourseClassReport {
  readonly schemaVersion: 'banora.course-class/v1';
  readonly learners: readonly string[];
  readonly assignments: readonly {
    readonly title: string;
    readonly publication?: CoursePublication;
    readonly puzzles: readonly (Puzzle &
      Counts & {
        /** One entry per roster label, in input order. */
        readonly cells: readonly Counts[];
        readonly attempted: number;
        readonly unattempted: number;
        readonly attemptRate: number | null;
        readonly correctRate: number | null;
      })[];
  }[];
}

function summarize(puzzle: Puzzle, values: readonly (Counts | undefined)[]) {
  let correct = 0n,
    incorrect = 0n,
    hints = 0n,
    attempted = 0;
  const cells = values.map((value) => {
    const { correct: c = 0, incorrect: i = 0, hints: h = 0 } = value ?? {};
    if (c || i) attempted++;
    correct += BigInt(c);
    incorrect += BigInt(i);
    hints += BigInt(h);
    return { correct: c, incorrect: i, hints: h };
  });
  const count = (total: bigint) => Math.min(Number.MAX_SAFE_INTEGER, Number(total));
  return {
    ...puzzle,
    cells,
    correct: count(correct),
    incorrect: count(incorrect),
    hints: count(hints),
    attempted,
    unattempted: cells.length - attempted,
    attemptRate: cells.length ? attempted / cells.length : null,
    correctRate: correct + incorrect ? Number(correct) / Number(correct + incorrect) : null,
  };
}

/** Summarize already merged SDK results without joining grades across publications. */
export function summarizeCourseClass(
  report: CourseResultsReport | CourseAssignmentReport,
): CourseClassReport {
  const learners = report.learners.map((row) => row.id);
  const schemaVersion = 'banora.course-class/v1' as const;
  if (report.schemaVersion === 'banora.assignment-results/v1') {
    return {
      schemaVersion,
      learners,
      assignments: report.assignments.map(({ title, publication, puzzles }, index) => {
        const rows = report.learners.map(
          (row) => new Map(row.results[index]!.map((cell) => [cell.puzzle, cell])),
        );
        return {
          title,
          publication,
          puzzles: puzzles.map((puzzle, i) =>
            summarize(
              puzzle,
              rows.map((row) => row.get(i)),
            ),
          ),
        };
      }),
    };
  }
  const { title, publication } = report.course;
  return {
    schemaVersion,
    learners,
    assignments: [
      {
        title,
        ...(publication && { publication }),
        puzzles: report.puzzles.map((puzzle, i) =>
          summarize(
            puzzle,
            report.learners.map((row) => row.results[i]),
          ),
        ),
      },
    ],
  };
}
