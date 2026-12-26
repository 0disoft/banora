import { revisionSource } from './revision-source.js';
import type { DocumentSnapshot } from './document.js';
import type { ResearchBuild } from './position-index.js';
import { samePlayback, indexBoards, compilePattern } from './position-index.js';
import type { IndexedBoard, PositionPattern } from './position-index.js';
export type { PositionPattern } from './position-index.js';
import { sgfMoveNumber } from './sgf-properties.js';
import type { RecordLocator, SgfNode, SgfRecord } from './sgf.js';

export interface RecordSearchCriteria {
  readonly query: string;
  readonly properties?: readonly string[];
  readonly caseSensitive?: boolean;
  readonly gameIndex?: number;
}
export interface RecordSearchOptions extends RecordSearchCriteria {
  readonly offset?: number;
  readonly limit?: number;
}
export type RecordSearchPage = Pick<RecordSearchOptions, 'offset' | 'limit'>;
export interface RecordSearchHit {
  readonly nodeId: string;
  readonly target: RecordLocator;
  readonly moveNumber: number;
  readonly properties: readonly string[];
  readonly excerpt: string;
}
export interface RecordSearchResult {
  readonly hits: readonly RecordSearchHit[];
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly hasMore: boolean;
}
export { POSITION_INDEX_VERSION } from './position-cache.js';
import { packIndex, unpackIndex } from './position-cache.js';
export interface Continuation {
  readonly color: 'B' | 'W';
  readonly move: string;
  readonly samples: number;
  readonly decided: number;
  readonly wins: number;
  readonly offset: number;
}
export interface RecordSearchSession {
  readonly continuations?: readonly Continuation[];
  readonly total: number;
  page(options?: RecordSearchPage): RecordSearchResult;
}
const defaults = ['C', 'N', 'GN', 'PB', 'PW', 'LB'] as const;
const integer = (value: unknown, min: number, max: number) =>
  Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
type Step = { index: number; parent: Step | null };
interface Match {
  nodeId: string;
  gameIndex: number;
  step: Step | null;
  moveNumber: number;
  properties: string[];
  excerpt: string;
}
function validateCriteria(record: SgfRecord, options: RecordSearchOptions, paged: boolean) {
  const keys = ['query', 'properties', 'caseSensitive', 'gameIndex'];
  if (paged) keys.push('offset', 'limit');
  if (
    !options ||
    typeof options !== 'object' ||
    Array.isArray(options) ||
    Object.keys(options).some((key) => !keys.includes(key)) ||
    typeof options.query !== 'string' ||
    options.query.length > 512 ||
    (options.caseSensitive !== undefined && typeof options.caseSensitive !== 'boolean')
  )
    throw new TypeError('Invalid record search options');
  const properties = options.properties ?? defaults;
  if (
    !Array.isArray(properties) ||
    properties.length < 1 ||
    properties.length > 32 ||
    Array.from(properties).some((key) => typeof key !== 'string' || !/^[A-Z]{1,8}$/.test(key)) ||
    new Set(properties).size !== properties.length ||
    (options.gameIndex !== undefined && !integer(options.gameIndex, 0, record.games.length - 1))
  )
    throw new TypeError('Invalid record search bounds or properties');
  return properties;
}

function pageBounds(options: RecordSearchPage) {
  const offset = options.offset ?? 0,
    limit = options.limit ?? 50;
  if (!integer(offset, 0, 50_000) || !integer(limit, 1, 100))
    throw new TypeError('Invalid record search bounds or properties');
  return { offset, limit };
}

function excerptAt(value: string, folded: string, index: number, length: number) {
  // Lowercasing can expand a code point, e.g. Turkish capital dotted I.
  if (index && folded.length !== value.length) {
    let units = 0,
      original = 0;
    for (const point of value) {
      units += point.toLowerCase().length;
      if (units > index) break;
      original += point.length;
    }
    index = original;
  }
  const margin = Math.max(0, Math.floor((160 - length) / 2));
  let start = Math.max(0, Math.min(value.length - 160, index - margin));
  if (start && /[\uDC00-\uDFFF]/.test(value[start]!)) start++;
  return value.slice(start, start + 160).replace(/[\uD800-\uDBFF]$/, '');
}

function* matchingNodes(
  record: SgfRecord,
  options: RecordSearchCriteria,
  properties: readonly string[],
  progressive = false,
): IterableIterator<Match | number> {
  const query = options.caseSensitive ? options.query : options.query.toLowerCase();
  const pending: { node: SgfNode; game: number; move: number; step: Step | null }[] = [];
  for (let game = record.games.length - 1; game >= 0; game--)
    if (options.gameIndex === undefined || options.gameIndex === game)
      pending.push({ node: record.games[game]!, game, move: 0, step: null });
  let textUnits = 0;
  let visited = 0;
  let nextTextYield = 131_072;
  while (pending.length) {
    if (progressive && visited && (visited % 1024 === 0 || textUnits >= nextTextYield)) {
      yield visited;
      nextTextYield = textUnits + 131_072;
    }
    if (++visited > 50_000) throw new RangeError('Record search exceeds 50000 nodes');
    const { node, game, move, step } = pending.pop()!;
    const moveNumber = sgfMoveNumber(
      move,
      Boolean(node.properties.B || node.properties.W),
      node.properties.MN,
    );
    const matched: string[] = [];
    let excerpt = '';
    for (const key of properties) {
      for (const value of node.properties[key] ?? []) {
        textUnits += value.length;
        if (textUnits > 8_388_608) throw new RangeError('Record search exceeds 8 Mi text units');
        if (!value.trim()) continue;
        const folded = options.caseSensitive ? value : value.toLowerCase();
        const index = folded.indexOf(query);
        if (index >= 0) {
          matched.push(key);
          if (!excerpt)
            excerpt =
              progressive && index + query.length > 160
                ? excerptAt(value, folded, index, query.length)
                : value.slice(0, 160).replace(/[\uD800-\uDBFF]$/, '');
          break;
        }
      }
    }
    if (matched.length)
      yield { nodeId: node.id, gameIndex: game, step, moveNumber, properties: matched, excerpt };
    for (let index = node.children.length - 1; index >= 0; index--)
      pending.push({
        node: node.children[index]!,
        game,
        move: moveNumber,
        step: { index, parent: step },
      });
  }
}

function materializeHit(
  { step, gameIndex, nodeId, moveNumber, properties, excerpt }: Match,
  budget: { remaining: number },
): RecordSearchHit {
  const path: number[] = [];
  for (let link = step; link; link = link.parent) {
    if (--budget.remaining < 0)
      throw new RangeError('Search locator output exceeds 100000 path steps; lower limit');
    path.push(link.index);
  }
  return Object.freeze({
    nodeId,
    target: Object.freeze({ gameIndex, path: Object.freeze(path.reverse()) }),
    moveNumber,
    properties: Object.freeze(properties),
    excerpt,
  });
}

function pageResult(
  hits: RecordSearchHit[],
  total: number,
  offset: number,
  limit: number,
): RecordSearchResult {
  return Object.freeze({
    hits: Object.freeze(hits),
    total,
    offset,
    limit,
    hasMore: offset + hits.length < total,
  });
}

/** Literal, bounded, iterative search across the entire immutable SGF collection. */
export function searchRecord(record: SgfRecord, options: RecordSearchOptions): RecordSearchResult {
  const properties = validateCriteria(record, options, true);
  const { offset, limit } = pageBounds(options);
  const hits: RecordSearchHit[] = [];
  const budget = { remaining: 100_000 };
  let total = 0;
  for (const match of matchingNodes(record, options, properties)) {
    if (typeof match === 'number') continue;
    if (total >= offset && hits.length < limit) hits.push(materializeHit(match, budget));
    total++;
  }
  return pageResult(hits, total, offset, limit);
}

/** Retain one descriptor per matching node (at most 50,000). Materialize only page locators. */
export function createRecordSearchSession(
  record: SgfRecord,
  criteria: RecordSearchCriteria,
): RecordSearchSession {
  const properties = validateCriteria(record, criteria, false);
  const matches: Match[] = [];
  for (const match of matchingNodes(record, criteria, properties))
    if (typeof match !== 'number') matches.push(match);
  return sessionFor(matches);
}

type Counts = Map<
  string,
  { row: { -readonly [K in keyof Continuation]: Continuation[K] }; examples: Match[] }
>;
const groups = new WeakMap<RecordSearchSession, Counts>();
/** Return matching parents in original hit order, without replaying the record. */
export function selectContinuation(
  session: RecordSearchSession,
  selection: Pick<Continuation, 'color' | 'move'>,
): RecordSearchSession {
  const counts = groups.get(session);
  if (
    !counts ||
    !selection ||
    !['B', 'W'].includes(selection.color) ||
    typeof selection.move !== 'string' ||
    !/^(?:pass|outside|[a-zA-Z]{2})$/.test(selection.move)
  )
    throw new TypeError('Expected position session and continuation');
  return sessionFor(counts.get(selection.color + selection.move)?.examples ?? []);
}
function sessionFor(matches: Match[], counts?: Counts): RecordSearchSession {
  const session = Object.freeze({
    ...(counts && {
      continuations: Object.freeze(Array.from(counts, (v) => Object.freeze(v[1].row))),
    }),
    total: matches.length,
    page(options: RecordSearchPage = {}) {
      if (
        !options ||
        typeof options !== 'object' ||
        Array.isArray(options) ||
        Object.keys(options).some((key) => key !== 'offset' && key !== 'limit')
      )
        throw new TypeError('Invalid record search options');
      const { offset, limit } = pageBounds(options);
      const budget = { remaining: 100_000 };
      const hits = matches
        .slice(offset, offset + limit)
        .map((match) => materializeHit(match, budget));
      return pageResult(hits, matches.length, offset, limit);
    },
  });
  if (counts) groups.set(session, counts);
  return session;
}

export interface RecordSearchProgress {
  readonly visited: number;
  readonly matched: number;
  /** A provisional first page, delivered once when full. */
  readonly preview?: readonly RecordSearchHit[];
}

export interface AsyncRecordSearchOptions {
  readonly signal?: AbortSignal;
  readonly previewLimit?: number;
  readonly onProgress?: (progress: RecordSearchProgress) => void;
}

async function yieldSearch() {
  if (typeof scheduler !== 'undefined' && typeof scheduler.yield === 'function')
    await scheduler.yield();
  else await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

/** Resolve with an exact, reusable session. Partial results are advisory until resolution. */
export async function createAsyncRecordSearchSession(
  record: SgfRecord,
  criteria: RecordSearchCriteria,
  { signal, previewLimit, onProgress }: AsyncRecordSearchOptions = {},
): Promise<RecordSearchSession> {
  signal?.throwIfAborted();
  const properties = [...validateCriteria(record, criteria, false)];
  const { query, caseSensitive, gameIndex } = criteria;
  return collectAsync(
    matchingNodes(record, { query, caseSensitive, gameIndex }, properties, true),
    { signal, previewLimit, onProgress },
  );
}

async function collectAsync(
  entries: Iterable<Match | number>,
  { signal, previewLimit, onProgress }: AsyncRecordSearchOptions,
  counts?: Counts,
): Promise<RecordSearchSession> {
  if (previewLimit !== undefined && !integer(previewLimit, 1, 100))
    throw new TypeError('Invalid search preview limit');
  const matches: Match[] = [];
  let previewed = false;
  let lastYield = performance.now();
  for (const entry of entries) {
    if (typeof entry !== 'number') {
      matches.push(entry);
      continue;
    }
    if (
      entry !== 1024 &&
      performance.now() - lastYield < 4 &&
      (previewed || !previewLimit || matches.length < previewLimit)
    )
      continue;
    const preview =
      onProgress && !previewed && previewLimit && matches.length >= previewLimit
        ? sessionFor(matches).page({ limit: previewLimit }).hits
        : undefined;
    if (preview) previewed = true;
    onProgress?.(
      Object.freeze({ visited: entry, matched: matches.length, ...(preview && { preview }) }),
    );
    signal?.throwIfAborted();
    await yieldSearch();
    lastYield = performance.now();
    signal?.throwIfAborted();
  }
  return sessionFor(matches, counts);
}

export interface PositionSearchIndex {
  readonly size: number;
  search(pattern: PositionPattern): RecordSearchSession;
  searchAsync(
    pattern: PositionPattern,
    options?: AsyncRecordSearchOptions,
  ): Promise<RecordSearchSession>;
}

function* positionMatches(
  boards: readonly IndexedBoard[],
  matches: ReturnType<typeof compilePattern>,
  counts: Counts,
): Generator<Match | number> {
  let visited = 0;
  let previous: Uint8Array | undefined;
  let matched: ReturnType<typeof matches> = false;
  let offset = 0;
  for (const board of boards) {
    // Passes and comments can share packed cells, but each node still has its own locator.
    if (board.cells !== previous) {
      previous = board.cells;
      matched = matches(board);
    }
    if (matched) {
      const { nodeId, gameIndex, moveNumber, step } = board;
      const hit = { nodeId, gameIndex, moveNumber, step, properties: [], excerpt: '' };
      if (board.next) {
        const color = board.next[0] === 'B' ? 'B' : 'W';
        const move = board.next.length === 1 ? 'pass' : matched(board.next.slice(1));
        const key = color + move;
        let group = counts.get(key);
        if (!group) {
          group = { row: { color, move, samples: 0, wins: 0, decided: 0, offset }, examples: [] };
          counts.set(key, group);
        }
        group.examples.push(hit);
        const count = group.row;
        count.samples++;
        if (board.winner) {
          count.decided++;
          if (board.winner === color) count.wins++;
        }
      }
      offset++;
      yield hit;
    }
    if (++visited % 32 === 0) yield visited;
  }
}

const snapshots = new WeakMap<PositionSearchIndex, IndexedBoard[]>();
export function encodePositionIndex(index: PositionSearchIndex) {
  const boards = snapshots.get(index);
  if (!boards) throw new TypeError('Expected SDK position index');
  return packIndex(boards);
}
export function decodePositionIndex(bytes: Uint8Array): PositionSearchIndex {
  const boards = unpackIndex(bytes);
  return positionIndex(boards, boards.at(-1)!.gameIndex + 1);
}
function positionIndex(boards: IndexedBoard[], games: number): PositionSearchIndex {
  const index = Object.freeze({
    size: boards.length,
    search(pattern: PositionPattern) {
      const hits: Match[] = [];
      const counts: Counts = new Map();
      for (const match of positionMatches(boards, compilePattern(pattern, games), counts))
        if (typeof match !== 'number') hits.push(match);
      return sessionFor(hits, counts);
    },
    async searchAsync(pattern: PositionPattern, options: AsyncRecordSearchOptions = {}) {
      options.signal?.throwIfAborted();
      const counts: Counts = new Map();
      return collectAsync(
        positionMatches(boards, compilePattern(pattern, games), counts),
        options,
        counts,
      );
    },
  });
  snapshots.set(index, boards);
  return index;
}

export function createPositionIndex(record: SgfRecord): PositionSearchIndex {
  return positionIndex([...indexBoards(record)], record.games.length);
}

export async function createAsyncPositionIndex(
  record: SgfRecord,
  { signal, onProgress }: { signal?: AbortSignal; onProgress?: (indexed: number) => void } = {},
): Promise<PositionSearchIndex> {
  return buildPositionIndex(record, { signal, onProgress });
}
async function buildPositionIndex(
  record: SgfRecord,
  { signal, onProgress }: { signal?: AbortSignal; onProgress?: (indexed: number) => void },
  build?: ResearchBuild,
) {
  signal?.throwIfAborted();
  const boards: IndexedBoard[] = [];
  let start = performance.now();
  for (const board of indexBoards(record, build)) {
    boards.push(board);
    if (
      boards.length % 32 === 0 &&
      ((!build && boards.length % 1024 === 0) || performance.now() - start >= 6)
    ) {
      onProgress?.(boards.length);
      signal?.throwIfAborted();
      await yieldSearch();
      signal?.throwIfAborted();
      start = performance.now();
    }
  }
  return positionIndex(boards, record.games.length);
}

interface ResearchState {
  documentId: string | null;
  rows: ResearchBuild['rows'];
  record: SgfRecord;
  index: PositionSearchIndex;
  names?: ReadonlyMap<string, string>;
}
// Unchanged immutable subtrees prove both path and board equality. Reparsed
// records fall back to the node-by-node check if their local IDs changed.
async function sameIndex(
  previous: ResearchState,
  record: SgfRecord,
  names: ResearchState['names'],
  check: () => void,
) {
  if (previous.record.games.length !== record.games.length) return false;
  const stack: [SgfNode, SgfNode][] = [];
  for (const [game, root] of record.games.entries()) {
    const old = previous.record.games[game]!;
    if (root.properties.RE?.[0] !== old.properties.RE?.[0]) return false;
    stack.push([old, root]);
  }
  let count = 0,
    start = performance.now();
  while (stack.length) {
    const [before, after] = stack.pop()!;
    if (++count > 50000) return false;
    if (before.id !== after.id || previous.names?.get(before.id) !== names?.get(after.id))
      return false;
    if (before !== after) {
      if (
        !samePlayback(before.properties, after.properties) ||
        before.children.length !== after.children.length
      )
        return false;
      for (let i = 0; i < after.children.length; i++)
        stack.push([before.children[i]!, after.children[i]!]);
    }
    if (count % 128 === 0 && performance.now() - start >= 6) {
      check();
      await yieldSearch();
      check();
      start = performance.now();
    }
  }
  return true;
}
/** One prior index per owner. A superseded build never replaces a completed index. */
export class PositionResearch {
  #last?: ResearchState;
  #generation = 0;
  clear() {
    this.#generation++;
    this.#last = undefined;
  }
  async update(
    source: SgfRecord | DocumentSnapshot,
    options: { signal?: AbortSignal; onProgress?: (indexed: number) => void } = {},
  ) {
    const revision = 'revisionId' in source ? source : undefined;
    const context = revision ? revisionSource(revision) : undefined;
    const record = 'games' in source ? source : context?.controller.getState().record;
    if (!record) throw new TypeError('Expected record or revision');
    const documentId = revision?.documentId ?? null;
    const generation = ++this.#generation;
    const build: ResearchBuild = {
      names: context?.names,
      previous: this.#last?.documentId === documentId ? this.#last.rows : undefined,
      rows: new Map(),
      reused: 0,
      replayed: 0,
      restored: 0,
    };
    const check = () => {
      options.signal?.throwIfAborted();
      if (generation !== this.#generation)
        throw new DOMException('Superseded research', 'AbortError');
    };
    check();
    const previous = this.#last;
    if (
      previous?.documentId === documentId &&
      (await sameIndex(previous, record, context?.names, check))
    ) {
      check();
      options.onProgress?.(previous.index.size);
      check();
      this.#last = { ...previous, record, names: context?.names };
      return Object.freeze({
        index: previous.index,
        documentId,
        revisionId: revision?.revisionId ?? null,
        reused: previous.index.size,
        replayed: 0,
        restored: 0,
      });
    }
    check();
    const index = await buildPositionIndex(
      record,
      {
        signal: options.signal,
        onProgress: (count) => {
          check();
          options.onProgress?.(count);
        },
      },
      build,
    );
    check();
    this.#last = { documentId, rows: build.rows, index, record, names: context?.names };
    return Object.freeze({
      index,
      documentId,
      revisionId: revision?.revisionId ?? null,
      reused: build.reused,
      replayed: build.replayed,
      restored: build.restored,
    });
  }
}
