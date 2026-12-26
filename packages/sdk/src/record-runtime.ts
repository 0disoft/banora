import { isSgfPointList } from './sgf-properties.js';
import { createPosition, replayMove, setup } from './core.js';
import type { Color, MoveResult, Point, Position, RulePolicy, SetupStone } from './core.js';
import { expandSgfPoints, isSgfPass, pointFromSgf, pointToSgf, sgfBoardSize } from './sgf.js';
import type { SgfNode, SgfRecord } from './sgf.js';
import { decodeStrokes, encodeStroke } from './annotations.js';

export function initialRecordPosition(root: SgfNode, rules?: Partial<RulePolicy>): Position {
  return createPosition({
    ...sgfBoardSize(root),
    rules,
    toPlay: Number(root.properties.HA?.[0] ?? '0') >= 2 ? 'white' : 'black',
  });
}

export interface RecordReplayTrace {
  // Setup starts a new history before the node's move number override.
  setup(position: Position): void;
  move(color: Color, point: Point | null, result: MoveResult): void;
}

export function applyRecordNode(
  position: Position,
  node: SgfNode,
  trace?: RecordReplayTrace,
): Position {
  const props = node.properties;
  const stones: SetupStone[] = [];
  for (const [key, color] of [
    ['AB', 'black'],
    ['AW', 'white'],
    ['AE', null],
  ] as const) {
    for (const value of props[key] ?? [])
      for (const point of expandSgfPoints(value, position.width, position.height)) {
        stones.push({ ...point, color });
      }
  }
  if (stones.length || props.PL) {
    const toPlay = props.PL ? (props.PL[0] === 'W' ? 'white' : 'black') : position.toPlay;
    const result = setup(position, stones, toPlay);
    if (!result.ok) throw new Error(`Invalid setup at ${node.id}: ${result.reason}`);
    position = result.position;
    trace?.setup(position);
  }
  for (const [key, color] of [
    ['B', 'black'],
    ['W', 'white'],
  ] as const) {
    const value = props[key]?.[0];
    if (value === undefined) continue;
    const point = isSgfPass(value, position.width, position.height)
      ? null
      : pointFromSgf(value, position.width, position.height);
    const result = replayMove(position, point, color);
    trace?.move(color, point, result);
    if (!result.ok) throw new Error(`Invalid move at ${node.id}: ${result.reason}`);
    position = result.position;
  }
  if (props.MN) position = Object.freeze({ ...position, moveNumber: Number(props.MN[0]) });
  return position;
}

/** Takes ownership of a freshly built child list, never the original node's array. */
export function replaceRecordChildren(node: SgfNode, children: SgfNode[]): SgfNode {
  return Object.freeze({ ...node, children: Object.freeze(children) });
}

export function replaceRecordChild(parent: SgfNode, updated: SgfNode): SgfNode {
  const children =
    parent.children.length === 1
      ? [updated]
      : parent.children.map((child) => (child.id === updated.id ? updated : child));
  return replaceRecordChildren(parent, children);
}

export interface RecordIndex {
  nodes: Map<string, SgfNode>;
  nodeReference: WeakRef<ReadonlyMap<string, SgfNode>>;
  parents: Map<string, string | null>;
  games: Map<string, number>;
}
const snapshotNodes = new WeakMap<object, RecordIndex['nodeReference']>();

export function rememberSnapshotNodes(state: object, index: RecordIndex): void {
  snapshotNodes.set(state, index.nodeReference);
}

export function indexedSnapshotNodes(
  state: object,
  root: SgfNode,
): ReadonlyMap<string, SgfNode> | undefined {
  const nodes = snapshotNodes.get(state)?.deref();
  // Comment and game information edits can update the same index in place. An older
  // snapshot may use it only if the root still owns the exact unchanged subtree.
  return nodes?.get(root.id) === root ? nodes : undefined;
}

export function indexRecord(record: SgfRecord): RecordIndex {
  const builder = createRecordIndexBuilder(record);
  builder.advance(Infinity);
  return builder.index;
}

export function createRecordIndexBuilder(record: SgfRecord) {
  const nodes = new Map<string, SgfNode>();
  const index: RecordIndex = {
    nodes,
    nodeReference: new WeakRef(nodes),
    parents: new Map(),
    games: new Map(),
  };
  const pending: { node: SgfNode; parent: string | null; game: number }[] = [];
  record.games.forEach((node, game) => pending.push({ node, game, parent: null }));
  return {
    index,
    advance(limit: number): boolean {
      for (let count = 0; count < limit && pending.length; count++) {
        const { node, parent, game } = pending.pop()!;
        if (index.nodes.has(node.id)) throw new Error('Record node identities must be unique');
        index.nodes.set(node.id, node);
        index.parents.set(node.id, parent);
        index.games.set(node.id, game);
        for (const child of node.children) pending.push({ node: child, parent: node.id, game });
      }
      return pending.length === 0;
    },
  };
}

/** Refresh only node references after a validated, topology-preserving C-only edit.
 * This mutates the controller-private index; parent/game maps remain unchanged.
 * Immutable node identity lets unchanged subtrees be skipped in their entirety.
 */
export function refreshCommentIndex(index: RecordIndex, record: SgfRecord): void {
  const pending = [...record.games];
  while (pending.length) {
    const node = pending.pop()!;
    if (index.nodes.get(node.id) === node) continue;
    index.nodes.set(node.id, node);
    for (const child of node.children) pending.push(child);
  }
}

function semanticProperties(
  node: SgfNode,
  root: boolean,
  size: { width: number; height: number },
): string {
  const properties = root
    ? { ...node.properties, FF: ['4'], GM: ['1'], CA: ['UTF-8'] }
    : node.properties;
  return JSON.stringify(
    Object.keys(properties)
      .sort()
      .map((key) => {
        const values = properties[key]!;
        if (key === 'BPN') return [key, decodeStrokes(values, size).map(encodeStroke)];
        if (isSgfPointList(key))
          return [
            key,
            values
              .flatMap((value) =>
                value === ''
                  ? ['']
                  : expandSgfPoints(value, size.width, size.height).map(pointToSgf),
              )
              .sort(),
          ];
        if (key === 'LN')
          return [key, values.map((value) => value.split(':').sort().join(':')).sort()];
        if (key === 'AR') return [key, [...values].sort()];
        return [key, key === 'LB' ? [...values].sort() : values];
      }),
  );
}

/** Stable content comparison excludes identities, cursor and original formatting. */
export function semanticRecord(record: SgfRecord): string {
  const tokens: string[] = [];
  const pending: (string | { node: SgfNode; root: boolean; width: number; height: number })[] = [];
  for (let i = record.games.length - 1; i >= 0; i--)
    pending.push({ node: record.games[i]!, root: true, ...sgfBoardSize(record.games[i]!) });
  while (pending.length) {
    const entry = pending.pop()!;
    if (typeof entry === 'string') {
      tokens.push(entry);
      continue;
    }
    tokens.push('[', semanticProperties(entry.node, entry.root, entry));
    pending.push(']');
    for (let i = entry.node.children.length - 1; i >= 0; i--)
      pending.push({
        node: entry.node.children[i]!,
        root: false,
        width: entry.width,
        height: entry.height,
      });
  }
  return tokens.join('');
}

export function sgfColor(color: Color): 'B' | 'W' {
  return color === 'black' ? 'B' : 'W';
}

/** Internal cache for the immutable baseline side, reset when that baseline changes. */
export type RecordContentCache = WeakMap<
  SgfNode['properties'],
  { root: boolean; width: number; height: number; content: string }
>;

/** Exact comparison of validated immutable SDK records; shared subtrees need no re-reading. */
export function sameRecordContent(
  left: SgfRecord,
  right: SgfRecord,
  baselineCache?: RecordContentCache,
): boolean {
  if (left === right) return true;
  if (left.games.length !== right.games.length) return false;
  const pending: {
    left: SgfNode;
    right: SgfNode;
    root: boolean;
    width: number;
    height: number;
  }[] = [];
  for (let i = 0; i < left.games.length; i++) {
    const a = left.games[i]!,
      b = right.games[i]!;
    if (a === b) continue;
    const size = sgfBoardSize(a),
      otherSize = sgfBoardSize(b);
    if (size.width !== otherSize.width || size.height !== otherSize.height) return false;
    pending.push({ left: a, right: b, root: true, ...size });
  }
  while (pending.length) {
    const entry = pending.pop()!,
      a = entry.left,
      b = entry.right;
    if (a === b) continue;
    if (a.children.length !== b.children.length) return false;
    if (a.properties !== b.properties) {
      let baseline = baselineCache?.get(b.properties);
      if (
        !baseline ||
        baseline.root !== entry.root ||
        baseline.width !== entry.width ||
        baseline.height !== entry.height
      ) {
        baseline = {
          root: entry.root,
          width: entry.width,
          height: entry.height,
          content: semanticProperties(b, entry.root, entry),
        };
        baselineCache?.set(b.properties, baseline);
      }
      if (semanticProperties(a, entry.root, entry) !== baseline.content) return false;
    }
    for (let i = 0; i < a.children.length; i++)
      pending.push({
        left: a.children[i]!,
        right: b.children[i]!,
        root: false,
        width: entry.width,
        height: entry.height,
      });
  }
  return true;
}
