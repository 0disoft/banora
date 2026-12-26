import { sgfWinner } from './sgf-properties.js';
import { isSgfPass, pointFromSgf, pointToSgf } from './sgf.js';
import type { Position } from './core.js';
import type { SgfNode, SgfRecord } from './sgf.js';
import { applyRecordNode, initialRecordPosition } from './record-runtime.js';

export interface PositionPattern {
  /** Top to bottom. X black, O white, . empty, ? any. */
  readonly rows: readonly string[];
  readonly region?: boolean;
  readonly rotate?: boolean;
  readonly reflect?: boolean;
  readonly gameIndex?: number;
}

interface Step {
  index: number;
  parent: Step | null;
}
export interface IndexedBoard {
  nodeId: string;
  gameIndex: number;
  moveNumber: number;
  step: Step | null;
  width: number;
  height: number;
  cells: Uint8Array;
  next?: string;
  winner?: string;
}

function pack(position: Position) {
  const cells = new Uint8Array(Math.ceil(position.board.length / 4));
  for (let i = 0; i < position.board.length; i++) {
    const stone = position.board[i];
    if (stone) cells[i >> 2] = cells[i >> 2]! | ((stone === 'black' ? 1 : 2) << ((i & 3) * 2));
  }
  return cells;
}

interface SavedBoard {
  parent: string | null;
  properties: SgfNode['properties'];
  board: IndexedBoard;
  anchor?: Position;
}
export interface ResearchBuild {
  names?: ReadonlyMap<string, string>;
  previous?: ReadonlyMap<string, SavedBoard>;
  rows: Map<string, SavedBoard>;
  reused: number;
  replayed: number;
  restored: number;
}
const playbackFields = ['B', 'W', 'AB', 'AW', 'AE', 'PL', 'MN', 'SZ', 'HA'];
export function samePlayback(a: SgfNode['properties'], b: SgfNode['properties']) {
  return (
    a === b ||
    playbackFields.every((field) => {
      const left = a[field],
        right = b[field];
      return (
        left === right ||
        (!!left && !!right && left.length === right.length && left.every((v, i) => v === right[i]))
      );
    })
  );
}
interface Deferred {
  restored?: Position;
  node: SgfNode;
  previous: Deferred | undefined;
}
interface Pending {
  node: SgfNode;
  step: Step | null;
  prior?: Uint8Array;
  before: Position;
  deferred?: Deferred;
  parent?: string;
  invalid?: boolean;
  depth: number;
}
// Only incremental callers retain a sparse replay anchor. Until a changed
// descendant is encountered, a reused path needs no board reconstruction.
export function* indexBoards(record: SgfRecord, build?: ResearchBuild): Generator<IndexedBoard> {
  let count = 0;
  for (const [gameIndex, root] of record.games.entries()) {
    const winner = sgfWinner(root.properties.RE?.[0]?.trim() ?? '', true);
    let main: SgfNode | undefined = root;
    const stack: Pending[] = [
      { node: root, before: initialRecordPosition(root), step: null, depth: 0 },
    ];
    while (stack.length) {
      if (++count > 50000) throw new RangeError('Position index exceeds 50000 nodes');
      const item = stack.pop()!;
      const { node, step, prior, depth } = item;
      const nodeId = build?.names?.get(node.id) ?? node.id;
      const old = !item.invalid && build?.previous?.get(nodeId);
      const reusable =
        old && old.parent === (item.parent ?? null) && samePlayback(old.properties, node.properties)
          ? old
          : undefined;
      let position = item.before,
        deferred: Deferred | undefined,
        cells: Uint8Array;
      if (reusable) {
        build!.reused++;
        cells = reusable.board.cells;
        if (reusable.anchor) position = reusable.anchor;
        else deferred = { node, previous: item.deferred };
      } else {
        if (item.deferred) {
          const path: SgfNode[] = [];
          for (let cursor: Deferred | undefined = item.deferred; cursor; cursor = cursor.previous) {
            if (cursor.restored) {
              position = cursor.restored;
              break;
            }
            path.push(cursor.node);
          }
          build!.restored += path.length;
          for (let i = path.length - 1; i >= 0; i--) position = applyRecordNode(position, path[i]!);
          item.deferred.restored = position;
        }
        const before = position;
        position = applyRecordNode(before, node);
        cells = prior && position.board === before.board ? prior : pack(position);
        if (build) build.replayed++;
      }
      const { width, height, moveNumber } = reusable?.board ?? position;
      let next: string | undefined;
      if (node === main) {
        main = node.children[0];
        const props = main?.properties;
        const color = props?.B ? 'B' : 'W';
        const move = props?.[color]?.[0];
        if (move !== undefined) next = color + (isSgfPass(move, width, height) ? '' : move);
      }
      const board = { nodeId, gameIndex, step, width, height, moveNumber, cells, next, winner };
      if (build) {
        if (build.rows.has(nodeId)) throw new TypeError('Duplicate research node');
        build.rows.set(nodeId, {
          parent: item.parent ?? null,
          properties: node.properties,
          board,
          anchor: reusable?.anchor ?? (depth % 256 === 0 ? position : undefined),
        });
      }
      yield board;
      for (let index = node.children.length - 1; index >= 0; index--)
        stack.push({
          node: node.children[index]!,
          before: position,
          step: { index, parent: step },
          prior: cells,
          depth: depth + 1,
          parent: nodeId,
          invalid: !reusable,
          deferred,
        });
    }
  }
}
interface PatternTest {
  x: number;
  y: number;
  value: number;
}

// One bit per column. Keep the fourth two-bit code separate from empty points.
function fillRowMasks(board: IndexedBoard, masks: Uint32Array) {
  masks.fill(0, 0, board.height * 4);
  let i = 0;
  for (let y = 0; y < board.height; y++) {
    for (let x = 0; x < board.width; x++, i++) {
      const value = (board.cells[i >> 2]! >>> ((i & 3) * 2)) & 3;
      const slot = y * 4 + value;
      masks[slot] = masks[slot]! | (1 << x);
    }
  }
}

function maskedColumn(masks: Uint32Array, tests: PatternTest[], y: number, last: number) {
  let possible = 0xffffffff >>> (31 - last);
  for (const test of tests) {
    possible &= masks[(test.y + y) * 4 + test.value]! >>> test.x;
    if (!possible) return -1;
  }
  return 31 - Math.clz32(possible & -possible);
}

function matchingColumn(
  board: IndexedBoard,
  tests: PatternTest[],
  y: number,
  last: number,
): number {
  const { cells, width } = board;
  if (last < 8) {
    candidate: for (let x = 0; x <= last; x++) {
      for (const test of tests) {
        const i = (test.y + y) * width + x + test.x;
        if (((cells[i >> 2]! >> ((i & 3) * 2)) & 3) !== test.value) continue candidate;
      }
      return x;
    }
    return -1;
  }
  // Each even bit represents one possible origin. Extract 16 two-bit
  // intersections per constraint, including a partial fifth byte when unaligned.
  for (let x = 0; x <= last; x += 16) {
    let possible = 0x55555555;
    for (const test of tests) {
      const i = (test.y + y) * width + x + test.x;
      const start = i >> 2,
        shift = (i & 3) * 2;
      const word =
        cells[start]! |
        ((cells[start + 1] ?? 0) << 8) |
        ((cells[start + 2] ?? 0) << 16) |
        ((cells[start + 3] ?? 0) << 24);
      const aligned =
        shift === 0 ? word : (word >>> shift) | ((cells[start + 4] ?? 0) << (32 - shift));
      const diff = aligned ^ (test.value * 0x55555555);
      possible &= ~(diff | (diff >>> 1));
      if (!possible) break;
    }
    if (possible) {
      const column = x + ((31 - Math.clz32(possible & -possible)) >> 1);
      return column <= last ? column : -1;
    }
  }
  return -1;
}

export function compilePattern(pattern: PositionPattern, games: number) {
  if (
    !pattern ||
    typeof pattern !== 'object' ||
    Array.isArray(pattern) ||
    Object.keys(pattern).some(
      (k) => !['rows', 'region', 'rotate', 'reflect', 'gameIndex'].includes(k),
    )
  )
    throw new TypeError('Invalid position criteria');
  const { rows, region, rotate, reflect, gameIndex } = pattern;
  if (
    !Array.isArray(rows) ||
    rows.length < 1 ||
    rows.length > 52 ||
    [region, rotate, reflect].some((flag) => flag !== undefined && typeof flag !== 'boolean') ||
    (gameIndex !== undefined &&
      (!Number.isSafeInteger(gameIndex) || gameIndex < 0 || gameIndex >= games))
  )
    throw new TypeError('Invalid position options');
  const original: string[] = Array.from(rows);
  if (
    original.some(
      (row) =>
        typeof row !== 'string' ||
        row.length !== original[0]!.length ||
        !/^[XO.?]{1,52}$/.test(row),
    ) ||
    original.every((row) => /^\?+$/.test(row))
  )
    throw new TypeError('Expected rectangular X O . ? pattern with a constraint');
  const shapes = new Map<
    string,
    {
      turn: number;
      mirror: boolean;
      width: number;
      height: number;
      tests: PatternTest[];
    }
  >();
  for (const mirror of reflect ? [false, true] : [false]) {
    let grid = mirror ? original.map((row) => [...row].reverse().join('')) : original;
    for (let turn = 0; turn < (rotate ? 4 : 1); turn++) {
      const width = grid[0]!.length,
        height = grid.length;
      const tests: PatternTest[] = [];
      for (const [y, row] of grid.entries())
        for (const [x, cell] of [...row].entries())
          if (cell !== '?') tests.push({ x, y, value: '.XO'.indexOf(cell) });
      // Try occupied points before empty space to reject sparse openings early.
      tests.sort((a, b) => Number(a.value === 0) - Number(b.value === 0));
      if (!shapes.has(grid.join('/')))
        shapes.set(grid.join('/'), { width, height, tests, turn, mirror });
      if (rotate)
        grid = Array.from({ length: width }, (_, x) =>
          grid
            .map((row) => row[x])
            .reverse()
            .join(''),
        );
    }
  }
  const masks = region && shapes.size >= 4 ? new Uint32Array(52 * 4) : undefined;
  return (board: IndexedBoard) => {
    if (gameIndex !== undefined && board.gameIndex !== gameIndex) return false;
    let rows: Uint32Array | undefined;
    for (const shape of shapes.values()) {
      const dx = board.width - shape.width,
        dy = board.height - shape.height;
      if (dx < 0 || dy < 0) continue;
      if (!region && (dx !== 0 || dy !== 0)) continue;
      for (let y = 0; y <= dy; y++) {
        const x = rows
          ? maskedColumn(rows, shape.tests, y, dx)
          : matchingColumn(board, shape.tests, y, dx);
        if (x < 0) continue;
        return (move: string) => {
          const point = pointFromSgf(move, board.width, board.height);
          let a = point.x - x,
            b = point.y - y,
            w = shape.width,
            h = shape.height;
          if (a < 0 || b < 0 || a >= w || b >= h) return 'outside';
          for (let i = 0; i < shape.turn; i++) {
            [a, b] = [b, w - 1 - a];
            [w, h] = [h, w];
          }
          return pointToSgf({ x: shape.mirror ? w - 1 - a : a, y: b });
        };
      }
      // Reuse rows when the packed scan needs multiple 16-column blocks and more orientations remain.
      if (!rows && masks && dx >= 16 && board.width <= 32) {
        fillRowMasks(board, masks);
        rows = masks;
      }
    }
    return false;
  };
}
