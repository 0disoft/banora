export const COURSE_PROGRESS_LIMITS = Object.freeze({
  bytes: 512 * 1024,
  items: 192,
  replicas: 24,
});

export const COURSE_ARCHIVE_LIMITS = Object.freeze({
  bytes: 16 * 1024 * 1024,
  items: 1024,
  replicas: 48,
});

const editionSchema = 'banora.lesson-progress/v1';
export const archiveSchema = 'banora.lesson-progress/v2';
export const publicationSchema = 'banora.lesson-progress/v3';
const identifier = /^[A-Za-z0-9_-]{1,64}$/;
const sha256 = /^[a-f0-9]{64}$/;
const replicaId = /^(?:[a-f0-9]{32}|legacy:[a-f0-9]{64})$/;
const day = 86_400_000;
const lastTime = 8_640_000_000_000_000 - 3 * day;
const utf8 = new TextEncoder();
const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const instant = (value: unknown): value is number => count(value) && value <= lastTime;
const sum = (left: number, right: number) => Math.min(Number.MAX_SAFE_INTEGER, left + right);

export type Outcome = 'correct' | 'incorrect';
export type ProgressEvent =
  | { readonly type: 'hint' }
  | {
      readonly type: Outcome;
      readonly assisted: boolean;
    };
export interface PuzzleProgressKey {
  readonly chapter: string;
  readonly puzzle: string;
  readonly fingerprint: string;
}
interface Attempt {
  readonly at: number;
  readonly outcome: Outcome;
  readonly assisted: boolean;
}
export interface ProgressReplica {
  readonly id: string;
  readonly correct: number;
  readonly incorrect: number;
  readonly hints: number;
  readonly last?: Attempt;
  readonly hintAt?: number;
}
export interface PuzzleProgress extends PuzzleProgressKey {
  readonly replicas: readonly ProgressReplica[];
}
export type CourseProgressFile = {
  readonly course: string;
  readonly items: readonly PuzzleProgress[];
} & (
  | {
      readonly schemaVersion: typeof editionSchema | typeof archiveSchema;
      readonly publication?: never;
    }
  | { readonly schemaVersion: typeof publicationSchema; readonly publication: CoursePublication }
);

export const progressKey = ({ chapter, puzzle, fingerprint }: PuzzleProgressKey) =>
  chapter + '/' + puzzle + '/' + fingerprint;

function fields(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => keys.includes(key))
  );
}

function badProgress(): never {
  throw new TypeError('Invalid lesson progress');
}

function readAttempt(value: unknown): Attempt | undefined {
  if (value === undefined) return;
  if (
    !fields(value, ['at', 'outcome', 'assisted']) ||
    !instant(value.at) ||
    (value.outcome !== 'correct' && value.outcome !== 'incorrect') ||
    typeof value.assisted !== 'boolean'
  )
    badProgress();
  return { at: value.at, outcome: value.outcome, assisted: value.assisted };
}

function readReplica(value: unknown): ProgressReplica {
  if (
    !fields(value, ['id', 'correct', 'incorrect', 'hints', 'last', 'hintAt']) ||
    typeof value.id !== 'string' ||
    !replicaId.test(value.id) ||
    !count(value.correct) ||
    !count(value.incorrect) ||
    !count(value.hints) ||
    (value.hintAt !== undefined && (!instant(value.hintAt) || !value.hints))
  )
    badProgress();
  const last = readAttempt(value.last);
  if (last && !value[last.outcome]) badProgress();
  if (value.id.startsWith('legacy:') && (last || value.hintAt !== undefined || value.hints))
    badProgress();
  return {
    id: value.id,
    correct: value.correct,
    incorrect: value.incorrect,
    hints: value.hints,
    ...(last && { last }),
    ...(value.hintAt !== undefined && { hintAt: value.hintAt }),
  };
}

export function readProgressItem(
  value: unknown,
  maximum: number = COURSE_ARCHIVE_LIMITS.replicas,
): PuzzleProgress {
  if (
    !fields(value, ['chapter', 'puzzle', 'fingerprint', 'replicas']) ||
    typeof value.chapter !== 'string' ||
    !identifier.test(value.chapter) ||
    typeof value.puzzle !== 'string' ||
    !identifier.test(value.puzzle) ||
    typeof value.fingerprint !== 'string' ||
    !sha256.test(value.fingerprint) ||
    !Array.isArray(value.replicas) ||
    !value.replicas.length ||
    value.replicas.length > maximum
  )
    badProgress();
  const replicas = value.replicas.map(readReplica);
  if (new Set(replicas.map(({ id }) => id)).size !== replicas.length) badProgress();
  return { chapter: value.chapter, puzzle: value.puzzle, fingerprint: value.fingerprint, replicas };
}

function checkBytes(text: string, maximum: number) {
  if (text.length > maximum || utf8.encode(text).byteLength > maximum)
    throw new RangeError('Lesson progress exceeds its file size limit');
}

export function parseCourseProgress(text: string, course?: string): CourseProgressFile {
  checkBytes(text, COURSE_ARCHIVE_LIMITS.bytes);
  const value: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (
    !fields(value, ['schemaVersion', 'course', 'items', 'publication']) ||
    (value.schemaVersion !== editionSchema &&
      value.schemaVersion !== archiveSchema &&
      value.schemaVersion !== publicationSchema) ||
    (value.schemaVersion === publicationSchema
      ? !isCoursePublication(value.publication) ||
        coursePublicationScope(value.publication) !== value.course
      : value.publication !== undefined) ||
    typeof value.course !== 'string' ||
    (course !== undefined && value.course !== course) ||
    !Array.isArray(value.items)
  )
    badProgress();
  const { schemaVersion } = value;
  const limits = schemaVersion === editionSchema ? COURSE_PROGRESS_LIMITS : COURSE_ARCHIVE_LIMITS;
  if (schemaVersion === editionSchema) checkBytes(text, limits.bytes);
  if (value.items.length > limits.items) throw new RangeError('Too many lesson progress entries');
  const items = value.items.map((item) => readProgressItem(item, limits.replicas));
  if (new Set(items.map(progressKey)).size !== items.length) badProgress();
  return schemaVersion === publicationSchema
    ? {
        schemaVersion,
        course: value.course,
        items,
        publication: value.publication as CoursePublication,
      }
    : { schemaVersion, course: value.course, items };
}

export function readCourseProgress(text: string, course: string): CourseProgressFile {
  const progress = parseCourseProgress(text, course);
  if ((progress.schemaVersion === publicationSchema) !== course.startsWith('publication:'))
    badProgress();
  return progress;
}

export function courseProgressFile(
  course: string | CoursePublication,
  items: readonly PuzzleProgress[],
  archive = false,
): CourseProgressFile {
  if (typeof course !== 'string')
    return {
      schemaVersion: publicationSchema,
      publication: course,
      course: coursePublicationScope(course),
      items,
    };
  return { schemaVersion: archive ? archiveSchema : editionSchema, course, items };
}

export function serializeCourseProgress(state: CourseProgressFile): string {
  const limits =
    state.schemaVersion === editionSchema ? COURSE_PROGRESS_LIMITS : COURSE_ARCHIVE_LIMITS;
  if (
    state.schemaVersion === publicationSchema &&
    state.course !== coursePublicationScope(state.publication)
  )
    badProgress();
  if (
    state.items.length > limits.items ||
    state.items.some(({ replicas }) => replicas.length > limits.replicas)
  )
    throw new RangeError('Lesson progress exceeds its file size limit');
  const text = JSON.stringify(state);
  checkBytes(text, limits.bytes);
  return text;
}

function compareAttempt(a: Attempt, b: Attempt) {
  return (
    a.at - b.at ||
    Number(a.outcome === 'incorrect') - Number(b.outcome === 'incorrect') ||
    Number(a.assisted) - Number(b.assisted)
  );
}

function latest(a?: Attempt, b?: Attempt) {
  return b && (!a || compareAttempt(a, b) < 0) ? b : a;
}

/** Different replica counters add. Copies of the same replica converge by max. */
export function mergeCourseProgress(
  previous: readonly PuzzleProgress[],
  incoming: readonly PuzzleProgress[],
): readonly PuzzleProgress[] {
  const items = new Map(previous.map((item) => [progressKey(item), item]));
  for (const item of incoming) {
    const key = progressKey(item);
    const replicas = new Map(items.get(key)?.replicas.map((replica) => [replica.id, replica]));
    for (const next of item.replicas) {
      const old = replicas.get(next.id);
      if (!old) {
        replicas.set(next.id, next);
        continue;
      }
      const last = latest(old.last, next.last);
      const hintAt = Math.max(old.hintAt ?? -1, next.hintAt ?? -1);
      replicas.set(next.id, {
        id: next.id,
        correct: Math.max(old.correct, next.correct),
        incorrect: Math.max(old.incorrect, next.incorrect),
        hints: Math.max(old.hints, next.hints),
        ...(last && { last }),
        ...(hintAt >= 0 && { hintAt }),
      });
    }
    if (replicas.size > COURSE_ARCHIVE_LIMITS.replicas)
      throw new RangeError('Too many lesson progress sources');
    items.set(key, { ...item, replicas: [...replicas.values()] });
  }
  if (items.size > COURSE_ARCHIVE_LIMITS.items)
    throw new RangeError('Too many lesson progress entries');
  return [...items.values()];
}

export function progressEvent(
  key: PuzzleProgressKey,
  existing: PuzzleProgress | undefined,
  id: string,
  event: ProgressEvent,
  now: number,
): PuzzleProgress {
  const before: ProgressReplica = existing?.replicas.find((replica) => replica.id === id) ?? {
    id,
    correct: 0,
    incorrect: 0,
    hints: 0,
  };
  if (!Number.isFinite(now)) throw new RangeError('Invalid progress timestamp');
  const at = Math.min(
    lastTime,
    Math.max(Math.trunc(now), (before.last?.at ?? 0) + 1, (before.hintAt ?? 0) + 1),
  );
  const replica =
    event.type === 'hint'
      ? { ...before, hints: sum(before.hints, 1), hintAt: at }
      : {
          ...before,
          [event.type]: sum(before[event.type], 1),
          last: { at, outcome: event.type, assisted: event.assisted },
        };
  const { chapter, puzzle, fingerprint } = key;
  return { chapter, puzzle, fingerprint, replicas: [replica] };
}

export function legacyProgress(text: string | null, version: string) {
  if (!text || text.length > 256 || !sha256.test(version)) return;
  try {
    const value = JSON.parse(text);
    if (count(value?.correct) && count(value?.incorrect) && (value.correct || value.incorrect))
      return {
        id: 'legacy:' + version,
        correct: value.correct,
        incorrect: value.incorrect,
        hints: 0,
      };
  } catch {
    // Invalid historical counts are ignored independently of the current log.
  }
}

export function progressSummary(item: PuzzleProgress | undefined) {
  let correct = 0;
  let incorrect = 0;
  let hints = 0;
  let last: Attempt | undefined;
  let hintAt = -1;
  for (const replica of item?.replicas ?? []) {
    correct = sum(correct, replica.correct);
    incorrect = sum(incorrect, replica.incorrect);
    hints = sum(hints, replica.hints);
    last = latest(last, replica.last);
    hintAt = Math.max(hintAt, replica.hintAt ?? -1);
  }
  const due =
    hintAt > (last?.at ?? -1)
      ? hintAt
      : last
        ? last.at + (last.outcome === 'incorrect' ? 0 : last.assisted ? day : 3 * day)
        : undefined;
  return { correct, incorrect, hints, last, hintAt, due };
}
import { coursePublicationScope, isCoursePublication } from './course-publication.js';
import type { CoursePublication } from './course-publication.js';
