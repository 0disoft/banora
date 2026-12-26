import { DocumentSession } from './document.js';
import type { DocumentCheckpoint, NodeReference } from './document.js';
import { RECORD_SELECTION_LIMITS } from './record-selection.js';
import { openStudyProject } from './study-project.js';
import type { StudyProject } from './study-project.js';
export interface StudyDocument extends Omit<
  StudyProject,
  'schemaVersion' | 'checkpoint' | 'positions'
> {
  readonly schemaVersion: 'banora.study-project/v2';
  readonly checkpoint: DocumentCheckpoint;
  readonly positions: readonly { readonly target: NodeReference; readonly caption?: string }[];
}
export async function migrateStudyDocument(text: string): Promise<StudyDocument> {
  const project = await openStudyProject(text);
  const session = DocumentSession.migrate(project.checkpoint);
  return {
    ...project,
    schemaVersion: 'banora.study-project/v2',
    checkpoint: session.createCheckpoint(),
    positions: project.positions.map((position) => ({
      ...position,
      target: session.getSnapshot().reference(position.target)!,
    })),
  };
}
export async function exportLegacyStudyDocument(project: StudyDocument): Promise<StudyProject> {
  if (project.schemaVersion !== 'banora.study-project/v2')
    throw new TypeError('Invalid study document');
  return projectStudySource(project, DocumentSession.open(project.checkpoint));
}
export function projectStudySource(
  project: StudyDocument,
  session: DocumentSession,
): Promise<StudyProject> {
  // A short v2 reference can expand into a deep v1 locator before legacy validation.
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
  const project: StudyDocument = JSON.parse(text);
  await exportLegacyStudyDocument(project);
  return project;
}
export async function serializeStudyDocument(project: StudyDocument) {
  const text = JSON.stringify(project);
  await openStudyDocument(text);
  return text;
}
