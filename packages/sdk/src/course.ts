import { positionRecord } from './position-record.js';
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

function parseCourse(text: string): CourseBundle {
  const bytes = bounded(text, COURSE_LIMITS.fileBytes).byteLength;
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

async function compileChapter(
  source: string,
  options: ChapterOptions,
  output: 'details' | 'lesson' | 'identities',
  restored?: CourseChapter,
  verifiedDigest?: string,
) {
  const sourceSha256 =
    verifiedDigest ?? hex(await digest(bounded(source, COURSE_LIMITS.sourceBytes)));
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
      if (
        chapter.positions.some((index) => index >= project.positions.length) ||
        chapter.puzzles.some((id) => !definitions.has(id))
      )
        throw new RangeError('Course reference does not exist in this source chapter');
      const describe = (index: number, moveNumber: number) => {
        const { caption } = project.positions[index]!;
        return { moveNumber, ...(caption !== undefined && { caption }) };
      };
      if (output === 'details') {
        details.set(
          chapter,
          Object.freeze({
            positions: Object.freeze(
              project.positions.map((_, index) =>
                Object.freeze(
                  describe(index, controller.inspectNode(nodeIds[index]!)!.position.moveNumber),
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
        positions: chapter.positions.map((index) => {
          const state = controller.inspectNode(nodeIds[index]!)!;
          return {
            ...describe(index, state.position.moveNumber),
            comment: state.node.properties.C?.join('\n') ?? '',
            sgf: serializeSgf(positionRecord(state, false)),
          };
        }),
        puzzles: chapter.puzzles.map((id) => definitions.get(id)!),
      };
      return { chapter, lesson, fingerprints: await fingerprints() };
    },
    selected
      ? (puzzle) => {
          if (selected.has(puzzle.id)) compiled.set(puzzle.id, puzzle);
        }
      : undefined,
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
  const previous = parseCourse(previousText);
  const current = parseCourse(currentText);
  const continuity =
    !previous.lineage || !current.lineage
      ? 'edition-only'
      : previous.lineage === current.lineage
        ? 'same-course'
        : 'different-course';
  async function collect(course: CourseBundle) {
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
      for (const puzzle of await getChapterIdentities(chapter)) {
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

interface CachedChapter {
  readonly material: Pick<LessonChapter, 'positions' | 'puzzles'>;
  readonly sourceJsonBytes: number;
  readonly lessonBytes: number;
  readonly fingerprints: readonly string[];
}

/** Prepare lessons from immutable original files without serializing a teacher bundle first. */
export class CourseLessonCompiler {
  readonly #chapters = new Map<string, CachedChapter>();
  #bytes = 0;

  async prepare(input: {
    readonly title: string;
    readonly chapters: readonly CourseSourceChapter[];
    readonly lineage?: string;
  }): Promise<PreparedCourseLesson> {
    if (!Array.isArray(input.chapters) || input.chapters.length > COURSE_LIMITS.chapters)
      throw new TypeError('Invalid course bundle');
    const sources = input.chapters.map(({ source }) => source);
    const course = readCourse({
      title: input.title,
      schemaVersion: courseSchema,
      chapters: input.chapters.map((chapter) => ({ ...chapter, source: '' })),
      lineage: input.lineage,
    });
    let encodedCourseBytes = encoder.encode(JSON.stringify(course)).byteLength;
    const maximum = course.lineage ? COURSE_LIMITS.fileBytes : COURSE_LIMITS.bytes;
    let lessonBytes = 0;
    const chapters: LessonChapter[] = [];
    const fingerprints: (readonly string[])[] = [];
    for (const [index, chapter] of course.chapters.entries()) {
      const source = sources[index];
      if (!(source instanceof Blob) || source.size > COURSE_LIMITS.sourceBytes)
        throw new RangeError('Course source exceeds its size limit');
      const bytes = new Uint8Array(await source.arrayBuffer());
      const actualDigest = hex(await digest(bytes));
      if (actualDigest !== chapter.sourceSha256)
        throw new TypeError('Course chapter source has changed');
      const key = JSON.stringify([actualDigest, chapter.positions, chapter.puzzles]);
      const entry =
        this.#chapters.get(key) ?? (await this.#compileChapter(bytes, chapter, actualDigest));
      encodedCourseBytes += entry.sourceJsonBytes - 2; // The manifest already includes "".
      lessonBytes += entry.lessonBytes;
      if (encodedCourseBytes > maximum || lessonBytes > COURSE_LIMITS.lessonBytes)
        throw new RangeError('Course data exceeds its size limit');
      this.#retain(key, entry);
      chapters.push({ id: chapter.id, title: chapter.title, ...entry.material });
      fingerprints.push(entry.fingerprints);
    }
    const output = await finishLesson(course, chapters, fingerprints);
    const prepared = Object.freeze({ version: output.lesson.version });
    preparedLessons.set(prepared, output);
    return prepared;
  }

  async #compileChapter(
    bytes: Uint8Array<ArrayBuffer>,
    chapter: CourseChapter,
    verifiedDigest: string,
  ): Promise<CachedChapter> {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    const { lesson, fingerprints } = await compileChapter(
      text,
      chapter,
      'lesson',
      chapter,
      verifiedDigest,
    );
    const material = { positions: lesson!.positions, puzzles: lesson!.puzzles };
    return {
      material,
      sourceJsonBytes: encoder.encode(JSON.stringify(text)).byteLength,
      lessonBytes: bounded(JSON.stringify(material), COURSE_LIMITS.lessonBytes).byteLength,
      fingerprints: fingerprints!,
    };
  }

  #retain(key: string, entry: CachedChapter) {
    const previous = this.#chapters.get(key);
    if (previous) {
      this.#chapters.delete(key);
      this.#bytes -= previous.lessonBytes;
    }
    this.#chapters.set(key, entry);
    this.#bytes += entry.lessonBytes;
    while (
      this.#bytes > COURSE_LIMITS.lessonBytes ||
      this.#chapters.size > COURSE_LIMITS.chapters * 2
    ) {
      const oldest = this.#chapters.keys().next().value!;
      this.#bytes -= this.#chapters.get(oldest)!.lessonBytes;
      this.#chapters.delete(oldest);
    }
  }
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
  const payload = JSON.stringify(lesson).replaceAll('<', '\\u003c');
  bounded(payload, COURSE_LIMITS.lessonBytes);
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
