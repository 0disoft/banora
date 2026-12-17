import type { CourseClassReport } from './course-class.js';
import { coursePublicationScope, isCoursePublication } from './course-publication.js';
import type { CoursePublication } from './course-publication.js';
import { progressKey } from './course-progress.js';

type Assignment = CourseClassReport['assignments'][number];
type Counts = Assignment['puzzles'][number]['cells'][number];
type Observation = {
  key: string;
  correct: number;
  incorrect: number;
  independent: number;
  hints: number;
};
type Event = { key: string; type: 'hint' | 'correct' | 'incorrect'; assisted: boolean };
const schema = 'banora.learning-summary/v1';

/** Only aggregate counts leave the player. No event identifiers, times or learner labels. */
export function learningSummary(publication: CoursePublication, events: readonly Event[]) {
  if (!isCoursePublication(publication) || !publication.assignmentId || events.length > 1000)
    throw new TypeError('Expected assigned lesson events');
  const cells = new Map<string, Observation>();
  for (const e of events) {
    const row = cells.get(e.key) ?? {
      key: e.key,
      correct: 0,
      incorrect: 0,
      independent: 0,
      hints: 0,
    };
    if (e.type === 'hint') row.hints++;
    else if (e.type === 'correct') {
      row.correct++;
      if (!e.assisted) row.independent++;
    } else if (e.type === 'incorrect') row.incorrect++;
    else throw new TypeError('Invalid event');
    cells.set(e.key, row);
  }
  return JSON.stringify({ schemaVersion: schema, publication, items: [...cells.values()] });
}

function observations(data: CourseClassReport, learner: number, files: readonly string[]) {
  if (files.length > data.assignments.length) throw new RangeError('Too many summaries');
  const result = new Map<number, Map<string, Observation>>();
  for (const file of files) {
    if (typeof file !== 'string' || file.length > 131072)
      throw new RangeError('Invalid summary size');
    const value = JSON.parse(file);
    if (
      value?.schemaVersion !== schema ||
      !isCoursePublication(value.publication) ||
      !value.publication.assignmentId ||
      !Array.isArray(value.items) ||
      Object.keys(value).length !== 3
    )
      throw new TypeError('Invalid summary');
    const scope = coursePublicationScope(value.publication);
    const index = data.assignments.findIndex(
      (a) => a.publication && coursePublicationScope(a.publication) === scope,
    );
    const assignment = data.assignments[index];
    if (!assignment || result.has(index) || value.items.length > assignment.puzzles.length)
      throw new TypeError('Unknown or duplicate assignment');
    const keys = new Map(assignment.puzzles.map((p) => [progressKey(p), p.cells[learner]!]));
    const cells = new Map<string, Observation>();
    let total = 0;
    for (const item of value.items) {
      const accepted = keys.get(item?.key);
      if (
        !accepted ||
        cells.has(item.key) ||
        Object.keys(item).length !== 5 ||
        ![item.correct, item.incorrect, item.hints, item.independent].every(
          (n) => Number.isSafeInteger(n) && n >= 0,
        ) ||
        item.correct > accepted.correct ||
        item.incorrect > accepted.incorrect ||
        item.hints > accepted.hints ||
        item.independent > item.correct ||
        !(item.correct + item.incorrect + item.hints)
      )
        throw new TypeError('Unmatched event counts');
      total += item.correct + item.incorrect + item.hints;
      if (total > 1000) throw new RangeError('Too many events');
      cells.set(item.key, item);
    }
    result.set(index, cells);
  }
  return result;
}

export type GrowthStatus =
  | 'baseline'
  | 'improved'
  | 'maintained'
  | 'stalled'
  | 'relapsed'
  | 'unattempted'
  | 'changed';
function classify(current: Counts, prior?: Counts): GrowthStatus {
  if (!current.correct && !current.incorrect) return 'unattempted';
  if (!prior || (!prior.correct && !prior.incorrect)) return 'baseline';
  if (current.correct) return prior.correct ? 'maintained' : 'improved';
  return prior.correct ? 'relapsed' : 'stalled';
}

/** Assignment input order is chronological. A changed grading starts a new series. */
export function courseGrowth(
  data: CourseClassReport,
  id: string,
  summaries: readonly string[] = [],
) {
  const learner = data.learners.indexOf(id);
  if (learner < 0) throw new TypeError('Unknown learner');
  const observed = observations(data, learner, summaries);
  const last = new Map<string, { assignment: number; fingerprint: string; cell: Counts }>();
  const rows = data.assignments.flatMap(({ publication, puzzles }, assignment) =>
    puzzles.map((p, puzzle) => {
      const cell = p.cells[learner]!;
      const key = JSON.stringify([publication?.courseId, p.chapter, p.puzzle]);
      const prior = publication?.assignmentId ? last.get(key) : undefined;
      const changed = !!prior && prior.fingerprint !== p.fingerprint;
      if (publication?.assignmentId)
        last.set(key, { assignment, fingerprint: p.fingerprint, cell });
      const status: GrowthStatus = changed ? 'changed' : classify(cell, prior?.cell);
      const event = observed.get(assignment)?.get(progressKey(p));
      return {
        assignment,
        puzzle,
        chapter: p.chapter,
        puzzleId: p.puzzle,
        fingerprint: p.fingerprint,
        previous: !changed && prior ? prior.assignment : null,
        status,
        cumulative: { ...cell },
        observed: event
          ? {
              correct: event.correct,
              incorrect: event.incorrect,
              hints: event.hints,
              independent: event.independent,
            }
          : null,
      };
    }),
  );
  return {
    schemaVersion: 'banora.course-growth/v1' as const,
    learner: id,
    publications: data.assignments.map((a) => a.publication),
    rows,
  };
}

export type Weakness = 'errors' | 'hints' | 'unsolved' | 'unattempted';
function reasons(c: Counts) {
  const values: Weakness[] = [];
  if (c.incorrect) values.push('errors');
  if (c.hints) values.push('hints');
  if (!c.correct) values.push(c.incorrect ? 'unsolved' : 'unattempted');
  return values;
}

/** Group puzzles with the same set of affected learners. A learner may belong to several groups. */
export function recommendSupplements(
  data: CourseClassReport,
  assignment: number,
  mode: 'individual' | 'group',
) {
  const source = data.assignments[assignment];
  if (!source || !['group', 'individual'].includes(mode)) throw new TypeError('Invalid assignment');
  const perPuzzle = source.puzzles.map((p) => p.cells.map(reasons));
  const groups = new Map<
    string,
    { learners: string[]; puzzles: { index: number; reasons: Weakness[] }[] }
  >();
  for (const [index, row] of perPuzzle.entries()) {
    const affected = row.flatMap((reasons, i) => (reasons.length ? [i] : []));
    const sets =
      mode === 'individual' ? affected.map((i) => [i]) : affected.length > 1 ? [affected] : [];
    for (const members of sets) {
      const key = members.join(',');
      const group = groups.get(key) ?? {
        learners: members.map((i) => data.learners[i]!),
        puzzles: [],
      };
      group.puzzles.push({ index, reasons: [...new Set(members.flatMap((i) => row[i]!))] });
      groups.set(key, group);
    }
  }
  return [...groups.values()];
}
