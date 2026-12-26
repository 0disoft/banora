import type { CommentBatchPreview } from './comment-batch.js';
import { createSgfNode, DEFAULT_SGF_LIMITS, parseSgf, serializeSgf } from './sgf.js';
import type { SgfDiagnostic, SgfLimits, SgfNode, SgfRecord } from './sgf.js';
import type { RecordIndex } from './record-runtime.js';
import { validatedGameInfoByteDelta } from './game-info.js';

export type EditKind = 'full' | 'comment' | 'game-info';

export class RecordValidation {
  #serialized = new Map<SgfRecord, string>();
  #validatedExports = new WeakMap<SgfRecord, number>();
  #previewBytes = new WeakMap<SgfRecord, number>();
  constructor(private readonly limits: Partial<SgfLimits>) {}
  clear() {
    this.#serialized.clear();
  }
  validatePreview(index: RecordIndex, preview: CommentBatchPreview) {
    const { source, record, edits } = preview;
    const validated = this.#validatedExports.get(source);
    if (validated !== undefined) return this.#validateComments(index, record, edits, validated);

    // Discarded previews leave the same immutable import active. Keep this proof
    // separate so direct edits retain their full collection diagnostics.
    let bytes = this.#previewBytes.get(source);
    if (bytes === undefined) {
      const text = this.serialize(source);
      if (!parseSgf(text, this.limits).ok) return this.#validateFull(record);
      bytes = new TextEncoder().encode(text).length;
      this.#previewBytes.set(source, bytes);
    }
    if (this.#validateComments(index, record, edits, bytes)) return this.#validateFull(record);
  }

  validate(
    record: SgfRecord,
    index: RecordIndex,
    candidate: SgfRecord,
    kind: EditKind,
    replacement: SgfNode,
  ) {
    const bytes = this.#validatedExports.get(record);
    if (bytes === undefined || kind === 'full') return this.#validateFull(candidate);
    if (kind === 'comment') {
      return this.#validateComments(
        index,
        candidate,
        [{ nodeId: replacement.id, after: replacement.properties.C?.[0] ?? '' }],
        bytes,
      );
    }
    const delta = validatedGameInfoByteDelta(
      index.nodes.get(replacement.id)!,
      replacement,
      this.limits,
    );
    return delta === undefined
      ? this.#validateFull(candidate)
      : this.#accept(candidate, bytes + delta);
  }

  #validateFull(candidate: SgfRecord) {
    // Imports/checkpoints have only validated input, whose canonical headers
    // may exceed stricter value limits. Establish export validity first.
    const text = serializeSgf(candidate);
    const validation = parseSgf(text, this.limits);
    if (!validation.ok) return validation.diagnostics;
    const bytes = new TextEncoder().encode(text).length;
    // Reuse this exact successful export for checkpoints and downloads.
    // Rejected candidates must not evict the active record or its baseline.
    this.rememberSerialized(candidate, text);

    return this.#accept(candidate, bytes);
  }

  #validateComments(
    index: RecordIndex,
    candidate: SgfRecord,
    comments: readonly { nodeId: string; after: string }[],
    bytes: number,
  ) {
    const encoder = new TextEncoder();
    let diagnostics: readonly SgfDiagnostic[] | undefined;
    // Only C changes. Canonical one-node exports have identical headers and
    // delimiters, so their exact byte deltas also apply to the full collection.
    // Retain original raw C values: restoring decoded text may reuse its escapes.
    // A common batch comment often produces identical adjacent probes. Keep
    // only the last exact export for this call, including original raw escapes.
    let lastProbeText: string | undefined;
    let lastProbeValidation: ReturnType<typeof parseSgf> | undefined;
    let lastProbeBytes = 0;
    for (const { nodeId, after } of comments) {
      const node = index.nodes.get(nodeId)!;
      const raw = node.rawProperties.C;
      const rawProperties: SgfNode['rawProperties'] = raw ? { C: raw } : {};
      const before = createSgfNode(
        'comment-validation',
        node.properties.C ? { C: node.properties.C } : {},
        [],
        rawProperties,
      );
      const probe = createSgfNode(
        'comment-validation',
        after ? { C: [after] } : {},
        [],
        rawProperties,
      );
      const text = serializeSgf({ games: [probe] });
      if (lastProbeText !== text || !lastProbeValidation) {
        lastProbeText = text;
        lastProbeValidation = parseSgf(text, this.limits);
        lastProbeBytes = encoder.encode(text).length;
      }
      const validation = lastProbeValidation;
      if (!validation.ok && !diagnostics)
        // Probe offsets do not locate values in the full exported collection.
        diagnostics = Object.freeze(
          validation.diagnostics.map(({ code, message }) => Object.freeze({ code, message })),
        );
      bytes += lastProbeBytes - encoder.encode(serializeSgf({ games: [before] })).length;
    }
    return this.#accept(candidate, bytes, diagnostics);
  }

  #accept(
    candidate: SgfRecord,
    bytes: number,
    diagnostics?: readonly SgfDiagnostic[],
  ): readonly SgfDiagnostic[] | undefined {
    // Check the final byte count, allowing deletions to offset additions elsewhere.
    if (bytes > (this.limits.maxBytes ?? DEFAULT_SGF_LIMITS.maxBytes))
      return Object.freeze([
        Object.freeze({ code: 'limit', message: 'SGF input exceeds byte limit' }),
      ]);
    if (diagnostics) return diagnostics;
    this.#validatedExports.set(candidate, bytes);
  }

  rememberSerialized(record: SgfRecord, text: string): void {
    this.#serialized.delete(record);
    this.#serialized.set(record, text);
    if (this.#serialized.size > 2) this.#serialized.delete(this.#serialized.keys().next().value!);
  }
  serialize(record: SgfRecord): string {
    const cached = this.#serialized.get(record);
    if (cached !== undefined) {
      // Keep the frequently reused export baseline while edited records rotate.
      this.rememberSerialized(record, cached);
      return cached;
    }
    const text = serializeSgf(record);
    this.rememberSerialized(record, text);
    return text;
  }
}
