import type { IndexedBoard } from './position-index.js';
import { pointFromSgf } from './sgf.js';

export const POSITION_INDEX_VERSION = 3;

// Flatten the path links. Repeated pass/comment boards share their parent's cells.
export function packIndex(boards: IndexedBoard[]) {
  const links = new Map<IndexedBoard['step'], number>();
  const rows = boards.map(
    ({ nodeId, gameIndex, moveNumber, width, height, step, cells, next, winner }, i) => {
      const parent = step ? links.get(step.parent)! : -1;
      links.set(step, i);
      return [
        nodeId,
        gameIndex,
        moveNumber,
        width,
        height,
        parent,
        step?.index ?? -1,
        boards[parent]?.cells === cells ? null : encodeCells(cells),
        next,
        winner,
      ];
    },
  );
  return new TextEncoder().encode(JSON.stringify([POSITION_INDEX_VERSION, rows]));
}

function encodeCells(cells: Uint8Array): string {
  if ('toBase64' in cells && typeof cells.toBase64 === 'function') return cells.toBase64();
  return btoa(Reflect.apply(String.fromCharCode, undefined, cells));
}

function decodeCells(encoded: string): Uint8Array {
  if ('fromBase64' in Uint8Array && typeof Uint8Array.fromBase64 === 'function') {
    try {
      return Uint8Array.fromBase64(encoded);
    } catch (error) {
      // Preserve atob's acceptance rules and InvalidCharacterError for malformed caches.
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  const binary = atob(encoded);
  const cells = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) cells[i] = binary.charCodeAt(i);
  return cells;
}

function valid(condition: unknown): asserts condition {
  if (!condition) throw new TypeError('Invalid position cache');
}
export function unpackIndex(bytes: Uint8Array) {
  valid(bytes instanceof Uint8Array && bytes.length <= 64 * 1024 * 1024);
  const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  valid(Array.isArray(data) && data[0] === POSITION_INDEX_VERSION && Array.isArray(data[1]));
  const rows: unknown[] = data[1];
  valid(rows.length > 0 && rows.length <= 50000);
  const boards: IndexedBoard[] = [];
  let game = -1;
  const ids = new Set<string>();
  const children = new Map<number, number>();
  for (const row of rows) {
    valid(Array.isArray(row) && row.length === 10);
    const [nodeId, gameIndex, moveNumber, width, height, parent, index, encoded, next, winner] =
      row;
    valid(typeof nodeId === 'string' && nodeId.length && !ids.has(nodeId));
    ids.add(nodeId);
    valid(
      [width, height, moveNumber, parent, index].every(Number.isSafeInteger) &&
        width >= 2 &&
        height >= 2 &&
        width <= 52 &&
        height <= 52 &&
        moveNumber >= 0,
    );
    const prior = boards[parent];
    if (parent === -1) {
      game++;
      valid(index === -1);
    } else {
      valid(
        prior &&
          prior.gameIndex === game &&
          prior.width === width &&
          prior.height === height &&
          index === (children.get(parent) ?? 0),
      );
      children.set(parent, index + 1);
    }
    valid(gameIndex === game && (winner === null || winner === 'B' || winner === 'W'));
    if (next !== null) {
      valid(typeof next === 'string' && /^[BW](?:[a-zA-Z]{2})?$/.test(next));
      if (next.length > 1) pointFromSgf(next.slice(1), width, height);
    }
    valid(encoded === null || (typeof encoded === 'string' && encoded.length <= 904));
    const cells = encoded === null ? prior?.cells : decodeCells(encoded);
    valid(cells && cells.length === Math.ceil((width * height) / 4));
    boards.push({
      nodeId,
      gameIndex,
      moveNumber,
      width,
      height,
      cells,
      step: prior ? { parent: prior.step, index } : null,
      next: next ?? undefined,
      winner: winner ?? undefined,
    });
  }
  return boards;
}
