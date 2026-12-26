import type { BanoraLocale } from '@0disoft/banora/locale';
import type { CourseMessages } from '@0disoft/banora/course';
import {
  COURSE_LIMITS,
  inspectCourseEdition,
  extractCourseSource,
  refreshCourseSources,
  checkCourseSources,
  COURSE_REFRESH_BYTES,
  createVerifiedEditionDelta,
  applyEditionDelta,
  CourseDeltaError,
  CourseLessonCompiler,
  coursePublicationRecord,
  reportCourseProgress,
  coursePublicationScope,
  isCourseLineage,
  isCourseDeltaFile,
  createAssignmentResultsSession,
  createCourseResultsSession,
} from '@0disoft/banora/course';
import type {
  CourseChapterDetails,
  CourseAssignmentInput,
  CourseAssignmentReport,
  CourseResultLearner,
  CourseResultsSession,
  CourseResultsReport,
  CourseRevisionComparison,
  CourseRevisionImpact,
  CoursePublicationRecord,
  CourseSourceChapter,
  InspectedCourseChapter,
} from '@0disoft/banora/course';
import { serializeStudyProject } from '@0disoft/banora/study-project';
import type { StudyProject } from '@0disoft/banora/study-project';

export interface CourseDraftChapter extends CourseSourceChapter {
  readonly details: CourseChapterDetails;
  readonly sourceKey: string;
}

export interface CourseDraft {
  readonly title: string;
  readonly chapters: readonly CourseDraftChapter[];
  readonly lineage?: string;
  readonly courseId?: string;
  readonly assignmentId?: string;
}

export interface CourseRecoveryDraft {
  readonly title: string;
  readonly chapters: readonly CourseSourceChapter[];
  readonly lineage?: string;
  readonly courseId?: string;
  readonly assignmentId?: string;
}

type LessonInput = {
  draft: CourseDraft;
  locale: BanoraLocale;
  messages?: CourseMessages;
  legacy?: boolean;
};

type Roster = {
  learners: readonly CourseResultLearner[];
  fileIds?: readonly (readonly (string | undefined)[])[];
};
type Selection = import('./course-class.js').Supplement;
export type SupplementOutput = { html: Blob; record: CoursePublicationRecord };
export type BatchResult =
  | ({ ok: true } & SupplementOutput)
  | { ok: false; reason: 'limit' | 'invalid' };
export type CourseJobInputs = {
  'course-supplement-batch': {
    source: CourseDraft | Blob;
    selections: readonly Selection[];
    locale: BanoraLocale;
    messages?: CourseMessages;
  };
  'course-open': File;
  'course-restore': CourseRecoveryDraft;
  'course-add': readonly { id: string; source: File | StudyProject }[];
  'course-replace': { previous: CourseDraftChapter; source: File };
  'course-compare': {
    previous: File;
    draft: CourseDraft;
    history: readonly CoursePublicationRecord[];
  };
  'course-save': CourseDraft;
  'course-save-legacy': CourseDraft;
  'course-track': { file: File; history: readonly CoursePublicationRecord[] };
  'course-extract-source': { edition: Blob; chapter: string };
  'course-refresh-source': {
    edition: Blob;
    sources: readonly File[];
    history: readonly CoursePublicationRecord[];
  };
  'course-edition-delta': { base: Blob; target: Blob; baseDigest: string; targetDigest: string };
  'course-create-delta': { base: File; draft: CourseDraft };
  'course-apply-delta': readonly [File, File];
  'course-publish': LessonInput;
  'course-preview': LessonInput;
  'course-supplement': {
    source: CourseDraft | Blob;
    selection: import('./course-class.js').Supplement;
    locale: BanoraLocale;
    messages?: CourseMessages;
  };
  'course-results': Roster & { draft: CourseDraft };
  'course-assignment-results': Roster & {
    assignments: readonly CourseAssignmentInput[];
    assignmentKeys?: readonly string[];
  };
};
export type CourseJobOutputs = {
  'course-open': CourseDraft;
  'course-restore': CourseDraft;
  'course-add': readonly CourseDraftChapter[];
  'course-replace': { chapter: CourseDraftChapter; matching: readonly string[] };
  'course-compare': { comparison: CourseRevisionComparison; impact?: CourseRevisionImpact };
  'course-save': Blob;
  'course-save-legacy': Blob;
  'course-track': Awaited<ReturnType<typeof inspectCourseEdition>>;
  'course-extract-source': Blob;
  'course-refresh-source':
    | Awaited<ReturnType<typeof refreshCourseSources>>
    | { checks: Awaited<ReturnType<typeof checkCourseSources>> };
  'course-edition-delta': Blob;
  'course-create-delta': Blob;
  'course-apply-delta': Blob;
  'course-publish': { html: Blob; record?: CoursePublicationRecord };
  'course-preview': Blob;
  'course-supplement': SupplementOutput;
  'course-supplement-batch': BatchResult[];
  'course-results': CourseResultsReport;
  'course-assignment-results': CourseAssignmentReport;
};
export type CourseJob = {
  [Kind in keyof CourseJobInputs]: { kind: Kind; input: CourseJobInputs[Kind] };
}[keyof CourseJobInputs];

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

  let current:
    | { key: string; session: CourseResultsSession<CourseResultsReport | CourseAssignmentReport> }
    | undefined;
  let uploads = new Map<string, Blob>();
  async function aggregate(
    input: Roster,
    key: string,
    create: () => Promise<CourseResultsSession<CourseResultsReport | CourseAssignmentReport>>,
  ) {
    if (current?.key !== key) current = { key, session: await create() };
    const next = new Map<string, Blob>();
    const roster = input.learners.map(({ id, submissions }, i) => ({
      id,
      submissions: submissions.map((file, j) => {
        const token = input.fileIds?.[i]?.[j];
        if (!token || typeof file === 'string') return file;
        const original = uploads.get(token) ?? file;
        next.set(token, original);
        return original;
      }),
    }));
    const result = await current.session.update(roster);
    uploads = next;
    return result;
  }

  return async function prepareCourseJob(
    job: CourseJob,
  ): Promise<CourseJobOutputs[keyof CourseJobOutputs]> {
    if (job.kind === 'course-open' || job.kind === 'course-restore') {
      current = undefined;
      uploads.clear();
    }
    if (job.kind === 'course-open') {
      const course = await compiler.open(job.input);
      return {
        ...course,
        chapters: course.chapters.map((chapter) => forEditor(chapter)),
        courseId: course.courseId ?? course.lineage ?? crypto.randomUUID(),
      };
    }
    if (job.kind === 'course-restore') {
      const ids = new Set(job.input.chapters.map(({ id }) => id.toLowerCase()));
      const sizes = new Map(
        job.input.chapters.map(({ sourceSha256, source }) => [sourceSha256, source.size]),
      );
      const bytes = [...sizes.values()].reduce((sum, size) => sum + size, 0);
      if (
        ids.size !== job.input.chapters.length ||
        ids.size > COURSE_LIMITS.chapters ||
        job.input.title.length > COURSE_LIMITS.title ||
        (job.input.lineage !== undefined && !isCourseLineage(job.input.lineage)) ||
        (job.input.courseId !== undefined && !isCourseLineage(job.input.courseId)) ||
        (job.input.assignmentId !== undefined && !isCourseLineage(job.input.assignmentId)) ||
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
        const chapter = await compiler.createChapter(source, options, sourceSha256);
        const { positionIds } = options;
        if (
          positionIds &&
          (positionIds.length !== chapter.details.positions.length ||
            new Set(positionIds).size !== positionIds.length ||
            positionIds.some(
              (id) => typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id),
            ))
        )
          throw new TypeError('Invalid saved course position IDs');
        chapters.push(forEditor({ ...chapter, positionIds }));
        verified.set(stored, { source, sha256: sourceSha256 });
      }
      return {
        ...job.input,
        chapters,
        courseId: job.input.courseId ?? job.input.lineage ?? crypto.randomUUID(),
      };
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
      return compiler.reviewRevision(
        job.input.previous,
        sourceDraft(job.input.draft),
        job.input.history,
      );
    }
    if (job.kind === 'course-save') return compiler.savePackage(sourceDraft(job.input));
    if (job.kind === 'course-track') return inspectCourseEdition(job.input.file, job.input.history);
    if (job.kind === 'course-extract-source') {
      const source = await extractCourseSource(job.input.edition, job.input.chapter);
      return new Blob([JSON.stringify(source.checkpoint)], { type: 'application/json' });
    }
    if (job.kind === 'course-refresh-source') {
      const { edition, sources, history } = job.input;
      if (
        !sources.length ||
        sources.length > COURSE_LIMITS.chapters ||
        sources.reduce((sum, file) => sum + file.size, 0) > COURSE_REFRESH_BYTES
      )
        throw new RangeError('Study source limit');
      const texts: string[] = [];
      const decoder = new TextDecoder('utf-8', { fatal: true });
      for (const file of sources) {
        try {
          texts.push(decoder.decode(await file.arrayBuffer()));
        } catch {
          texts.push('');
        }
      }
      // Keep the successful path single-pass. Only a failed batch needs detailed diagnostics.
      try {
        return await refreshCourseSources(edition, texts, history);
      } catch (error) {
        const checks = await checkCourseSources(edition, texts, history);
        if (!checks.some((row) => row.reason)) throw error;
        return { checks };
      }
    }
    if (job.kind === 'course-edition-delta')
      return createVerifiedEditionDelta(job.input.base, job.input.target, job.input);
    if (job.kind === 'course-create-delta') {
      const target = await compiler.savePackage(sourceDraft(job.input.draft));
      return compiler.createDelta(job.input.base, target);
    }
    if (job.kind === 'course-apply-delta') {
      const [first, second] = job.input;
      if ((await first.slice(0, 8).text()) === 'BANORD2\n') return applyEditionDelta(second, first);
      if ((await second.slice(0, 8).text()) === 'BANORD2\n')
        return applyEditionDelta(first, second);
      const [firstUpdate, secondUpdate] = await Promise.all([
        isCourseDeltaFile(first),
        isCourseDeltaFile(second),
      ]);
      if (firstUpdate === secondUpdate)
        throw new CourseDeltaError('invalid-delta', 'Choose one base package and one update');
      return firstUpdate ? compiler.applyDelta(second, first) : compiler.applyDelta(first, second);
    }
    if (job.kind === 'course-save-legacy') {
      const text = await compiler.saveLegacy(sourceDraft(job.input));
      return new Blob([text], { type: 'application/json' });
    }
    if (job.kind === 'course-results') {
      const prepared = await compiler.prepare(sourceDraft(job.input.draft));
      const key = JSON.stringify([
        'lesson',
        prepared.version,
        prepared.publication,
        job.input.draft.lineage,
      ]);
      return aggregate(job.input, key, () => createCourseResultsSession(prepared));
    }
    if (job.kind === 'course-assignment-results') {
      const { assignments, assignmentKeys } = job.input;
      const key = assignmentKeys
        ? JSON.stringify([
            'assignments',
            assignmentKeys,
            assignments.map((item) => item.assignmentId),
          ])
        : crypto.randomUUID();
      return aggregate(job.input, key, () => createAssignmentResultsSession(assignments));
    }
    const { exportCourseLesson, exportCoursePreview } =
      await import('@0disoft/banora/course-lesson');
    if (job.kind === 'course-supplement' || job.kind === 'course-supplement-batch') {
      const { source, locale, messages } = job.input;
      const selections =
        job.kind === 'course-supplement' ? [job.input.selection] : job.input.selections;
      if (!selections.length || selections.length > 8)
        throw new RangeError('Invalid supplement count');
      const original = source instanceof Blob ? await compiler.open(source) : sourceDraft(source);
      const report = await reportCourseProgress(
        await compiler.prepare({
          ...original,
          assignmentId: selections[0]!.publication?.assignmentId ?? undefined,
        }),
        [],
      );
      async function build(selection: Selection) {
        const scope = selection.publication && coursePublicationScope(selection.publication);
        if (scope !== undefined ? scope !== report.course.scope : !!report.course.publication)
          throw Error('Publication changed');
        const key = ({ chapter, puzzle, fingerprint }: (typeof selection.puzzles)[number]) =>
          JSON.stringify([chapter, puzzle, fingerprint]);
        const selected = new Set(selection.puzzles.map(key));
        const verified = report.puzzles.filter((p) => selected.has(key(p)));
        if (!verified.length || verified.length !== selection.puzzles.length)
          throw Error('Puzzle selection changed');
        const chapters = original.chapters.flatMap((chapter) => {
          const puzzles = verified.filter((p) => p.chapter === chapter.id).map((p) => p.puzzle);
          return puzzles.length ? [{ ...chapter, positions: [], puzzles }] : [];
        });
        const prepared = await compiler.prepare({
          ...original,
          title: selection.title,
          chapters,
          courseId: original.courseId ?? crypto.randomUUID(),
          assignmentId: crypto.randomUUID(),
        });
        const html = new Blob([await exportCourseLesson(prepared, locale, messages)], {
          type: 'text/html;charset=utf-8',
        });
        return { html, record: coursePublicationRecord(prepared)! };
      }
      if (job.kind === 'course-supplement') return build(job.input.selection);
      const results: BatchResult[] = [];
      let bytes = 0;
      for (const selection of selections) {
        try {
          const output = await build(selection);
          if (bytes + output.html.size > 64 * 1024 * 1024)
            throw new RangeError('Batch size exceeded');
          bytes += output.html.size;
          results.push({ ok: true, ...output });
        } catch (error) {
          results.push({ ok: false, reason: error instanceof RangeError ? 'limit' : 'invalid' });
        }
      }
      return results;
    }
    const draft = sourceDraft(job.input.draft);
    const prepared = await compiler.prepare(
      job.input.legacy ? { ...draft, courseId: undefined, assignmentId: undefined } : draft,
    );
    const exportHtml = job.kind === 'course-preview' ? exportCoursePreview : exportCourseLesson;
    const html = new Blob([await exportHtml(prepared, job.input.locale, job.input.messages)], {
      type: 'text/html;charset=utf-8',
    });
    return job.kind === 'course-preview'
      ? html
      : { html, record: coursePublicationRecord(prepared) };
  };
}
