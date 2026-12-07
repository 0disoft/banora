import type { ControllerState } from './controller.js';
import { createSgfNode, pointToSgf } from './sgf.js';
import type { SgfRecord } from './sgf.js';

/** Copy the visible position and marks without carrying its source record or history. */
export function positionRecord(state: ControllerState, comment: boolean): SgfRecord {
  const { width, height, board, toPlay, moveNumber } = state.position;
  const properties: Record<string, readonly string[]> = {
    FF: ['4'],
    GM: ['1'],
    CA: ['UTF-8'],
    SZ: [width === height ? String(width) : `${width}:${height}`],
    PL: [toPlay === 'white' ? 'W' : 'B'],
    MN: [String(moveNumber)],
  };
  for (const [color, key] of [
    ['black', 'AB'],
    ['white', 'AW'],
  ] as const) {
    const values = board.flatMap((stone, index) =>
      stone === color ? [pointToSgf({ x: index % width, y: Math.floor(index / width) })] : [],
    );
    if (values.length) properties[key] = values;
  }
  for (const key of ['TR', 'SQ', 'CR', 'MA', 'LB', 'LN', 'AR', 'BPN'])
    if (state.node.properties[key]) properties[key] = state.node.properties[key]!;
  if (comment && state.node.properties.C) properties.C = state.node.properties.C;
  return Object.freeze({ games: Object.freeze([createSgfNode('position', properties)]) });
}
