import { coursePublicationScope, isCoursePublication } from './course-publication.js';
import type { CoursePublication } from './course-publication.js';

export const COURSE_HISTORY_LIMITS = Object.freeze({ entries: 64, bytes: 2 * 1024 * 1024 });

export interface CoursePublicationRecord {
  readonly publication: CoursePublication;
  readonly title: string;
  readonly chapters: readonly {
    readonly id: string;
    readonly sourceSha256: string;
    readonly positions: readonly string[];
    readonly puzzles: readonly string[];
  }[];
}

const schemaVersion = 'banora.course-history/v1';
const digest = /^[a-f0-9]{64}$/;
const identifier = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const encoder = new TextEncoder();

function fields(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}

function selection(value: unknown, maximum: number, pattern = identifier): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= maximum &&
    Array.from(value).every((id) => typeof id === 'string' && pattern.test(id)) &&
    new Set(value).size === value.length
  );
}

export function isCoursePublicationRecord(value: unknown): value is CoursePublicationRecord {
  return (
    fields(value, ['publication', 'title', 'chapters']) &&
    isCoursePublication(value.publication) &&
    typeof value.title === 'string' &&
    !!value.title.trim() &&
    value.title.length <= 100 &&
    Array.isArray(value.chapters) &&
    value.chapters.length > 0 &&
    value.chapters.length <= 12 &&
    Array.from(value.chapters).every(
      (chapter: unknown) =>
        fields(chapter, ['id', 'sourceSha256', 'positions', 'puzzles']) &&
        typeof chapter.id === 'string' &&
        identifier.test(chapter.id) &&
        typeof chapter.sourceSha256 === 'string' &&
        digest.test(chapter.sourceSha256) &&
        selection(chapter.positions, 32) &&
        selection(chapter.puzzles, 8, /^[A-Za-z0-9_-]{1,64}$/) &&
        chapter.positions.length + chapter.puzzles.length > 0,
    ) &&
    new Set(value.chapters.map(({ id }) => id.toLowerCase())).size === value.chapters.length
  );
}

export function readCourseHistory(text: string): readonly CoursePublicationRecord[] {
  if (
    text.length > COURSE_HISTORY_LIMITS.bytes ||
    encoder.encode(text).byteLength > COURSE_HISTORY_LIMITS.bytes
  )
    throw new RangeError('Course history is too large');
  const data: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (
    !fields(data, ['schemaVersion', 'publications']) ||
    data.schemaVersion !== schemaVersion ||
    !Array.isArray(data.publications) ||
    data.publications.length > COURSE_HISTORY_LIMITS.entries ||
    !data.publications.every(isCoursePublicationRecord)
  )
    throw new TypeError('Invalid course publication history');
  return data.publications;
}

export function serializeCourseHistory(publications: readonly CoursePublicationRecord[]): string {
  if (
    !Array.isArray(publications) ||
    publications.length > COURSE_HISTORY_LIMITS.entries ||
    !publications.every(isCoursePublicationRecord)
  )
    throw new TypeError('Invalid course publication history');
  const text = JSON.stringify({ schemaVersion, publications });
  if (encoder.encode(text).byteLength > COURSE_HISTORY_LIMITS.bytes)
    throw new RangeError('Course history is too large');
  return text;
}

export function mergeCourseHistory(
  previous: readonly CoursePublicationRecord[],
  incoming: readonly CoursePublicationRecord[],
): readonly CoursePublicationRecord[] {
  if (
    previous.length > COURSE_HISTORY_LIMITS.entries ||
    incoming.length > COURSE_HISTORY_LIMITS.entries
  )
    throw new RangeError('Too many course publication records');
  const rows = new Map<string, CoursePublicationRecord>();
  for (const row of [...incoming, ...previous]) {
    if (!isCoursePublicationRecord(row)) throw new TypeError('Invalid course publication history');
    if (rows.size === COURSE_HISTORY_LIMITS.entries) continue;
    const key = JSON.stringify([
      coursePublicationScope(row.publication),
      row.chapters.map(({ id, sourceSha256, positions, puzzles }) => [
        id,
        sourceSha256,
        positions,
        puzzles,
      ]),
    ]);
    if (!rows.has(key)) rows.set(key, row);
  }
  return [...rows.values()];
}

interface PositionEvidence {
  readonly id: string;
  readonly anchor: string;
  readonly board: string;
  readonly move: number;
  readonly comment: string;
  readonly caption?: string;
  readonly selected: boolean;
}

interface PuzzleEvidence {
  readonly id: string;
  readonly title: string;
  readonly grading: string;
  readonly material: string;
  readonly selected: boolean;
}

export interface CourseChapterEvidence {
  readonly id: string;
  readonly title: string;
  readonly sourceSha256: string;
  readonly positions: readonly PositionEvidence[];
  readonly puzzles: readonly PuzzleEvidence[];
  readonly selection: readonly [readonly string[], readonly string[]];
}

export interface CourseEditionEvidence {
  readonly courseId?: string;
  readonly title: string;
  readonly chapters: readonly CourseChapterEvidence[];
}

type ItemChange =
  | 'added'
  | 'deselected'
  | 'reselect'
  | 'position'
  | 'caption'
  | 'comment'
  | 'grading'
  | 'material';
interface ItemImpact {
  readonly kind: 'position' | 'puzzle';
  readonly previousId?: string;
  readonly currentId?: string;
  readonly label: string;
  readonly changes: readonly ItemChange[];
}

export interface CourseRevisionImpact {
  readonly schemaVersion: 'banora.course-impact/v1';
  readonly courseId?: string;
  readonly titleChanged: boolean;
  readonly chapters: readonly {
    readonly id: string;
    readonly title: string;
    readonly before?: string;
    readonly after?: string;
    readonly changes: readonly ('added' | 'removed' | 'order' | 'title' | 'source' | 'selection')[];
    readonly items: readonly ItemImpact[];
  }[];
  readonly sources: readonly {
    readonly sha256: string;
    readonly previousChapters: readonly string[];
    readonly remainingChapters: readonly string[];
  }[];
  readonly publications: readonly {
    readonly publication: CoursePublication;
    readonly title: string;
    readonly chapters: readonly string[];
  }[];
}

function uniqueAnchors(positions: readonly PositionEvidence[]) {
  const map = new Map<string, PositionEvidence | undefined>();
  for (const position of positions)
    map.set(position.anchor, map.has(position.anchor) ? undefined : position);
  return map;
}

function positionImpact(
  before: readonly PositionEvidence[],
  after: readonly PositionEvidence[],
  removed: boolean,
) {
  const byId = new Map(after.map((row) => [row.id, row]));
  const oldAnchors = uniqueAnchors(before);
  const newAnchors = uniqueAnchors(after);
  const claimed = new Set<string>();
  const oldIds = new Set(before.map(({ id }) => id));
  const rows: ItemImpact[] = [];
  for (const old of before.filter(({ selected }) => selected)) {
    const anchor = oldAnchors.get(old.anchor) && newAnchors.get(old.anchor);
    const next = byId.get(old.id) ?? (anchor && !oldIds.has(anchor.id) ? anchor : undefined);
    const changes: ItemChange[] = [];
    if (removed) changes.push('deselected');
    else if (!next) changes.push('reselect');
    else {
      if (!next.selected) changes.push('deselected');
      if (old.board !== next.board || old.move !== next.move) changes.push('position');
      if (old.caption !== next.caption) changes.push('caption');
      if (old.comment !== next.comment) changes.push('comment');
    }
    if (next) claimed.add(next.id);
    if (changes.length)
      rows.push({
        kind: 'position',
        previousId: old.id,
        currentId: next?.id,
        label: next?.caption ?? old.caption ?? String(next?.move ?? old.move),
        changes,
      });
  }
  for (const next of after.filter(({ id, selected }) => selected && !claimed.has(id)))
    rows.push({
      kind: 'position',
      currentId: next.id,
      label: next.caption ?? String(next.move),
      changes: ['added'],
    });
  return rows;
}

function puzzleImpact(
  before: readonly PuzzleEvidence[],
  after: readonly PuzzleEvidence[],
  removed: boolean,
) {
  const byId = new Map(after.map((row) => [row.id, row]));
  const oldSelected = new Set(before.filter(({ selected }) => selected).map(({ id }) => id));
  const rows: ItemImpact[] = [];
  for (const old of before.filter(({ selected }) => selected)) {
    const next = byId.get(old.id);
    const changes: ItemChange[] = [];
    if (removed || (next && !next.selected)) changes.push('deselected');
    else if (!next) changes.push('reselect');
    if (next) {
      if (old.grading !== next.grading) changes.push('grading');
      else if (old.material !== next.material) changes.push('material');
    }
    if (changes.length)
      rows.push({
        kind: 'puzzle',
        previousId: old.id,
        currentId: next?.id,
        label: next?.title ?? old.title,
        changes,
      });
  }
  for (const next of after.filter(({ id, selected }) => selected && !oldSelected.has(id)))
    rows.push({ kind: 'puzzle', currentId: next.id, label: next.title, changes: ['added'] });
  return rows;
}

export function compareCourseEvidence(
  before: CourseEditionEvidence,
  after: CourseEditionEvidence,
  history: readonly CoursePublicationRecord[],
): CourseRevisionImpact {
  if (before.courseId !== after.courseId && before.courseId && after.courseId)
    throw new TypeError('Cannot compare the impact of different courses');
  if (history.length > COURSE_HISTORY_LIMITS.entries || !history.every(isCoursePublicationRecord))
    throw new TypeError('Invalid course publication history');
  const oldChapters = new Map(before.chapters.map((row, index) => [row.id, { row, index }]));
  const newChapters = new Map(after.chapters.map((row, index) => [row.id, { row, index }]));
  const chapters: CourseRevisionImpact['chapters'][number][] = [];
  const changedSources = new Set<string>();
  for (const id of new Set([...newChapters.keys(), ...oldChapters.keys()])) {
    const old = oldChapters.get(id);
    const next = newChapters.get(id);
    const left = old?.row;
    const right = next?.row;
    const changes: CourseRevisionImpact['chapters'][number]['changes'][number][] = [];
    if (!left) changes.push('added');
    else if (!right) changes.push('removed');
    else {
      if (old?.index !== next?.index) changes.push('order');
      if (left.title !== right.title) changes.push('title');
      if (left.sourceSha256 !== right.sourceSha256) changes.push('source');
      if (JSON.stringify(left.selection) !== JSON.stringify(right.selection))
        changes.push('selection');
    }
    if (left && left.sourceSha256 !== right?.sourceSha256) changedSources.add(left.sourceSha256);
    const items = [
      ...positionImpact(left?.positions ?? [], right?.positions ?? [], !right),
      ...puzzleImpact(left?.puzzles ?? [], right?.puzzles ?? [], !right),
    ];
    if (changes.length || items.length)
      chapters.push({
        id,
        title: (right ?? left)!.title,
        before: left?.sourceSha256,
        after: right?.sourceSha256,
        changes,
        items,
      });
  }
  const courseId = after.courseId ?? before.courseId;
  const recorded = new Map<string, CourseRevisionImpact['publications'][number]>();
  for (const row of history) {
    const affected = row.chapters
      .filter(({ sourceSha256 }) => changedSources.has(sourceSha256))
      .map(({ id }) => id);
    if (!affected.length) continue;
    const key = coursePublicationScope(row.publication);
    const existing = recorded.get(key);
    recorded.set(key, {
      publication: row.publication,
      title: row.title,
      chapters: [...new Set([...(existing?.chapters ?? []), ...affected])],
    });
  }
  const sources = [...changedSources].map((sha256) => ({
    sha256,
    previousChapters: before.chapters
      .filter(({ sourceSha256 }) => sourceSha256 === sha256)
      .map(({ id }) => id),
    remainingChapters: after.chapters
      .filter(({ sourceSha256 }) => sourceSha256 === sha256)
      .map(({ id }) => id),
  }));
  return {
    schemaVersion: 'banora.course-impact/v1',
    courseId,
    titleChanged: before.title !== after.title,
    chapters,
    sources,
    publications: [...recorded.values()],
  };
}
