import type { Position, RulePolicy } from './core.js';
import type { RecordLocator } from './sgf.js';
import type { Stroke } from './annotations.js';
import { applyRecordNode, initialRecordPosition } from './record-runtime.js';
import type { RecordIndex } from './record-runtime.js';
import { RecordPositionCache } from './record-position-cache.js';

interface RequestedPosition {
  position: Position;
  path: readonly string[];
  ink?: { values: readonly string[]; strokes: readonly Stroke[] };
}

const REQUESTED_POSITION_LIMIT = 8;

export class RecordNavigation {
  #positionCache: RecordPositionCache;
  #requestedPositions = new Map<string, RequestedPosition>();
  #paths = new WeakMap<
    RecordIndex['parents'],
    { id: string; path: string[]; snapshot: readonly string[] }
  >();

  #childOffsets = new Map<string, Map<string, number>>();
  #index: RecordIndex;
  #rules: Partial<RulePolicy> | undefined;
  constructor(
    index: RecordIndex,
    rules?: Partial<RulePolicy>,
    positions = new RecordPositionCache(),
  ) {
    this.#index = index;
    this.#rules = rules;
    this.#positionCache = positions;
  }

  clear() {
    this.#positionCache.clear();
    this.#requestedPositions.clear();
    this.#childOffsets.clear();
    this.#paths = new WeakMap();
  }
  locate(id: string): RecordLocator | null {
    const { games, nodes, parents } = this.#index;
    const gameIndex = games.get(id);
    if (gameIndex === undefined) return null;
    const path: number[] = [];
    let child = id;
    for (let parent = parents.get(child); parent != null; parent = parents.get(child)) {
      if (path.length >= 49_999) return null;
      const siblings = nodes.get(parent)!.children;
      if (siblings.length === 1) path.push(0);
      else if (siblings.length <= 32) path.push(siblings.findIndex((node) => node.id === child));
      else {
        // This navigation instance owns one topology with unique node IDs.
        // Extend the indexed prefix only as far as the requested sibling.
        let offsets = this.#childOffsets.get(parent);
        if (!offsets) this.#childOffsets.set(parent, (offsets = new Map()));
        if (!offsets.has(child)) {
          for (let i = offsets.size; i < siblings.length; i++) {
            const key = siblings[i]!.id;
            offsets.set(key, i);
            if (key === child) break;
          }
        }
        path.push(offsets.get(child)!);
      }
      child = parent;
    }
    return Object.freeze({ gameIndex, path: Object.freeze(path.reverse()) });
  }

  path(id: string): readonly string[] {
    // Completed requests retain frozen paths with the same topology invalidation.
    const requested = this.#requestedPositions.get(id);
    if (requested) return requested.path;
    const parents = this.#index.parents;
    const previous = this.#paths.get(parents);
    if (previous?.id === id) return previous.snapshot;
    let path: string[];
    if (previous && parents.get(id) === previous.id) {
      path = previous.path;
      path.push(id);
    } else if (previous?.path.at(-2) === id) {
      path = previous.path;
      path.pop();
    } else {
      path = [];
      let current: string | null = id;
      while (current !== null) {
        path.push(current);
        current = parents.get(current) ?? null;
      }
      path.reverse();
    }
    // Mutate only our private path; published snapshots always own a frozen copy.
    // Keep one entry, weakly keyed by topology; never retain old records.
    if (!previous) this.#paths = new WeakMap();
    const frozen = Object.freeze([...path]);
    this.#paths.set(parents, { id, path, snapshot: frozen });
    return frozen;
  }

  #remember(id: string, entry: RequestedPosition) {
    this.#requestedPositions.delete(id);
    this.#requestedPositions.set(id, entry);
    if (this.#requestedPositions.size > REQUESTED_POSITION_LIMIT)
      this.#requestedPositions.delete(this.#requestedPositions.keys().next().value!);
    return entry;
  }
  resolve(id: string): RequestedPosition {
    const requested = this.#requestedPositions.get(id);
    if (requested) return this.#remember(id, requested);
    const path = this.path(id);
    const replay = this.#replay(path, false);
    const result = replay.next();
    if (!result.done) throw Error('Unexpected synchronous replay suspension');
    return this.#remember(id, { position: result.value, path });
  }
  async prepare(
    id: string,
    current: () => boolean,
    signal?: AbortSignal,
  ): Promise<Position | null> {
    signal?.throwIfAborted();
    if (!this.#index.nodes.has(id)) return null;
    const requested = this.#requestedPositions.get(id);
    if (requested) return this.#remember(id, requested).position;
    const path = this.path(id);
    const replay = this.#replay(path, true);
    let channel: MessageChannel | undefined;
    try {
      while (current()) {
        const result = replay.next();
        if (result.done) return this.#remember(id, { position: result.value, path }).position;
        if (typeof scheduler !== 'undefined' && typeof scheduler.yield === 'function')
          await scheduler.yield();
        else if (typeof MessageChannel !== 'undefined') {
          const { port1, port2 } = (channel ??= new MessageChannel());
          await new Promise<void>((resolve) => {
            port1.onmessage = () => resolve();
            port2.postMessage(null);
          });
        } else await new Promise<void>((resolve) => setTimeout(resolve, 0));
        signal?.throwIfAborted();
      }
      return null;
    } finally {
      channel?.port1.close();
      channel?.port2.close();
    }
  }
  *#replay(path: readonly string[], background: boolean): Generator<void, Position> {
    let slice = background ? performance.now() : 0;
    let sliceStart = 0;
    let position: Position | undefined;
    let start = 0;
    for (let i = path.length - 1; i >= 0; i--) {
      const cached =
        this.#requestedPositions.get(path[i]!)?.position ??
        this.#positionCache.get(path[i]!, i + 1);
      if (cached) {
        position = cached;
        start = i + 1;
        break;
      }
    }
    position ??= initialRecordPosition(this.#index.nodes.get(path[0]!)!, this.#rules);
    for (let i = start; i < path.length; i++) {
      if (
        background &&
        (i - start) % 16 === 0 &&
        (i - start - sliceStart >= 1024 || performance.now() - slice >= 6)
      ) {
        yield;
        slice = performance.now();
        sliceStart = i - start;
      }
      position = applyRecordNode(position, this.#index.nodes.get(path[i]!)!);
      this.#positionCache.remember(path[i]!, i + 1, position);
    }

    return position;
  }
}
