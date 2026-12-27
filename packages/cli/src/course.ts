import { dirname, resolve } from 'node:path';
import { openAsBlob } from 'node:fs';
import { canonicalPath, CliError, json, pathKey, readInput, saveOutput } from './io.js';
import type { CourseCheckIssue } from '@0disoft/banora/course';

export async function courseCommand(
  command:
    | 'course-export'
    | 'course-chapter'
    | 'course-migrate'
    | 'course-downgrade'
    | 'course-publication',
  flags: Readonly<Record<string, string | boolean>>,
  read: (path: string, maximumBytes: number) => Promise<Buffer<ArrayBuffer>>,
): Promise<{ output: string; content: string | Uint8Array }> {
  const { input, output, chapter } = flags;
  if (typeof input !== 'string' || typeof output !== 'string')
    throw new CliError('usage', 'Course commands require --input COURSE and --output FILE.');
  if (command === 'course-chapter' && typeof chapter !== 'string')
    throw new CliError('usage', 'course-chapter requires --chapter ID.');
  const {
    COURSE_PACKAGE_LIMITS,
    checkCourse,
    CourseLessonCompiler,
    coursePublicationRecord,
    serializeCourseHistory,
    migrateCourseBundle,
    exportLegacyCourseBundle,
    isCourseLineage,
  } = await import('@0disoft/banora/course');
  if (flags.assignment !== undefined && !isCourseLineage(flags.assignment))
    throw new CliError('usage', '--assignment requires a UUID v4.');
  const bytes = await read(input, COURSE_PACKAGE_LIMITS.fileBytes);
  try {
    const source = new Blob([bytes]);
    if (command === 'course-migrate')
      return {
        output,
        content: new Uint8Array(await (await migrateCourseBundle(source)).arrayBuffer()),
      };
    if (command === 'course-downgrade')
      return { output, content: await exportLegacyCourseBundle(source) };
    if (command === 'course-export' || command === 'course-publication') {
      const checked = await checkCourse(source, {
        assignmentId: flags.assignment as string | undefined,
      });
      if (!checked.ok) throw new TypeError('Invalid course lesson');
      if (command === 'course-publication') {
        const record = coursePublicationRecord(checked.lesson);
        if (!record) throw new TypeError('Expected a portable course package');
        return { output, content: serializeCourseHistory([record]) + '\n' };
      }
      const { exportCourseLesson } = await import('@0disoft/banora/course-lesson');
      return { output, content: await exportCourseLesson(checked.lesson) };
    }
    const course = await new CourseLessonCompiler().open(source);
    const found = course.chapters.find(({ id }) => id === chapter);
    if (!found) throw new TypeError('Unknown course chapter ID');
    return { output, content: new Uint8Array(await found.source.arrayBuffer()) };
  } catch {
    throw new CliError('input', 'Invalid course, unknown chapter or missing lesson material.');
  }
}

const response = { schemaVersion: 'banora.cli/v1' } as const;

async function boundedCourseFile(path: string, limit: number): Promise<Blob> {
  if (path === '-') return new Blob([await readInput(path, limit)]);
  const file = await openAsBlob(path).catch(() => {
    throw new CliError('input', 'Input file could not be read.');
  });
  if (file.size > limit) throw new CliError('limit', 'Course file exceeds its size limit.');
  return file;
}

export async function courseDeltaCommand(
  command: 'course-diff' | 'course-apply',
  flags: Readonly<Record<string, string | boolean>>,
) {
  const { base, input, output } = flags;
  if (
    typeof base !== 'string' ||
    typeof input !== 'string' ||
    typeof output !== 'string' ||
    output === '-' ||
    (base === '-' && input === '-')
  )
    throw new CliError(
      'usage',
      'Use --base COURSE, --input FILE and --output FILE. Only one input may use stdin.',
    );
  const {
    COURSE_DELTA_LIMITS,
    COURSE_PACKAGE_LIMITS,
    CourseDeltaError,
    createCourseDelta,
    applyCourseDelta,
  } = await import('@0disoft/banora/course');
  const original = await boundedCourseFile(base, COURSE_PACKAGE_LIMITS.fileBytes);
  const incoming = await boundedCourseFile(
    input,
    command === 'course-diff' ? COURSE_PACKAGE_LIMITS.fileBytes : COURSE_DELTA_LIMITS.fileBytes,
  );
  let artifact;
  try {
    artifact =
      command === 'course-diff'
        ? await createCourseDelta(original, incoming)
        : await applyCourseDelta(original, incoming);
  } catch (error) {
    throw new CliError(
      'input',
      error instanceof CourseDeltaError
        ? error.message
        : 'Could not verify the course packages or update.',
    );
  }
  const saved = await saveOutput(
    output,
    new Uint8Array(await artifact.arrayBuffer()),
    [base, input],
    flags.force === true,
  );
  return { ...response, kind: command, ok: true, bytes: artifact.size, output: saved };
}

export async function courseImpactCommand(flags: Readonly<Record<string, string | boolean>>) {
  const { previous, input, history, output } = flags;
  if (
    typeof previous !== 'string' ||
    typeof input !== 'string' ||
    [previous, input, history].filter((path) => path === '-').length > 1
  )
    throw new CliError(
      'usage',
      'course-impact requires --previous COURSE and --input COURSE. Only one input may use stdin.',
    );
  if (flags.force && (typeof output !== 'string' || output === '-'))
    throw new CliError('usage', '--force requires a report output file.');
  const { CourseLessonCompiler, COURSE_PACKAGE_LIMITS, COURSE_HISTORY_LIMITS, readCourseHistory } =
    await import('@0disoft/banora/course');
  const compiler = new CourseLessonCompiler();
  const before = new Blob([await readInput(previous, COURSE_PACKAGE_LIMITS.fileBytes)]);
  const after = new Blob([await readInput(input, COURSE_PACKAGE_LIMITS.fileBytes)]);
  const historyText =
    typeof history === 'string' ? await readInput(history, COURSE_HISTORY_LIMITS.bytes) : undefined;
  let impact;
  try {
    const known = historyText
      ? readCourseHistory(new TextDecoder('utf-8', { fatal: true }).decode(historyText))
      : [];
    impact = await compiler.compareImpact(before, await compiler.open(after), known);
  } catch {
    throw new CliError(
      'input',
      'Could not compare the course revisions or read the publication history.',
    );
  }
  const result = { ...response, ok: true, kind: 'course-impact' };
  return typeof output === 'string' && output !== '-'
    ? {
        ...result,
        output: await saveOutput(
          output,
          JSON.stringify(impact) + '\n',
          [previous, input, ...(typeof history === 'string' ? [history] : [])],
          flags.force === true,
        ),
      }
    : { ...result, impact };
}
const manifestSchema = 'banora.course-publish/v1';
const manifestLimit = 64 * 1024;
const batchLimit = 32;

async function inspectFile(input: string, assignmentId?: string) {
  const { COURSE_PACKAGE_LIMITS, checkCourse } = await import('@0disoft/banora/course');
  let bytes: Buffer<ArrayBuffer>;
  try {
    bytes = await readInput(input, COURSE_PACKAGE_LIMITS.fileBytes);
  } catch (error) {
    const code = error instanceof CliError && error.code === 'limit' ? 'course-limit' : 'input';
    return { ok: false, issue: { code } } as const;
  }
  return checkCourse(new Blob([bytes]), { assignmentId });
}

export async function checkCourseCommand(
  input: string | boolean | undefined,
  assignment?: string | boolean,
) {
  if (typeof input !== 'string')
    throw new CliError('usage', 'course-check requires --input COURSE.');
  const { isCourseLineage } = await import('@0disoft/banora/course');
  if (assignment !== undefined && !isCourseLineage(assignment))
    throw new CliError('usage', '--assignment requires a UUID v4.');
  const result = await inspectFile(input, assignment);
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
    ...(result.lesson.publication && { publication: result.lesson.publication }),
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
  assignmentId?: string;
};

async function batchEntries(manifest: unknown, base: string): Promise<BatchEntry[]> {
  const { isCourseLineage } = await import('@0disoft/banora/course');
  if (
    !record(manifest) ||
    (manifest.schemaVersion !== manifestSchema &&
      manifest.schemaVersion !== 'banora.course-publish/v2') ||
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
      (row.assignmentId !== undefined &&
        (manifest.schemaVersion !== 'banora.course-publish/v2' ||
          !isCourseLineage(row.assignmentId))) ||
      (row.locale !== undefined && row.locale !== 'en' && row.locale !== 'ko')
    )
      throw new CliError('input', `Invalid input, output or locale at manifest index ${index}.`);
    return {
      index,
      input: resolve(base, row.input),
      output: resolve(base, row.output),
      locale: row.locale === 'ko' ? 'ko' : 'en',
      assignmentId: row.assignmentId,
    };
  });
}

type BatchFailure = CourseCheckIssue | { code: 'input' | 'output' };
type BatchRow = Omit<BatchEntry, 'locale' | 'assignmentId'> &
  (
    | {
        ok: true;
        version: string;
        publication?: import('@0disoft/banora/course').CoursePublication;
      }
    | { ok: false; issue: BatchFailure }
  );

export async function publishCourseBatch(
  manifestPath: string | boolean | undefined,
  force: boolean,
) {
  if (typeof manifestPath !== 'string')
    throw new CliError('usage', 'course-publish-batch requires --manifest FILE.');
  const base = manifestPath === '-' ? process.cwd() : dirname(resolve(manifestPath));
  const entries = await batchEntries(json(await readInput(manifestPath, manifestLimit)), base);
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
  for (const { locale, assignmentId, ...entry } of entries) {
    const result = await inspectFile(entry.input, assignmentId);
    if (!result.ok) {
      courses.push({ ...entry, ...result });
      continue;
    }
    const html = await exportCourseLesson(result.lesson, locale);
    try {
      await saveOutput(entry.output, html, protectedPaths, force);
      courses.push({
        ...entry,
        ok: true,
        version: result.lesson.version,
        ...(result.lesson.publication && { publication: result.lesson.publication }),
      });
    } catch (error) {
      if (!(error instanceof CliError) || error.code !== 'output') throw error;
      courses.push({ ...entry, ok: false, issue: { code: 'output' } });
    }
  }
  const ok = courses.every((course) => course.ok);
  if (!ok) process.exitCode = 3;
  return { ...response, kind: 'course-publish-batch', ok, courses };
}

export async function courseResultsCommand(
  flags: Readonly<Record<string, string | boolean>>,
  kind: 'course-results' | 'assignment-results' = 'course-results',
) {
  const { manifest: path, output } = flags;
  if (typeof path !== 'string') throw new CliError('usage', `${kind} requires --manifest FILE.`);
  if (flags.force && (typeof output !== 'string' || output === '-'))
    throw new CliError('usage', '--force requires a report output file.');
  const base = path === '-' ? process.cwd() : dirname(resolve(path));
  const input = json(await readInput(path, manifestLimit));
  const {
    COURSE_RESULTS_LIMITS,
    COURSE_ASSIGNMENT_LIMITS,
    COURSE_PACKAGE_LIMITS,
    isCourseLineage,
    isCourseLearnerId,
    reportCourseProgress,
    reportAssignmentProgress,
    summarizeCourseClass,
    courseGrowth,
  } = await import('@0disoft/banora/course');
  if (
    !record(input) ||
    !Array.isArray(input.learners) ||
    input.learners.length > COURSE_RESULTS_LIMITS.learners
  )
    throw new CliError(
      'input',
      kind === 'course-results'
        ? 'Expected a bounded banora.course-submissions/v1 manifest.'
        : 'Expected a bounded learner list.',
    );
  const courses: { path: string; assignmentId?: string }[] = [];
  if (kind === 'assignment-results') {
    if (
      input.schemaVersion !== 'banora.assignment-submissions/v1' ||
      !Array.isArray(input.assignments) ||
      input.assignments.length < 2 ||
      input.assignments.length > COURSE_ASSIGNMENT_LIMITS.assignments
    )
      throw new CliError(
        'input',
        'Expected banora.assignment-submissions/v1 with two to eight assignments.',
      );
    for (const entry of input.assignments) {
      if (
        !record(entry) ||
        !filePath(entry.course) ||
        (entry.assignmentId !== undefined && !isCourseLineage(entry.assignmentId))
      )
        throw new CliError('input', 'Invalid course or assignment ID.');
      courses.push({ path: resolve(base, entry.course), assignmentId: entry.assignmentId });
    }
  } else {
    if (
      (input.schemaVersion !== 'banora.course-submissions/v1' &&
        input.schemaVersion !== 'banora.course-submissions/v2') ||
      (input.assignmentId !== undefined &&
        (input.schemaVersion !== 'banora.course-submissions/v2' ||
          !isCourseLineage(input.assignmentId))) ||
      !filePath(input.course)
    )
      throw new CliError('input', 'Expected a bounded banora.course-submissions/v1 manifest.');
    courses.push({
      path: resolve(base, input.course),
      assignmentId: input.assignmentId as string | undefined,
    });
  }
  const ids = new Set<string>();
  const learners = input.learners.map((learner, index) => {
    if (
      !record(learner) ||
      !isCourseLearnerId(learner.id) ||
      ids.has(learner.id) ||
      !Array.isArray(learner.files) ||
      learner.files.length > COURSE_RESULTS_LIMITS.perLearner ||
      !learner.files.every(filePath)
    )
      throw new CliError(
        'input',
        `Invalid learner or submission paths at manifest index ${index}.`,
      );
    ids.add(learner.id);
    return {
      id: learner.id,
      files: (learner.files as string[]).map((file) => resolve(base, file)),
    };
  });
  const checked =
    kind === 'course-results'
      ? await inspectFile(courses[0]!.path, courses[0]!.assignmentId)
      : undefined;
  if (checked && !checked.ok) {
    process.exitCode = 2;
    return { ...response, kind, ...checked };
  }
  const submissions = [];
  for (const { id, files } of learners) {
    const backups: (Blob | string)[] = [];
    for (const file of files) {
      try {
        backups.push(await openAsBlob(file));
      } catch {
        backups.push('');
      }
    }
    submissions.push({ id, submissions: backups });
  }
  let report;
  try {
    if (checked) report = await reportCourseProgress(checked.lesson, submissions);
    else {
      const files = new Map<string, Blob>();
      const assignments = [];
      for (const { path, assignmentId } of courses) {
        const course =
          files.get(path) ?? (await boundedCourseFile(path, COURSE_PACKAGE_LIMITS.fileBytes));
        files.set(path, course);
        assignments.push({ course, assignmentId });
      }
      report = await reportAssignmentProgress(assignments, submissions);
    }
  } catch (error) {
    if (error instanceof CliError) throw error;
    if (error instanceof RangeError)
      throw new CliError(
        'limit',
        kind === 'course-results'
          ? 'Course submissions are too large.'
          : 'Course inputs or submissions exceed their limits.',
      );
    if (kind === 'assignment-results')
      throw new CliError('input', 'Could not verify the assigned course publications.');
    throw error;
  }
  const ok = report.learners.every(({ submissions }) =>
    submissions.every((entry) => {
      const status = typeof entry === 'string' ? entry : entry.status;
      return status === 'accepted' || status === 'historical';
    }),
  );
  if (flags.growth) {
    if (flags['class-summary']) throw new CliError('usage', 'Choose growth or class summary.');
    const data = summarizeCourseClass(report);
    report = {
      schemaVersion: 'banora.class-growth/v1',
      learners: data.learners.map((id) => courseGrowth(data, id)),
    };
  } else if (flags['class-summary']) report = summarizeCourseClass(report);
  const reply = { ...response, kind, ok };
  if (!ok) process.exitCode = 3;
  if (typeof output === 'string' && output !== '-') {
    const saved = await saveOutput(
      output,
      JSON.stringify(report) + '\n',
      [path, ...courses.map(({ path }) => path), ...learners.flatMap(({ files }) => files)],
      flags.force === true,
      { ownerOnly: true },
    );
    return { ...reply, output: saved };
  }
  return { ...reply, report };
}
