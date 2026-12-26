import { DocumentSession } from './document.js';
import type { DocumentCheckpoint, NodeReference } from './document.js';
import { RECORD_SELECTION_LIMITS } from './record-selection.js';
import { openStudyProject } from './study-project.js';
import type { StudyProject } from './study-project.js';
export interface StudyDocument extends Omit<
  StudyProject,
  'schemaVersion' | 'checkpoint' | 'positions'
> {
  readonly schemaVersion: 'banora.study-project/v3';
  readonly checkpoint: DocumentCheckpoint;
  readonly positions: readonly { readonly target: NodeReference; readonly caption?: string }[];
}
export async function migrateStudyDocument(text: string): Promise<StudyDocument> {
  if (text.length > 96 * 1024 * 1024 || new TextEncoder().encode(text).length > 96 * 1024 * 1024)
    throw new RangeError('Study document too large');
  if (JSON.parse(text.replace(/^\uFEFF/, ''))?.schemaVersion === 'banora.study-project/v2')
    return openStudyDocument(text);
  const project = await openStudyProject(text);
  const session = DocumentSession.migrate(project.checkpoint);
  return {
    ...project,
    schemaVersion: 'banora.study-project/v3',
    checkpoint: session.createCheckpoint(),
    positions: project.positions.map((position) => ({
      ...position,
      target: session.getSnapshot().reference(position.target)!,
    })),
  };
}
export async function exportLegacyStudyDocument(project: StudyDocument): Promise<StudyProject> {
  if (project.schemaVersion !== 'banora.study-project/v3')
    throw new TypeError('Invalid study document');
  return projectStudySource(project, DocumentSession.open(project.checkpoint));
}
export function projectStudySource(
  project: StudyDocument,
  session: DocumentSession,
): Promise<StudyProject> {
  // A short document reference can expand into a deep v1 locator before legacy validation.
  const source = project.positions;
  if (!Array.isArray(source) || source.length > RECORD_SELECTION_LIMITS.positions)
    throw new TypeError('Unsupported or malformed study project');
  const snapshot = session.getSnapshot();
  let remaining = RECORD_SELECTION_LIMITS.pathSteps;
  const positions = source.map((position: StudyDocument['positions'][number]) => {
    const target = snapshot.locate(position.target);
    if (!target) throw new TypeError('Unresolved study position');
    remaining -= target.path.length;
    if (remaining < 0) throw new RangeError('Selected positions exceed the 100000 path step limit');
    return { ...position, target };
  });
  return openStudyProject(
    JSON.stringify({
      ...project,
      schemaVersion: 'banora.study-project/v1',
      checkpoint: session.exportLegacy(),
      positions,
    }),
  );
}
export async function openStudyDocument(text: string): Promise<StudyDocument> {
  if (text.length > 96 * 1024 * 1024 || new TextEncoder().encode(text).length > 96 * 1024 * 1024)
    throw new RangeError('Study document too large');
  const input = JSON.parse(text.replace(/^\uFEFF/, ''));
  const legacy = input?.schemaVersion === 'banora.study-project/v2';
  if (
    (!legacy && input?.schemaVersion !== 'banora.study-project/v3') ||
    input?.checkpoint?.schemaVersion !== (legacy ? 'banora.checkpoint/v2' : 'banora.checkpoint/v3')
  )
    throw new TypeError('Invalid study document');
  const session = DocumentSession.open(input.checkpoint);
  const project: StudyDocument = {
    ...input,
    schemaVersion: 'banora.study-project/v3',
    checkpoint: session.createCheckpoint(),
  };
  await projectStudySource(project, session);
  return project;
}
export async function serializeStudyDocument(project: StudyDocument) {
  const text = JSON.stringify(project);
  return JSON.stringify(await openStudyDocument(text));
}
