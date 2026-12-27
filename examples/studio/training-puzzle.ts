import { RecordController } from '@0disoft/banora/controller';
import { InvalidTrainingSource, verifySource } from './training-database.js';
import { createPracticePuzzle, PuzzleSession } from '@0disoft/banora/puzzle';
import type { PuzzleDefinition } from '@0disoft/banora/puzzle';
import type { Position } from '@0disoft/banora/core';
import { pointToSgf, recordNodeAt } from '@0disoft/banora/sgf';
import { canonical } from './training-store.js';
import type { TrainingItem, teachingSelection } from './training-store.js';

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
export type TeachingResult =
  | { kind: 'ready'; puzzle: LessonPuzzle }
  | { kind: 'source' | 'history' | 'changed' | 'failed' };

function convert(item: TrainingItem, model: RecordController): TeachingResult {
  const node = recordNodeAt(model.getState().record, item.locator);
  const original = node && model.inspectNode(node.id)?.position;
  if (!original) return { kind: 'source' };
  const minimal = setup(original);
  if (!minimal) return { kind: 'history' };
  const { ko, suicide, passStones } = item.rules;
  const rules = { ko, suicide, passStones };
  const wrong = item.tree.children?.some((child) => child.id === 'played');
  const played = item.played.move;
  const puzzle = createPracticePuzzle(
    { id: 'lesson', title: '', prompt: '', rules, ...minimal },
    item.approved.map((c) => c.principalVariation),
    wrong ? (played ? { x: played.x, y: played.y } : null) : undefined,
  );
  if (canonical(puzzle.tree) !== canonical(item.tree)) return { kind: 'changed' };
  // The compiled minimal tree must start from the exact original rule state.
  const state = ({ moveNumber: _move, ...rest }: Position) => canonical(rest);
  if (state(original) !== state(position(puzzle))) return { kind: 'history' };
  return {
    kind: 'ready',
    puzzle: { ...minimal, schemaVersion: 'banora.puzzle/v1', rules, tree: puzzle.tree },
  };
}

function replay(source: string, group: TrainingItem[]): TeachingResult[] {
  const model = new RecordController({ sgf: source, rules: group[0]!.rules });
  try {
    return group.map((item) => {
      try {
        return convert(item, model);
      } catch (error) {
        return {
          kind: error instanceof TypeError || error instanceof RangeError ? 'changed' : 'failed',
        };
      }
    });
  } finally {
    model.dispose();
  }
}

export function teachingPuzzle(item: TrainingItem, source: string) {
  const result = replay(source, [item])[0]!;
  return result.kind === 'ready' ? result.puzzle : undefined;
}

export async function teachingPuzzles({
  items,
  blobs,
}: Awaited<ReturnType<typeof teachingSelection>>): Promise<TeachingResult[]> {
  const results: TeachingResult[] = items.map((item) => ({ kind: item ? 'source' : 'changed' }));
  const groups = new Map<string, Map<string, number[]>>();
  items.forEach((item, index) => {
    if (!item || blobs.get(item.digest)?.size !== item.sourceBytes) return;
    const policies = groups.get(item.digest) ?? new Map<string, number[]>();
    groups.set(item.digest, policies);
    const key = canonical(item.rules);
    const group = policies.get(key) ?? [];
    group.push(index);
    policies.set(key, group);
  });
  for (const [digest, policies] of groups) {
    const blob = blobs.get(digest)!;
    let source: string;
    try {
      source = await verifySource({ digest, sourceBytes: blob.size }, blob);
    } catch (error) {
      if (!(error instanceof InvalidTrainingSource))
        for (const indices of policies.values())
          for (const index of indices) results[index] = { kind: 'failed' };
      continue;
    }
    for (const indices of policies.values()) {
      try {
        const converted = replay(
          source,
          indices.map((i) => items[i]!),
        );
        indices.forEach((index, i) => {
          results[index] = converted[i]!;
        });
      } catch {
        for (const index of indices) results[index] = { kind: 'source' };
      }
    }
  }
  return results;
}
