import { positionRecord } from './position-record.js';
import type { ControllerState } from './controller.js';
import { isCourseLineage } from './course-lineage.js';
import {
  coursePackageSchema,
  isCoursePackageFile,
  readCoursePackageFile,
  readCoursePackageParts,
  writeCoursePackageFile,
} from './course-package.js';
import { stageCourseDelta, writeCourseDelta } from './course-delta.js';
import type { CoursePackage, CoursePackageChapter, CoursePackageSource } from './course-package.js';
import type { CoursePublication } from './course-publication.js';
import { compareCourseEvidence } from './course-revision.js';
import type {
  CourseEditionEvidence,
  CoursePublicationRecord,
  CourseRevisionImpact,
} from './course-revision.js';
import { coursePuzzleFingerprint } from './course-puzzle-identity.js';
import { collectCourseResults } from './course-results.js';
import { COURSE_ASSIGNMENT_LIMITS, collectAssignmentResults } from './course-assignment-results.js';
import type { CourseAssignmentReport } from './course-assignment-results.js';
import type { CourseResultLearner, CourseResultsReport } from './course-results.js';
import type { CompiledPuzzle } from './puzzle-authoring.js';
import type { PuzzleDefinition } from './puzzle-types.js';
import { serializeSgf } from './sgf.js';
import { STUDY_PROJECT_LIMITS, withStudySource } from './study-project.js';

const encoder = new TextEncoder();
const courseSchema = 'banora.course/v1';
const chapterId = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const digestPattern = /^[0-9a-f]{64}$/;
export { isCourseLineage } from './course-lineage.js';
export { COURSE_PACKAGE_LIMITS, isCoursePackageFile } from './course-package.js';
export { COURSE_DELTA_LIMITS, CourseDeltaError, isCourseDeltaFile } from './course-delta.js';
export type { CoursePackage, CoursePackageManifest } from './course-package.js';
export { coursePublicationScope, isCoursePublication } from './course-publication.js';
export type { CoursePublication } from './course-publication.js';
export {
  COURSE_HISTORY_LIMITS,
  isCoursePublicationRecord,
  mergeCourseHistory,
  readCourseHistory,
  serializeCourseHistory,
} from './course-revision.js';
export type { CoursePublicationRecord, CourseRevisionImpact } from './course-revision.js';
export {
  parseCourseProgress,
  courseProgressFile,
  serializeCourseProgress,
} from './course-progress.js';
export type { CourseProgressFile } from './course-progress.js';
export { COURSE_RESULTS_LIMITS, isCourseLearnerId } from './course-results.js';
export { COURSE_ASSIGNMENT_LIMITS } from './course-assignment-results.js';
export type { CourseAssignmentReport } from './course-assignment-results.js';
export type {
  CourseResultLearner,
  CourseResultsReport,
  CoursePuzzleResultStatus,
  CourseSubmissionStatus,
} from './course-results.js';
const bundleBytes = 64 * 1024 * 1024;
const lineageBytes = ',"lineage":""'.length + 36;

export const COURSE_LIMITS = Object.freeze({
  bytes: bundleBytes,
  fileBytes: bundleBytes + lineageBytes,
  lessonBytes: 12 * 1024 * 1024,
  chapters: 12,
  sourceBytes: STUDY_PROJECT_LIMITS.bytes,
  title: STUDY_PROJECT_LIMITS.title,
  positions: STUDY_PROJECT_LIMITS.positions,
  puzzles: STUDY_PROJECT_LIMITS.puzzles,
});

export interface CourseSelection {
  /** Zero-based indexes into the exact stored source, in lesson order. */
  readonly positions: readonly number[];
  /** Authored, case-sensitive puzzle IDs in lesson order. */
  readonly puzzles: readonly string[];
}

export interface CourseChapter extends CourseSelection {
  readonly id: string;
  readonly title: string;
  readonly source: string;
  readonly sourceSha256: string;
}

export interface CourseBundle {
  readonly schemaVersion: typeof courseSchema;
  readonly title: string;
  readonly chapters: readonly CourseChapter[];
  /** Persist this identity across revisions of the same course. */
  readonly lineage?: string;
}

export interface CourseChapterDetails {
  readonly positions: readonly { readonly moveNumber: number; readonly caption?: string }[];
  readonly puzzles: readonly { readonly id: string; readonly title: string }[];
}

interface CoursePuzzleIdentity {
  readonly id: string;
  readonly title: string;
  readonly fingerprint: string;
}

export interface CourseRevisionComparison {
  readonly continuity: 'same-course' | 'different-course' | 'edition-only';
  readonly puzzles: readonly {
    readonly chapterId: string;
    readonly chapterTitle: string;
    readonly puzzleId: string;
    readonly puzzleTitle: string;
    readonly status: 'retained' | 'reset' | 'edition-only' | 'added' | 'removed';
  }[];
}

interface LessonDiagram {
  readonly moveNumber: number;
  readonly caption?: string;
  readonly comment: string;
  readonly sgf: string;
}

interface LessonChapter {
  readonly id: string;
  readonly title: string;
  readonly positions: readonly LessonDiagram[];
  readonly puzzles: readonly PuzzleDefinition[];
}

export interface CourseLesson {
  readonly schemaVersion: 'banora.course-lesson/v1';
  readonly version: string;
  readonly title: string;
  readonly chapters: readonly LessonChapter[];
}

export type CourseLearning = {
  readonly lineage?: string;
  readonly fingerprints: readonly (readonly string[])[];
} & (
  | { readonly schemaVersion: 'banora.course-learning/v1'; readonly publication?: never }
  | { readonly schemaVersion: 'banora.course-learning/v2'; readonly publication: CoursePublication }
);

interface CourseOutput {
  readonly lesson: CourseLesson;
  readonly learning: CourseLearning;
}

export interface CourseSourceChapter extends Omit<CourseChapter, 'source'> {
  readonly source: Blob;
  /** Stable position IDs for this verified source, in source order. */
  readonly positionIds?: readonly string[];
}

export interface CourseSourceDraft extends Pick<CourseBundle, 'title' | 'lineage'> {
  readonly chapters: readonly CourseSourceChapter[];
  readonly courseId?: string;
  readonly assignmentId?: string;
}

export interface InspectedCourseChapter extends CourseSourceChapter {
  readonly details: CourseChapterDetails;
}

export interface InspectedCourseDraft extends CourseSourceDraft {
  readonly chapters: readonly InspectedCourseChapter[];
}

export type CourseCheckIssue = {
  readonly code:
    | 'invalid-course'
    | 'course-limit'
    | 'source-limit'
    | 'source-changed'
    | 'invalid-study'
    | 'invalid-selection'
    | 'empty-selection'
    | 'lesson-limit';
  readonly chapter?: string;
};

export type CourseCheck =
  | { readonly ok: false; readonly issue: CourseCheckIssue }
  | {
      readonly ok: true;
      readonly title: string;
      readonly chapters: readonly { id: string; positions: number; puzzles: number }[];
      readonly lesson: PreparedCourseLesson;
    };

const courseIssues = new WeakMap<Error, CourseCheckIssue>();

function reportIssue(issue: CourseCheckIssue, error: Error) {
  if (courseIssues.has(error)) return error;
  courseIssues.set(error, issue);
  return error;
}

/** Return the input issue attached by the course reader or compiler. */
export function getCourseIssue(error: unknown): CourseCheckIssue | undefined {
  return error instanceof Error ? courseIssues.get(error) : undefined;
}

/** A lesson issued by a compiler in this runtime. */
export interface PreparedCourseLesson {
  readonly version: string;
  readonly publication?: CoursePublication;
}

const details = new WeakMap<CourseChapter, CourseChapterDetails>();
const preparedLessons = new WeakMap<PreparedCourseLesson, CourseOutput>();
const publicationRecords = new WeakMap<PreparedCourseLesson, CoursePublicationRecord>();

/** Return the exact study references used to prepare this publication. */
export function coursePublicationRecord(
  lesson: PreparedCourseLesson,
): CoursePublicationRecord | undefined {
  return publicationRecords.get(lesson);
}

function fields(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => keys.includes(key))
  );
}

function title(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && value.length <= COURSE_LIMITS.title;
}

function bounded(text: unknown, maximum: number): Uint8Array<ArrayBuffer> {
  if (typeof text !== 'string' || text.length > maximum)
    throw new RangeError('Course data exceeds its size limit');
  const bytes = encoder.encode(text);
  if (bytes.byteLength > maximum) throw new RangeError('Course data exceeds its size limit');
  return bytes;
}

async function digest(bytes: Uint8Array<ArrayBuffer>) {
  return new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
}

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

function parseChapter(value: unknown): CourseChapter {
  if (
    !fields(value, ['id', 'title', 'source', 'sourceSha256', 'positions', 'puzzles']) ||
    typeof value.id !== 'string' ||
    !chapterId.test(value.id) ||
    !title(value.title) ||
    typeof value.source !== 'string' ||
    typeof value.sourceSha256 !== 'string' ||
    !digestPattern.test(value.sourceSha256) ||
    !Array.isArray(value.positions) ||
    value.positions.length > COURSE_LIMITS.positions ||
    !value.positions.every((index) => Number.isSafeInteger(index) && index >= 0) ||
    new Set(value.positions).size !== value.positions.length ||
    !Array.isArray(value.puzzles) ||
    value.puzzles.length > COURSE_LIMITS.puzzles ||
    !value.puzzles.every((id) => typeof id === 'string' && id.length <= 64) ||
    new Set(value.puzzles).size !== value.puzzles.length
  ) {
    const id = typeof value === 'object' && value !== null && 'id' in value ? value.id : undefined;
    throw reportIssue(
      {
        code: 'invalid-course',
        ...(typeof id === 'string' && chapterId.test(id) && { chapter: id }),
      },
      new TypeError('Invalid course chapter'),
    );
  }
  return Object.freeze({
    id: value.id,
    title: value.title,
    source: value.source,
    sourceSha256: value.sourceSha256,
    positions: Object.freeze([...value.positions]),
    puzzles: Object.freeze([...value.puzzles]),
  });
}

function parseCourse(text: string, verifiedBytes?: number): CourseBundle {
  try {
    const bytes = verifiedBytes ?? bounded(text, COURSE_LIMITS.fileBytes).byteLength;
    let value: unknown;
    try {
      value = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch (error) {
      if (bytes > COURSE_LIMITS.bytes) throw new RangeError('Course data exceeds its size limit');
      throw error;
    }
    const course = readCourse(value);
    if (!course.lineage && bytes > COURSE_LIMITS.bytes)
      throw new RangeError('Course data exceeds its size limit');
    return course;
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    throw reportIssue(
      { code: error instanceof RangeError ? 'course-limit' : 'invalid-course' },
      error,
    );
  }
}

function readCourse(value: unknown): CourseBundle {
  if (
    !fields(value, ['schemaVersion', 'title', 'chapters', 'lineage']) ||
    value.schemaVersion !== courseSchema ||
    (value.lineage !== undefined && !isCourseLineage(value.lineage)) ||
    !title(value.title) ||
    !Array.isArray(value.chapters) ||
    !value.chapters.length ||
    value.chapters.length > COURSE_LIMITS.chapters
  )
    throw reportIssue({ code: 'invalid-course' }, new TypeError('Invalid course bundle'));
  const chapters = value.chapters.map(parseChapter);
  if (new Set(chapters.map(({ id }) => id.toLowerCase())).size !== chapters.length)
    throw reportIssue({ code: 'invalid-course' }, new TypeError('Duplicate course chapter ID'));
  return Object.freeze({
    schemaVersion: courseSchema,
    title: value.title,
    chapters: Object.freeze(chapters),
    ...(value.lineage && { lineage: value.lineage }),
  });
}

type ChapterOptions = CourseSelection & { readonly id: string; readonly title?: string };

const describePosition = (moveNumber: number, caption: string | undefined) => ({
  moveNumber,
  ...(caption !== undefined && { caption }),
});

function courseDiagram(state: ControllerState, caption: string | undefined): LessonDiagram {
  return {
    ...describePosition(state.position.moveNumber, caption),
    comment: state.node.properties.C?.join('\n') ?? '',
    sgf: serializeSgf(positionRecord(state, false)),
  };
}

function courseSelectionExists(
  chapter: CourseSelection,
  positions: number,
  puzzles: { has(id: string): boolean },
) {
  return (
    chapter.positions.every((index) => index < positions) &&
    chapter.puzzles.every((id) => puzzles.has(id))
  );
}

async function compileChapter(
  source: string,
  options: ChapterOptions,
  output: 'details' | 'lesson' | 'identities',
  restored?: CourseChapter,
) {
  const selected = output === 'details' ? undefined : new Set(options.puzzles);
  return withCourseSource(
    source,
    options.id,
    restored?.sourceSha256,
    { capturePuzzle: selected && ((id) => selected.has(id)) },
    async ({ sha256, text }, compiled, project, controller, puzzles, nodeIds) => {
      const chapter =
        restored ??
        parseChapter({
          ...options,
          title: options.title ?? project.title,
          source: text,
          sourceSha256: sha256,
        });
      const definitions = new Map(puzzles.map(({ definition }) => [definition.id, definition]));
      requireSelection(chapter, project.positions.length, definitions);
      if (output === 'details') {
        details.set(
          chapter,
          Object.freeze({
            positions: Object.freeze(
              project.positions.map((_, index) =>
                Object.freeze(
                  describePosition(
                    controller.inspectNode(nodeIds[index]!)!.position.moveNumber,
                    project.positions[index]!.caption,
                  ),
                ),
              ),
            ),
            puzzles: Object.freeze(
              puzzles.map(({ definition }) =>
                Object.freeze({ id: definition.id, title: definition.title }),
              ),
            ),
          }),
        );
        return { chapter };
      }
      const fingerprints = () =>
        Promise.all(chapter.puzzles.map((id) => coursePuzzleFingerprint(compiled.get(id)!)));
      if (output === 'identities') {
        const hashes = await fingerprints();
        return {
          chapter,
          identities: chapter.puzzles.map((id, index): CoursePuzzleIdentity => ({
            id,
            title: definitions.get(id)!.title,
            fingerprint: hashes[index]!,
          })),
        };
      }
      requireMaterial(chapter);
      const lesson: LessonChapter = {
        id: chapter.id,
        title: chapter.title,
        positions: chapter.positions.map((index) =>
          courseDiagram(
            controller.inspectNode(nodeIds[index]!)!,
            project.positions[index]!.caption,
          ),
        ),
        puzzles: chapter.puzzles.map((id) => definitions.get(id)!),
      };
      return { chapter, lesson, fingerprints: await fingerprints() };
    },
  );
}

/** Bind explicit selections to the provided study v1 text. Call again on replacement. */
export async function createCourseChapter(
  source: string,
  options: ChapterOptions,
): Promise<CourseChapter> {
  return (await compileChapter(source, options, 'details')).chapter;
}

export function getCourseChapterDetails(chapter: CourseChapter): CourseChapterDetails {
  const value = details.get(chapter);
  if (!value) throw new TypeError('Open or create the course chapter before inspecting it');
  return value;
}

/** Serialize the legacy inline format without modifying its study text. */
export function serializeLegacyCourseBundle(bundle: CourseBundle): string {
  if (bundle.lineage !== undefined && !isCourseLineage(bundle.lineage))
    throw reportIssue({ code: 'invalid-course' }, new TypeError('Invalid course lineage'));
  const text = JSON.stringify(bundle);
  try {
    bounded(text, bundle.lineage ? COURSE_LIMITS.fileBytes : COURSE_LIMITS.bytes);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw reportIssue({ code: 'course-limit' }, error);
  }
  return text;
}

/** Validate every source digest, project and exact selection before returning. */
export async function openLegacyCourseBundle(text: string): Promise<CourseBundle> {
  const course = parseCourse(text);
  for (const chapter of course.chapters)
    await compileChapter(chapter.source, chapter, 'details', chapter);
  return course;
}

export function serializeCourseBundle(bundle: CoursePackage): Promise<Blob>;
/** @deprecated Use serializeLegacyCourseBundle to write inline JSON explicitly. */
export function serializeCourseBundle(bundle: CourseBundle): string;
export function serializeCourseBundle(
  bundle: CoursePackage | CourseBundle,
): Promise<Blob> | string {
  if ('schemaVersion' in bundle) return serializeLegacyCourseBundle(bundle);
  const file = writeCoursePackageFile(bundle);
  return new CourseLessonCompiler().readPackage(file).then(() => file);
}

export function openCourseBundle(input: Blob): Promise<CoursePackage>;
/** @deprecated Use openLegacyCourseBundle to read inline JSON explicitly. */
export function openCourseBundle(input: string): Promise<CourseBundle>;
export function openCourseBundle(input: Blob | string): Promise<CoursePackage | CourseBundle> {
  return typeof input === 'string'
    ? openLegacyCourseBundle(input)
    : new CourseLessonCompiler().readPackage(input);
}

/** Build the portable format from a verified draft, retaining each original source byte. */
export function createCoursePackage(input: CourseSourceDraft): Promise<Blob> {
  return new CourseLessonCompiler().savePackage(input);
}

/** Create an update between two verified packages of the same course. */
export function createCourseDelta(base: Blob, target: Blob): Promise<Blob> {
  return new CourseLessonCompiler().createDelta(base, target);
}

/** Return an independent full package after verifying the base and every source. */
export function applyCourseDelta(base: Blob, update: Blob): Promise<Blob> {
  return new CourseLessonCompiler().applyDelta(base, update);
}

/** Migrate an inline course as a separate file. Retain the original for rollback. */
export async function migrateCourseBundle(input: Blob | string): Promise<Blob> {
  if (input instanceof Blob && (await isCoursePackageFile(input)))
    throw new TypeError('Expected an inline v1 course');
  const compiler = new CourseLessonCompiler();
  return compiler.savePackage(await compiler.open(input));
}

/** Export only the authoring data representable in v0.20. Publication identity is v1.0-only. */
export async function exportLegacyCourseBundle(input: Blob): Promise<string> {
  const compiler = new CourseLessonCompiler();
  return compiler.saveLegacy(await compiler.open(input));
}

async function getChapterIdentities(
  chapter: CourseChapter,
): Promise<readonly CoursePuzzleIdentity[]> {
  return (await compileChapter(chapter.source, chapter, 'identities', chapter)).identities!;
}

/** Suggest selected puzzle IDs whose validated grading is unchanged in a replacement chapter. */
export async function matchingCoursePuzzles(previous: CourseChapter, replacement: CourseChapter) {
  const before = await getChapterIdentities(previous);
  const after = new Map(
    (await getChapterIdentities(replacement)).map((puzzle) => [puzzle.id, puzzle]),
  );
  return before
    .filter(({ id, fingerprint }) => after.get(id)?.fingerprint === fingerprint)
    .map(({ id }) => id);
}

/** Compare published puzzle selections independently of lesson rendering. */
export async function compareCourseRevisions(
  previousText: string,
  currentText: string,
): Promise<CourseRevisionComparison> {
  return compareIdentities(
    parseCourse(previousText),
    parseCourse(currentText),
    getChapterIdentities,
  );
}

async function compareIdentities<Chapter extends Pick<CourseChapter, 'id' | 'title'>>(
  previous: { readonly chapters: readonly Chapter[]; readonly lineage?: string },
  current: { readonly chapters: readonly Chapter[]; readonly lineage?: string },
  identities: (chapter: Chapter) => Promise<readonly CoursePuzzleIdentity[]>,
): Promise<CourseRevisionComparison> {
  const continuity =
    !previous.lineage || !current.lineage
      ? 'edition-only'
      : previous.lineage === current.lineage
        ? 'same-course'
        : 'different-course';
  async function collect(course: typeof previous) {
    const rows = new Map<
      string,
      {
        chapterId: string;
        chapterTitle: string;
        puzzleId: string;
        puzzleTitle: string;
        fingerprint: string;
      }
    >();
    for (const chapter of course.chapters) {
      for (const puzzle of await identities(chapter)) {
        rows.set(chapter.id + '/' + puzzle.id, {
          chapterId: chapter.id,
          chapterTitle: chapter.title,
          puzzleId: puzzle.id,
          puzzleTitle: puzzle.title,
          fingerprint: puzzle.fingerprint,
        });
      }
    }
    return rows;
  }
  const before = await collect(previous);
  const after = await collect(current);
  const puzzles: CourseRevisionComparison['puzzles'][number][] = [];
  for (const [key, { fingerprint, ...row }] of after) {
    const old = before.get(key);
    let status: CourseRevisionComparison['puzzles'][number]['status'] = 'added';
    if (old) {
      if (old.fingerprint !== fingerprint || continuity === 'different-course') status = 'reset';
      else status = continuity === 'same-course' ? 'retained' : 'edition-only';
    }
    puzzles.push({ ...row, status });
  }
  for (const [key, { fingerprint: _fingerprint, ...row }] of before) {
    if (!after.has(key)) puzzles.push({ ...row, status: 'removed' });
  }
  return { continuity, puzzles };
}

/** Produce learner data with only the selected position snapshots and puzzle definitions. */
export async function prepareCourseLesson(text: string): Promise<CourseLesson> {
  return (await prepareCourseOutput(text)).lesson;
}

async function prepareCourseOutput(text: string): Promise<CourseOutput> {
  const course = parseCourse(text);
  const chapters: LessonChapter[] = [];
  const fingerprints: string[][] = [];
  let bytes = 0;
  for (const chapter of course.chapters) {
    const row = await compileChapter(chapter.source, chapter, 'lesson', chapter);
    const { lesson } = row;
    bytes += bounded(JSON.stringify(lesson), COURSE_LIMITS.lessonBytes).byteLength;
    if (bytes > COURSE_LIMITS.lessonBytes) throw new RangeError('Course lesson is too large');
    chapters.push(lesson!);
    fingerprints.push(row.fingerprints!);
  }
  return finishLesson(course, chapters, fingerprints);
}

async function finishLesson(
  course: Pick<CourseSourceDraft, 'title' | 'lineage' | 'courseId' | 'assignmentId'>,
  chapters: readonly LessonChapter[],
  fingerprints: readonly (readonly string[])[],
): Promise<CourseOutput> {
  const lesson = {
    schemaVersion: 'banora.course-lesson/v1' as const,
    title: course.title,
    chapters,
  };
  const lessonBytes = bounded(JSON.stringify(lesson), COURSE_LIMITS.lessonBytes);
  const version = hex(await digest(lessonBytes));
  const learning = { lineage: course.lineage, fingerprints };
  if (course.courseId) {
    const editionId = hex(await digest(encoder.encode(JSON.stringify({ version, fingerprints }))));
    return {
      lesson: { ...lesson, version },
      learning: {
        schemaVersion: 'banora.course-learning/v2',
        ...learning,
        publication: {
          courseId: course.courseId,
          editionId,
          assignmentId: course.assignmentId ?? null,
        },
      },
    };
  }
  return {
    lesson: { ...lesson, version },
    learning: { schemaVersion: 'banora.course-learning/v1', ...learning },
  };
}

interface SourceProof {
  readonly title: string;
  readonly sha256: string;
  readonly projectionKey: string;
  readonly sourceJsonBytes: number;
  readonly details: CourseChapterDetails;
  readonly positionIds: readonly string[];
  readonly positionEvidence: readonly { anchor: string; board: string; comment: string }[];
  readonly puzzles: ReadonlyMap<
    string,
    { definition: PuzzleDefinition; fingerprint: string; material: string }
  >;
}

interface DiagramCache {
  readonly diagrams: Map<number, { diagram: LessonDiagram; bytes: number }>;
  bytes: number;
}

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const blobSize = Object.getOwnPropertyDescriptor(Blob.prototype, 'size')!.get!;
const sourceCacheEntries = COURSE_LIMITS.chapters * 2;
const sourceCacheBytes = COURSE_LIMITS.fileBytes * 2;
const warmDiagramCharacters = 64 * 1024;
const hashText = async (value: string) => hex(await digest(encoder.encode(value)));

class CourseCache<T> {
  readonly #entries = new Map<string, { readonly value: T; readonly bytes: number }>();
  #bytes = 0;

  constructor(private readonly limit: number) {}

  get(key: string): T | undefined {
    const entry = this.#entries.get(key);
    if (!entry) return;
    this.#entries.delete(key);
    this.#entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, bytes: number): void {
    if (bytes > this.limit) return;
    this.#bytes -= this.#entries.get(key)?.bytes ?? 0;
    this.#entries.delete(key);
    this.#entries.set(key, { value, bytes });
    this.#bytes += bytes;
    while (this.#entries.size > sourceCacheEntries || this.#bytes > this.limit) {
      const [oldest, entry] = this.#entries.entries().next().value!;
      this.#entries.delete(oldest);
      this.#bytes -= entry.bytes;
    }
  }

  clear(): void {
    this.#entries.clear();
    this.#bytes = 0;
  }
}

const reusableSources = new CourseCache<SourceProof>(COURSE_LIMITS.bytes);
const reusableDiagrams = new CourseCache<DiagramCache>(COURSE_LIMITS.lessonBytes);

/** Clear verified derivations shared across compilers in this runtime. */
export function clearCourseMaterialCache(): void {
  reusableSources.clear();
  reusableDiagrams.clear();
}

function jsonStringBytes(text: string, utf8: Uint8Array) {
  // Count JSON's extra escaping on the bytes already used for hashing.
  let size = utf8.length + 2;
  for (let i = 0; i < utf8.length; i++) {
    const byte = utf8[i]!;
    if (byte === 34 || byte === 92) size++;
    else if (byte < 32)
      size += byte === 8 || byte === 9 || byte === 10 || byte === 12 || byte === 13 ? 1 : 5;
  }
  // JSON escapes a lone surrogate to six bytes; TextEncoder replaces it with three.
  for (const _surrogate of text.matchAll(/[\uD800-\uDFFF]/gu)) size += 3;
  return size;
}

async function readBlob(blob: Blob, maximum: number): Promise<Uint8Array<ArrayBuffer>> {
  if (!(blob instanceof Blob) || blobSize.call(blob) > maximum)
    throw new RangeError('Course source exceeds its size limit');
  return new Uint8Array(await Blob.prototype.arrayBuffer.call(blob));
}

function requireSelection(
  chapter: CourseSelection & { readonly id: string },
  positions: number,
  puzzles: { has(id: string): boolean },
) {
  if (!courseSelectionExists(chapter, positions, puzzles))
    throw reportIssue(
      { code: 'invalid-selection', chapter: chapter.id },
      new RangeError('Course reference does not exist in this source chapter'),
    );
}

function requireMaterial(chapter: CourseSelection & { readonly id: string }) {
  if (!chapter.positions.length && !chapter.puzzles.length)
    throw reportIssue(
      { code: 'empty-selection', chapter: chapter.id },
      new RangeError('Select at least one position or puzzle in every chapter'),
    );
}

function confirmDigest(chapter: string, sha256: string, expected?: string) {
  if (expected !== undefined && expected !== sha256)
    throw reportIssue(
      { code: 'source-changed', chapter },
      new TypeError('Course chapter source has changed'),
    );
}

type StudySourceArgs = Parameters<Parameters<typeof withStudySource>[1]>;
type SourceText = { text: string; sha256: string; sourceJsonBytes: number; bytes: number };

function releaseBytes(bytes: Uint8Array<ArrayBuffer>) {
  // The encoder and Blob reader each produce a buffer owned by this call.
  const buffer = bytes.buffer;
  if ('transfer' in buffer && typeof buffer.transfer === 'function') buffer.transfer(0);
}

async function courseSourceText<T>(
  input: string | Blob,
  chapter: string,
  expected: string | undefined,
  countJson: boolean,
  verified?: SourceProof,
  reuse?: (sha256: string) => T | undefined,
): Promise<SourceText | { cached: T }> {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes =
      typeof input === 'string'
        ? bounded(input, COURSE_LIMITS.sourceBytes)
        : await readBlob(input, COURSE_LIMITS.sourceBytes);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    throw reportIssue(
      { code: error instanceof RangeError ? 'source-limit' : 'invalid-study', chapter },
      error,
    );
  }
  try {
    const sha256 = verified?.sha256 ?? hex(await digest(bytes));
    confirmDigest(chapter, sha256, expected);
    const cached = reuse?.(sha256);
    if (cached !== undefined) return { cached };
    let text: string;
    try {
      text = typeof input === 'string' ? input : decoder.decode(bytes);
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      throw reportIssue({ code: 'invalid-study', chapter }, error);
    }
    return {
      text,
      sha256,
      bytes: bytes.byteLength,
      sourceJsonBytes: countJson ? jsonStringBytes(text, bytes) : 0,
    };
  } finally {
    releaseBytes(bytes);
  }
}

async function withCourseSource<T>(
  input: string | Blob,
  chapter: string,
  expected: string | undefined,
  {
    countJson = false,
    capturePuzzle,
    verified,
    reuse,
  }: {
    countJson?: boolean;
    capturePuzzle?: (id: string) => boolean;
    verified?: SourceProof;
    reuse?: (sha256: string) => T | undefined;
  },
  read: (
    source: SourceText,
    compiled: ReadonlyMap<string, CompiledPuzzle>,
    ...study: StudySourceArgs
  ) => T | Promise<T>,
): Promise<T> {
  const source = await courseSourceText(input, chapter, expected, countJson, verified, reuse);
  if ('cached' in source) return source.cached;
  const compiled = new Map<string, CompiledPuzzle>();
  let inspecting = true;
  try {
    return await withStudySource(
      source.text,
      (...study) => {
        inspecting = false;
        return read(source, compiled, ...study);
      },
      capturePuzzle &&
        ((puzzle) => {
          if (capturePuzzle(puzzle.id)) compiled.set(puzzle.id, puzzle);
        }),
      { bytes: source.bytes, verifiedReview: verified !== undefined },
    );
  } catch (error) {
    if (!inspecting || !(error instanceof Error)) throw error;
    throw reportIssue({ code: 'invalid-study', chapter }, error);
  }
}

/** Validate immutable sources once per compiler. Cache only bounded editor and learner data. */
export class CourseLessonCompiler {
  readonly #sources = new Map<Blob, SourceProof>();
  readonly #projections: CourseCache<DiagramCache>;
  readonly #reuse: boolean;
  #rawBytes = 0;

  constructor({ reuseMaterials = true }: { reuseMaterials?: boolean } = {}) {
    this.#reuse = reuseMaterials;
    this.#projections = reuseMaterials
      ? reusableDiagrams
      : new CourseCache(COURSE_LIMITS.lessonBytes);
  }

  clear(): void {
    this.#sources.clear();
    if (!this.#reuse) this.#projections.clear();
    this.#rawBytes = 0;
  }

  async createChapter(
    source: Blob,
    options: ChapterOptions,
    expectedDigest?: string,
  ): Promise<InspectedCourseChapter> {
    const proof = await this.#inspect(source, options, expectedDigest);
    const { source: _empty, ...chapter } = parseChapter({
      id: options.id,
      title: options.title ?? proof.title,
      positions: options.positions,
      puzzles: options.puzzles,
      sourceSha256: proof.sha256,
      source: '',
    });
    const validated = Object.freeze({
      ...chapter,
      source,
      details: proof.details,
      positionIds: proof.positionIds,
    });
    requireSelection(validated, proof.details.positions.length, proof.puzzles);
    return validated;
  }

  async open(input: string | Blob): Promise<InspectedCourseDraft> {
    return this.#open(input, true);
  }

  async #packageDraft(
    { manifest, sources }: CoursePackage,
    warm: boolean,
  ): Promise<InspectedCourseDraft> {
    const positionLists = new Map(
      manifest.sources.map(({ sha256, positionIds }) => [sha256, positionIds]),
    );
    const indexes = new Map(
      manifest.sources.map(({ sha256, positionIds }) => [
        sha256,
        new Map(positionIds.map((id, at) => [id, at])),
      ]),
    );
    const draft = this.#manifest({
      title: manifest.title,
      lineage: manifest.legacyLineage,
      courseId: manifest.courseId,
      assignmentId: manifest.assignmentId,
      chapters: manifest.chapters.map(({ positions, ...chapter }) => ({
        ...chapter,
        source: sources.get(chapter.sourceSha256)!,
        positionIds: positionLists.get(chapter.sourceSha256)!,
        positions: positions.map((id) => indexes.get(chapter.sourceSha256)!.get(id)!),
      })),
    });
    const chapters: InspectedCourseChapter[] = [];
    for await (const { chapter, proof } of this.#checkedSources(draft, warm))
      chapters.push(Object.freeze({ ...chapter, details: proof.details }));
    return Object.freeze({ ...draft, chapters: Object.freeze(chapters) });
  }

  async readPackage(input: Blob): Promise<CoursePackage> {
    const course = await readCoursePackageFile(input);
    await this.#packageDraft(course, false);
    return course;
  }

  async createDelta(base: Blob, target: Blob): Promise<Blob> {
    const before = await readCoursePackageParts(base);
    const after = await readCoursePackageParts(target);
    const delta = await writeCourseDelta(before, after);
    await this.#packageDraft(before.bundle, false);
    await this.#packageDraft(after.bundle, false);
    return delta;
  }

  async applyDelta(base: Blob, update: Blob): Promise<Blob> {
    const before = await readCoursePackageParts(base);
    const staged = await stageCourseDelta(before, update);
    await this.#packageDraft(before.bundle, false);
    await this.#packageDraft(staged.bundle, false);
    return writeCoursePackageFile(staged.bundle, staged.manifestBytes);
  }

  async savePackage(input: CourseSourceDraft): Promise<Blob> {
    const course = this.#manifest({
      ...input,
      courseId: input.courseId ?? input.lineage ?? crypto.randomUUID(),
    });
    const sources = new Map<string, Blob>();
    const descriptions = new Map<string, CoursePackageSource>();
    const chapters: CoursePackageChapter[] = [];
    for await (const { chapter, proof } of this.#checkedSources(course)) {
      const { id, title, source, sourceSha256, positions, puzzles } = chapter;
      const positionIds = chapter.positionIds ?? proof.positionIds;
      const existing = descriptions.get(sourceSha256);
      if (existing && existing.positionIds.some((value, index) => value !== positionIds[index]))
        throw new TypeError('Conflicting position IDs for one course source');
      if (!existing) {
        sources.set(sourceSha256, source);
        descriptions.set(sourceSha256, { sha256: sourceSha256, bytes: source.size, positionIds });
      }
      chapters.push({
        id,
        title,
        sourceSha256,
        positions: positions.map((index) => positionIds[index]!),
        puzzles,
      });
    }
    return writeCoursePackageFile({
      manifest: {
        schemaVersion: coursePackageSchema,
        courseId: course.courseId!,
        title: course.title,
        legacyLineage: course.lineage,
        assignmentId: course.assignmentId,
        sources: [...descriptions.values()],
        chapters,
      },
      sources,
    });
  }

  async saveLegacy(input: CourseSourceDraft): Promise<string> {
    const course = this.#manifest({ ...input, courseId: undefined, assignmentId: undefined });
    for await (const _source of this.#checkedSources(course)) {
      // Check the legacy inline byte budget before materializing the JSON.
    }
    const chapters: CourseChapter[] = [];
    for (const { id, title, source, sourceSha256, positions, puzzles } of course.chapters)
      chapters.push({
        id,
        title,
        source: decoder.decode(await source.arrayBuffer()),
        sourceSha256,
        positions,
        puzzles,
      });
    return serializeCourseBundle({
      schemaVersion: courseSchema,
      title: course.title,
      lineage: course.lineage,
      chapters,
    });
  }

  async #open(input: string | Blob, warm: boolean): Promise<InspectedCourseDraft> {
    if (typeof input !== 'string' && (await isCoursePackageFile(input))) {
      try {
        return await this.#packageDraft(await readCoursePackageFile(input), warm);
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        throw reportIssue(
          { code: error instanceof RangeError ? 'course-limit' : 'invalid-course' },
          error,
        );
      }
    }
    const course = typeof input === 'string' ? parseCourse(input) : await this.#readCourse(input);
    const chapters: InspectedCourseChapter[] = [];
    for (const { source: text, ...chapter } of course.chapters) {
      const source = new Blob([text], { type: 'application/json' });
      const proof = await this.#inspect(source, chapter, chapter.sourceSha256, text, warm);
      const inspected = Object.freeze({
        ...chapter,
        source,
        details: proof.details,
        positionIds: proof.positionIds,
      });
      requireSelection(inspected, proof.details.positions.length, proof.puzzles);
      chapters.push(inspected);
    }
    return Object.freeze({
      title: course.title,
      lineage: course.lineage,
      chapters: Object.freeze(chapters),
    });
  }

  async #readCourse(input: Blob) {
    try {
      const bytes = await readBlob(input, COURSE_LIMITS.fileBytes);
      let text: string;
      const size = bytes.byteLength;
      try {
        text = decoder.decode(bytes);
      } finally {
        releaseBytes(bytes);
      }
      return parseCourse(text, size);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      throw reportIssue(
        { code: error instanceof RangeError ? 'course-limit' : 'invalid-course' },
        error,
      );
    }
  }

  async matching(previous: CourseSourceChapter, replacement: CourseSourceChapter) {
    const before = await this.#identities(previous);
    const after = new Map((await this.#identities(replacement)).map((item) => [item.id, item]));
    return before
      .filter(({ id, fingerprint }) => after.get(id)?.fingerprint === fingerprint)
      .map(({ id }) => id);
  }

  async compare(previous: Blob, current: CourseSourceDraft): Promise<CourseRevisionComparison> {
    // Keep the current draft's source proofs hot. A previous edition has its
    // own file bytes and validation even if it claims hashes from this draft.
    const older = new CourseLessonCompiler({ reuseMaterials: this.#reuse });
    const before = await older.#open(previous, false);
    return this.#comparePuzzles(older, before, current);
  }

  async reviewRevision(
    previous: Blob,
    current: CourseSourceDraft,
    history: readonly CoursePublicationRecord[] = [],
  ): Promise<{ comparison: CourseRevisionComparison; impact?: CourseRevisionImpact }> {
    const older = new CourseLessonCompiler({ reuseMaterials: this.#reuse });
    const before = await older.#open(previous, false);
    const comparison = await this.#comparePuzzles(older, before, current);
    if (comparison.continuity === 'different-course') return { comparison };
    const impact = compareCourseEvidence(
      await older.#editionEvidence(before),
      await this.#editionEvidence(current),
      history,
    );
    return { comparison, impact };
  }

  async #comparePuzzles(
    older: CourseLessonCompiler,
    before: InspectedCourseDraft,
    current: CourseSourceDraft,
  ) {
    const after = this.#manifest(current);
    for await (const _source of this.#checkedSources(after)) {
      /* Validate every chapter. */
    }
    const olderChapters = new Set<CourseSourceChapter>(before.chapters);
    return compareIdentities<CourseSourceChapter>(
      { ...before, lineage: before.courseId ?? before.lineage },
      { ...after, lineage: after.courseId ?? after.lineage },
      (chapter) => (olderChapters.has(chapter) ? older : this).#identities(chapter),
    );
  }

  /** Audit changed references against verified source bytes and supplied publication records. */
  async compareImpact(
    previous: Blob,
    current: CourseSourceDraft,
    history: readonly CoursePublicationRecord[] = [],
  ): Promise<CourseRevisionImpact> {
    const older = new CourseLessonCompiler({ reuseMaterials: this.#reuse });
    const before = await older.#open(previous, false);
    return compareCourseEvidence(
      await older.#editionEvidence(before),
      await this.#editionEvidence(current),
      history,
    );
  }

  async #editionEvidence(input: CourseSourceDraft): Promise<CourseEditionEvidence> {
    const course = this.#manifest(input);
    const chapters: CourseEditionEvidence['chapters'][number][] = [];
    for await (const { chapter, proof } of this.#checkedSources(course)) {
      const ids = chapter.positionIds ?? proof.positionIds;
      const selectedPositions = new Set(chapter.positions);
      const selectedPuzzles = new Set(chapter.puzzles);
      chapters.push({
        id: chapter.id,
        title: chapter.title,
        sourceSha256: chapter.sourceSha256,
        selection: [chapter.positions.map((index) => ids[index]!), chapter.puzzles],
        positions: proof.details.positions.map(({ moveNumber, caption }, index) => ({
          ...proof.positionEvidence[index]!,
          id: ids[index]!,
          move: moveNumber,
          caption,
          selected: selectedPositions.has(index),
        })),
        puzzles: [...proof.puzzles].map(([id, { definition, fingerprint, material }]) => ({
          id,
          title: definition.title,
          grading: fingerprint,
          material,
          selected: selectedPuzzles.has(id),
        })),
      });
    }
    return { courseId: course.courseId ?? course.lineage, title: course.title, chapters };
  }

  #manifest(input: CourseSourceDraft): CourseSourceDraft {
    if (!Array.isArray(input.chapters) || input.chapters.length > COURSE_LIMITS.chapters)
      throw reportIssue({ code: 'invalid-course' }, new TypeError('Invalid course bundle'));
    if (
      (input.courseId !== undefined && !isCourseLineage(input.courseId)) ||
      (input.assignmentId !== undefined &&
        (!input.courseId || !isCourseLineage(input.assignmentId)))
    )
      throw new TypeError('Invalid course or assignment ID');
    const sources = input.chapters.map(({ source }) => source);
    const course = readCourse({
      title: input.title,
      schemaVersion: courseSchema,
      chapters: input.chapters.map(({ id, title, sourceSha256, positions, puzzles }) => ({
        id,
        title,
        sourceSha256,
        positions,
        puzzles,
        source: '',
      })),
      lineage: input.lineage,
    });
    return {
      ...course,
      courseId: input.courseId,
      assignmentId: input.assignmentId,
      chapters: course.chapters.map((chapter, index) => ({
        ...chapter,
        source: sources[index]!,
        positionIds: input.chapters[index]!.positionIds,
      })),
    };
  }

  async *#checkedSources(course: CourseSourceDraft, warm = false) {
    const unique = new Map<string, number>();
    let rawBytes = 0;
    let encodedCourseBytes = encoder.encode(
      JSON.stringify({
        schemaVersion: courseSchema,
        title: course.title,
        chapters: course.chapters.map(({ positionIds: _positionIds, ...chapter }) => ({
          ...chapter,
          source: '',
        })),
        ...(course.lineage && { lineage: course.lineage }),
      }),
    ).byteLength;
    const maximum = course.lineage ? COURSE_LIMITS.fileBytes : COURSE_LIMITS.bytes;
    for (const chapter of course.chapters) {
      const proof = await this.#inspect(
        chapter.source,
        chapter,
        chapter.sourceSha256,
        undefined,
        warm,
      );
      requireSelection(chapter, proof.details.positions.length, proof.puzzles);
      const ids = chapter.positionIds;
      if (
        ids &&
        (ids.length !== proof.details.positions.length ||
          new Set(ids).size !== ids.length ||
          ids.some((id) => typeof id !== 'string' || !chapterId.test(id)))
      )
        throw reportIssue(
          { code: 'invalid-selection', chapter: chapter.id },
          new TypeError('Invalid course position IDs'),
        );
      encodedCourseBytes += proof.sourceJsonBytes - 2;
      if (course.courseId && !unique.has(chapter.sourceSha256)) {
        const bytes = blobSize.call(chapter.source);
        unique.set(chapter.sourceSha256, bytes);
        rawBytes += bytes;
      }
      if (course.courseId ? rawBytes > COURSE_LIMITS.bytes : encodedCourseBytes > maximum)
        throw reportIssue(
          { code: 'course-limit' },
          new RangeError('Course data exceeds its file size limit'),
        );
      yield { chapter, proof };
    }
  }

  async prepare(input: CourseSourceDraft): Promise<PreparedCourseLesson> {
    const course = this.#manifest(input);
    let lessonBytes = 0;
    const chapters: LessonChapter[] = [];
    const fingerprints: (readonly string[])[] = [];
    const references: CoursePublicationRecord['chapters'][number][] = [];
    for await (const { chapter, proof } of this.#checkedSources(course, true)) {
      requireMaterial(chapter);
      try {
        const lesson: LessonChapter = {
          id: chapter.id,
          title: chapter.title,
          positions: await this.#selectedDiagrams(chapter, proof),
          puzzles: chapter.puzzles.map((id) => proof.puzzles.get(id)!.definition),
        };
        lessonBytes += bounded(JSON.stringify(lesson), COURSE_LIMITS.lessonBytes).byteLength;
        if (lessonBytes > COURSE_LIMITS.lessonBytes)
          throw new RangeError('Course lesson is too large');
        chapters.push(lesson);
        fingerprints.push(chapter.puzzles.map((id) => proof.puzzles.get(id)!.fingerprint));
        if (course.courseId) {
          const ids = chapter.positionIds ?? proof.positionIds;
          references.push(
            Object.freeze({
              id: chapter.id,
              sourceSha256: chapter.sourceSha256,
              positions: Object.freeze(chapter.positions.map((index) => ids[index]!)),
              puzzles: chapter.puzzles,
            }),
          );
        }
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        throw reportIssue({ code: 'lesson-limit', chapter: chapter.id }, error);
      }
    }
    let output: CourseOutput;
    try {
      output = await finishLesson(course, chapters, fingerprints);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      throw reportIssue({ code: 'lesson-limit' }, error);
    }
    const publication = output.learning.publication;
    const prepared = Object.freeze({
      version: output.lesson.version,
      ...(publication && { publication: Object.freeze(publication) }),
    });
    preparedLessons.set(prepared, output);
    if (publication)
      publicationRecords.set(
        prepared,
        Object.freeze({ publication, title: course.title, chapters: Object.freeze(references) }),
      );
    return prepared;
  }

  async #identities(chapter: CourseSourceChapter): Promise<readonly CoursePuzzleIdentity[]> {
    const proof = await this.#inspect(
      chapter.source,
      chapter,
      chapter.sourceSha256,
      undefined,
      false,
    );
    requireSelection(chapter, proof.details.positions.length, proof.puzzles);
    return chapter.puzzles.map((id) => {
      const { definition, fingerprint } = proof.puzzles.get(id)!;
      return { id, title: definition.title, fingerprint };
    });
  }

  async #inspect(
    source: Blob,
    chapter: ChapterOptions,
    expected?: string,
    rawText?: string,
    warm = true,
  ): Promise<SourceProof> {
    const hit = this.#sources.get(source);
    if (hit) {
      confirmDigest(chapter.id, hit.sha256, expected);
      this.#sources.delete(source);
      this.#sources.set(source, hit);
      return hit;
    }
    const { proof, projection } = await withCourseSource<{
      proof: SourceProof;
      projection?: DiagramCache;
    }>(
      rawText ?? source,
      chapter.id,
      expected,
      {
        countJson: true,
        capturePuzzle: () => true,
        reuse:
          this.#reuse && rawText === undefined
            ? (sha256) => {
                const proof = reusableSources.get(sha256);
                return proof && { proof };
              }
            : undefined,
      },
      async ({ sha256, sourceJsonBytes }, compiled, project, controller, puzzles, nodeIds) => {
        const states = nodeIds.map((id) => controller.inspectNode(id)!);
        const positions = states.map(({ position }, index) =>
          Object.freeze(describePosition(position.moveNumber, project.positions[index]!.caption)),
        );
        const projection: DiagramCache = { diagrams: new Map(), bytes: 0 };
        if (warm) {
          const order = new Set([
            ...chapter.positions.filter((index) => states[index]),
            ...states.keys(),
          ]);
          for (const index of order) {
            const state = states[index]!;
            const commentLength =
              state.node.properties.C?.reduce((sum, comment) => sum + comment.length, 0) ?? 0;
            if (commentLength > warmDiagramCharacters && !chapter.positions.includes(index))
              continue;
            if (projection.bytes + commentLength > COURSE_LIMITS.lessonBytes) continue;
            const diagram = courseDiagram(state, project.positions[index]!.caption);
            const bytes = encoder.encode(JSON.stringify(diagram)).byteLength;
            if (projection.bytes + bytes > COURSE_LIMITS.lessonBytes) continue;
            projection.diagrams.set(index, { diagram, bytes });
            projection.bytes += bytes;
          }
        }
        const definitions = await Promise.all(
          puzzles.map(async ({ definition }) => {
            const [fingerprint, material] = await Promise.all([
              coursePuzzleFingerprint(compiled.get(definition.id)!),
              hashText(JSON.stringify(definition)),
            ]);
            return [definition.id, { definition, fingerprint, material }] as const;
          }),
        );
        // A reordered study with the same record and rules keeps the original
        // position IDs. Distinct SGF snapshots require explicit ID assignment.
        const record = project.positions.length
          ? hex(await digest(encoder.encode(project.checkpoint.sgf)))
          : '';
        const occurrences = new Map<string, number>();
        const positionsWithEvidence = await Promise.all(
          project.positions.map(async ({ target, caption }, index) => {
            const identity = JSON.stringify([record, project.checkpoint.rules, target, caption]);
            const copy = (occurrences.get(identity) ?? 0) + 1;
            occurrences.set(identity, copy);
            const state = states[index]!;
            const diagram = projection.diagrams.get(index)?.diagram;
            const [id, anchor, board, comment] = await Promise.all([
              hashText(JSON.stringify([identity, copy])),
              hashText(JSON.stringify([record, project.checkpoint.rules, target])),
              hashText(diagram?.sgf ?? serializeSgf(positionRecord(state, false))),
              hashText(diagram?.comment ?? state.node.properties.C?.join('\n') ?? ''),
            ]);
            return { id: 'p-' + id.slice(0, 48), anchor, board, comment };
          }),
        );
        const proof: SourceProof = {
          sha256,
          projectionKey:
            rawText !== undefined && /[\uD800-\uDFFF]/u.test(rawText)
              ? sha256 + ':' + (await hashText(JSON.stringify(rawText)))
              : sha256,
          sourceJsonBytes,
          title: project.title,
          puzzles: new Map(definitions),
          positionIds: Object.freeze(positionsWithEvidence.map(({ id }) => id)),
          positionEvidence: positionsWithEvidence,
          details: Object.freeze({
            positions: Object.freeze(positions),
            puzzles: Object.freeze(
              puzzles.map(({ definition }) =>
                Object.freeze({ id: definition.id, title: definition.title }),
              ),
            ),
          }),
        };
        return { proof, projection };
      },
    );
    const existing = this.#sources.get(source);
    if (existing) return existing;
    this.#sources.set(source, proof);
    this.#rawBytes += blobSize.call(source);
    while (this.#rawBytes > sourceCacheBytes || this.#sources.size > sourceCacheEntries) {
      const oldest = this.#sources.keys().next().value!;
      this.#rawBytes -= blobSize.call(oldest);
      this.#sources.delete(oldest);
    }
    if (projection) {
      if (this.#reuse && rawText === undefined)
        reusableSources.set(proof.sha256, proof, blobSize.call(source));
      this.#retainProjection(proof.projectionKey, projection);
    }
    return proof;
  }

  #retainProjection(sha256: string, projection: DiagramCache) {
    // The per-source map uses the position slot in the verified snapshot. The
    // declared item ID is not evidence that two slots render the same position.
    if (projection.diagrams.size) this.#projections.set(sha256, projection, projection.bytes);
  }

  async #selectedDiagrams(
    chapter: CourseSourceChapter,
    proof: SourceProof,
  ): Promise<LessonDiagram[]> {
    if (!chapter.positions.length) return [];
    const cached = this.#projections.get(proof.projectionKey);
    const materials = chapter.positions.map((index) => cached?.diagrams.get(index));
    if (cached && materials.every((value) => value !== undefined)) {
      return materials.map(({ diagram }) => diagram);
    }
    // An evicted or unusually large diagram only needs the validated record projection.
    // The unchanged Blob's digest and embedded review were already checked.
    return withCourseSource(
      chapter.source,
      chapter.id,
      chapter.sourceSha256,
      { verified: proof },
      (_source, _compiled, project, controller, _puzzles, nodeIds) => {
        const projection: DiagramCache = { diagrams: new Map(), bytes: 0 };
        const positions = chapter.positions.map((index, offset) => {
          const material =
            materials[offset] ??
            (() => {
              const diagram = courseDiagram(
                controller.inspectNode(nodeIds[index]!)!,
                project.positions[index]!.caption,
              );
              return {
                diagram,
                bytes: bounded(JSON.stringify(diagram), COURSE_LIMITS.lessonBytes).byteLength,
              };
            })();
          projection.bytes += material.bytes;
          if (projection.bytes > COURSE_LIMITS.lessonBytes)
            throw new RangeError('Course lesson is too large');
          projection.diagrams.set(index, material);
          return material.diagram;
        });
        if (cached) {
          for (const [index, entry] of cached.diagrams) {
            if (
              projection.diagrams.has(index) ||
              projection.bytes + entry.bytes > COURSE_LIMITS.lessonBytes
            )
              continue;
            projection.diagrams.set(index, entry);
            projection.bytes += entry.bytes;
          }
        }
        this.#retainProjection(proof.projectionKey, projection);
        return positions;
      },
    );
  }
}
/** Report whether a teacher bundle can be published and hand its lesson to the exporter. */
export async function checkCourse(
  input: string | Blob,
  options: { assignmentId?: string } = {},
): Promise<CourseCheck> {
  const compiler = new CourseLessonCompiler();
  try {
    const course = await compiler.open(input);
    const lesson = await compiler.prepare(
      options.assignmentId === undefined
        ? course
        : { ...course, assignmentId: options.assignmentId },
    );
    try {
      lessonPayload(preparedLessons.get(lesson)!.lesson);
    } catch {
      return { ok: false, issue: { code: 'lesson-limit' } };
    }
    return {
      ok: true,
      title: course.title,
      lesson,
      chapters: course.chapters.map(({ id, positions, puzzles }) => ({
        id,
        positions: positions.length,
        puzzles: puzzles.length,
      })),
    };
  } catch (error) {
    return {
      ok: false,
      issue: getCourseIssue(error) ?? {
        code: error instanceof RangeError ? 'course-limit' : 'invalid-course',
      },
    };
  }
}

function lessonPayload(lesson: CourseLesson): string {
  const payload = JSON.stringify(lesson).replaceAll('<', '\\u003c');
  try {
    bounded(payload, COURSE_LIMITS.lessonBytes);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw reportIssue({ code: 'lesson-limit' }, error);
  }
  return payload;
}

/** Compare teacher-grouped submissions with the same identities used by the offline lesson. */
export async function reportCourseProgress(
  input: string | Blob | PreparedCourseLesson,
  learners: readonly CourseResultLearner[],
): Promise<CourseResultsReport> {
  const output = await courseOutput(input);
  if (!output) throw new TypeError('Invalid prepared course lesson');
  return collectCourseResults(output.lesson, output.learning, learners);
}

export interface CourseAssignmentInput {
  readonly course: Blob | PreparedCourseLesson;
  readonly assignmentId?: string;
}

/** Group exact-scope assignment results and show separate grading variants. */
export async function reportAssignmentProgress(
  inputs: readonly CourseAssignmentInput[],
  learners: readonly CourseResultLearner[],
): Promise<CourseAssignmentReport> {
  if (
    !Array.isArray(inputs) ||
    inputs.length < 2 ||
    inputs.length > COURSE_ASSIGNMENT_LIMITS.assignments
  )
    throw new RangeError('Choose between two and eight published assignments');
  const blobs = new Set<Blob>();
  let bytes = 0;
  for (const { course } of inputs as readonly CourseAssignmentInput[]) {
    if (course instanceof Blob && !blobs.has(course)) {
      blobs.add(course);
      bytes += course.size;
      if (bytes > COURSE_ASSIGNMENT_LIMITS.courseBytes)
        throw new RangeError('Assignment course files are too large');
    }
  }
  const compiler = new CourseLessonCompiler();
  const drafts = new Map<Blob, InspectedCourseDraft>();
  const outputs: CourseOutput[] = [];
  for (const { course, assignmentId } of inputs as readonly CourseAssignmentInput[]) {
    let lesson: PreparedCourseLesson;
    if (course instanceof Blob) {
      const draft = drafts.get(course) ?? (await compiler.open(course));
      drafts.set(course, draft);
      lesson = await compiler.prepare(
        assignmentId === undefined ? draft : { ...draft, assignmentId },
      );
    } else {
      if (assignmentId !== undefined)
        throw new TypeError('A prepared publication already has an assignment');
      lesson = course;
    }
    const output = preparedLessons.get(lesson);
    if (!output?.learning.publication?.assignmentId)
      throw new TypeError('Each course must identify a published assignment');
    outputs.push(output);
  }
  return collectAssignmentResults(outputs, learners);
}

async function courseOutput(
  input: string | Blob | PreparedCourseLesson,
): Promise<CourseOutput | undefined> {
  if (typeof input === 'string') return prepareCourseOutput(input);
  if (!(input instanceof Blob)) return preparedLessons.get(input);
  const compiler = new CourseLessonCompiler();
  return preparedLessons.get(await compiler.prepare(await compiler.open(input)));
}

/** Build a standalone document. The runtime is trusted code from the Banora build. */
export async function renderCourseLessonHtml(
  input: string | Blob | PreparedCourseLesson,
  runtime: string,
  locale: 'en' | 'ko' = 'en',
  { preview = false }: { preview?: boolean } = {},
): Promise<string> {
  if (locale !== 'en' && locale !== 'ko') throw new TypeError('Unsupported course lesson language');
  const output = await courseOutput(input);
  if (!output) throw new TypeError('Invalid prepared course lesson');
  const { lesson, learning } = output;
  const payload = lessonPayload(lesson);
  const learningPayload = JSON.stringify(learning).replaceAll('<', '\\u003c');
  bounded(learningPayload, 8192);
  const script = runtime.replace(/\r\n?/g, '\n');
  if (/<\/?script\b|<!--/i.test(script)) throw new TypeError('Unsafe inline lesson runtime');
  const hash = btoa(String.fromCharCode(...(await digest(encoder.encode(script)))));
  const csp =
    "default-src 'none'; script-src 'sha256-" +
    hash +
    "'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
  const label = locale === 'ko' ? '바둑 수업' : 'Go lesson';
  return (
    '<!doctype html>\n<html lang="' +
    locale +
    '"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="' +
    csp +
    '">' +
    '<title>' +
    label +
    '</title><main id="lesson"' +
    (preview ? ' data-preview' : '') +
    ' aria-label="' +
    label +
    '"></main>' +
    '<script type="application/json" id="lesson-data">' +
    payload +
    '</script>' +
    '<script type="application/json" id="lesson-learning">' +
    learningPayload +
    '</script>' +
    '<script>' +
    script +
    '</script></html>\n'
  );
}
