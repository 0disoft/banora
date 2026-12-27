import { createPracticePuzzle, PuzzleSession } from '@0disoft/banora/puzzle';
import type { PuzzleDefinition } from '@0disoft/banora/puzzle';
import type { Position } from '@0disoft/banora/core';
import { pointToSgf } from '@0disoft/banora/sgf';
import { canonical } from './training-store.js';
import type { TrainingItem } from './training-store.js';

function position(definition: PuzzleDefinition) {
  const session = new PuzzleSession(definition);
  try {
    return session.getState().position;
  } finally {
    session.dispose();
  }
}

function setup(pos: Position) {
  const { width, height, board, previousBoard, consecutivePasses } = pos;
  const stones = previousBoard ?? board;
  const point = (i: number) => pointToSgf({ x: i % width, y: Math.floor(i / width) });
  const groups = { black: '', white: '' };
  stones.forEach((color, index) => {
    if (color) groups[color] += '[' + point(index) + ']';
  });
  const size = width === height ? String(width) : width + ':' + height;
  let player = pos.toPlay === 'black' ? 'B' : 'W';
  const moves: string[] = [];
  if (previousBoard) {
    const last = board.findIndex((color, index) => color && color !== previousBoard[index]);
    if (last < 0) return;
    player = player === 'B' ? 'W' : 'B';
    moves.push(';' + player + '[' + point(last) + ']');
  } else {
    for (let i = 0; i < consecutivePasses; i++) {
      player = player === 'B' ? 'W' : 'B';
      moves.push(';' + player + '[]');
    }
    moves.reverse();
  }
  const sgf =
    '(;SZ[' +
    size +
    ']PL[' +
    player +
    ']' +
    (groups.black ? 'AB' + groups.black : '') +
    (groups.white ? 'AW' + groups.white : '') +
    moves.join('') +
    ')';
  return { sgf, initial: { gameIndex: 0, path: moves.map(() => 0) } };
}

export type LessonPuzzle = Omit<PuzzleDefinition, 'id' | 'title' | 'prompt'>;
export function teachingPuzzle(item: TrainingItem, source: string): LessonPuzzle | undefined {
  const { ko, suicide, passStones } = item.rules;
  const rules = { ko, suicide, passStones };
  const identity = { id: 'lesson', title: '', prompt: '', rules };
  const original = position({
    ...identity,
    sgf: source,
    initial: item.locator,
    tree: item.tree,
    schemaVersion: 'banora.puzzle/v1',
  });
  const minimal = setup(original);
  if (!minimal) return;
  const wrong = item.tree.children?.some((child) => child.id === 'played');
  const puzzle = createPracticePuzzle(
    { ...identity, ...minimal },
    item.approved.map((c) => c.principalVariation),
    wrong ? item.played.move : undefined,
  );
  // Both trees were compiled from legal moves. Matching all starting rule
  // state and every scripted branch preserves replies and unlisted outcomes.
  const next = position(puzzle);
  const state = ({ moveNumber: _move, ...rest }: Position) => canonical(rest);
  if (state(original) !== state(next) || canonical(puzzle.tree) !== canonical(item.tree)) return;
  return { ...minimal, schemaVersion: 'banora.puzzle/v1', rules, tree: puzzle.tree };
}
