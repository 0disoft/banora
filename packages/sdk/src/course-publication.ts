import { isCourseLineage } from './course-lineage.js';

export interface CoursePublication {
  readonly courseId: string;
  readonly editionId: string;
  readonly assignmentId: string | null;
}

export function isCoursePublication(value: unknown): value is CoursePublication {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return (
    Object.keys(row).length === 3 &&
    isCourseLineage(row.courseId) &&
    typeof row.editionId === 'string' &&
    /^[0-9a-f]{64}$/.test(row.editionId) &&
    (row.assignmentId === null || isCourseLineage(row.assignmentId))
  );
}

export function coursePublicationScope(publication: CoursePublication): string {
  if (!isCoursePublication(publication)) throw new TypeError('Invalid course publication identity');
  const { courseId, editionId, assignmentId } = publication;
  return `publication:${courseId}:${editionId}:${assignmentId ?? 'practice'}`;
}
