import { positionRecord } from './position-record.js';
import type { ControllerState } from './controller.js';
import { serializeSgf } from './sgf.js';
import type { SourceProof } from './course-source.js';
import { CourseCache, sourceCacheBytes, sourceCacheEntries } from './course-cache.js';

import type { CourseSelection, CourseSourceChapter } from './course.js';
import { COURSE_LIMITS, bounded, digest, hex } from './course-internal.js';
import { blobSize, confirmDigest, withCourseSource } from './course-source.js';
import type { LessonDiagram } from './course-material.js';
import { coursePuzzleFingerprint } from './course-puzzle-identity.js';
const encoder = new TextEncoder();
export type ChapterOptions = CourseSelection & { readonly id: string; readonly title?: string };

export const describePosition = (moveNumber: number, caption: string | undefined) => ({
  moveNumber,
  ...(caption !== undefined && { caption }),
});

export function courseDiagram(state: ControllerState, caption: string | undefined): LessonDiagram {
  return {
    ...describePosition(state.position.moveNumber, caption),
    comment: state.node.properties.C?.join('\n') ?? '',
    sgf: serializeSgf(positionRecord(state, false)),
  };
}

interface DiagramCache {
  readonly diagrams: Map<number, { diagram: LessonDiagram; bytes: number }>;
  bytes: number;
}

const warmDiagramCharacters = 64 * 1024;
const hashText = async (value: string) => hex(await digest(encoder.encode(value)));

const reusableSources = new CourseCache<SourceProof>(COURSE_LIMITS.bytes);
const reusableDiagrams = new CourseCache<DiagramCache>(COURSE_LIMITS.lessonBytes);

/** Clear verified derivations shared across compilers in this runtime. */
export function clearCourseMaterialCache(): void {
  reusableSources.clear();
  reusableDiagrams.clear();
}

export class CourseInspection {
  readonly #sources = new Map<Blob, SourceProof>();
  readonly #projections: CourseCache<DiagramCache>;
  readonly #reuse: boolean;
  #rawBytes = 0;

  constructor({ reuseMaterials = true }: { reuseMaterials?: boolean } = {}) {
    this.#reuse = reuseMaterials;
    this.#projections = reuseMaterials
      ? reusableDiagrams
      : new CourseCache(COURSE_LIMITS.lessonBytes);
  }

  clear(): void {
    this.#sources.clear();
    if (!this.#reuse) this.#projections.clear();
    this.#rawBytes = 0;
  }

  async inspect(
    source: Blob,
    chapter: ChapterOptions,
    expected?: string,
    rawText?: string,
    warm = true,
  ): Promise<SourceProof> {
    const hit = this.#sources.get(source);
    if (hit) {
      confirmDigest(chapter.id, hit.sha256, expected);
      this.#sources.delete(source);
      this.#sources.set(source, hit);
      return hit;
    }
    const { proof, projection } = await withCourseSource<{
      proof: SourceProof;
      projection?: DiagramCache;
    }>(
      rawText ?? source,
      chapter.id,
      expected,
      {
        countJson: true,
        capturePuzzle: () => true,
        reuse:
          this.#reuse && rawText === undefined
            ? (sha256) => {
                const proof = reusableSources.get(sha256);
                return proof && { proof };
              }
            : undefined,
      },
      async ({ sha256, sourceJsonBytes }, compiled, project, controller, puzzles, nodeIds) => {
        const states = nodeIds.map((id) => controller.inspectNode(id)!);
        const positions = states.map(({ position }, index) =>
          Object.freeze(describePosition(position.moveNumber, project.positions[index]!.caption)),
        );
        const projection: DiagramCache = { diagrams: new Map(), bytes: 0 };
        if (warm) {
          const order = new Set([
            ...chapter.positions.filter((index) => states[index]),
            ...states.keys(),
          ]);
          for (const index of order) {
            const state = states[index]!;
            const commentLength =
              state.node.properties.C?.reduce((sum, comment) => sum + comment.length, 0) ?? 0;
            if (commentLength > warmDiagramCharacters && !chapter.positions.includes(index))
              continue;
            if (projection.bytes + commentLength > COURSE_LIMITS.lessonBytes) continue;
            const diagram = courseDiagram(state, project.positions[index]!.caption);
            const bytes = encoder.encode(JSON.stringify(diagram)).byteLength;
            if (projection.bytes + bytes > COURSE_LIMITS.lessonBytes) continue;
            projection.diagrams.set(index, { diagram, bytes });
            projection.bytes += bytes;
          }
        }
        const definitions = await Promise.all(
          puzzles.map(async ({ definition }) => {
            const [fingerprint, material] = await Promise.all([
              coursePuzzleFingerprint(compiled.get(definition.id)!),
              hashText(JSON.stringify(definition)),
            ]);
            return [definition.id, { definition, fingerprint, material }] as const;
          }),
        );
        // A reordered study with the same record and rules keeps the original
        // position IDs. Distinct SGF snapshots require explicit ID assignment.
        const record = project.positions.length
          ? hex(await digest(encoder.encode(project.checkpoint.sgf)))
          : '';
        const occurrences = new Map<string, number>();
        const positionsWithEvidence = await Promise.all(
          project.positions.map(async ({ target, caption }, index) => {
            const identity = JSON.stringify([record, project.checkpoint.rules, target, caption]);
            const copy = (occurrences.get(identity) ?? 0) + 1;
            occurrences.set(identity, copy);
            const state = states[index]!;
            const diagram = projection.diagrams.get(index)?.diagram;
            const [id, anchor, board, comment] = await Promise.all([
              hashText(JSON.stringify([identity, copy])),
              hashText(JSON.stringify([record, project.checkpoint.rules, target])),
              hashText(diagram?.sgf ?? serializeSgf(positionRecord(state, false))),
              hashText(diagram?.comment ?? state.node.properties.C?.join('\n') ?? ''),
            ]);
            return { id: 'p-' + id.slice(0, 48), anchor, board, comment };
          }),
        );
        const proof: SourceProof = {
          sha256,
          projectionKey:
            rawText !== undefined && /[\uD800-\uDFFF]/u.test(rawText)
              ? sha256 + ':' + (await hashText(JSON.stringify(rawText)))
              : sha256,
          sourceJsonBytes,
          title: project.title,
          puzzles: new Map(definitions),
          positionIds: Object.freeze(positionsWithEvidence.map(({ id }) => id)),
          positionEvidence: positionsWithEvidence,
          details: Object.freeze({
            positions: Object.freeze(positions),
            puzzles: Object.freeze(
              puzzles.map(({ definition }) =>
                Object.freeze({ id: definition.id, title: definition.title }),
              ),
            ),
          }),
        };
        return { proof, projection };
      },
    );
    const existing = this.#sources.get(source);
    if (existing) return existing;
    this.#sources.set(source, proof);
    this.#rawBytes += blobSize.call(source);
    while (this.#rawBytes > sourceCacheBytes || this.#sources.size > sourceCacheEntries) {
      const oldest = this.#sources.keys().next().value!;
      this.#rawBytes -= blobSize.call(oldest);
      this.#sources.delete(oldest);
    }
    if (projection) {
      if (this.#reuse && rawText === undefined)
        reusableSources.set(proof.sha256, proof, blobSize.call(source));
      this.#retainProjection(proof.projectionKey, projection);
    }
    return proof;
  }

  #retainProjection(sha256: string, projection: DiagramCache) {
    // The per-source map uses the position slot in the verified snapshot. The
    // declared item ID is not evidence that two slots render the same position.
    if (projection.diagrams.size) this.#projections.set(sha256, projection, projection.bytes);
  }

  async selectedDiagrams(
    chapter: CourseSourceChapter,
    proof: SourceProof,
  ): Promise<LessonDiagram[]> {
    if (!chapter.positions.length) return [];
    const cached = this.#projections.get(proof.projectionKey);
    const materials = chapter.positions.map((index) => cached?.diagrams.get(index));
    if (cached && materials.every((value) => value !== undefined)) {
      return materials.map(({ diagram }) => diagram);
    }
    // An evicted or unusually large diagram only needs the validated record projection.
    // The unchanged Blob's digest and embedded review were already checked.
    return withCourseSource(
      chapter.source,
      chapter.id,
      chapter.sourceSha256,
      { verified: proof },
      (_source, _compiled, project, controller, _puzzles, nodeIds) => {
        const projection: DiagramCache = { diagrams: new Map(), bytes: 0 };
        const positions = chapter.positions.map((index, offset) => {
          const material =
            materials[offset] ??
            (() => {
              const diagram = courseDiagram(
                controller.inspectNode(nodeIds[index]!)!,
                project.positions[index]!.caption,
              );
              return {
                diagram,
                bytes: bounded(JSON.stringify(diagram), COURSE_LIMITS.lessonBytes).byteLength,
              };
            })();
          projection.bytes += material.bytes;
          if (projection.bytes > COURSE_LIMITS.lessonBytes)
            throw new RangeError('Course lesson is too large');
          projection.diagrams.set(index, material);
          return material.diagram;
        });
        if (cached) {
          for (const [index, entry] of cached.diagrams) {
            if (
              projection.diagrams.has(index) ||
              projection.bytes + entry.bytes > COURSE_LIMITS.lessonBytes
            )
              continue;
            projection.diagrams.set(index, entry);
            projection.bytes += entry.bytes;
          }
        }
        this.#retainProjection(proof.projectionKey, projection);
        return positions;
      },
    );
  }
}
