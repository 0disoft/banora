import {
  COURSE_LIMITS,
  createCourseChapter,
  getCourseChapterDetails,
  openCourseBundle,
  serializeCourseBundle,
} from '@0disoft/banora/course';
import type { CourseBundle, CourseChapter, CourseChapterDetails } from '@0disoft/banora/course';
import { serializeStudyProject } from '@0disoft/banora/study-project';
import type { StudyProject } from '@0disoft/banora/study-project';

export interface CourseDraftChapter extends Omit<CourseChapter, 'source'> {
  readonly source: Blob;
  readonly details: CourseChapterDetails;
}

export interface CourseDraft {
  readonly title: string;
  readonly chapters: readonly CourseDraftChapter[];
}

export type CourseJobInputs = {
  'course-open': File;
  'course-add': readonly { id: string; source: File | StudyProject }[];
  'course-save': CourseDraft;
  'course-publish': { draft: CourseDraft; locale: 'en' | 'ko' };
};
export type CourseJobOutputs = {
  'course-open': CourseDraft;
  'course-add': readonly CourseDraftChapter[];
  'course-save': Blob;
  'course-publish': Blob;
};
export type CourseJob = {
  [Kind in keyof CourseJobInputs]: { kind: Kind; input: CourseJobInputs[Kind] };
}[keyof CourseJobInputs];

async function decode(value: Blob, max: number): Promise<string> {
  if (value.size > max) throw new RangeError('Course file too large');
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
    await value.arrayBuffer(),
  );
}

function forEditor(chapter: CourseChapter, original?: Blob): CourseDraftChapter {
  return {
    ...chapter,
    source: original ?? new Blob([chapter.source], { type: 'application/json' }),
    details: getCourseChapterDetails(chapter),
  };
}

async function serialize(draft: CourseDraft): Promise<string> {
  const chapters: CourseChapter[] = [];
  for (const { source, details: _details, ...chapter } of draft.chapters)
    chapters.push({ ...chapter, source: await decode(source, COURSE_LIMITS.sourceBytes) });
  const bundle: CourseBundle = { schemaVersion: 'banora.course/v1', title: draft.title, chapters };
  return serializeCourseBundle(bundle);
}

export async function prepareCourseJob(
  job: CourseJob,
): Promise<CourseJobOutputs[keyof CourseJobOutputs]> {
  if (job.kind === 'course-open') {
    const course = await openCourseBundle(await decode(job.input, COURSE_LIMITS.bytes));
    return { title: course.title, chapters: course.chapters.map((chapter) => forEditor(chapter)) };
  }
  if (job.kind === 'course-add') {
    const chapters: CourseDraftChapter[] = [];
    for (const { id, source } of job.input) {
      const text =
        source instanceof Blob
          ? await decode(source, COURSE_LIMITS.sourceBytes)
          : serializeStudyProject(source);
      const chapter = await createCourseChapter(text, { id, positions: [], puzzles: [] });
      chapters.push(forEditor(chapter, source instanceof Blob ? source : undefined));
    }
    return chapters;
  }
  if (job.kind === 'course-save') {
    const text = await serialize(job.input);
    return new Blob([text], { type: 'application/json' });
  }
  const { exportCourseLesson } = await import('@0disoft/banora/course-lesson');
  const html = await exportCourseLesson(await serialize(job.input.draft), job.input.locale);
  return new Blob([html], { type: 'text/html;charset=utf-8' });
}
