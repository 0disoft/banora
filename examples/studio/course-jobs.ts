import {
  COURSE_LIMITS,
  compareCourseRevisions,
  CourseLessonCompiler,
  createCourseChapter,
  getCourseChapterDetails,
  isCourseLineage,
  matchingCoursePuzzles,
  openCourseBundle,
  serializeCourseBundle,
} from '@0disoft/banora/course';
import type {
  CourseBundle,
  CourseChapter,
  CourseChapterDetails,
  CourseRevisionComparison,
  CourseSourceChapter,
} from '@0disoft/banora/course';
import { serializeStudyProject } from '@0disoft/banora/study-project';
import type { StudyProject } from '@0disoft/banora/study-project';

export interface CourseDraftChapter extends Omit<CourseChapter, 'source'> {
  readonly source: Blob;
  readonly details: CourseChapterDetails;
}

export interface CourseDraft {
  readonly title: string;
  readonly chapters: readonly CourseDraftChapter[];
  readonly lineage?: string;
}

export interface CourseRecoveryDraft {
  readonly title: string;
  readonly chapters: readonly CourseSourceChapter[];
  readonly lineage?: string;
}

export type CourseJobInputs = {
  'course-open': File;
  'course-restore': CourseRecoveryDraft;
  'course-add': readonly { id: string; source: File | StudyProject }[];
  'course-replace': { previous: CourseDraftChapter; source: File };
  'course-compare': { previous: File; draft: CourseDraft };
  'course-save': CourseDraft;
  'course-publish': { draft: CourseDraft; locale: 'en' | 'ko' };
};
export type CourseJobOutputs = {
  'course-open': CourseDraft;
  'course-restore': CourseDraft;
  'course-add': readonly CourseDraftChapter[];
  'course-replace': { chapter: CourseDraftChapter; matching: readonly string[] };
  'course-compare': CourseRevisionComparison;
  'course-save': Blob;
  'course-publish': Blob;
};
export type CourseJob = {
  [Kind in keyof CourseJobInputs]: { kind: Kind; input: CourseJobInputs[Kind] };
}[keyof CourseJobInputs];

const compiler = new CourseLessonCompiler();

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
  const bundle: CourseBundle = {
    schemaVersion: 'banora.course/v1',
    title: draft.title,
    chapters,
    lineage: draft.lineage,
  };
  return serializeCourseBundle(bundle);
}

export async function prepareCourseJob(
  job: CourseJob,
): Promise<CourseJobOutputs[keyof CourseJobOutputs]> {
  if (job.kind === 'course-open') {
    const course = await openCourseBundle(await decode(job.input, COURSE_LIMITS.fileBytes));
    return {
      title: course.title,
      chapters: course.chapters.map((chapter) => forEditor(chapter)),
      lineage: course.lineage,
    };
  }
  if (job.kind === 'course-restore') {
    const ids = new Set(job.input.chapters.map(({ id }) => id.toLowerCase()));
    const bytes = job.input.chapters.reduce((sum, { source }) => sum + source.size, 0);
    if (
      ids.size !== job.input.chapters.length ||
      ids.size > COURSE_LIMITS.chapters ||
      job.input.title.length > COURSE_LIMITS.title ||
      (job.input.lineage !== undefined && !isCourseLineage(job.input.lineage)) ||
      bytes > COURSE_LIMITS.bytes
    )
      throw new RangeError('Invalid course recovery copy');
    const chapters: CourseDraftChapter[] = [];
    for (const { source, sourceSha256, ...options } of job.input.chapters) {
      const chapter = await createCourseChapter(
        await decode(source, COURSE_LIMITS.sourceBytes),
        options,
      );
      if (chapter.sourceSha256 !== sourceSha256) throw new TypeError('Course source has changed');
      chapters.push(forEditor(chapter, source));
    }
    return { title: job.input.title, chapters, lineage: job.input.lineage };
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
  if (job.kind === 'course-replace') {
    const { previous, source } = job.input;
    const chapter = await createCourseChapter(await decode(source, COURSE_LIMITS.sourceBytes), {
      id: previous.id,
      positions: [],
      puzzles: [],
    });
    const draft = forEditor(chapter, source);
    const candidates = draft.details.puzzles.map(({ id }) => id);
    if (!previous.puzzles.length || !candidates.length) return { chapter: draft, matching: [] };
    const matching =
      previous.sourceSha256 === chapter.sourceSha256
        ? previous.puzzles
        : await matchingCoursePuzzles(
            {
              id: previous.id,
              title: previous.title,
              positions: [],
              puzzles: previous.puzzles,
              source: await decode(previous.source, COURSE_LIMITS.sourceBytes),
              sourceSha256: previous.sourceSha256,
            },
            { ...chapter, puzzles: candidates },
          );
    return { chapter: draft, matching };
  }
  if (job.kind === 'course-compare') {
    return compareCourseRevisions(
      await decode(job.input.previous, COURSE_LIMITS.fileBytes),
      await serialize(job.input.draft),
    );
  }
  if (job.kind === 'course-save') {
    const text = await serialize(job.input);
    return new Blob([text], { type: 'application/json' });
  }
  const { exportCourseLesson } = await import('@0disoft/banora/course-lesson');
  const prepared = await compiler.prepare({
    title: job.input.draft.title,
    lineage: job.input.draft.lineage,
    chapters: job.input.draft.chapters.map(({ details: _details, ...chapter }) => chapter),
  });
  const html = await exportCourseLesson(prepared, job.input.locale);
  return new Blob([html], { type: 'text/html;charset=utf-8' });
}
