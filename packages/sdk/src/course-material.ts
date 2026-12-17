import type {
  CourseLearning,
  CourseLesson,
  CourseSourceDraft,
  CourseSourceChapter,
  PreparedCourseLesson,
} from './course.js';
import type { CoursePublicationRecord } from './course-revision.js';
import type { PuzzleDefinition } from './puzzle-types.js';
import { bounded, COURSE_LIMITS, digest, hex, reportIssue } from './course-internal.js';
import { requireMaterial } from './course-source.js';
import type { SourceProof } from './course-source.js';
const encoder = new TextEncoder();
export interface LessonDiagram {
  readonly moveNumber: number;
  readonly caption?: string;
  readonly comment: string;
  readonly sgf: string;
}

export interface LessonChapter {
  readonly id: string;
  readonly title: string;
  readonly positions: readonly LessonDiagram[];
  readonly puzzles: readonly PuzzleDefinition[];
}

export interface CourseOutput {
  readonly lesson: CourseLesson;
  readonly learning: CourseLearning;
}

export const preparedLessons = new WeakMap<PreparedCourseLesson, CourseOutput>();
const publicationRecords = new WeakMap<PreparedCourseLesson, CoursePublicationRecord>();

/** Return the exact study references used to prepare this publication. */
export function coursePublicationRecord(
  lesson: PreparedCourseLesson,
): CoursePublicationRecord | undefined {
  return publicationRecords.get(lesson);
}

export async function finishLesson(
  course: Pick<CourseSourceDraft, 'title' | 'lineage' | 'courseId' | 'assignmentId'>,
  chapters: readonly LessonChapter[],
  fingerprints: readonly (readonly string[])[],
): Promise<CourseOutput> {
  const lesson = {
    schemaVersion: 'banora.course-lesson/v1' as const,
    title: course.title,
    chapters,
  };
  const lessonBytes = bounded(JSON.stringify(lesson), COURSE_LIMITS.lessonBytes);
  const version = hex(await digest(lessonBytes));
  const learning = { lineage: course.lineage, fingerprints };
  if (course.courseId) {
    const editionId = hex(await digest(encoder.encode(JSON.stringify({ version, fingerprints }))));
    return {
      lesson: { ...lesson, version },
      learning: {
        schemaVersion: 'banora.course-learning/v2',
        ...learning,
        publication: {
          courseId: course.courseId,
          editionId,
          assignmentId: course.assignmentId ?? null,
        },
      },
    };
  }
  return {
    lesson: { ...lesson, version },
    learning: { schemaVersion: 'banora.course-learning/v1', ...learning },
  };
}

// Keep at most one verified lesson per compiler. Publication references are
// reconstructed from the current position IDs even when the diagrams match.
export class CourseMaterials {
  #last?: { keys: string[]; sizes: number[]; output: CourseOutput };
  clear() {
    this.#last = undefined;
  }
  async prepare(
    course: CourseSourceDraft,
    sources: AsyncIterable<{ chapter: CourseSourceChapter; proof: SourceProof }>,
    diagrams: (chapter: CourseSourceChapter, proof: SourceProof) => Promise<LessonDiagram[]>,
  ): Promise<PreparedCourseLesson> {
    const previous = this.#last;
    const keys: string[] = [];
    let same = !!previous && previous.output.lesson.title === course.title;
    let lessonBytes = 0;
    const chapters: LessonChapter[] = [];
    const sizes: number[] = [];
    const fingerprints: (readonly string[])[] = [];
    const references: CoursePublicationRecord['chapters'][number][] = [];
    for await (const { chapter, proof } of sources) {
      requireMaterial(chapter);
      try {
        const key = JSON.stringify([
          proof.projectionKey,
          chapter.id,
          chapter.title,
          chapter.positions,
          chapter.puzzles,
        ]);
        const index = keys.length;
        keys.push(key);
        const hit = previous?.keys[index] === key;
        same &&= hit;
        const lesson: LessonChapter = hit
          ? previous.output.lesson.chapters[index]!
          : {
              id: chapter.id,
              title: chapter.title,
              positions: await diagrams(chapter, proof),
              puzzles: chapter.puzzles.map((id) => proof.puzzles.get(id)!.definition),
            };
        const size = hit
          ? previous.sizes[index]!
          : bounded(JSON.stringify(lesson), COURSE_LIMITS.lessonBytes).byteLength;
        sizes.push(size);
        lessonBytes += size;
        if (lessonBytes > COURSE_LIMITS.lessonBytes)
          throw new RangeError('Course lesson is too large');
        chapters.push(lesson);
        fingerprints.push(
          hit
            ? previous.output.learning.fingerprints[index]!
            : chapter.puzzles.map((id) => proof.puzzles.get(id)!.fingerprint),
        );
        if (course.courseId) {
          const ids = chapter.positionIds ?? proof.positionIds;
          references.push(
            Object.freeze({
              id: chapter.id,
              sourceSha256: chapter.sourceSha256,
              positions: Object.freeze(chapter.positions.map((index) => ids[index]!)),
              puzzles: chapter.puzzles,
            }),
          );
        }
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        throw reportIssue({ code: 'lesson-limit', chapter: chapter.id }, error);
      }
    }
    let output: CourseOutput;
    try {
      const prior = previous?.output;
      if (
        same &&
        prior &&
        keys.length === previous?.keys.length &&
        prior.learning.publication &&
        course.courseId
      ) {
        output = {
          lesson: prior.lesson,
          learning: {
            ...prior.learning,
            lineage: course.lineage,
            publication: {
              courseId: course.courseId,
              editionId: prior.learning.publication.editionId,
              assignmentId: course.assignmentId ?? null,
            },
          },
        };
      } else output = await finishLesson(course, chapters, fingerprints);
      this.#last = { keys, sizes, output };
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      throw reportIssue({ code: 'lesson-limit' }, error);
    }
    const publication = output.learning.publication;
    const prepared = Object.freeze({
      version: output.lesson.version,
      ...(publication && { publication: Object.freeze(publication) }),
    });
    preparedLessons.set(prepared, output);
    if (publication)
      publicationRecords.set(
        prepared,
        Object.freeze({ publication, title: course.title, chapters: Object.freeze(references) }),
      );
    return prepared;
  }
}
