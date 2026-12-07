import type { Position, RulePolicy } from './core.js';
import type { RecordPositionCache } from './record-position-cache.js';
import { DEFAULT_SGF_LIMITS, parseSgf, recordNodeAt } from './sgf.js';
import type { RecordLocator, SgfDiagnostic, SgfLimits, SgfNode, SgfRecord } from './sgf.js';
import { initialRecordPosition, applyRecordNode } from './record-runtime.js';
import { freezeSchema, matches } from './json-schema.js';

export interface RecordCheckpoint {
  readonly schemaVersion: 'banora.checkpoint/v1';
  readonly sgf: string;
  readonly baselineSgf: string;
  readonly selection: RecordLocator;
  readonly rules: RulePolicy;
}

/** Discovery only; SGF semantics and selected-path replay are also validated. */
export const CHECKPOINT_SCHEMA = freezeSchema({
  type: 'object',
  additionalProperties: false,
  required: ['schemaVersion', 'sgf', 'baselineSgf', 'selection', 'rules'],
  properties: {
    schemaVersion: { const: 'banora.checkpoint/v1' },
    sgf: { type: 'string', maxLength: DEFAULT_SGF_LIMITS.maxBytes },
    baselineSgf: { type: 'string', maxLength: DEFAULT_SGF_LIMITS.maxBytes },
    selection: {
      type: 'object',
      additionalProperties: false,
      required: ['gameIndex', 'path'],
      properties: {
        gameIndex: { type: 'integer', minimum: 0, maximum: DEFAULT_SGF_LIMITS.maxNodes - 1 },
        path: {
          type: 'array',
          maxItems: DEFAULT_SGF_LIMITS.maxNodes - 1,
          items: { type: 'integer', minimum: 0, maximum: DEFAULT_SGF_LIMITS.maxNodes - 1 },
        },
      },
    },
    rules: {
      type: 'object',
      additionalProperties: false,
      required: ['suicide', 'ko', 'passStones'],
      properties: {
        suicide: { enum: ['forbid', 'allow'] },
        ko: { enum: ['simple', 'none', 'positional-superko', 'situational-superko'] },
        passStones: { type: 'boolean' },
      },
    },
  },
} as const);

export type RecordCheckpointResult =
  | {
      readonly ok: true;
      readonly value: RecordCheckpoint;
      readonly record: SgfRecord;
      readonly baseline: SgfRecord;
      readonly node: SgfNode;
    }
  | { readonly ok: false; readonly diagnostics: readonly SgfDiagnostic[] };

function parseCheckpointSgf(text: string, limits: Partial<SgfLimits>) {
  const strict = parseSgf(text, limits);
  const maxValueLength = limits.maxValueLength ?? DEFAULT_SGF_LIMITS.maxValueLength;
  if (strict.ok || maxValueLength >= 'UTF-8'.length) return strict;

  // Checkpoints are already Unicode text. Their serializer adds this exact root
  // header even when it exceeds the controller's authored value limit.
  const canonical = parseSgf(text, { ...limits, maxValueLength: 'UTF-8'.length });
  if (!canonical.ok) return strict;
  const roots = new Set(canonical.record.games);
  const pending = [...roots];
  while (pending.length) {
    const node = pending.pop()!;
    for (const [key, values] of Object.entries(node.rawProperties)) {
      if (key === 'CA' && roots.has(node) && values[0] === 'UTF-8') continue;
      if (values.some((value) => value.length > maxValueLength)) return strict;
    }
    for (const child of node.children) pending.push(child);
  }
  return canonical;
}

export function* replayCheckpointSelection(
  record: SgfRecord,
  { selection, rules }: RecordCheckpoint,
): Generator<{ readonly node: SgfNode; readonly depth: number; readonly position: Position }> {
  let node = record.games[selection.gameIndex]!;
  let position = applyRecordNode(initialRecordPosition(node, rules), node);
  yield { node, depth: 1, position };
  for (const [offset, index] of selection.path.entries()) {
    node = node.children[index]!;
    position = applyRecordNode(position, node);
    yield { node, depth: offset + 2, position };
  }
}

/** Copy the portable fields before an asynchronous consumer observes them. */
export function snapshotRecordCheckpoint(input: unknown): RecordCheckpoint | null {
  if (!matches(input, CHECKPOINT_SCHEMA)) return null;
  const data = input as RecordCheckpoint;
  return Object.freeze({
    schemaVersion: 'banora.checkpoint/v1',
    sgf: data.sgf,
    baselineSgf: data.baselineSgf,
    selection: Object.freeze({
      gameIndex: data.selection.gameIndex,
      path: Object.freeze([...data.selection.path]),
    }),
    rules: Object.freeze({ ...data.rules }),
  });
}

/** Internal validation plus a bounded replay window, adopted only after approval. */
export function prepareRecordCheckpoint(
  input: unknown,
  limits: Partial<SgfLimits> = {},
  positions?: RecordPositionCache,
): RecordCheckpointResult {
  const fail = (message: string): Extract<RecordCheckpointResult, { ok: false }> => ({
    ok: false,
    diagnostics: [{ code: 'property', message }],
  });
  const data = snapshotRecordCheckpoint(input);
  if (!data) return fail('Unsupported or malformed record checkpoint.');
  const record = parseCheckpointSgf(data.sgf, limits);
  if (!record.ok) return record;
  const baseline =
    data.baselineSgf === data.sgf ? record : parseCheckpointSgf(data.baselineSgf, limits);
  if (!baseline.ok) return baseline;
  const node = recordNodeAt(record.record, data.selection);
  if (!node) return fail('Checkpoint selection was not found.');
  // Resolve the selected replay before a controller commits any replacement.
  // Recorded moves retain SGF replay semantics, distinct from new legal play.
  try {
    for (const { node, depth, position } of replayCheckpointSelection(record.record, data))
      positions?.remember(node.id, depth, position);
  } catch {
    return fail('Checkpoint selected path contains an invalid recorded transition.');
  }
  return { ok: true, value: data, record: record.record, baseline: baseline.record, node };
}
