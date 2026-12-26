import { createBoardSnapshot } from './board-state.js';
import type { ControllerState } from './controller.js';
import { isSgfPass, pointFromSgf } from './sgf.js';

export function recordLastMove(state: ControllerState) {
  const position = state.position,
    move = state.node.properties.B?.[0] ?? state.node.properties.W?.[0];
  return move !== undefined && !isSgfPass(move, position.width, position.height)
    ? pointFromSgf(move, position.width, position.height)
    : null;
}

export function recordSnapshot(state: ControllerState, key: string) {
  const { position } = state;
  return createBoardSnapshot({
    key,
    width: position.width,
    height: position.height,
    stones: position.board,
    toPlay: position.toPlay,
    captures: position.captures,
    moveNumber: position.moveNumber,
    lastMove: recordLastMove(state),
    markers: state.markers,
    connections: state.connections,
    strokes: state.strokes,
  });
}
