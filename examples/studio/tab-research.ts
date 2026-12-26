import { PositionResearch } from '@0disoft/banora/record-search';
import type { StudioWorkspace } from './workspace.js';

type Entry = { research: PositionResearch; nodes: number; bytes: number };

// Budget retained indexes, not the records already owned by open tabs.
// Allow for packed cells, maps, paths and sparse replay anchors.
const limits = { tabs: 4, nodes: 100000, bytes: 96 * 1024 * 1024 };

export class TabResearch {
  #entries = new Map<object, Entry>();
  #stop: () => void;
  constructor(private readonly workspace: StudioWorkspace) {
    this.#stop = workspace.subscribe(() => {
      if (!this.#entries.size) return;
      const live = new Set(workspace.boards.map((board) => board.draftOwner));
      for (const id of this.#entries.keys()) if (!live.has(id)) this.#drop(id);
    });
  }
  #drop(id: object) {
    this.#entries.get(id)?.research.clear();
    this.#entries.delete(id);
  }
  async update(signal: AbortSignal, onProgress?: (count: number) => void) {
    const owner = this.workspace.active.draftOwner;
    const { record, recordGeneration } = this.workspace.getState();
    const research = this.#entries.get(owner)?.research ?? new PositionResearch();
    const result = await research.update(record, { signal, onProgress });
    signal.throwIfAborted();
    const current = this.workspace.getState();
    if (current.recordGeneration !== recordGeneration || current.record !== record)
      throw new DOMException('Stale research', 'AbortError');
    const nodes = result.index.size;
    this.#entries.delete(owner);
    this.#entries.set(owner, { nodes, research, bytes: 128 * 1024 + nodes * 1152 });
    let total = 0,
      bytes = 0;
    for (const entry of this.#entries.values()) {
      total += entry.nodes;
      bytes += entry.bytes;
    }
    for (const [id, entry] of this.#entries) {
      if (this.#entries.size <= limits.tabs && total <= limits.nodes && bytes <= limits.bytes)
        break;
      this.#drop(id);
      total -= entry.nodes;
      bytes -= entry.bytes;
    }
    return result;
  }
  dispose() {
    this.#stop();
    for (const id of this.#entries.keys()) this.#drop(id);
  }
}
