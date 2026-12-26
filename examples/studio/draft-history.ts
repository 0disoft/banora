import { DocumentSession } from '@0disoft/banora/automation';
import type { StudioBoard } from './workspace.js';
import { DraftError } from './draft-errors.js';
import type { RecordCheckpoint } from '@0disoft/banora/checkpoint';

export function verifiedHistory(input: unknown, checkpoint: RecordCheckpoint) {
  const session = DocumentSession.open(input);
  if (JSON.stringify(session.exportLegacy()) !== JSON.stringify(checkpoint))
    throw new DraftError('invalid');
  return session;
}

/** The workspace rotates draftOwner on replacement, even on the same board. */
export class DraftHistory {
  #entries = new WeakMap<
    object,
    { session: DocumentSession; save: ReturnType<DocumentSession['bindEditor']> }
  >();
  #enabled = new WeakSet<object>();
  hasHistory(board: StudioBoard) {
    return (this.#entries.get(board.draftOwner)?.session.listRevisions().length ?? 0) > 1;
  }
  enabled(board: StudioBoard) {
    return this.#enabled.has(board.draftOwner);
  }
  enable(board: StudioBoard, enabled: boolean) {
    if (enabled) {
      this.entry(board);
      this.#enabled.add(board.draftOwner);
    } else this.#enabled.delete(board.draftOwner);
  }
  attach(board: StudioBoard, session: DocumentSession, enabled = false) {
    const entry = { session, save: session.bindEditor(board.controller) };
    this.#entries.set(board.draftOwner, entry);
    if (enabled) this.#enabled.add(board.draftOwner);
    else this.#enabled.delete(board.draftOwner);
    return entry;
  }
  entry(board: StudioBoard) {
    return (
      this.#entries.get(board.draftOwner) ??
      this.attach(board, DocumentSession.migrate(board.controller.createCheckpoint()))
    );
  }
  capture(board: StudioBoard) {
    if (!this.enabled(board)) return;
    return this.entry(board).save();
  }
}
