import { isCourseLineage } from './course-lineage.js';

const magic = new TextEncoder().encode('BANORA2\n');
const headerBytes = magic.length + 4;
export const courseManifestLimit = 256 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const digest = /^[0-9a-f]{64}$/;
const id = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export const coursePackageSchema = 'banora.course/v2';
export const COURSE_PACKAGE_LIMITS = Object.freeze({
  fileBytes: headerBytes + courseManifestLimit + 64 * 1024 * 1024,
  sourceBytes: 32 * 1024 * 1024,
  sources: 12,
});

export interface CoursePackageSource {
  readonly sha256: string;
  readonly bytes: number;
  readonly positionIds: readonly string[];
}

export interface CoursePackageChapter {
  readonly id: string;
  readonly title: string;
  readonly sourceSha256: string;
  readonly positions: readonly string[];
  readonly puzzles: readonly string[];
}

export interface CoursePackageManifest {
  readonly schemaVersion: typeof coursePackageSchema;
  readonly courseId: string;
  readonly title: string;
  readonly legacyLineage?: string;
  readonly assignmentId?: string;
  readonly sources: readonly CoursePackageSource[];
  readonly chapters: readonly CoursePackageChapter[];
}

export interface CoursePackage {
  readonly manifest: CoursePackageManifest;
  readonly sources: ReadonlyMap<string, Blob>;
}

export interface CoursePackageParts {
  readonly bundle: CoursePackage;
  readonly manifestBytes: Uint8Array<ArrayBuffer>;
}

function invalid(): never {
  throw new TypeError('Invalid course package');
}

function fields(value: unknown, allowed: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => allowed.includes(key))
  );
}

function ids(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === 'string' && id.test(item)) &&
    new Set(value).size === value.length
  );
}

function checkedManifest(value: unknown): CoursePackageManifest {
  if (
    !fields(value, [
      'schemaVersion',
      'courseId',
      'title',
      'legacyLineage',
      'assignmentId',
      'sources',
      'chapters',
    ]) ||
    value.schemaVersion !== coursePackageSchema ||
    !isCourseLineage(value.courseId) ||
    (value.assignmentId !== undefined && !isCourseLineage(value.assignmentId)) ||
    (value.legacyLineage !== undefined && !isCourseLineage(value.legacyLineage)) ||
    typeof value.title !== 'string' ||
    !Array.isArray(value.sources) ||
    !Array.isArray(value.chapters) ||
    value.sources.length > COURSE_PACKAGE_LIMITS.sources ||
    value.chapters.length > COURSE_PACKAGE_LIMITS.sources
  )
    invalid();
  const sources = new Map<string, Set<string>>();
  let bytes = 0;
  for (const source of value.sources) {
    if (
      !fields(source, ['sha256', 'bytes', 'positionIds']) ||
      typeof source.sha256 !== 'string' ||
      !digest.test(source.sha256) ||
      sources.has(source.sha256) ||
      typeof source.bytes !== 'number' ||
      !Number.isSafeInteger(source.bytes) ||
      source.bytes < 1 ||
      source.bytes > COURSE_PACKAGE_LIMITS.sourceBytes ||
      !ids(source.positionIds)
    )
      invalid();
    sources.set(source.sha256, new Set(source.positionIds));
    bytes += source.bytes;
  }
  if (bytes > 64 * 1024 * 1024)
    throw new RangeError('Course package sources exceed their size limit');
  const used = new Set<string>();
  const chapters = new Set<string>();
  for (const chapter of value.chapters) {
    if (
      !fields(chapter, ['id', 'title', 'sourceSha256', 'positions', 'puzzles']) ||
      typeof chapter.id !== 'string' ||
      !id.test(chapter.id) ||
      chapters.has(chapter.id) ||
      typeof chapter.title !== 'string' ||
      typeof chapter.sourceSha256 !== 'string' ||
      !ids(chapter.positions) ||
      !ids(chapter.puzzles)
    )
      invalid();
    const positions = sources.get(chapter.sourceSha256);
    if (!positions || chapter.positions.some((position) => !positions.has(position))) invalid();
    used.add(chapter.sourceSha256);
    chapters.add(chapter.id);
  }
  if (used.size !== sources.size) invalid();
  return value as unknown as CoursePackageManifest;
}

export async function isCoursePackageFile(input: Blob): Promise<boolean> {
  const prefix = new Uint8Array(await input.slice(0, magic.length).arrayBuffer());
  return prefix.length === magic.length && magic.every((byte, index) => prefix[index] === byte);
}

export async function readCoursePackageFile(input: Blob): Promise<CoursePackage> {
  return (await readCoursePackageParts(input)).bundle;
}

export function decodeCourseManifest(bytes: Uint8Array): CoursePackageManifest {
  if (bytes.byteLength < 2 || bytes.byteLength > courseManifestLimit) invalid();
  return checkedManifest(JSON.parse(decoder.decode(bytes)));
}

export async function readCoursePackageParts(input: Blob): Promise<CoursePackageParts> {
  if (input.size > COURSE_PACKAGE_LIMITS.fileBytes)
    throw new RangeError('Course package is too large');
  if (input.size < headerBytes || !(await isCoursePackageFile(input))) invalid();
  const header = await input.slice(0, headerBytes).arrayBuffer();
  const length = new DataView(header).getUint32(magic.length);
  if (length < 2 || length > courseManifestLimit || headerBytes + length > input.size) invalid();
  let offset = headerBytes + length;
  const manifestBytes = new Uint8Array(await input.slice(headerBytes, offset).arrayBuffer());
  const manifest = decodeCourseManifest(manifestBytes);
  const sources = new Map<string, Blob>();
  for (const { sha256, bytes } of manifest.sources) {
    if (offset + bytes > input.size) invalid();
    sources.set(sha256, input.slice(offset, offset + bytes, 'application/json'));
    offset += bytes;
  }
  if (offset !== input.size) invalid();
  return { bundle: { manifest, sources }, manifestBytes };
}

export function writeCoursePackageFile(
  { manifest, sources }: CoursePackage,
  exactManifest?: Uint8Array<ArrayBuffer>,
): Blob {
  checkedManifest(manifest);
  const json = exactManifest ?? encoder.encode(JSON.stringify(manifest));
  if (json.byteLength > courseManifestLimit)
    throw new RangeError('Course package manifest is too large');
  const header = new Uint8Array(headerBytes);
  header.set(magic);
  new DataView(header.buffer).setUint32(magic.length, json.byteLength);
  if (sources.size !== manifest.sources.length) invalid();
  const contents = manifest.sources.map(({ sha256, bytes }) => {
    const source = sources.get(sha256);
    if (!(source instanceof Blob) || source.size !== bytes) invalid();
    return source;
  });
  return new Blob([header, json, ...contents], { type: 'application/vnd.banora.course' });
}
