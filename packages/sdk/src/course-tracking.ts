import { parseSgf, serializeSgf } from './sgf.js';
import type { CourseLessonCompiler } from './course.js';
import {
  checkEdition,
  courseBindings,
  editionDigest,
  packEdition,
  unpackEdition,
  type CourseDocumentSource,
  type EditionManifest,
} from './course-edition.js';
import {
  isCoursePackageFile,
  writeCoursePackageFile,
  type CoursePackage,
} from './course-package.js';
import {
  COURSE_HISTORY_LIMITS,
  isCoursePublicationRecord,
  type CoursePublicationRecord,
} from './course-revision.js';
import { DocumentSession, type NodeReference, type DocumentCheckpoint } from './document.js';
import { openStudyProject, serializeStudyProject, type StudyProject } from './study-project.js';
import { projectStudySource, type StudyDocument } from './study-document.js';

function requireValid(ok: unknown, message: string): asserts ok {
  if (!ok) throw new TypeError(message);
}
function describe(
  bundle: CoursePackage,
  bindings: EditionManifest,
  history: readonly CoursePublicationRecord[],
) {
  const { manifest } = bundle;
  const sources = bindings.sources.map((source) => {
    const chapters = manifest.chapters.filter((chapter) => chapter.sourceSha256 === source.sha256);
    const publications = history
      .filter(
        (row) =>
          row.publication.courseId === manifest.courseId &&
          row.chapters.some((chapter) => chapter.sourceSha256 === source.sha256),
      )
      .map((row) => row.publication);
    return {
      ...source,
      extractable: source.documentId === source.sha256 && source.revisionId === source.sha256,
      chapters,
      publications,
    };
  });
  return {
    schemaVersion: 'banora.course-sources/v1' as const,
    courseId: manifest.courseId,
    assignmentId: manifest.assignmentId ?? null,
    title: manifest.title,
    sources,
  };
}
export async function trackEdition(
  file: Blob,
  compiler: CourseLessonCompiler,
  records: readonly CoursePublicationRecord[] = [],
) {
  requireValid(
    Array.isArray(records) &&
      records.length <= COURSE_HISTORY_LIMITS.entries &&
      records.every(isCoursePublicationRecord),
    'Invalid publication history',
  );
  const history = structuredClone(records);
  const unpacked = (await isCoursePackageFile(file))
    ? null
    : await unpackEdition(file, 'BANORA3\n');
  const legacyPackage = unpacked?.payload ?? file;
  const bundle = await compiler.readPackage(legacyPackage);
  const bindings = unpacked
    ? checkEdition(unpacked.metadata, bundle)
    : await courseBindings(bundle);
  const edition = unpacked ? file : await packEdition('BANORA3\n', bindings, legacyPackage);
  return { bundle, bindings, edition, legacyPackage, report: describe(bundle, bindings, history) };
}
async function sourceStudy(bundle: CoursePackage, sha: string) {
  const bytes = await bundle.sources.get(sha)!.arrayBuffer();
  return openStudyProject(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}
function key(target: NodeReference) {
  return JSON.stringify([target.documentId, target.gameId, target.nodeId]);
}
function matchesSgf(canonical: string, stored: string) {
  if (canonical === stored) return true;
  const parsed = parseSgf(stored);
  return parsed.ok && serializeSgf(parsed.record) === canonical;
}
function validateOrigin(
  session: DocumentSession,
  source: CourseDocumentSource,
  project: StudyProject,
) {
  const view = session.getRevision(source.revisionId);
  const old = session.exportRevision(source.revisionId);
  const expected = project.checkpoint;
  requireValid(
    matchesSgf(old.sgf, expected.sgf) &&
      matchesSgf(old.baselineSgf, expected.baselineSgf) &&
      old.selection.gameIndex === expected.selection.gameIndex &&
      JSON.stringify(old.selection.path) === JSON.stringify(expected.selection.path) &&
      Object.entries(expected.rules).every(
        ([name, value]) => Reflect.get(old.rules, name) === value,
      ),
    'Source checkpoint mismatch',
  );
  for (const [index, position] of project.positions.entries()) {
    const target = view.reference(position.target);
    requireValid(
      target && key(target) === key(source.positions[index]!.target),
      'Incorrect source position binding',
    );
  }
}
function bind(
  project: StudyProject,
  source: CourseDocumentSource,
  checkpoint: DocumentCheckpoint,
): StudyDocument {
  return {
    ...project,
    schemaVersion: 'banora.study-project/v2',
    checkpoint,
    positions: project.positions.map((position, i) => ({
      ...position,
      target: source.positions[i]!.target,
    })),
  };
}
export async function extractSource(file: Blob, chapterId: string, compiler: CourseLessonCompiler) {
  const { bundle, report } = await trackEdition(file, compiler);
  const source = report.sources.find((item) =>
    item.chapters.some((chapter) => chapter.id === chapterId),
  );
  requireValid(source, 'Unknown chapter');
  requireValid(source.extractable, 'Keep using the original authoring document');
  const project = await sourceStudy(bundle, source.sha256);
  const session = DocumentSession.open({
    schemaVersion: 'banora.checkpoint/v2',
    origin: project.checkpoint,
    documentId: source.documentId,
    initialRevisionId: source.revisionId,
    revisionId: source.revisionId,
    revisions: [],
    redo: [],
  });
  validateOrigin(session, source, project);
  return bind(project, source, session.createCheckpoint());
}
function remap(
  source: CourseDocumentSource,
  project: StudyDocument,
  old: StudyProject,
  sha256: string,
) {
  const oldByNode = new Map<string, number[]>();
  for (const [i, pos] of source.positions.entries()) {
    const id = key(pos.target),
      list = oldByNode.get(id) ?? [];
    list.push(i);
    oldByNode.set(id, list);
  }
  const used = new Set<string>();
  return project.positions.map(({ target, caption }, index) => {
    const candidates = oldByNode.get(key(target)) ?? [];
    const matching =
      candidates.length > 1
        ? candidates.filter((i) => old.positions[i]!.caption === caption)
        : candidates;
    requireValid(matching.length <= 1, 'Ambiguous repeated source position');
    let id = matching.length
      ? source.positions[matching[0]!]!.id
      : 'p' + sha256.slice(0, 40) + '_' + index;
    if (!matching.length) while (source.positions.some((item) => item.id === id)) id += '_';
    requireValid(!used.has(id), 'Ambiguous duplicate source position');
    used.add(id);
    return {
      id,
      target: { documentId: target.documentId, gameId: target.gameId, nodeId: target.nodeId },
    };
  });
}
export async function refreshSource(
  file: Blob,
  text: string,
  compiler: CourseLessonCompiler,
  history: readonly CoursePublicationRecord[],
) {
  const limit = 96 * 1024 * 1024;
  requireValid(
    typeof text === 'string' &&
      text.length <= limit &&
      new TextEncoder().encode(text).length <= limit,
    'Source file too large',
  );
  const data = JSON.parse(text.replace(/^\uFEFF/, ''));
  const study: StudyDocument | undefined =
    data?.schemaVersion === 'banora.study-project/v2' ? data : undefined;
  const session = DocumentSession.open(study ? study.checkpoint : data);
  const { revisionId, documentId } = session.getSnapshot();
  const tracked = await trackEdition(file, compiler, history);
  const { bundle, bindings, report } = tracked;
  const matched = report.sources.filter((item) => item.documentId === documentId);
  requireValid(matched.length === 1, 'Expected one linked document');
  const source = matched[0]!;
  const old = await sourceStudy(bundle, source.sha256);
  let head: string | null = revisionId;
  for (const row of [...session.listRevisions()].reverse()) {
    if (head === source.revisionId) break;
    if (row.revisionId === head) head = row.parentRevisionId;
  }
  requireValid(head === source.revisionId, 'Update does not descend from the stored revision');
  validateOrigin(session, source, old);
  const project = study ?? bind(old, source, data);
  const next = await projectStudySource(project, session);
  const unchanged =
    JSON.stringify(next) ===
    JSON.stringify({ ...old, checkpoint: session.exportRevision(source.revisionId) });
  const sameTargets =
    project.positions.length === source.positions.length &&
    project.positions.every((pos, i) => key(pos.target) === key(source.positions[i]!.target));
  const blob = unchanged
    ? bundle.sources.get(source.sha256)!
    : new Blob([serializeStudyProject(next)], { type: 'application/json' });
  const sha256 = unchanged ? source.sha256 : await editionDigest(blob);
  requireValid(
    unchanged || !bundle.sources.has(sha256),
    'Another document already owns this source',
  );
  const positions = sameTargets ? source.positions : remap(source, project, old, sha256);
  const changed = revisionId !== source.revisionId || !unchanged || !sameTargets;
  const update = {
    documentId,
    fromRevision: source.revisionId,
    toRevision: revisionId,
    previousSha256: source.sha256,
    sha256,
    changed,
    chapters: changed ? source.chapters.map((ch) => ch.id) : [],
    assignmentId: report.assignmentId,
    publications: changed ? source.publications : [],
    reusedSources: bundle.sources.size - Number(!unchanged),
  };
  if (!changed)
    return {
      base: tracked.edition,
      edition: tracked.edition,
      legacyPackage: tracked.legacyPackage,
      update,
    };
  const binding = { documentId, revisionId, sha256, positions };
  const manifest = {
    ...bindings,
    sources: bindings.sources.map((item) => (item.sha256 === source.sha256 ? binding : item)),
  };
  const ids = positions.map((position) => position.id);
  const index = new Map(ids.map((id, i) => [id, i]));
  for (const chapter of source.chapters) {
    const selection = chapter.positions.map((id) => {
      const at = index.get(id);
      requireValid(at !== undefined, 'Missing selected position');
      return at;
    });
    await compiler.createChapter(
      blob,
      { id: chapter.id, title: chapter.title, positions: selection, puzzles: chapter.puzzles },
      sha256,
    );
  }
  const sources = new Map(bundle.sources);
  sources.delete(source.sha256);
  sources.set(sha256, blob);
  const legacyPackage =
    unchanged && sameTargets
      ? tracked.legacyPackage
      : writeCoursePackageFile({
          sources,
          manifest: {
            ...bundle.manifest,
            sources: bundle.manifest.sources.map((item) =>
              item.sha256 === source.sha256 ? { sha256, bytes: blob.size, positionIds: ids } : item,
            ),
            chapters: bundle.manifest.chapters.map((ch) =>
              ch.sourceSha256 === source.sha256 ? { ...ch, sourceSha256: sha256 } : ch,
            ),
          },
        });
  return {
    base: tracked.edition,
    edition: await packEdition('BANORA3\n', manifest, legacyPackage),
    legacyPackage,
    update,
  };
}
