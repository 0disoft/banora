import { STUDY_PROJECT_LIMITS } from './study-project.js';
import type { CourseCheckIssue } from './course.js';
const encoder = new TextEncoder();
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

const courseIssues = new WeakMap<Error, CourseCheckIssue>();

export function reportIssue(issue: CourseCheckIssue, error: Error) {
  if (courseIssues.has(error)) return error;
  courseIssues.set(error, issue);
  return error;
}

/** Return the input issue attached by the course reader or compiler. */
export function getCourseIssue(error: unknown): CourseCheckIssue | undefined {
  return error instanceof Error ? courseIssues.get(error) : undefined;
}

export function bounded(text: unknown, maximum: number): Uint8Array<ArrayBuffer> {
  if (typeof text !== 'string' || text.length > maximum)
    throw new RangeError('Course data exceeds its size limit');
  const bytes = encoder.encode(text);
  if (bytes.byteLength > maximum) throw new RangeError('Course data exceeds its size limit');
  return bytes;
}

export async function digest(bytes: Uint8Array<ArrayBuffer>) {
  return new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
}

export const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
