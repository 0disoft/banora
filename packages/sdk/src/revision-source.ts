import type { RecordController } from './controller.js';
import type { DocumentSnapshot, NodeReference } from './document.js';
export const revisionSources = new WeakMap<
  DocumentSnapshot,
  {
    controller: RecordController;
    ref: (id: string) => NodeReference;
    names: ReadonlyMap<string, string>;
  }
>();
export function revisionSource(snapshot: DocumentSnapshot) {
  const source = revisionSources.get(snapshot);
  if (!source) throw new TypeError('Expected a document snapshot');
  return source;
}
