import {
  COURSE_LIMITS,
  CourseLessonCompiler,
  isCourseLineage,
  reportCourseProgress,
  serializeCourseBundle,
} from '@0disoft/banora/course';
import type {
  CourseBundle,
  CourseChapter,
  CourseChapterDetails,
  CourseResultLearner,
  CourseResultsReport,
  CourseRevisionComparison,
  CourseSourceChapter,
  InspectedCourseChapter,
} from '@0disoft/banora/course';
import { serializeStudyProject } from '@0disoft/banora/study-project';
import type { StudyProject } from '@0disoft/banora/study-project';

export interface CourseDraftChapter extends Omit<CourseChapter, 'source'> {
  readonly source: Blob;
  readonly details: CourseChapterDetails;
  readonly sourceKey: string;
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

type LessonInput = { draft: CourseDraft; locale: 'en' | 'ko' };

export type CourseJobInputs = {
  'course-open': File;
  'course-restore': CourseRecoveryDraft;
  'course-add': readonly { id: string; source: File | StudyProject }[];
  'course-replace': { previous: CourseDraftChapter; source: File };
  'course-compare': { previous: File; draft: CourseDraft };
  'course-save': CourseDraft;
  'course-publish': LessonInput;
  'course-preview': LessonInput;
  'course-results': { draft: CourseDraft; learners: readonly CourseResultLearner[] };
};
export type CourseJobOutputs = {
  'course-open': CourseDraft;
  'course-restore': CourseDraft;
  'course-add': readonly CourseDraftChapter[];
  'course-replace': { chapter: CourseDraftChapter; matching: readonly string[] };
  'course-compare': CourseRevisionComparison;
  'course-save': Blob;
  'course-publish': Blob;
  'course-preview': Blob;
  'course-results': CourseResultsReport;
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

async function serialize(draft: CourseDraft): Promise<string> {
  const chapters: CourseChapter[] = [];
  for (const { source, details: _details, sourceKey: _sourceKey, ...chapter } of draft.chapters)
    chapters.push({ ...chapter, source: await decode(source, COURSE_LIMITS.sourceBytes) });
  const bundle: CourseBundle = {
    schemaVersion: 'banora.course/v1',
    title: draft.title,
    chapters,
    lineage: draft.lineage,
  };
  return serializeCourseBundle(bundle);
}

export function createCourseJobs() {
  const compiler = new CourseLessonCompiler();
  // Structured clone produces a different Blob wrapper for each job. Only
  // this worker can restore the identity of a source it has already opened.
  const sources = new Map<string, InspectedCourseChapter>();
  const sourceKeys = new WeakMap<Blob, string>();
  let retainedBytes = 0;
  function forEditor(chapter: InspectedCourseChapter): CourseDraftChapter {
    const existing = sourceKeys.get(chapter.source);
    if (existing && sources.has(existing)) return { ...chapter, sourceKey: existing };
    const sourceKey = crypto.randomUUID();
    sources.set(sourceKey, chapter);
    sourceKeys.set(chapter.source, sourceKey);
    retainedBytes += chapter.source.size;
    while (
      sources.size > COURSE_LIMITS.chapters * 2 ||
      retainedBytes > COURSE_LIMITS.fileBytes * 2
    ) {
      const [key, oldest] = sources.entries().next().value!;
      sources.delete(key);
      retainedBytes -= oldest.source.size;
    }
    return { ...chapter, sourceKey };
  }
  function sourceChapter({
    details: _details,
    sourceKey,
    ...chapter
  }: CourseDraftChapter): CourseSourceChapter {
    const original = sources.get(sourceKey);
    if (original?.sourceSha256 !== chapter.sourceSha256) return chapter;
    sources.delete(sourceKey);
    sources.set(sourceKey, original);
    return { ...chapter, source: original.source };
  }
  function sourceDraft(draft: CourseDraft) {
    return { ...draft, chapters: draft.chapters.map(sourceChapter) };
  }

  return async function prepareCourseJob(
    job: CourseJob,
  ): Promise<CourseJobOutputs[keyof CourseJobOutputs]> {
    if (job.kind === 'course-open') {
      const course = await compiler.open(job.input);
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
      const verified = new Map<Blob, { source: Blob; sha256: string }>();
      for (const { source: stored, sourceSha256, ...options } of job.input.chapters) {
        let source = stored;
        const reused = verified.get(stored);
        if (reused?.sha256 === sourceSha256) source = reused.source;
        else {
          const cached = [...sources.values()].find(
            (chapter) =>
              chapter.sourceSha256 === sourceSha256 && chapter.source.size === stored.size,
          );
          if (cached && cached.source !== stored) {
            // A persisted Blob is untrusted until its exact bytes match this worker's proof.
            const hash = new Uint8Array(
              await crypto.subtle.digest('SHA-256', await stored.arrayBuffer()),
            );
            if (
              Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('') ===
              sourceSha256
            )
              source = cached.source;
          }
        }
        chapters.push(forEditor(await compiler.createChapter(source, options, sourceSha256)));
        verified.set(stored, { source, sha256: sourceSha256 });
      }
      return { title: job.input.title, chapters, lineage: job.input.lineage };
    }
    if (job.kind === 'course-add') {
      const chapters: CourseDraftChapter[] = [];
      for (const { id, source } of job.input) {
        const file =
          source instanceof Blob
            ? source
            : new Blob([serializeStudyProject(source)], { type: 'application/json' });
        const chapter = await compiler.createChapter(file, { id, positions: [], puzzles: [] });
        chapters.push(forEditor(chapter));
      }
      return chapters;
    }
    if (job.kind === 'course-replace') {
      const { previous, source } = job.input;
      const chapter = await compiler.createChapter(source, {
        id: previous.id,
        positions: [],
        puzzles: [],
      });
      const draft = forEditor(chapter);
      const candidates = draft.details.puzzles.map(({ id }) => id);
      if (!previous.puzzles.length || !candidates.length) return { chapter: draft, matching: [] };
      const matching =
        previous.sourceSha256 === chapter.sourceSha256
          ? previous.puzzles
          : await compiler.matching(
              { ...sourceChapter(previous), positions: [] },
              { ...chapter, puzzles: candidates },
            );
      return { chapter: draft, matching };
    }
    if (job.kind === 'course-compare') {
      return compiler.compare(job.input.previous, sourceDraft(job.input.draft));
    }
    if (job.kind === 'course-save') {
      const text = await serialize(job.input);
      return new Blob([text], { type: 'application/json' });
    }
    if (job.kind === 'course-results') {
      const prepared = await compiler.prepare(sourceDraft(job.input.draft));
      return reportCourseProgress(prepared, job.input.learners);
    }
    const { exportCourseLesson, exportCoursePreview } =
      await import('@0disoft/banora/course-lesson');
    const prepared = await compiler.prepare(sourceDraft(job.input.draft));
    const exportHtml = job.kind === 'course-preview' ? exportCoursePreview : exportCourseLesson;
    const html = await exportHtml(prepared, job.input.locale);
    return new Blob([html], { type: 'text/html;charset=utf-8' });
  };
}
