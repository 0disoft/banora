import type { CourseSelection, CourseChapterDetails } from './course.js';
import { bounded, COURSE_LIMITS, digest, hex, reportIssue } from './course-internal.js';
import type { CompiledPuzzle } from './puzzle-authoring.js';
import type { PuzzleDefinition } from './puzzle-types.js';
import { withStudySource } from './study-project.js';

export interface SourceProof {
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

export const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
export const blobSize = Object.getOwnPropertyDescriptor(Blob.prototype, 'size')!.get!;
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

export async function readBlob(blob: Blob, maximum: number): Promise<Uint8Array<ArrayBuffer>> {
  if (!(blob instanceof Blob) || blobSize.call(blob) > maximum)
    throw new RangeError('Course source exceeds its size limit');
  return new Uint8Array(await Blob.prototype.arrayBuffer.call(blob));
}

export function requireSelection(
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

export function requireMaterial(chapter: CourseSelection & { readonly id: string }) {
  if (!chapter.positions.length && !chapter.puzzles.length)
    throw reportIssue(
      { code: 'empty-selection', chapter: chapter.id },
      new RangeError('Select at least one position or puzzle in every chapter'),
    );
}

export function confirmDigest(chapter: string, sha256: string, expected?: string) {
  if (expected !== undefined && expected !== sha256)
    throw reportIssue(
      { code: 'source-changed', chapter },
      new TypeError('Course chapter source has changed'),
    );
}

type StudySourceArgs = Parameters<Parameters<typeof withStudySource>[1]>;
type SourceText = { text: string; sha256: string; sourceJsonBytes: number; bytes: number };

export function releaseBytes(bytes: Uint8Array<ArrayBuffer>) {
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

export async function withCourseSource<T>(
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
