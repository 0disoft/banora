import { DocumentSession } from './document.js';
import type { NodeReference } from './document.js';
import { openStudyProject } from './study-project.js';
import { COURSE_PACKAGE_LIMITS as packageLimits } from './course-package.js';
import type { CoursePackage } from './course-package.js';
import { exportLegacyStudyDocument, type StudyDocument } from './study-document.js';
export interface CourseDocumentSource {
  readonly sha256: string;
  readonly documentId: string;
  readonly revisionId: string;
  readonly positions: readonly { readonly id: string; readonly target: NodeReference }[];
}
export async function courseBindings(
  input: CoursePackage,
  authored: ReadonlyMap<string, StudyDocument> = new Map(),
) {
  const { manifest, sources } = input;
  const bindings: CourseDocumentSource[] = [];
  for (const source of manifest.sources) {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(
      await sources.get(source.sha256)!.arrayBuffer(),
    );
    const study = await openStudyProject(text);
    const document = authored.get(source.sha256);
    if (document) {
      const legacy = await exportLegacyStudyDocument(document);
      if (JSON.stringify(legacy) !== JSON.stringify(study))
        throw new TypeError('Wrong study revision');
      bindings.push({
        sha256: source.sha256,
        documentId: document.checkpoint.documentId,
        revisionId: document.checkpoint.revisionId,
        positions: document.positions.map(({ target }, i) => ({
          id: source.positionIds[i]!,
          target,
        })),
      });
      continue;
    }
    const session = DocumentSession.migrate(study.checkpoint);
    const documentId = source.sha256;
    bindings.push({
      sha256: source.sha256,
      documentId,
      revisionId: source.sha256,
      positions: study.positions.map(({ target }, i) => ({
        id: source.positionIds[i]!,
        target: { ...session.getSnapshot().reference(target)!, documentId },
      })),
    });
  }
  return {
    schemaVersion: 'banora.course/v3' as const,
    courseId: manifest.courseId,
    sources: bindings,
  };
}
const bindingLimit = 4 * 1024 * 1024;
export async function packEdition(magic: string, metadata: object, payload: Blob) {
  const bytes = new TextEncoder().encode(JSON.stringify(metadata));
  if (bytes.length > bindingLimit) throw new RangeError('Course binding limit');
  const header = new Uint8Array(44);
  header.set(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), 12);
  header.set(new TextEncoder().encode(magic));
  new DataView(header.buffer).setUint32(8, bytes.length);
  return new Blob([header, bytes, payload], { type: 'application/octet-stream' });
}
export async function unpackEdition(file: Blob, magic: string) {
  if (file.size < 44 || file.size > packageLimits.fileBytes + bindingLimit + 108)
    throw new RangeError('Course edition size');
  const header = await file.slice(0, 44).arrayBuffer();
  const length = new DataView(header).getUint32(8);
  if (
    length > bindingLimit ||
    length + 44 >= file.size ||
    new TextDecoder().decode(header.slice(0, 8)) !== magic
  )
    throw new TypeError('Invalid course edition');
  const bytes = await file.slice(44, 44 + length).arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (!new Uint8Array(header, 12).every((v, i) => v === digest[i]))
    throw new TypeError('Damaged course metadata');
  return {
    metadata: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
    payload: file.slice(44 + length),
  };
}
export async function editionDigest(file: Blob) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');
}

export type EditionManifest = Awaited<ReturnType<typeof courseBindings>>;
export function checkEdition(metadata: string, bundle: CoursePackage): EditionManifest {
  const manifest: EditionManifest = JSON.parse(metadata);
  const valid = (s: unknown) => typeof s === 'string' && /^[A-Za-z0-9_-]{1,96}$/.test(s);
  const invalid = () => {
    throw new TypeError('Invalid course bindings');
  };
  if (
    manifest.schemaVersion !== 'banora.course/v3' ||
    manifest.courseId !== bundle.manifest.courseId ||
    !Array.isArray(manifest.sources) ||
    manifest.sources.length !== bundle.manifest.sources.length
  )
    invalid();
  for (const [i, source] of manifest.sources.entries()) {
    const expected = bundle.manifest.sources[i]!;
    if (
      source.sha256 !== expected.sha256 ||
      !valid(source.documentId) ||
      !valid(source.revisionId) ||
      !Array.isArray(source.positions) ||
      source.positions.length !== expected.positionIds.length
    )
      invalid();
    for (const [j, pos] of source.positions.entries()) {
      if (
        pos.id !== expected.positionIds[j] ||
        pos.target.documentId !== source.documentId ||
        !valid(pos.target.gameId) ||
        !valid(pos.target.nodeId)
      )
        invalid();
    }
  }
  return manifest;
}
