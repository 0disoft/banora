import type { Position } from './core.js';

const POSITION_CHECKPOINT_INTERVAL = 256;
const POSITION_CHECKPOINT_LIMIT = 32;

/** Keep sparse ancestors within the intermediate replay budget. */
export class RecordPositionCache {
  #recent = new Map<string, Position>();
  #checkpoints = new Map<string, Position>();
  #depths = new Map<string, number>();

  get(id: string, depth: number): Position | undefined {
    if (depth % POSITION_CHECKPOINT_INTERVAL) return this.#recent.get(id);
    const hit = this.#checkpoints.get(id);
    if (hit) {
      this.#checkpoints.delete(id);
      this.#checkpoints.set(id, hit);
    }
    return hit;
  }

  remember(id: string, depth: number, position: Position): void {
    if (depth % POSITION_CHECKPOINT_INTERVAL) this.#recent.set(id, position);
    else {
      this.#checkpoints.set(id, position);
      this.#depths.set(id, depth);
      if (this.#checkpoints.size > POSITION_CHECKPOINT_LIMIT) this.#evict();
    }
    if (this.#recent.size + this.#checkpoints.size > 120)
      this.#recent.delete(this.#recent.keys().next().value!);
  }

  // Keep eight recently used anchors dense. Thin the older ones by powers
  // of two, so a long linear replay retains ancestors throughout its prefix.
  #evict() {
    let victim = '',
      lowest = Infinity,
      remaining = this.#checkpoints.size - 8;
    for (const id of this.#checkpoints.keys()) {
      const depth = this.#depths.get(id)!;
      const spacing = depth & -depth;
      if (spacing < lowest) {
        victim = id;
        lowest = spacing;
      }
      if (--remaining === 0) break;
    }
    this.#checkpoints.delete(victim);
    this.#depths.delete(victim);
  }

  clear(): void {
    this.#depths.clear();
    this.#recent.clear();
    this.#checkpoints.clear();
  }

  copy(): RecordPositionCache {
    const result = new RecordPositionCache();
    result.#recent = new Map(this.#recent);
    result.#depths = new Map(this.#depths);
    result.#checkpoints = new Map(this.#checkpoints);
    return result;
  }
}
