import type { SgfDiagnostic, SgfNode, SgfResult } from './sgf.js';

type Properties = SgfNode['properties'];
type WireNode = [id: string, children: number, properties: Properties, raw: Properties];
export type RecordImportWire =
  | { ok: true; chunks: string[] }
  | { ok: false; diagnostics: readonly SgfDiagnostic[] };
const CHUNK_NODES = 512;

/** Flat preorder keeps the wire independent of a record's move depth. */
export function encodeRecordForImport(result: SgfResult): RecordImportWire {
  if (!result.ok) return result;
  const pending = [...result.record.games].reverse();
  const chunks: string[] = [];
  let chunk: WireNode[] = [];
  while (pending.length) {
    const node = pending.pop()!;
    chunk.push([node.id, node.children.length, node.properties, node.rawProperties]);
    if (chunk.length === CHUNK_NODES) {
      chunks.push(JSON.stringify(chunk));
      chunk = [];
    }
    for (let index = node.children.length - 1; index >= 0; index--)
      pending.push(node.children[index]!);
  }
  if (chunk.length) chunks.push(JSON.stringify(chunk));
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
      pending.push(
        Object.freeze({
          id,
          properties: freezeProperties(properties),
          rawProperties: freezeProperties(raw),
          children: Object.freeze(children),
        }),
      );
    }
    // Keep adoption responsive too. Large inputs need several tasks on the UI thread.
    if (index && performance.now() - start >= 12) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      signal.throwIfAborted();
      start = performance.now();
    }
  }
  return {
    ok: true,
    record: Object.freeze({ games: Object.freeze(pending.reverse()) }),
    diagnostics: Object.freeze([]),
  };
}
