import { settingsSnapshot } from './analysis-provider.js';
import { ANALYSIS_REVIEW_LIMITS, validateAnalysisReviewArchive } from './analysis-review.js';
import type { AnalysisSettings } from './analysis-types.js';
import type { RecordCheckpoint } from './checkpoint.js';
import { prepareRecordCheckpoint, snapshotRecordCheckpoint } from './checkpoint-validation.js';
import type { RecordCheckpointResult } from './checkpoint-validation.js';
import { RecordController } from './controller.js';
import { controllerImports } from './record-import.js';
import { RecordPositionCache } from './record-position-cache.js';
import { createDiagramBook, DIAGRAM_BOOK_LIMITS } from './diagram-book.js';
import type { DiagramBook, DiagramBookPosition } from './diagram-book.js';
import { compilePuzzle } from './puzzle-authoring.js';
import type { CompiledPuzzle } from './puzzle-authoring.js';
import type { PuzzleDefinition, PuzzleNode } from './puzzle-types.js';
import { captureRecordSelection } from './record-selection.js';
import { RULE_PROFILES } from './rules.js';
import type { RecordLocator, SgfLimits } from './sgf.js';

const schemaVersion = 'banora.study-project/v1';
const encoder = new TextEncoder();

export const STUDY_PROJECT_LIMITS = Object.freeze({
  bytes: 32 * 1024 * 1024,
  positions: DIAGRAM_BOOK_LIMITS.positions,
  puzzles: DIAGRAM_BOOK_LIMITS.puzzles,
  puzzleBytes: DIAGRAM_BOOK_LIMITS.puzzleBytes,
  title: 100,
  caption: 120,
});

export interface StudyProjectPosition {
  readonly target: RecordLocator;
  readonly caption?: string;
}

export interface StudyProjectOptions {
  readonly title: string;
  readonly positions?: readonly StudyProjectPosition[];
  /** Authored puzzle v1 JSON files, in presentation order. */
  readonly puzzles?: readonly string[];
  /** Keep the settings used to fingerprint the original review. */
  readonly review?: { readonly settings: AnalysisSettings; readonly archive: string };
}

export interface StudyProject extends StudyProjectOptions {
  readonly schemaVersion: typeof schemaVersion;
  readonly checkpoint: RecordCheckpoint;
  readonly positions: readonly StudyProjectPosition[];
  readonly puzzles: readonly string[];
}

export interface StudyMaterials {
  readonly schemaVersion: 'banora.study-materials/v1';
  readonly title: string;
  readonly book: DiagramBook | null;
  readonly embed: {
    readonly schemaVersion: 'banora.study-embed/v1';
    readonly viewer: {
      readonly sgf: string;
      readonly rules: RecordCheckpoint['rules'];
      readonly selection: RecordLocator;
      readonly editable: false;
    };
    readonly positions: readonly StudyProjectPosition[];
    readonly puzzles: readonly { readonly name: string; readonly definition: PuzzleDefinition }[];
  };
}

function fields(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => keys.includes(key))
  );
}

function bounded(text: unknown, bytes: number): asserts text is string {
  if (typeof text !== 'string' || text.length > bytes || encoder.encode(text).length > bytes)
    throw new RangeError('Study project text exceeds its size limit');
}

function validSettings(value: unknown): value is AnalysisSettings {
  if (!fields(value, ['profile', 'scoring', 'komi', 'handicap'])) return false;
  if (value.komi !== undefined && !Number.isFinite(value.komi)) return false;
  if (value.handicap !== undefined && !Number.isSafeInteger(value.handicap)) return false;
  if (value.profile !== undefined)
    return (
      value.scoring === undefined &&
      typeof value.profile === 'string' &&
      Object.hasOwn(RULE_PROFILES, value.profile)
    );
  const policy = value.scoring;
  return (
    fields(policy, ['method', 'seki', 'handicapCompensation', 'whiteLastPass']) &&
    (policy.method === 'territory' || policy.method === 'area') &&
    (policy.seki === 'exclude' || policy.seki === 'include') &&
    (policy.handicapCompensation === 'none' || policy.handicapCompensation === 'white-minus-one') &&
    typeof policy.whiteLastPass === 'boolean'
  );
}

/** Serialize a study project without changing the board or acknowledging an SGF export. */
export function serializeStudyProject(project: StudyProject): string {
  const text = JSON.stringify(project);
  bounded(text, STUDY_PROJECT_LIMITS.bytes);
  return text;
}

/** Snapshot the board and validate all attachments before returning a portable project. */
export async function createStudyProject(
  controller: RecordController,
  options: StudyProjectOptions,
): Promise<StudyProject> {
  return openStudyProject(projectText(controller, options));
}

function projectText(controller: RecordController, options: StudyProjectOptions): string {
  return serializeStudyProject({
    ...options,
    schemaVersion,
    checkpoint: controller.createCheckpoint(),
    positions: options.positions ?? [],
    puzzles: options.puzzles ?? [],
  });
}

/** Preserve the puzzle's playable fields without serializing arbitrary data ignored by v1. */
function embedPuzzle(definition: PuzzleDefinition, compiled: CompiledPuzzle): PuzzleDefinition {
  const { id, title, prompt, root, nodes, player } = compiled;
  function node(key: string): PuzzleNode {
    const entry = nodes.get(key)!;
    return {
      id: key,
      ...(key !== root && { move: entry.move }),
      ...(entry.result && { result: entry.result }),
      ...(entry.feedback && { feedback: entry.feedback }),
      ...(entry.hints.length && { hints: entry.hints }),
      ...(entry.children.length && { children: entry.children.map(node) }),
      ...(entry.response && { response: entry.response }),
    };
  }
  return {
    schemaVersion: 'banora.puzzle/v1',
    id,
    title,
    prompt,
    sgf: definition.sgf,
    player,
    ...(definition.initial && {
      initial: { gameIndex: definition.initial.gameIndex, path: definition.initial.path },
    }),
    ...(definition.rules && { rules: definition.rules }),
    tree: node(root),
  };
}

function parseProject(text: string, verifiedBytes?: number): unknown {
  if (verifiedBytes === undefined) bounded(text, STUDY_PROJECT_LIMITS.bytes);
  else if (verifiedBytes > STUDY_PROJECT_LIMITS.bytes)
    throw new RangeError('Study data exceeds its size limit');
  return JSON.parse(text.replace(/^\uFEFF/, ''));
}

/** Validate a saved project independently of the caller's active board. */
export async function openStudyProject(
  text: string,
  options: {
    /** May start separate checkpoint preparation. Wait for both results before adoption. */
    onCheckpoint?: (checkpoint: RecordCheckpoint) => void;
  } = {},
): Promise<StudyProject> {
  return withProject(parseProject(text), (project) => project, {
    onCheckpoint: options.onCheckpoint,
  });
}

type ParsedCheckpoint = Extract<RecordCheckpointResult, { ok: true }>;

/** Compile a bounded source once for downstream package-owned publishing code. */
export function withStudySource<T>(
  text: string,
  read: (
    project: StudyProject,
    controller: RecordController,
    puzzles: StudyMaterials['embed']['puzzles'],
    nodeIds: readonly string[],
  ) => T,
  onPuzzle?: (puzzle: CompiledPuzzle) => void,
  { bytes, verifiedReview = false }: { bytes?: number; verifiedReview?: boolean } = {},
): Promise<T> {
  return withProject(
    parseProject(text, bytes),
    (project, controller, puzzles, { nodeIds }) => read(project, controller, puzzles, nodeIds),
    { onPuzzle, verifiedReview },
  );
}

async function withProject<T>(
  data: unknown,
  read: (
    project: StudyProject,
    controller: RecordController,
    puzzles: StudyMaterials['embed']['puzzles'],
    prepared: {
      parsed: ParsedCheckpoint;
      replay: RecordPositionCache;
      nodeIds: readonly string[];
      reviewVerified: boolean;
    },
  ) => T,
  {
    onCheckpoint,
    limits,
    onPrepared,
    onPuzzle,
    allowUnverifiedReview = false,
    verifiedReview = false,
  }: {
    onCheckpoint?: (checkpoint: RecordCheckpoint) => void;
    limits?: Partial<SgfLimits>;
    onPrepared?: (checkpoint: ParsedCheckpoint, dirty: boolean) => void;
    onPuzzle?: (puzzle: CompiledPuzzle) => void;
    allowUnverifiedReview?: boolean;
    verifiedReview?: boolean;
  } = {},
): Promise<T> {
  if (
    !fields(data, ['schemaVersion', 'title', 'checkpoint', 'positions', 'puzzles', 'review']) ||
    data.schemaVersion !== schemaVersion ||
    typeof data.title !== 'string' ||
    !data.title.trim() ||
    data.title.length > STUDY_PROJECT_LIMITS.title ||
    !Array.isArray(data.positions) ||
    data.positions.length > STUDY_PROJECT_LIMITS.positions ||
    !Array.isArray(data.puzzles) ||
    data.puzzles.length > STUDY_PROJECT_LIMITS.puzzles
  )
    throw new TypeError('Unsupported or malformed study project');

  const targets: RecordLocator[] = [];
  const captions: (string | undefined)[] = [];
  for (const position of data.positions) {
    if (
      !fields(position, ['target', 'caption']) ||
      !fields(position.target, ['gameIndex', 'path']) ||
      !Number.isSafeInteger(position.target.gameIndex) ||
      !Array.isArray(position.target.path) ||
      (position.caption !== undefined &&
        (typeof position.caption !== 'string' ||
          position.caption.length > STUDY_PROJECT_LIMITS.caption))
    )
      throw new TypeError('Invalid study position');
    targets.push(position.target as unknown as RecordLocator);
    captions.push(position.caption);
  }
  if (onCheckpoint) {
    const checkpoint = snapshotRecordCheckpoint(data.checkpoint);
    if (!checkpoint) throw new TypeError('Invalid study project checkpoint');
    onCheckpoint(checkpoint);
  }
  const attachments: string[] = [];
  const puzzles: StudyMaterials['embed']['puzzles'][number][] = [];
  const ids = new Set<string>();
  let puzzleBytes = 0;
  for (const attachment of data.puzzles) {
    bounded(attachment, STUDY_PROJECT_LIMITS.puzzleBytes);
    puzzleBytes += encoder.encode(attachment).length;
    if (puzzleBytes > STUDY_PROJECT_LIMITS.puzzleBytes)
      throw new RangeError('Study puzzle attachments exceed 1 MiB');
    const definition: PuzzleDefinition = JSON.parse(attachment.replace(/^\uFEFF/, ''));
    const compiled = compilePuzzle(definition);
    onPuzzle?.(compiled);
    const { id } = compiled;
    if (ids.has(id.toLowerCase())) throw new RangeError('Duplicate study puzzle ID');
    ids.add(id.toLowerCase());
    attachments.push(attachment);
    puzzles.push({ name: `${id}.puzzle.json`, definition: embedPuzzle(definition, compiled) });
  }

  const controller = new RecordController({ limits });
  try {
    const replay = new RecordPositionCache();
    const parsed = prepareRecordCheckpoint(data.checkpoint, limits, replay);
    if (!parsed.ok) throw new TypeError('Invalid study project checkpoint');
    const prepared = controllerImports.get(controller)!.checkpointIssuer()(parsed, replay);
    if (!prepared.ok || !controller.applyCheckpoint(prepared.preview).ok)
      throw new TypeError('Invalid study project checkpoint');
    onPrepared?.(parsed, controller.getState().dirty);
    const references = targets.length ? captureRecordSelection(controller, targets).positions : [];
    const positions = references.map(({ locator }, index) => {
      const caption = captions[index];
      return Object.freeze({ target: locator, ...(caption === undefined ? {} : { caption }) });
    });
    let review: StudyProject['review'];
    let reviewVerified = false;
    if (data.review !== undefined) {
      if (
        !fields(data.review, ['settings', 'archive']) ||
        !validSettings(data.review.settings) ||
        typeof data.review.archive !== 'string'
      )
        throw new TypeError('Invalid study review attachment');
      const { archive } = data.review;
      const settings = settingsSnapshot(data.review.settings);
      try {
        if (!verifiedReview) await validateAnalysisReviewArchive(controller, settings, archive);
        reviewVerified = true;
      } catch (error) {
        if (!allowUnverifiedReview) throw error;
        bounded(archive, ANALYSIS_REVIEW_LIMITS.bytes);
      }
      review = Object.freeze({ settings, archive });
    }
    const project: StudyProject = Object.freeze({
      schemaVersion,
      title: data.title,
      checkpoint: parsed.value,
      positions: Object.freeze(positions),
      puzzles: Object.freeze(attachments),
      ...(review && { review }),
    });
    return read(project, controller, puzzles, {
      parsed,
      replay,
      nodeIds: references.map(({ nodeId }) => nodeId),
      reviewVerified,
    });
  } finally {
    controller.dispose();
  }
}

/** The browser worker and the headless fallback both use the validated record for the preview. */
export function readStudyImport(
  input: ArrayBuffer | StudyProject,
  limits: Partial<SgfLimits>,
  options: {
    allowUnverifiedReview?: boolean;
    onPrepared?: (checkpoint: ParsedCheckpoint, dirty: boolean) => void;
  } = {},
) {
  if (input instanceof ArrayBuffer && input.byteLength > STUDY_PROJECT_LIMITS.bytes)
    throw new RangeError('Study project too large');
  const data =
    input instanceof ArrayBuffer
      ? JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(input))
      : input;
  return withProject(
    data,
    (project, controller, puzzles, { parsed, replay, nodeIds, reviewVerified }) => {
      const selected = controller.getState().position;
      replay.remember(parsed.node.id, parsed.value.selection.path.length + 1, selected);
      const savedReplay = replay.copy();
      return {
        study: {
          project,
          puzzleIds: puzzles.map(({ definition }) => definition.id),
          positionMoves: nodeIds.map((id) => controller.inspectNode(id)!.position.moveNumber),
          reviewVerified,
        },
        parsed,
        replay: savedReplay,
        dirty: controller.getState().dirty,
      };
    },
    { limits, ...options },
  );
}

/** Shared Studio and CLI exporter for printable SVGs and existing read-only widgets. */
export function exportStudyProject(text: string): Promise<StudyMaterials>;
export function exportStudyProject(
  controller: RecordController,
  options: StudyProjectOptions,
): Promise<StudyMaterials>;
export async function exportStudyProject(
  source: string | RecordController,
  options?: StudyProjectOptions,
): Promise<StudyMaterials> {
  const text = typeof source === 'string' ? source : projectText(source, options!);
  return withProject(parseProject(text), buildStudyMaterials);
}

/** Publish from an SDK-created controller checkpoint. The saved baseline is only used for project sizing. */
export async function exportStudySnapshot(snapshot: StudyProject): Promise<StudyMaterials> {
  serializeStudyProject(snapshot);
  const checkpoint = snapshotRecordCheckpoint(snapshot.checkpoint);
  if (!checkpoint) throw new TypeError('Invalid study project checkpoint');
  // Publishing uses the current record. The controller already validated its saved baseline.
  return withProject(
    { ...snapshot, checkpoint: { ...checkpoint, baselineSgf: checkpoint.sgf } },
    buildStudyMaterials,
  );
}

function buildStudyMaterials(
  project: StudyProject,
  controller: RecordController,
  puzzles: StudyMaterials['embed']['puzzles'],
): StudyMaterials {
  if (!project.positions.length && !puzzles.length)
    throw new RangeError('Add at least one study position or puzzle before publishing');
  const positions: readonly DiagramBookPosition[] = project.positions;
  const book = positions.length
    ? createDiagramBook(controller, { title: project.title, positions, puzzles: project.puzzles })
    : null;
  const { sgf, selection, rules } = project.checkpoint;
  return {
    schemaVersion: 'banora.study-materials/v1',
    title: project.title,
    book,
    embed: {
      schemaVersion: 'banora.study-embed/v1',
      viewer: { sgf, selection, rules, editable: false },
      positions: project.positions,
      puzzles,
    },
  };
}
