import { revisionSource } from './revision-source.js';
import { RECORD_SELECTION_LIMITS } from './record-selection.js';
import { COURSE_LIMITS, reportIssue, getCourseIssue } from './course-internal.js';
import { parseSgf, serializeSgf } from './sgf.js';
import type { CourseMergeChapter, CourseLessonCompiler } from './course.js';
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
  return {
    bundle,
    bindings,
    edition,
    legacyPackage,
    history,
    report: describe(bundle, bindings, history),
  };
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
    schemaVersion: 'banora.study-project/v3',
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
    schemaVersion: 'banora.checkpoint/v3',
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
export const COURSE_REFRESH_BYTES = 96 * 1024 * 1024;

type LinkedSource = Awaited<ReturnType<typeof trackEdition>>['report']['sources'][number];

function assignmentsFor(
  history: readonly CoursePublicationRecord[],
  courseId: string,
  sha256: string,
  id: string,
) {
  const assignments = new Set<string>();
  for (const { publication, chapters } of history)
    if (
      publication.courseId === courseId &&
      publication.assignmentId &&
      chapters.some((item) => item.id === id && item.sourceSha256 === sha256)
    )
      assignments.add(publication.assignmentId);
  return [...assignments];
}

// Compare the actual line, not sibling indices. Captures can retain a name
// while changing an earlier move or setup, invalidating every later diagram.
function verifyMerge(
  session: DocumentSession,
  source: LinkedSource,
  old: StudyProject,
  history: readonly CoursePublicationRecord[],
  courseId: string,
) {
  const head = session.getSnapshot();
  const current = session.listRevisions().find((row) => row.current)!;
  let verified = current.parentRevisionIds[1] === source.revisionId;
  if (verified) {
    try {
      validateOrigin(session, source, old);
    } catch {
      verified = false;
    }
  }
  const before = revisionSource(session.getRevision(source.revisionId));
  const after = revisionSource(head);
  const previous = before.controller.getState().record.games;
  const next = after.controller.getState().record.games;
  const statuses = new Map<string, 'adopted' | 'removed' | 'unverified'>();
  let remaining = RECORD_SELECTION_LIMITS.pathSteps;
  for (const [i, { id, target }] of source.positions.entries()) {
    statuses.set(id, 'unverified');
    if (!verified) continue;
    const locator = head.locate(target);
    if (!locator) {
      statuses.set(id, 'removed');
      continue;
    }
    const original = old.positions[i]!.target;
    remaining -= locator.path.length;
    if (remaining < 0 || original.path.length !== locator.path.length) continue;
    let a = previous[original.gameIndex]!,
      b = next[locator.gameIndex]!;
    for (let depth = 0; ; depth++) {
      if (
        before.names.get(a.id) !== after.names.get(b.id) ||
        ['B', 'W', 'AB', 'AW', 'AE', 'PL', 'SZ', 'HA'].some(
          (prop) => JSON.stringify(a.properties[prop]) !== JSON.stringify(b.properties[prop]),
        )
      )
        break;
      if (depth === original.path.length) {
        statuses.set(id, 'adopted');
        break;
      }
      a = a.children[original.path[depth]!]!;
      b = b.children[locator.path[depth]!]!;
    }
  }
  const chapters = source.chapters.map((chapter) => {
    const counts = { adopted: 0, removed: 0, unverified: 0 };
    for (const id of chapter.positions) counts[statuses.get(id) ?? 'unverified']++;
    return {
      chapter: chapter.id,
      ...counts,
      assignments: assignmentsFor(history, courseId, source.sha256, chapter.id),
    };
  });
  if (!verified || chapters.some((row) => row.removed || row.unverified))
    throw reportIssue(
      { code: 'merged-source', mergeChapters: chapters },
      new TypeError('Cannot verify selected positions from the second merge parent'),
    );
  return chapters;
}

type SourceFailure =
  | 'invalid-document'
  | 'unlinked'
  | 'origin'
  | 'merged-source'
  | 'material'
  | 'selection';
type Evidence = {
  stage: SourceFailure;
  source?: LinkedSource;
  mergeChapters?: readonly CourseMergeChapter[];
};

export interface CourseSourceCheck {
  readonly fileNumber: number;
  readonly reason: SourceFailure | 'duplicate-document' | 'duplicate-target' | null;
  readonly chapters:
    | readonly { readonly chapter: string; readonly assignments: readonly string[] }[]
    | null;
  readonly mergeChapters?: readonly CourseMergeChapter[];
}

async function prepareSource(
  tracked: Awaited<ReturnType<typeof trackEdition>>,
  text: string,
  compiler: CourseLessonCompiler,
  evidence?: Evidence,
) {
  const data = JSON.parse(text.replace(/^\uFEFF/, ''));
  const study: StudyDocument | undefined =
    data?.schemaVersion === 'banora.study-project/v3' ||
    data?.schemaVersion === 'banora.study-project/v2'
      ? data
      : undefined;
  if (study)
    requireValid(
      data.checkpoint?.schemaVersion ===
        (data.schemaVersion === 'banora.study-project/v2'
          ? 'banora.checkpoint/v2'
          : 'banora.checkpoint/v3'),
      'Incompatible study checkpoint',
    );
  const session = DocumentSession.open(study ? study.checkpoint : data);
  const { revisionId, documentId } = session.getSnapshot();
  const { bundle, report } = tracked;
  if (evidence) evidence.stage = 'unlinked';
  const matched = report.sources.filter((item) => item.documentId === documentId);
  requireValid(matched.length === 1, 'Expected one linked document');
  const source = matched[0]!;
  if (evidence) {
    evidence.source = source;
    evidence.stage = 'origin';
  }
  const old = await sourceStudy(bundle, source.sha256);
  const ancestry = session.ancestryOf(source.revisionId);
  requireValid(ancestry !== 'unrelated', 'Update does not descend from the stored revision');
  const mergeChapters =
    ancestry === 'merged'
      ? verifyMerge(session, source, old, tracked.history, report.courseId)
      : undefined;
  if (!mergeChapters) validateOrigin(session, source, old);
  if (evidence) {
    evidence.stage = 'material';
    if (mergeChapters) evidence.mergeChapters = mergeChapters;
  }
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
  if (evidence) evidence.stage = 'selection';
  const positions = sameTargets ? source.positions : remap(source, project, old, sha256);
  const changed = revisionId !== source.revisionId || !unchanged || !sameTargets;
  const update = {
    ...(mergeChapters && { mergeChapters }),
    documentId,
    fromRevision: source.revisionId,
    toRevision: revisionId,
    previousSha256: source.sha256,
    sha256,
    changed,
    chapters: changed ? source.chapters.map((ch) => ch.id) : [],
    assignmentId: report.assignmentId,
    publications: changed ? source.publications : [],
  };
  const binding = { documentId, revisionId, sha256, positions };
  const ids = positions.map((position) => position.id);
  const index = new Map(ids.map((id, i) => [id, i]));
  if (changed)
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
  return { binding, blob, ids, update, rewrite: !unchanged || !sameTargets };
}

async function checkedBatch(
  file: Blob,
  input: readonly string[],
  compiler: CourseLessonCompiler,
  history: readonly CoursePublicationRecord[],
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  requireValid(
    Array.isArray(input) && input.length > 0 && input.length <= COURSE_LIMITS.chapters,
    'Invalid source count',
  );
  const texts = Array.from(input);
  let remaining = COURSE_REFRESH_BYTES;
  const encoder = new TextEncoder();
  for (const text of texts) {
    requireValid(typeof text === 'string' && text.length <= remaining, 'Source file too large');
    remaining -= encoder.encode(text).length;
    requireValid(remaining >= 0, 'Source file too large');
  }
  const tracked = await trackEdition(file, compiler, history);
  return { tracked, texts };
}

export async function checkSources(
  file: Blob,
  input: readonly string[],
  compiler: CourseLessonCompiler,
  history: readonly CoursePublicationRecord[],
  signal?: AbortSignal,
): Promise<readonly CourseSourceCheck[]> {
  const { tracked, texts } = await checkedBatch(file, input, compiler, history, signal);
  const documents = new Map<string, number>();
  const targets = new Map<string, number>();
  const rows: CourseSourceCheck[] = [];
  const keys: { source: string | undefined; target: string | undefined }[] = [];
  for (const [index, text] of texts.entries()) {
    signal?.throwIfAborted();
    const evidence: Evidence = { stage: 'invalid-document' };
    let reason: CourseSourceCheck['reason'] = null;
    let target: string | undefined;
    try {
      const plan = await prepareSource(tracked, text, compiler, evidence);
      target = plan.binding.sha256;
    } catch (error) {
      const issue = getCourseIssue(error);
      if (issue?.mergeChapters) {
        reason = 'merged-source';
        evidence.mergeChapters = issue.mergeChapters;
      } else reason = evidence.stage;
    }
    signal?.throwIfAborted();
    const source = evidence.source;
    if (source) documents.set(source.sha256, (documents.get(source.sha256) ?? 0) + 1);
    if (target) targets.set(target, (targets.get(target) ?? 0) + 1);
    rows.push({
      fileNumber: index + 1,
      reason,
      chapters: source
        ? source.chapters.map((ch) => ({
            chapter: ch.id,
            assignments: assignmentsFor(
              tracked.history,
              tracked.report.courseId,
              source.sha256,
              ch.id,
            ),
          }))
        : null,
      ...(evidence.mergeChapters && { mergeChapters: evidence.mergeChapters }),
    });
    keys.push({ source: source?.sha256, target });
  }
  return rows.map((row, i) => {
    const { source, target } = keys[i]!;
    if (row.reason) return row;
    if (source && documents.get(source)! > 1)
      return { ...row, reason: 'duplicate-document' as const };
    if (target && targets.get(target)! > 1) return { ...row, reason: 'duplicate-target' as const };
    return row;
  });
}

/** Plan each replacement against the original bindings, never an intermediate package. */
export async function refreshSources(
  file: Blob,
  input: readonly string[],
  compiler: CourseLessonCompiler,
  history: readonly CoursePublicationRecord[],
  signal?: AbortSignal,
) {
  const { tracked, texts } = await checkedBatch(file, input, compiler, history, signal);
  const { bundle, bindings, edition: base } = tracked;
  const plans = new Map<string, Awaited<ReturnType<typeof prepareSource>>>();
  const hashes = new Set<string>();
  for (const text of texts) {
    signal?.throwIfAborted();
    const plan = await prepareSource(tracked, text, compiler);
    const key = plan.update.previousSha256;
    requireValid(!plans.has(key), 'Duplicate source document');
    requireValid(!hashes.has(plan.binding.sha256), 'Duplicate target source');
    hashes.add(plan.binding.sha256);
    plans.set(key, plan);
  }
  signal?.throwIfAborted();
  const ordered = bindings.sources.flatMap((item) => plans.get(item.sha256) ?? []);
  const reusedSources =
    bundle.sources.size -
    ordered.filter((p) => p.binding.sha256 !== p.update.previousSha256).length;
  const updates = ordered.map((plan) => ({ ...plan.update, reusedSources }));
  let legacyPackage = tracked.legacyPackage;
  if (ordered.some((plan) => plan.rewrite)) {
    const sources = new Map(bundle.sources);
    for (const plan of ordered) {
      sources.delete(plan.update.previousSha256);
      sources.set(plan.binding.sha256, plan.blob);
    }
    legacyPackage = writeCoursePackageFile({
      sources,
      manifest: {
        ...bundle.manifest,
        sources: bundle.manifest.sources.map((item) => {
          const plan = plans.get(item.sha256);
          return plan
            ? { sha256: plan.binding.sha256, bytes: plan.blob.size, positionIds: plan.ids }
            : item;
        }),
        chapters: bundle.manifest.chapters.map((ch) => {
          const plan = plans.get(ch.sourceSha256);
          return plan ? { ...ch, sourceSha256: plan.binding.sha256 } : ch;
        }),
      },
    });
  }
  const manifest = {
    ...bindings,
    sources: bindings.sources.map((item) => plans.get(item.sha256)?.binding ?? item),
  };
  const edition = updates.some((item) => item.changed)
    ? await packEdition('BANORA3\n', manifest, legacyPackage)
    : base;
  signal?.throwIfAborted();
  return { base, edition, legacyPackage, updates, tracked };
}
export async function refreshSource(
  file: Blob,
  text: string,
  compiler: CourseLessonCompiler,
  history: readonly CoursePublicationRecord[],
) {
  const { base, edition, legacyPackage, updates } = await refreshSources(
    file,
    [text],
    compiler,
    history,
  );
  return { base, edition, legacyPackage, update: updates[0]! };
}
