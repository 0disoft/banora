import { expect, test } from 'bun:test';
import { AnalysisReview } from '../src/analysis.js';
import { RecordController } from '../src/controller.js';
import { PuzzleSession } from '../src/puzzle.js';
import { recordNodeAt } from '../src/sgf.js';
import { prepareStudyProjectAsync } from '../src/study-open.js';
import {
  createStudyProject,
  exportStudyProject,
  exportStudySnapshot,
  openStudyProject,
  serializeStudyProject,
  STUDY_PROJECT_LIMITS,
} from '../src/study-project.js';

const sgf = '(;SZ[9]GN[Source]KM[6.5]XX[keep];B[aa](;W[bb])(;W[cc]))';
const engine = {
  engine: 'KataGo',
  executableSha256: 'a'.repeat(64),
  modelSha256: 'b'.repeat(64),
  configSha256: 'c'.repeat(64),
};
const settings = { profile: 'japanese-territory' } as const;

test('study preparation issues an owned preview and preserves caller input', async () => {
  const origin = new RecordController({ sgf });
  const target = { gameIndex: 0, path: [0, 1] };
  const project = await createStudyProject(origin, {
    title: 'Review draft',
    positions: [{ target }],
  });
  const text = serializeStudyProject(project);
  const destination = new RecordController();
  const abandoned = await prepareStudyProjectAsync(destination, structuredClone(project));
  expect(origin.applyCheckpoint(abandoned.preview).ok).toBe(false);
  expect(destination.loadCheckpoint(project.checkpoint).ok).toBe(true);
  expect(destination.applyCheckpoint(abandoned.preview).ok).toBe(false);
  const input = new Uint8Array(new TextEncoder().encode(text)).buffer;
  const ready = await prepareStudyProjectAsync(destination, input);
  expect(ready.positionMoves).toEqual([2]);
  expect(input.byteLength).toBe(Buffer.byteLength(text));
  expect(destination.applyCheckpoint(ready.preview).ok).toBe(true);
  expect(destination.createCheckpoint()).toEqual(project.checkpoint);
  await expect(
    prepareStudyProjectAsync(destination, input, { signal: AbortSignal.abort() }),
  ).rejects.toMatchObject({ name: 'AbortError' });
  origin.dispose();
  destination.dispose();
});

const puzzle = (id: string) =>
  JSON.stringify({
    schemaVersion: 'banora.puzzle/v1',
    id,
    title: 'Find the move',
    prompt: 'Black to play',
    sgf: '(;SZ[9])',
    tree: {
      id: 'root',
      children: [
        { id: 'correct', move: { x: 0, y: 0 }, result: 'correct', feedback: 'Corner' },
        { id: 'incorrect', move: { x: 8, y: 8 }, result: 'incorrect', feedback: 'Other corner' },
      ],
    },
  }) + '\n';

test('a study reopens the dirty checkpoint, variation, review and authored puzzle order', async () => {
  const source = new RecordController({ sgf });
  const clone = new RecordController();
  try {
    const target = { gameIndex: 0, path: [0, 1] };
    const root = { gameIndex: 0, path: [] };
    source.goTo(recordNodeAt(source.getState().record, target)!.id);
    const review = new AnalysisReview(source, settings);
    await review.run(
      {
        id: 'engine-fixture',
        async analyze(request) {
          return {
            requestId: request.id,
            contextKey: request.context.key,
            root: { winProbabilityBlack: 0.4, scoreLeadBlack: 1, visits: 10 },
            candidates: [],
          };
        },
      },
      engine,
    );
    const archive = await review.save();
    source.setComment('Unexported annotation');
    const before = source.createCheckpoint();
    const project = await createStudyProject(source, {
      title: 'Class notes',
      positions: [{ target, caption: 'Compare <this>' }, { target: root }],
      puzzles: [puzzle('second'), puzzle('first')],
      review: { settings, archive },
    });
    const text = serializeStudyProject(project);
    const reopened = await openStudyProject('\uFEFF' + text);
    expect(reopened).toEqual(project);
    const stale = {
      ...reopened,
      checkpoint: {
        ...reopened.checkpoint,
        sgf: reopened.checkpoint.sgf.replace('KM[6.5]', 'KM[7.5]'),
      },
    };
    const recovery = await prepareStudyProjectAsync(clone, stale, { allowUnverifiedReview: true });
    expect(recovery.reviewVerified).toBe(false);
    expect(recovery.project.review?.archive).toBe(archive);
    expect(recovery.preview.checkpoint.sgf).toContain('KM[7.5]');
    await expect(openStudyProject(JSON.stringify(stale))).rejects.toThrow('does not match');
    expect(Object.isFrozen(reopened.checkpoint.selection.path)).toBe(true);
    expect(clone.loadCheckpoint(reopened.checkpoint).ok).toBe(true);
    expect(clone.getState().dirty).toBe(true);
    expect(clone.getState().node.properties.C).toEqual(['Unexported annotation']);
    const archiveAgain = await AnalysisReview.open(
      clone,
      reopened.review!.settings,
      reopened.review!.archive,
    );
    expect(archiveAgain.branch).toEqual(target);
    expect(archiveAgain.engine).toEqual(engine);
    expect(archiveAgain.rows[2]?.result?.root.scoreLeadBlack).toBe(1);
    const material = await exportStudyProject(text);
    const liveSettings = { ...settings };
    expect(
      await exportStudySnapshot({ ...project, review: { settings: liveSettings, archive } }),
    ).toEqual(material);
    expect(Object.isFrozen(liveSettings)).toBe(false);
    await expect(
      exportStudySnapshot({
        ...project,
        checkpoint: {
          ...project.checkpoint,
          sgf: project.checkpoint.sgf.replace('KM[6.5]', 'KM[7.5]'),
        },
      }),
    ).rejects.toThrow('does not match');
    expect(material).toEqual(await exportStudyProject(serializeStudyProject(reopened)));
    expect(material.book?.manifest.pages[0]?.positions.map(({ target }) => target.path)).toEqual([
      [0, 1],
      [],
    ]);
    expect(material.book?.pages[0]?.text).toContain('Compare &lt;this&gt;');
    expect(material.book?.puzzles.map(({ text }) => text)).toEqual([...project.puzzles]);
    expect(material.embed.viewer).toEqual({
      sgf: before.sgf,
      selection: target,
      rules: before.rules,
      editable: false,
    });
    const [first] = material.embed.puzzles;
    expect(first?.name).toBe('second.puzzle.json');
    expect(new PuzzleSession(first!.definition).play({ x: 8, y: 8 }).ok).toBe(true);
    expect(material.embed.puzzles.map(({ definition }) => definition.id)).toEqual([
      'second',
      'first',
    ]);
    expect(source.createCheckpoint()).toEqual(before);
    expect(source.undo().ok).toBe(true);
    expect(source.getState().dirty).toBe(false);
  } finally {
    clone.dispose();
    source.dispose();
  }
});

test('invalid versions, references and attachments fail without touching the source', async () => {
  const source = new RecordController({ sgf });
  try {
    const project = await createStudyProject(source, { title: 'New study' });
    const target = { gameIndex: 0, path: [] };
    for (const invalid of [
      { ...project, schemaVersion: 'banora.study-project/v2' },
      { ...project, checkpoint: { ...project.checkpoint, schemaVersion: 'future' } },
      { ...project, positions: [{ target: { gameIndex: 0, path: [3] } }] },
      { ...project, positions: [{ target }, { target }] },
      { ...project, puzzles: [puzzle('Class'), puzzle('class')] },
      { ...project, puzzles: [puzzle('next'), '{"schemaVersion":"banora.puzzle/v2"}'] },
      {
        ...project,
        review: { settings, archive: '{"schemaVersion":"banora.analysis-review/v2"}' },
      },
    ]) {
      await expect(openStudyProject(JSON.stringify(invalid))).rejects.toThrow();
    }
    let announced = false;
    await expect(
      openStudyProject(
        JSON.stringify({ ...project, positions: [{ target: { gameIndex: 0, path: [3] } }] }),
        {
          onCheckpoint(checkpoint) {
            announced = true;
            expect(checkpoint).toEqual(project.checkpoint);
            expect(Object.isFrozen(checkpoint.selection.path)).toBe(true);
          },
        },
      ),
    ).rejects.toThrow('must exist');
    expect(announced).toBe(true);
    await expect(openStudyProject(' '.repeat(STUDY_PROJECT_LIMITS.bytes + 1))).rejects.toThrow(
      'size limit',
    );
    await expect(exportStudyProject(serializeStudyProject(project))).rejects.toThrow(
      'at least one',
    );
    expect(source.createCheckpoint()).toEqual(project.checkpoint);
  } finally {
    source.dispose();
  }
});

test('a puzzle-only study publishes playable embed data without diagram pages', async () => {
  const source = new RecordController();
  try {
    const original = puzzle('play').trim();
    const attachment =
      original.slice(0, -1) + ',"extra":' + '['.repeat(10_000) + '0' + ']'.repeat(10_000) + '}';
    const draft = await createStudyProject(source, {
      title: 'Puzzle handout',
      puzzles: [attachment],
    });
    const { book, embed } = await exportStudyProject(serializeStudyProject(draft));
    expect(book).toBeNull();
    expect(draft.puzzles[0]).toBe(attachment);
    expect(JSON.stringify(embed)).not.toContain('"extra"');
    const puzzleSession = new PuzzleSession(embed.puzzles[0]!.definition);
    puzzleSession.play({ x: 0, y: 0 });
    expect(puzzleSession.getState().status).toBe('correct');
  } finally {
    source.dispose();
  }
});
