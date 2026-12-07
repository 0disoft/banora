import { CliError } from './io.js';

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
