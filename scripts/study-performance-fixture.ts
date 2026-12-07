import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { RecordController } from '@0disoft/banora/controller';
import { AnalysisReview, ANALYSIS_REVIEW_LIMITS } from '@0disoft/banora/analysis';
import { DEFAULT_SGF_LIMITS } from '@0disoft/banora/sgf';
import {
  createStudyProject,
  serializeStudyProject,
  STUDY_PROJECT_LIMITS,
} from '@0disoft/banora/study-project';

export const studyPerformanceFixtureSha256 =
  '5dc3750680339dd250b3be1543fa3529f74760d9ee1279491c9195011a74dc9e';

export async function writeStudyPerformanceFixture(path: string): Promise<void> {
  const bytes = Buffer.byteLength;
  const size = DEFAULT_SGF_LIMITS.maxBytes;
  const commentLength = DEFAULT_SGF_LIMITS.maxValueLength;
  const reviewMoves = ANALYSIS_REVIEW_LIMITS.positions - 1;
  const longMoves = DEFAULT_SGF_LIMITS.maxNodes - reviewMoves - 2;
  const turn = (index: number) => (index % 2 ? 'W' : 'B');
  const reviewGame =
    '(;CA[UTF-8]FF[4]GM[1]GN[Review fixture]KM[6.5]RU[Japanese]SZ[19]' +
    Array.from({ length: reviewMoves }, (_, i) => `;${turn(i)}[]`).join('') +
    ')';
  const longRoot = '(;CA[UTF-8]FF[4]GM[1]GN[Maximum Study]KM[6.5]RU[Japanese]SZ[19]';
  function sgf(marker: string, quoteCount: number) {
    const comment = (length: number) => {
      const quotes = Math.min(quoteCount, length);
      quoteCount -= quotes;
      return '"'.repeat(quotes) + marker.repeat(length - quotes);
    };
    let remaining = size - bytes(reviewGame + longRoot + ')\n') - longMoves * 4;
    const moves = Array.from({ length: longMoves }, (_, i) => {
      const move = `;${turn(i)}[]`;
      if (remaining === 0) return move;
      const length = Math.min(remaining - 3, commentLength - 16);
      remaining -= length + 3;
      const note = `C[${comment(length)}]`;
      return turn(i) === 'B' ? `;B[]${note}` : `;${note}W[]`;
    }).join('');
    assert.equal(remaining, 0);
    assert.equal(quoteCount, 0);
    const result = reviewGame + longRoot + moves + ')\n';
    assert.equal(bytes(result), size);
    return result;
  }
  const settings = { profile: 'japanese-territory' as const };
  const maxVisits = 256;
  const maxPvLength = 1;
  const includeOwnership = true;
  const engine = {
    engine: 'BenchmarkFixture',
    executableSha256: 'a'.repeat(64),
    modelSha256: 'b'.repeat(64),
    configSha256: 'c'.repeat(64),
  };
  const root = {
    winProbabilityBlack: 0.5123456789012345,
    scoreLeadBlack: 0.12345678901234566,
    visits: 256,
  };
  const ownership = Array.from(
    { length: 361 },
    (_, i) => (i % 2 ? 1 : -1) * (0.1415926535897931 + i / 997),
  );
  const candidatePool = Array.from({ length: 200 }, (_, rank) => {
    const move = { x: rank % 19, y: Math.floor(rank / 19) };
    return { move, rank, principalVariation: [move], ...root };
  });
  const count = [140, 130, 120, 110].find((n) => {
    const row = {
      context: '0'.repeat(64),
      result: { root, candidates: candidatePool.slice(0, n), ownership },
    };
    return (bytes(JSON.stringify(row)) + 1) * 512 + 1024 < ANALYSIS_REVIEW_LIMITS.bytes;
  });
  assert.ok(count);
  const candidates = candidatePool.slice(0, count);
  const reviewBoard = new RecordController({ sgf: reviewGame });
  const review = new AnalysisReview(reviewBoard, settings, {
    maxVisits,
    maxPvLength,
    includeOwnership,
  });
  await review.run(
    {
      id: 'benchmark-fixture',
      analyze: async (request) => ({
        requestId: request.id,
        contextKey: request.context.key,
        root,
        candidates,
        ownership,
      }),
    },
    engine,
  );
  assert.equal(review.rows.length, 512);
  assert.ok(review.rows.every((row) => row.status === 'ready'));
  const archive = await review.save();
  reviewBoard.dispose();

  const positions = Array.from({ length: 32 }, (_, i) => ({
    target: { gameIndex: 1, path: Array(3109 + i + (i === 31 ? 16 : 0)).fill(0) },
    caption: `Study diagram ${i + 1}`,
  }));
  assert.equal(
    positions.reduce((sum, { target }) => sum + target.path.length, 0),
    100000,
  );
  const puzzles = Array.from({ length: 8 }, (_, i) => {
    const definition = {
      schemaVersion: 'banora.puzzle/v1',
      id: `lesson-${i + 1}`,
      title: `Lesson ${i + 1}`,
      prompt: 'Find the authored corner move.',
      sgf: '(;CA[UTF-8]FF[4]GM[1]SZ[19]C[first];B[]C[second])\n',
      tree: {
        id: 'root',
        children: [
          {
            id: 'correct',
            move: { x: i, y: 0 },
            result: 'correct',
            feedback: 'Correct corner approach.',
          },
          {
            id: 'wrong',
            move: { x: i, y: 18 },
            result: 'incorrect',
            feedback: 'Review the other side.',
          },
        ],
      },
    };
    const target = STUDY_PROJECT_LIMITS.puzzleBytes / 8;
    const delta = target - bytes(JSON.stringify(definition));
    const first = commentLength - 16;
    definition.sgf = definition.sgf
      .replace('first', 'n'.repeat(first))
      .replace('second', 'm'.repeat(delta - first + 11));
    const result = JSON.stringify(definition);
    assert.equal(bytes(result), target);
    return result;
  });
  const project = {
    schemaVersion: 'banora.study-project/v1',
    title: 'Maximum study',
    checkpoint: {
      schemaVersion: 'banora.checkpoint/v1',
      sgf: sgf('s', 0),
      baselineSgf: sgf('b', 0),
      selection: positions[0]!.target,
      rules: { suicide: 'forbid', ko: 'simple', passStones: false },
    },
    positions,
    puzzles,
    review: { settings, archive },
  };
  const budget = STUDY_PROJECT_LIMITS.bytes - bytes(JSON.stringify(project));
  assert.ok(budget > 0);
  project.checkpoint.sgf = sgf('s', Math.floor(budget / 2));
  project.checkpoint.baselineSgf = sgf('b', Math.ceil(budget / 2));
  const checkpointBoard = new RecordController();
  assert.ok(checkpointBoard.loadCheckpoint(project.checkpoint).ok);
  const checked = await createStudyProject(checkpointBoard, project);
  checkpointBoard.dispose();
  const projectText = serializeStudyProject(checked);
  assert.equal(bytes(projectText), STUDY_PROJECT_LIMITS.bytes);
  assert.ok(
    checked.checkpoint.sgf === project.checkpoint.sgf,
    'Current SGF changed during canonicalization',
  );
  assert.ok(
    checked.checkpoint.baselineSgf === project.checkpoint.baselineSgf,
    'Baseline SGF changed during canonicalization',
  );
  assert.equal(
    createHash('sha256').update(projectText).digest('hex'),
    studyPerformanceFixtureSha256,
  );
  await writeFile(path, projectText);
}
