import { positionRecord } from './position-record.js';
import type { ControllerState } from './controller.js';
import { isCourseLineage } from './course-lineage.js';
import { coursePuzzleFingerprint } from './course-puzzle-identity.js';
import type { CompiledPuzzle } from './puzzle-authoring.js';
import type { PuzzleDefinition } from './puzzle-types.js';
import { serializeSgf } from './sgf.js';
import { STUDY_PROJECT_LIMITS, withStudySource } from './study-project.js';

const encoder = new TextEncoder();
const courseSchema = 'banora.course/v1';
const chapterId = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const digestPattern = /^[0-9a-f]{64}$/;
export { isCourseLineage } from './course-lineage.js';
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

export interface CourseLearning {
  readonly schemaVersion: 'banora.course-learning/v1';
  readonly lineage?: string;
  readonly fingerprints: readonly (readonly string[])[];
}

interface CourseOutput {
  readonly lesson: CourseLesson;
  readonly learning: CourseLearning;
}

export interface CourseSourceChapter extends Omit<CourseChapter, 'source'> {
  readonly source: Blob;
}

export interface CourseSourceDraft extends Pick<CourseBundle, 'title' | 'lineage'> {
  readonly chapters: readonly CourseSourceChapter[];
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
  courseIssues.set(error, issue);
  return error;
}

/** A lesson issued by a compiler in this runtime. */
export interface PreparedCourseLesson {
  readonly version: string;
}

const details = new WeakMap<CourseChapter, CourseChapterDetails>();
const preparedLessons = new WeakMap<PreparedCourseLesson, CourseOutput>();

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
  )
    throw new TypeError('Invalid course chapter');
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
    throw new TypeError('Invalid course bundle');
  const chapters = value.chapters.map(parseChapter);
  if (new Set(chapters.map(({ id }) => id.toLowerCase())).size !== chapters.length)
    throw new TypeError('Duplicate course chapter ID');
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
  const bytes = bounded(source, COURSE_LIMITS.sourceBytes);
  const sourceSha256 = hex(await digest(bytes));
  if (restored && sourceSha256 !== restored.sourceSha256)
    throw new TypeError('Course chapter source has changed');
  const selected = output === 'details' ? undefined : new Set(options.puzzles);
  const compiled = new Map<string, CompiledPuzzle>();
  return withStudySource(
    source,
    async (project, controller, puzzles, nodeIds) => {
      const chapter =
        restored ??
        parseChapter({
          ...options,
          title: options.title ?? project.title,
          source,
          sourceSha256,
        });
      const definitions = new Map(puzzles.map(({ definition }) => [definition.id, definition]));
      if (!courseSelectionExists(chapter, project.positions.length, definitions))
        throw new RangeError('Course reference does not exist in this source chapter');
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
      if (!chapter.positions.length && !chapter.puzzles.length)
        throw new RangeError('Select at least one position or puzzle in every chapter');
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
    selected
      ? (puzzle) => {
          if (selected.has(puzzle.id)) compiled.set(puzzle.id, puzzle);
        }
      : undefined,
    bytes.byteLength,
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

/** Serialize without modifying source files or acknowledging their record exports. */
export function serializeCourseBundle(bundle: CourseBundle): string {
  if (bundle.lineage !== undefined && !isCourseLineage(bundle.lineage))
    throw new TypeError('Invalid course lineage');
  const text = JSON.stringify(bundle);
  bounded(text, bundle.lineage ? COURSE_LIMITS.fileBytes : COURSE_LIMITS.bytes);
  return text;
}

/** Validate every source digest, project and exact selection before returning. */
export async function openCourseBundle(text: string): Promise<CourseBundle> {
  const course = parseCourse(text);
  for (const chapter of course.chapters)
    await compileChapter(chapter.source, chapter, 'details', chapter);
  return course;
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
  course: Pick<CourseBundle, 'title' | 'lineage'>,
  chapters: readonly LessonChapter[],
  fingerprints: readonly (readonly string[])[],
): Promise<CourseOutput> {
  const lesson = {
    schemaVersion: 'banora.course-lesson/v1' as const,
    title: course.title,
    chapters,
  };
  const version = hex(await digest(bounded(JSON.stringify(lesson), COURSE_LIMITS.lessonBytes)));
  return {
    lesson: { ...lesson, version },
    learning: { schemaVersion: 'banora.course-learning/v1', lineage: course.lineage, fingerprints },
  };
}

interface CachedSource {
  readonly title: string;
  readonly sha256: string;
  readonly sourceJsonBytes: number;
  readonly projectedBytes: number;
  readonly details: CourseChapterDetails;
  readonly diagrams: readonly (LessonDiagram | undefined)[];
  readonly puzzles: ReadonlyMap<string, { definition: PuzzleDefinition; fingerprint: string }>;
}

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const blobSize = Object.getOwnPropertyDescriptor(Blob.prototype, 'size')!.get!;
const sourceCacheEntries = COURSE_LIMITS.chapters * 2;
const sourceCacheBytes = COURSE_LIMITS.fileBytes * 2;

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

function requireSelection(chapter: CourseSourceChapter, source: CachedSource) {
  if (!courseSelectionExists(chapter, source.details.positions.length, source.puzzles))
    throw reportIssue(
      { code: 'invalid-selection', chapter: chapter.id },
      new RangeError('Course reference does not exist in this source chapter'),
    );
}

/** Validate immutable sources once per compiler. Cache only bounded editor and learner data. */
export class CourseLessonCompiler {
  readonly #sources = new Map<Blob, CachedSource>();
  #projectedBytes = 0;
  #rawBytes = 0;

  clear(): void {
    this.#sources.clear();
    this.#projectedBytes = this.#rawBytes = 0;
  }

  async createChapter(
    source: Blob,
    options: ChapterOptions,
    expectedDigest?: string,
  ): Promise<InspectedCourseChapter> {
    const proof = await this.#inspect(source, options.id, expectedDigest);
    const { source: _empty, ...chapter } = parseChapter({
      id: options.id,
      title: options.title ?? proof.title,
      positions: options.positions,
      puzzles: options.puzzles,
      sourceSha256: proof.sha256,
      source: '',
    });
    const validated = Object.freeze({ ...chapter, source, details: proof.details });
    requireSelection(validated, proof);
    return validated;
  }

  async open(input: string | Blob): Promise<InspectedCourseDraft> {
    const course = typeof input === 'string' ? parseCourse(input) : await this.#readCourse(input);
    const chapters: InspectedCourseChapter[] = [];
    for (const { source: text, ...chapter } of course.chapters) {
      const source = new Blob([text], { type: 'application/json' });
      const proof = await this.#inspect(source, chapter.id, chapter.sourceSha256, text);
      const inspected = Object.freeze({ ...chapter, source, details: proof.details });
      requireSelection(inspected, proof);
      chapters.push(inspected);
    }
    return Object.freeze({
      title: course.title,
      lineage: course.lineage,
      chapters: Object.freeze(chapters),
    });
  }

  async #readCourse(input: Blob) {
    const bytes = await readBlob(input, COURSE_LIMITS.fileBytes);
    return parseCourse(decoder.decode(bytes), bytes.byteLength);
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
    const older = new CourseLessonCompiler();
    const before = await older.open(previous);
    const after = this.#manifest(current);
    for await (const _source of this.#checkedSources(after)) {
      /* Validate every chapter. */
    }
    const olderChapters = new Set<CourseSourceChapter>(before.chapters);
    return compareIdentities<CourseSourceChapter>(before, after, (chapter) =>
      (olderChapters.has(chapter) ? older : this).#identities(chapter),
    );
  }

  #manifest(input: CourseSourceDraft): CourseSourceDraft {
    if (!Array.isArray(input.chapters) || input.chapters.length > COURSE_LIMITS.chapters)
      throw new TypeError('Invalid course bundle');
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
      chapters: course.chapters.map((chapter, index) => ({
        ...chapter,
        source: sources[index]!,
      })),
    };
  }

  async *#checkedSources(course: CourseSourceDraft) {
    let encodedCourseBytes = encoder.encode(
      JSON.stringify({
        schemaVersion: courseSchema,
        title: course.title,
        chapters: course.chapters.map((chapter) => ({ ...chapter, source: '' })),
        ...(course.lineage && { lineage: course.lineage }),
      }),
    ).byteLength;
    const maximum = course.lineage ? COURSE_LIMITS.fileBytes : COURSE_LIMITS.bytes;
    for (const chapter of course.chapters) {
      const proof = await this.#inspect(chapter.source, chapter.id, chapter.sourceSha256);
      requireSelection(chapter, proof);
      encodedCourseBytes += proof.sourceJsonBytes - 2;
      if (encodedCourseBytes > maximum)
        throw new RangeError('Course data exceeds its file size limit');
      yield { chapter, proof };
    }
  }

  async prepare(input: CourseSourceDraft): Promise<PreparedCourseLesson> {
    const course = this.#manifest(input);
    let lessonBytes = 0;
    const chapters: LessonChapter[] = [];
    const fingerprints: (readonly string[])[] = [];
    for await (const { chapter, proof } of this.#checkedSources(course)) {
      if (!chapter.positions.length && !chapter.puzzles.length)
        throw reportIssue(
          { code: 'empty-selection', chapter: chapter.id },
          new RangeError('Select at least one position or puzzle in every chapter'),
        );
      try {
        const diagrams = chapter.positions.map((index) => proof.diagrams[index]);
        let lesson: LessonChapter;
        if (diagrams.every((diagram) => diagram !== undefined)) {
          lesson = {
            id: chapter.id,
            title: chapter.title,
            positions: diagrams,
            puzzles: chapter.puzzles.map((id) => proof.puzzles.get(id)!.definition),
          };
        } else {
          // An unusually large collection of unselected diagrams need not
          // prevent opening the study. Revisit only that source on a cache miss.
          const text = decoder.decode(await readBlob(chapter.source, COURSE_LIMITS.sourceBytes));
          const restored = parseChapter({ ...chapter, source: text });
          lesson = (await compileChapter(text, restored, 'lesson', restored)).lesson!;
        }
        lessonBytes += bounded(JSON.stringify(lesson), COURSE_LIMITS.lessonBytes).byteLength;
        if (lessonBytes > COURSE_LIMITS.lessonBytes)
          throw new RangeError('Course lesson is too large');
        chapters.push(lesson);
        fingerprints.push(chapter.puzzles.map((id) => proof.puzzles.get(id)!.fingerprint));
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
    const prepared = Object.freeze({ version: output.lesson.version });
    preparedLessons.set(prepared, output);
    return prepared;
  }

  async #identities(chapter: CourseSourceChapter): Promise<readonly CoursePuzzleIdentity[]> {
    const proof = await this.#inspect(chapter.source, chapter.id, chapter.sourceSha256);
    requireSelection(chapter, proof);
    return chapter.puzzles.map((id) => {
      const { definition, fingerprint } = proof.puzzles.get(id)!;
      return { id, title: definition.title, fingerprint };
    });
  }

  async #inspect(
    source: Blob,
    chapter: string,
    expected?: string,
    rawText?: string,
  ): Promise<CachedSource> {
    const hit = this.#sources.get(source);
    const changed = () =>
      reportIssue(
        { code: 'source-changed', chapter },
        new TypeError('Course chapter source has changed'),
      );
    if (hit) {
      if (expected !== undefined && hit.sha256 !== expected) throw changed();
      this.#sources.delete(source);
      this.#sources.set(source, hit);
      return hit;
    }
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes =
        rawText === undefined
          ? await readBlob(source, COURSE_LIMITS.sourceBytes)
          : bounded(rawText, COURSE_LIMITS.sourceBytes);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      throw reportIssue({ code: 'source-limit', chapter }, error);
    }
    const sha256 = hex(await digest(bytes));
    if (expected !== undefined && expected !== sha256) throw changed();
    let inspected: CachedSource;
    try {
      const text = rawText ?? decoder.decode(bytes);
      const compiled = new Map<string, CompiledPuzzle>();
      inspected = await withStudySource(
        text,
        async (project, controller, puzzles, nodeIds) => {
          let projectedBytes = 0;
          const positions: CourseChapterDetails['positions'][number][] = [];
          const diagrams = nodeIds.map((id, index) => {
            const state = controller.inspectNode(id)!;
            const caption = project.positions[index]!.caption;
            positions.push(Object.freeze(describePosition(state.position.moveNumber, caption)));
            const commentLength =
              state.node.properties.C?.reduce((sum, comment) => sum + comment.length, 0) ?? 0;
            if (projectedBytes + commentLength > COURSE_LIMITS.lessonBytes) return;
            const diagram = courseDiagram(state, caption);
            const bytes = encoder.encode(JSON.stringify(diagram)).byteLength;
            if (projectedBytes + bytes > COURSE_LIMITS.lessonBytes) return;
            projectedBytes += bytes;
            return diagram;
          });
          const definitions = await Promise.all(
            puzzles.map(async ({ definition }) => {
              const fingerprint = await coursePuzzleFingerprint(compiled.get(definition.id)!);
              projectedBytes += encoder.encode(JSON.stringify(definition)).byteLength;
              return [definition.id, { definition, fingerprint }] as const;
            }),
          );
          return {
            sha256,
            title: project.title,
            sourceJsonBytes: jsonStringBytes(text, bytes),
            projectedBytes,
            diagrams,
            puzzles: new Map(definitions),
            details: Object.freeze({
              positions: Object.freeze(positions),
              puzzles: Object.freeze(
                puzzles.map(({ definition }) =>
                  Object.freeze({ id: definition.id, title: definition.title }),
                ),
              ),
            }),
          };
        },
        (puzzle) => {
          compiled.set(puzzle.id, puzzle);
        },
        bytes.byteLength,
      );
    } catch (error) {
      throw reportIssue(
        { code: 'invalid-study', chapter },
        error instanceof Error ? error : new TypeError('Invalid study project'),
      );
    }
    const existing = this.#sources.get(source);
    if (existing) return existing;
    this.#sources.set(source, inspected);
    this.#projectedBytes += inspected.projectedBytes;
    this.#rawBytes += blobSize.call(source);
    while (
      this.#projectedBytes > COURSE_LIMITS.lessonBytes ||
      this.#rawBytes > sourceCacheBytes ||
      this.#sources.size > sourceCacheEntries
    ) {
      const [oldest, proof] = this.#sources.entries().next().value!;
      this.#projectedBytes -= proof.projectedBytes;
      this.#rawBytes -= blobSize.call(oldest);
      this.#sources.delete(oldest);
    }
    return inspected;
  }
}

/** Report whether a teacher bundle can be published and hand its lesson to the exporter. */
export async function checkCourse(input: string | Blob): Promise<CourseCheck> {
  const compiler = new CourseLessonCompiler();
  try {
    const course = await compiler.open(input);
    const lesson = await compiler.prepare(course);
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
      issue: (error instanceof Error ? courseIssues.get(error) : undefined) ?? {
        code: error instanceof RangeError ? 'course-limit' : 'invalid-course',
      },
    };
  }
}

function lessonPayload(lesson: CourseLesson): string {
  const payload = JSON.stringify(lesson).replaceAll('<', '\\u003c');
  bounded(payload, COURSE_LIMITS.lessonBytes);
  return payload;
}

/** Build a standalone document. The runtime is trusted code from the Banora build. */
export async function renderCourseLessonHtml(
  input: string | PreparedCourseLesson,
  runtime: string,
  locale: 'en' | 'ko' = 'en',
): Promise<string> {
  if (locale !== 'en' && locale !== 'ko') throw new TypeError('Unsupported course lesson language');
  const output =
    typeof input === 'string' ? await prepareCourseOutput(input) : preparedLessons.get(input);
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
    '</title><main id="lesson" aria-label="' +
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
