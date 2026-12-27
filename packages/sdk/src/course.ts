import {
  checkSources,
  trackEdition,
  extractSource,
  refreshSource,
  refreshSources,
} from './course-tracking.js';
export { COURSE_REFRESH_BYTES } from './course-tracking.js';
import {
  courseBindings,
  checkEdition,
  editionDigest,
  packEdition,
  unpackEdition,
} from './course-edition.js';
export type { CourseDocumentSource, EditionManifest } from './course-edition.js';
import type { StudyDocument } from './study-document.js';
import { SUPPORTED_LOCALES, type BanoraLocale } from './locale-codes.js';
import { courseText, type CourseMessages } from './course-messages.js';
export type { CourseMessages } from './course-messages.js';
import { CourseInspection, courseDiagram, describePosition } from './course-inspection.js';
import type { ChapterOptions } from './course-inspection.js';
export { clearCourseMaterialCache } from './course-inspection.js';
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
import { resultSession } from './course-results-session.js';
import type { CourseResultsSession } from './course-results-session.js';
export type { CourseResultsSession } from './course-results-session.js';
import { collectCourseResults } from './course-results.js';
import {
  COURSE_ASSIGNMENT_LIMITS,
  collectAssignmentResults,
  assignmentResultsSession,
} from './course-assignment-results.js';
import type { CourseAssignmentReport } from './course-assignment-results.js';
import type { CourseResultLearner, CourseResultsReport } from './course-results.js';
import { bounded, COURSE_LIMITS, digest, reportIssue, getCourseIssue } from './course-internal.js';
export { COURSE_LIMITS, getCourseIssue } from './course-internal.js';
import {
  blobSize,
  decoder,
  readBlob,
  releaseBytes,
  requireSelection,
  requireMaterial,
  withCourseSource,
} from './course-source.js';
import { CourseMaterials, finishLesson, preparedLessons } from './course-material.js';
import type { CourseOutput, LessonChapter } from './course-material.js';
export { coursePublicationRecord } from './course-material.js';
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
export {
  compareAssignmentGrowth,
  courseGrowth,
  learningSummary,
  recommendSupplements,
} from './course-growth.js';
export type { AssignmentGrowthRow, GrowthStatus, Weakness } from './course-growth.js';
export { summarizeCourseClass } from './course-class.js';
export type { CourseClassReport } from './course-class.js';
export { COURSE_RESULTS_LIMITS, isCourseLearnerId } from './course-results.js';
export { COURSE_ASSIGNMENT_LIMITS } from './course-assignment-results.js';
export type { CourseAssignmentReport } from './course-assignment-results.js';
export type {
  CourseResultLearner,
  CourseResultsReport,
  CoursePuzzleResultStatus,
  CourseSubmissionStatus,
} from './course-results.js';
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

export interface CourseMergeChapter {
  readonly chapter: string;
  readonly adopted: number;
  readonly removed: number;
  readonly unverified: number;
  readonly assignments: readonly string[];
}

export type CourseCheckIssue = {
  readonly mergeChapters?: readonly CourseMergeChapter[];
  readonly code:
    | 'merged-source'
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

/** A lesson issued by a compiler in this runtime. */
export interface PreparedCourseLesson {
  readonly version: string;
  readonly publication?: CoursePublication;
}

const details = new WeakMap<CourseChapter, CourseChapterDetails>();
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

/** Validate immutable sources once per compiler. Cache only bounded editor and learner data. */
export class CourseLessonCompiler {
  readonly #inspection: CourseInspection;
  readonly #reuse: boolean;
  constructor({ reuseMaterials = true }: { reuseMaterials?: boolean } = {}) {
    this.#reuse = reuseMaterials;
    this.#inspection = new CourseInspection({ reuseMaterials });
  }
  clear() {
    this.#inspection.clear();
    this.#materials.clear();
  }
  async createChapter(
    source: Blob,
    options: ChapterOptions,
    expectedDigest?: string,
  ): Promise<InspectedCourseChapter> {
    const proof = await this.#inspection.inspect(source, options, expectedDigest);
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
      const proof = await this.#inspection.inspect(
        source,
        chapter,
        chapter.sourceSha256,
        text,
        warm,
      );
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
      const proof = await this.#inspection.inspect(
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

  readonly #materials = new CourseMaterials();

  async prepare(input: CourseSourceDraft): Promise<PreparedCourseLesson> {
    const course = this.#manifest(input);
    const materials = this.#reuse ? this.#materials : new CourseMaterials();
    return materials.prepare(course, this.#checkedSources(course, true), (chapter, proof) =>
      this.#inspection.selectedDiagrams(chapter, proof),
    );
  }

  async #identities(chapter: CourseSourceChapter): Promise<readonly CoursePuzzleIdentity[]> {
    const proof = await this.#inspection.inspect(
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

/** Retain validated submissions for a single fixed lesson. */
export async function createCourseResultsSession(
  input: string | Blob | PreparedCourseLesson,
): Promise<CourseResultsSession<CourseResultsReport>> {
  const output = await courseOutput(input);
  if (!output) throw new TypeError('Invalid prepared course lesson');
  return resultSession((learners, read) =>
    collectCourseResults(output.lesson, output.learning, learners, read),
  );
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
  return collectAssignmentResults(await assignmentOutputs(inputs), learners);
}

/** Retain one ordered assignment comparison while updating the roster. */
export async function createAssignmentResultsSession(
  inputs: readonly CourseAssignmentInput[],
): Promise<CourseResultsSession<CourseAssignmentReport>> {
  return assignmentResultsSession(await assignmentOutputs(inputs));
}

async function assignmentOutputs(inputs: readonly CourseAssignmentInput[]) {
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
  return outputs;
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
  locale: BanoraLocale = 'en',
  { preview = false, messages }: { preview?: boolean; messages?: CourseMessages } = {},
): Promise<string> {
  if (!SUPPORTED_LOCALES.includes(locale))
    throw new TypeError('Unsupported course lesson language');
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
  const label = courseText(
    locale,
    messages,
  )('Go lesson')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('"', '&quot;');
  const translations = messages ? JSON.stringify(messages).replaceAll('<', '\\u003c') : '';
  bounded(translations, 65536);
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
    (translations
      ? '<script type="application/json" id="lesson-messages">' + translations + '</script>'
      : '') +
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

export async function migrateCourseEdition(
  file: Blob,
  authored?: ReadonlyMap<string, StudyDocument>,
) {
  return packEdition(
    'BANORA3\n',
    await courseBindings(await openCourseBundle(file), authored),
    file,
  );
}
export async function openCourseEdition(file: Blob) {
  const { metadata, payload } = await unpackEdition(file, 'BANORA3\n');
  const manifest = checkEdition(metadata, await openCourseBundle(payload));
  return { manifest, legacyPackage: payload };
}
export async function createEditionDelta(base: Blob, target: Blob) {
  return buildEditionDelta(base, target);
}
async function buildEditionDelta(
  base: Blob,
  target: Blob,
  expected?: { baseDigest: string; targetDigest: string },
  signal?: AbortSignal,
) {
  const before = await openCourseEdition(base),
    after = await openCourseEdition(target);
  signal?.throwIfAborted();
  const baseDigest = await editionDigest(base),
    targetDigest = await editionDigest(target);
  if (expected && (expected.baseDigest !== baseDigest || expected.targetDigest !== targetDigest))
    throw new TypeError('Reviewed course changed');
  signal?.throwIfAborted();
  const delta = await createCourseDelta(before.legacyPackage, after.legacyPackage);
  return packEdition(
    'BANORD2\n',
    {
      base: baseDigest,
      target: targetDigest,
      manifest: after.manifest,
    },
    delta,
  );
}
export async function applyEditionDelta(base: Blob, update: Blob) {
  if (await isCoursePackageFile(base)) base = await migrateCourseEdition(base);
  const { metadata, payload } = await unpackEdition(update, 'BANORD2\n');
  const before = await openCourseEdition(base);
  const digest = await editionDigest(base);
  if (JSON.parse(metadata)?.base !== digest) throw new TypeError('Wrong course edition');
  const legacy = await applyCourseDelta(before.legacyPackage, payload);
  const manifest = checkEdition(
    JSON.stringify(JSON.parse(metadata).manifest),
    await openCourseBundle(legacy),
  );
  const result = await packEdition('BANORA3\n', manifest, legacy);
  if (metadata !== JSON.stringify({ base: digest, target: await editionDigest(result), manifest }))
    throw new TypeError('Course target mismatch');
  return result;
}

/** Verified v2/v3 input. Legacy sources get deterministic document bindings. */
export async function inspectCourseEdition(
  file: Blob,
  history: readonly CoursePublicationRecord[] = [],
) {
  const { edition, legacyPackage, report } = await trackEdition(
    file,
    new CourseLessonCompiler(),
    history,
  );
  return { edition, legacyPackage, report };
}
/** Bootstrap a content-bound source. Keep the resulting document for subsequent edits. */
export function extractCourseSource(file: Blob, chapterId: string) {
  return extractSource(file, chapterId, new CourseLessonCompiler());
}
/** Replace one shared source from a descendant checkpoint or study without changing selections. */
export function refreshCourseEdition(
  file: Blob,
  text: string,
  history: readonly CoursePublicationRecord[] = [],
) {
  return refreshSource(file, text, new CourseLessonCompiler(), history);
}

export type { CourseSourceCheck } from './course-tracking.js';
/** Read-only file diagnostics, never a candidate or a delivery approval. */
export function checkCourseSources(
  file: Blob,
  texts: readonly string[],
  history: readonly CoursePublicationRecord[] = [],
  signal?: AbortSignal,
) {
  return checkSources(file, texts, new CourseLessonCompiler(), history, signal);
}

/** Prepare one reviewed candidate. The returned base is always the v3 edition. */
export async function refreshCourseSources(
  file: Blob,
  texts: readonly string[],
  history: readonly CoursePublicationRecord[] = [],
  signal?: AbortSignal,
) {
  const compiler = new CourseLessonCompiler();
  const { tracked, ...candidate } = await refreshSources(file, texts, compiler, history, signal);
  const records = tracked.history.filter(
    (row) => row.publication.courseId === tracked.report.courseId,
  );
  const draft = await compiler.open(candidate.legacyPackage);
  signal?.throwIfAborted();
  const impact = await compiler.compareImpact(tracked.legacyPackage, draft, records);
  signal?.throwIfAborted();
  const baseDigest = await editionDigest(candidate.base);
  const targetDigest =
    candidate.base === candidate.edition ? baseDigest : await editionDigest(candidate.edition);
  signal?.throwIfAborted();
  return { ...candidate, impact, hasHistory: records.length > 0, baseDigest, targetDigest };
}

/** Replay the exact delta before exposing it for delivery. */
export async function createVerifiedEditionDelta(
  base: Blob,
  target: Blob,
  approval: { readonly baseDigest: string; readonly targetDigest: string },
  signal?: AbortSignal,
) {
  const { baseDigest, targetDigest } = approval;
  signal?.throwIfAborted();
  const delta = await buildEditionDelta(base, target, { baseDigest, targetDigest }, signal);
  signal?.throwIfAborted();
  // applyEditionDelta verifies the reconstructed bytes against the pinned target digest.
  await applyEditionDelta(base, delta);
  signal?.throwIfAborted();
  return delta;
}
