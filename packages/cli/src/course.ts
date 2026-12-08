import { dirname, resolve } from 'node:path';
import { canonicalPath, CliError, json, pathKey, readInput, saveOutput } from './io.js';
import type { CourseCheckIssue } from '@0disoft/banora/course';

export async function courseCommand(
  command: 'course-export' | 'course-chapter',
  flags: Readonly<Record<string, string | boolean>>,
  read: (path: string, maximumBytes: number) => Promise<Buffer>,
): Promise<{ output: string; content: string }> {
  const { input, output, chapter } = flags;
  if (typeof input !== 'string' || typeof output !== 'string')
    throw new CliError('usage', 'Course commands require --input COURSE and --output FILE.');
  if (command === 'course-chapter' && typeof chapter !== 'string')
    throw new CliError('usage', 'course-chapter requires --chapter ID.');
  const { COURSE_LIMITS, openCourseBundle } = await import('@0disoft/banora/course');
  const bytes = await read(input, COURSE_LIMITS.fileBytes);
  try {
    const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (command === 'course-export') {
      const { exportCourseLesson } = await import('@0disoft/banora/course-lesson');
      return { output, content: await exportCourseLesson(source) };
    }
    const course = await openCourseBundle(source);
    const found = course.chapters.find(({ id }) => id === chapter);
    if (!found) throw new TypeError('Unknown course chapter ID');
    return { output, content: found.source };
  } catch {
    throw new CliError('input', 'Invalid course, unknown chapter or missing lesson material.');
  }
}

const response = { schemaVersion: 'banora.cli/v1' } as const;
const manifestSchema = 'banora.course-publish/v1';
const manifestLimit = 64 * 1024;
const batchLimit = 32;

async function inspectFile(input: string) {
  const { COURSE_LIMITS, checkCourse } = await import('@0disoft/banora/course');
  let bytes: Buffer<ArrayBuffer>;
  try {
    bytes = await readInput(input, COURSE_LIMITS.fileBytes);
  } catch (error) {
    const code = error instanceof CliError && error.code === 'limit' ? 'course-limit' : 'input';
    return { ok: false, issue: { code } } as const;
  }
  return checkCourse(new Blob([bytes]));
}

export async function checkCourseCommand(input: string | boolean | undefined) {
  if (typeof input !== 'string')
    throw new CliError('usage', 'course-check requires --input COURSE.');
  const result = await inspectFile(input);
  const report = { ...response, kind: 'course-check' };
  if (!result.ok) {
    process.exitCode = 2;
    return { ...report, ...result };
  }
  return {
    ...report,
    ok: true,
    title: result.title,
    version: result.lesson.version,
    chapters: result.chapters,
  };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function filePath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim() !== '' &&
    value !== '-' &&
    value.length <= 4096 &&
    !value.includes('\0')
  );
}

type BatchEntry = {
  index: number;
  input: string;
  output: string;
  locale: 'en' | 'ko';
};

function batchEntries(manifest: unknown, base: string): BatchEntry[] {
  if (
    !record(manifest) ||
    manifest.schemaVersion !== manifestSchema ||
    !Array.isArray(manifest.courses) ||
    manifest.courses.length < 1 ||
    manifest.courses.length > batchLimit
  )
    throw new CliError('input', 'Expected banora.course-publish/v1 with 1 to 32 courses.');
  return manifest.courses.map((row, index) => {
    if (
      !record(row) ||
      !filePath(row.input) ||
      !filePath(row.output) ||
      (row.locale !== undefined && row.locale !== 'en' && row.locale !== 'ko')
    )
      throw new CliError('input', `Invalid input, output or locale at manifest index ${index}.`);
    return {
      index,
      input: resolve(base, row.input),
      output: resolve(base, row.output),
      locale: row.locale === 'ko' ? 'ko' : 'en',
    };
  });
}

type BatchFailure = CourseCheckIssue | { code: 'input' | 'output' };
type BatchRow = Omit<BatchEntry, 'locale'> &
  ({ ok: true; version: string } | { ok: false; issue: BatchFailure });

export async function publishCourseBatch(
  manifestPath: string | boolean | undefined,
  force: boolean,
) {
  if (typeof manifestPath !== 'string')
    throw new CliError('usage', 'course-publish-batch requires --manifest FILE.');
  const base = manifestPath === '-' ? process.cwd() : dirname(resolve(manifestPath));
  const entries = batchEntries(json(await readInput(manifestPath, manifestLimit)), base);
  const outputs = new Set<string>();
  for (const { output } of entries) {
    const key = pathKey(await canonicalPath(output));
    if (outputs.has(key))
      throw new CliError('input', 'Batch output paths must be unique, including aliases.');
    outputs.add(key);
  }

  const protectedPaths = [manifestPath, ...entries.map(({ input }) => input)];
  const { exportCourseLesson } = await import('@0disoft/banora/course-lesson');
  const courses: BatchRow[] = [];
  for (const { locale, ...entry } of entries) {
    const result = await inspectFile(entry.input);
    if (!result.ok) {
      courses.push({ ...entry, ...result });
      continue;
    }
    const html = await exportCourseLesson(result.lesson, locale);
    try {
      await saveOutput(entry.output, html, protectedPaths, force);
      courses.push({ ...entry, ok: true, version: result.lesson.version });
    } catch (error) {
      if (!(error instanceof CliError) || error.code !== 'output') throw error;
      courses.push({ ...entry, ok: false, issue: { code: 'output' } });
    }
  }
  const ok = courses.every((course) => course.ok);
  if (!ok) process.exitCode = 3;
  return { ...response, kind: 'course-publish-batch', ok, courses };
}
