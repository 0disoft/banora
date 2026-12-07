import type { Position } from './core.js';
import type { CompiledPuzzle } from './puzzle-authoring.js';

const utf8 = new TextEncoder();

export async function courseDigest(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', utf8.encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// The immutable trie has a deterministic traversal order. Only hash small blocks
// of keys so a deep initial SGF never needs another full history-sized string.
async function historyBlocks(position: Position) {
  const root = position.repetitionHistory?.root;
  const pending = root ? [root] : [];
  const blocks: string[] = [];
  let block = '';
  while (pending.length) {
    const entry = pending.pop()!;
    if ('children' in entry) {
      for (const child of entry.children) if (child) pending.push(child);
    } else {
      for (const key of [...entry.keys].sort()) {
        block += key;
        if (block.length >= 65_536) {
          blocks.push(await courseDigest(block));
          block = '';
        }
      }
    }
  }
  if (block) blocks.push(await courseDigest(block));
  return blocks;
}

/** Identify the playable position and graded tree independently of their presentation. */
export async function coursePuzzleFingerprint(puzzle: CompiledPuzzle) {
  const { initial, nodes, root, player } = puzzle;
  const move = (nodeId: string) => {
    const point = nodes.get(nodeId)!.move;
    return point ? [point.x, point.y] : [];
  };
  const order = (nodeId: string) => {
    const point = nodes.get(nodeId)!.move;
    return point ? point.y * initial.width + point.x : -1;
  };
  const tree = (nodeId: string): unknown => {
    const node = nodes.get(nodeId)!;
    return [
      move(nodeId),
      node.result ?? null,
      node.response ? move(node.response) : null,
      [...node.children].sort((a, b) => order(a) - order(b)).map(tree),
    ];
  };
  const { rules, captures, passPrisoners } = initial;
  return courseDigest(
    JSON.stringify([
      'banora.course-puzzle/v1',
      initial.width,
      initial.height,
      initial.board,
      player,
      [rules.suicide, rules.ko, rules.passStones],
      [captures.black, captures.white, passPrisoners.black, passPrisoners.white],
      initial.consecutivePasses,
      rules.ko === 'simple' ? initial.previousBoard : null,
      await historyBlocks(initial),
      tree(root),
    ]),
  );
}
