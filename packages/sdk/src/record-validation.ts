import type { CommentBatchPreview } from './comment-batch.js';
import { createSgfNode, DEFAULT_SGF_LIMITS, parseSgf, serializeSgf } from './sgf.js';
import type { SgfDiagnostic, SgfLimits, SgfNode, SgfRecord } from './sgf.js';
import type { RecordIndex } from './record-runtime.js';
import { validatedGameInfoByteDelta } from './game-info.js';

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
    if (this.#validatedExports.has(source)) return this.validate(source, index, record, edits);

    // A discarded preview leaves the same immutable import active. Prove its
    // canonical export once, without changing diagnostics for direct edits.
    let bytes = this.#previewBytes.get(source);
    if (bytes === undefined) {
      const text = this.serialize(source);
      if (!parseSgf(text, this.limits).ok) return this.validate(source, index, record);
      bytes = new TextEncoder().encode(text).length;
      this.#previewBytes.set(source, bytes);
    }
    // Preserve full collection offsets for rejected previews of an import.
    if (this.validate(source, index, record, edits, undefined, bytes))
      return this.validate(source, index, record);
  }

  /** Only internal builders may supply a comment or game information edit for incremental validation. */
  validate(
    record: SgfRecord,
    index: RecordIndex,
    candidate: SgfRecord,
    comments?: readonly { nodeId: string; after: string }[],
    gameInfo?: { before: SgfNode; after: SgfNode },
    bytes = this.#validatedExports.get(record),
  ): readonly SgfDiagnostic[] | undefined {
    const gameInfoDelta =
      gameInfo && bytes !== undefined
        ? validatedGameInfoByteDelta(gameInfo.before, gameInfo.after, this.limits)
        : undefined;
    const encoder = new TextEncoder();
    let diagnostics: readonly SgfDiagnostic[] | undefined;
    if (comments && bytes !== undefined) {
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
    } else if (gameInfoDelta !== undefined && bytes !== undefined) {
      bytes += gameInfoDelta;
    } else {
      // Imports/checkpoints have only validated input, whose canonical headers
      // may exceed stricter value limits. Establish export validity first.
      const text = serializeSgf(candidate);
      const validation = parseSgf(text, this.limits);
      if (!validation.ok) return validation.diagnostics;
      bytes = encoder.encode(text).length;
      // Reuse this exact successful export for checkpoints and downloads.
      // Rejected candidates must not evict the active record or its baseline.
      this.rememberSerialized(candidate, text);
    }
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
