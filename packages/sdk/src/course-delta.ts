import {
  COURSE_PACKAGE_LIMITS,
  courseManifestLimit,
  decodeCourseManifest,
} from './course-package.js';
import type { CoursePackageParts } from './course-package.js';

const magic = new TextEncoder().encode('BANORD1\n');
const shaBytes = 32;
const hashOffset = magic.length;
const lengthOffset = hashOffset + 2 * shaBytes;
const headerBytes = lengthOffset + 4;

export const COURSE_DELTA_LIMITS = Object.freeze({
  fileBytes: COURSE_PACKAGE_LIMITS.fileBytes + 2 * shaBytes,
});

export class CourseDeltaError extends TypeError {
  constructor(
    readonly code: 'invalid-delta' | 'wrong-base' | 'different-course',
    message: string,
  ) {
    super(message);
  }
}

const invalid = () => new CourseDeltaError('invalid-delta', 'Invalid course update');
const hash = async (bytes: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
const same = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, index) => byte === b[index]);

export async function isCourseDeltaFile(input: Blob): Promise<boolean> {
  return same(magic, new Uint8Array(await input.slice(0, magic.length).arrayBuffer()));
}

function requireSameCourse(
  before: CoursePackageParts,
  after: CoursePackageParts['bundle']['manifest'],
) {
  if (before.bundle.manifest.courseId !== after.courseId)
    throw new CourseDeltaError('different-course', 'A course update must stay within one course');
}

/** Encode exact target manifest bytes and target sources absent from the verified base. */
export async function writeCourseDelta(
  before: CoursePackageParts,
  after: CoursePackageParts,
): Promise<Blob> {
  requireSameCourse(before, after.bundle.manifest);
  const header = new Uint8Array(headerBytes);
  header.set(magic);
  const [baseHash, nextHash] = await Promise.all([
    hash(before.manifestBytes),
    hash(after.manifestBytes),
  ]);
  header.set(baseHash, hashOffset);
  header.set(nextHash, hashOffset + shaBytes);
  new DataView(header.buffer).setUint32(lengthOffset, after.manifestBytes.byteLength);
  const additions = after.bundle.manifest.sources.filter(
    ({ sha256 }) => !before.bundle.sources.has(sha256),
  );
  return new Blob(
    [
      header,
      after.manifestBytes,
      ...additions.map(({ sha256 }) => after.bundle.sources.get(sha256)!),
    ],
    { type: 'application/vnd.banora.course-delta' },
  );
}

/** Stage references and slices. The compiler verifies each staged source before publishing. */
export async function stageCourseDelta(
  before: CoursePackageParts,
  update: Blob,
): Promise<CoursePackageParts> {
  if (update.size > COURSE_DELTA_LIMITS.fileBytes)
    throw new RangeError('Course update is too large');
  if (update.size < headerBytes) throw invalid();
  const header = new Uint8Array(await update.slice(0, headerBytes).arrayBuffer());
  if (!same(magic, header.subarray(0, hashOffset))) throw invalid();
  if (!same(await hash(before.manifestBytes), header.subarray(hashOffset, hashOffset + shaBytes)))
    throw new CourseDeltaError('wrong-base', 'Course update requires its exact base package');
  const length = new DataView(header.buffer).getUint32(lengthOffset);
  let offset = headerBytes + length;
  if (length < 2 || length > courseManifestLimit || offset > update.size) throw invalid();
  const manifestBytes = new Uint8Array(await update.slice(headerBytes, offset).arrayBuffer());
  if (!same(await hash(manifestBytes), header.subarray(hashOffset + shaBytes, lengthOffset)))
    throw invalid();
  let manifest;
  try {
    manifest = decodeCourseManifest(manifestBytes);
  } catch {
    throw invalid();
  }
  requireSameCourse(before, manifest);
  const sources = new Map<string, Blob>();
  for (const { sha256, bytes } of manifest.sources) {
    const original = before.bundle.sources.get(sha256);
    if (original) {
      if (original.size !== bytes) throw invalid();
      sources.set(sha256, original);
    } else {
      if (offset + bytes > update.size) throw invalid();
      sources.set(sha256, update.slice(offset, offset + bytes, 'application/json'));
      offset += bytes;
    }
  }
  if (offset !== update.size) throw invalid();
  return { bundle: { manifest, sources }, manifestBytes };
}
