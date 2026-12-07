import type { RecordCheckpoint } from './checkpoint.js';
import type { RecordCheckpointResult } from './checkpoint-validation.js';
import type { SgfDiagnostic, SgfLimits, SgfNode, SgfResult } from './sgf.js';
import { serializeSgf } from './sgf.js';

type Properties = SgfNode['properties'];
type WireNode = [id: string, children: number, properties: Properties, raw: Properties | null];
export type RecordImportWire =
  | { ok: true; chunks: string[] }
  | { ok: false; diagnostics: readonly SgfDiagnostic[] };
const CHUNK_NODES = 512;
const CHUNK_CHARS = 256 * 1024;

export interface RecordWorkerInputs {
  sgf: { bytes: Uint8Array; limits: Partial<SgfLimits> };
  checkpoint: { input: unknown; limits: Partial<SgfLimits> };
}
export type RecordWorkerRequest = {
  [Kind in keyof RecordWorkerInputs]: { kind: Kind } & RecordWorkerInputs[Kind];
}[keyof RecordWorkerInputs];
export interface RecordWorkerOutputs {
  sgf: RecordImportWire;
  checkpoint: CheckpointWire;
}

export type CheckpointWire =
  | {
      ok: true;
      value: RecordCheckpoint;
      record: Extract<RecordImportWire, { ok: true }>;
      baseline?: Extract<RecordImportWire, { ok: true }>;
      serialized: readonly [string, string];
      dirty: boolean;
    }
  | Extract<RecordImportWire, { ok: false }>;

export function encodeCheckpoint(
  { record, baseline, value }: Extract<RecordCheckpointResult, { ok: true }>,
  dirty: boolean,
): CheckpointWire {
  const text = serializeSgf(record);
  return {
    ok: true,
    value,
    record: encodeRecordForImport({ ok: true, record, diagnostics: [] }),
    ...(baseline === record
      ? {}
      : { baseline: encodeRecordForImport({ ok: true, record: baseline, diagnostics: [] }) }),
    serialized: [text, baseline === record ? text : serializeSgf(baseline)],
    dirty,
  };
}

/** Flat preorder keeps the wire independent of a record's move depth. */
export function encodeRecordForImport(
  result: Extract<SgfResult, { ok: true }>,
): Extract<RecordImportWire, { ok: true }>;
export function encodeRecordForImport(result: SgfResult): RecordImportWire;
export function encodeRecordForImport(result: SgfResult): RecordImportWire {
  if (!result.ok) return result;
  const pending = [...result.record.games].reverse();
  const chunks: string[] = [];
  let chunk: string[] = [];
  let chars = 0;
  while (pending.length) {
    const node = pending.pop()!;
    const row = JSON.stringify([
      node.id,
      node.children.length,
      node.properties,
      node.rawProperties === node.properties ? null : node.rawProperties,
    ] satisfies WireNode);
    if (chunk.length && (chunk.length >= CHUNK_NODES || chars + row.length > CHUNK_CHARS)) {
      chunks.push('[' + chunk.join(',') + ']');
      chunk = [];
      chars = 0;
    }
    chunk.push(row);
    chars += row.length + 1;
    for (let index = node.children.length - 1; index >= 0; index--)
      pending.push(node.children[index]!);
  }
  if (chunk.length) chunks.push('[' + chunk.join(',') + ']');
  return { ok: true, chunks };
}

/** JSON.parse owns these maps and lists. Rebuild the parser's immutable shape in place. */
function freezeProperties(properties: Properties): Properties {
  Object.setPrototypeOf(properties, null);
  for (const values of Object.values(properties)) Object.freeze(values);
  return Object.freeze(properties);
}

export async function decodePreparedImport(
  result: RecordImportWire,
  signal: AbortSignal,
): Promise<SgfResult> {
  signal.throwIfAborted();
  if (!result.ok)
    return {
      ok: false,
      diagnostics: Object.freeze(result.diagnostics.map((item) => Object.freeze(item))),
    };
  const pending: SgfNode[] = [];
  let start = performance.now();
  for (let index = result.chunks.length - 1; index >= 0; index--) {
    const nodes = JSON.parse(result.chunks[index]!) as WireNode[];
    for (let offset = nodes.length - 1; offset >= 0; offset--) {
      const [id, childCount, properties, raw] = nodes[offset]!;
      const children: SgfNode[] = [];
      for (let child = 0; child < childCount; child++) children.push(pending.pop()!);
      const frozen = freezeProperties(properties);
      pending.push(
        Object.freeze({
          id,
          properties: frozen,
          rawProperties: raw ? freezeProperties(raw) : frozen,
          children: Object.freeze(children),
        }),
      );
    }
    // Keep adoption responsive too. Large inputs need several tasks on the UI thread.
    if (index && performance.now() - start >= 12) {
      await yieldRecordPreparation(signal);
      start = performance.now();
    }
  }
  return {
    ok: true,
    record: Object.freeze({ games: Object.freeze(pending.reverse()) }),
    diagnostics: Object.freeze([]),
  };
}

export async function yieldRecordPreparation(signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  signal.throwIfAborted();
}
