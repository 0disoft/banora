import type { RecordController } from './controller.js';
import { renderDiagramSvg } from './diagram.js';
import { diagramSnapshot } from './diagram-state.js';
import { escapeDiagramXml } from './diagram-shared.js';
import { compilePuzzle } from './puzzle-authoring.js';
import {
  captureRecordSelection,
  RECORD_SELECTION_LIMITS,
  sameRecordSource,
} from './record-selection.js';
import type { RecordLocator } from './sgf.js';

export const DIAGRAM_BOOK_LIMITS = Object.freeze({
  ...RECORD_SELECTION_LIMITS,
  perPage: 6,
  puzzles: 8,
  puzzleBytes: 1_048_576,
  bytes: 8_388_608,
});

export interface DiagramBookPosition {
  readonly target: RecordLocator;
  readonly caption?: string;
  readonly moveRange?: readonly [first: number, last: number];
}

export interface DiagramBookOptions {
  readonly positions: readonly DiagramBookPosition[];
  readonly title?: string;
  readonly sourceName?: string;
  readonly perPage?: number;
  /** Complete, already authored puzzle JSON texts. */
  readonly puzzles?: readonly string[];
}

export interface DiagramBookFile {
  readonly name: string;
  readonly text: string;
}

interface DiagramBookEntry {
  readonly target: RecordLocator;
  readonly caption: string;
  readonly moveNumber: number;
  readonly moveRange?: readonly [number, number];
}

export interface DiagramBook {
  readonly manifest: {
    readonly schemaVersion: 'banora.diagram-book/v1';
    readonly title: string;
    readonly sourceName: string;
    readonly pages: readonly {
      readonly name: string;
      readonly positions: readonly DiagramBookEntry[];
    }[];
    readonly puzzles: readonly string[];
  };
  readonly pages: readonly DiagramBookFile[];
  readonly puzzles: readonly DiagramBookFile[];
}

function text(value: unknown, limit: number): string {
  if (typeof value !== 'string' || value.length > limit)
    throw new TypeError('Diagram book text exceeds the field limit');
  return value;
}

function moveRange(range: DiagramBookPosition['moveRange']) {
  if (range === undefined) return undefined;
  if (
    !Array.isArray(range) ||
    range.length !== 2 ||
    !Number.isSafeInteger(range[0]) ||
    !Number.isSafeInteger(range[1]) ||
    range[0] < 0 ||
    range[1] < range[0]
  )
    throw new RangeError('Invalid diagram move number range');
  return Object.freeze([range[0], range[1]] as const);
}

const ownKeys = (value: object, allowed: readonly string[]) =>
  value &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.keys(value).every((key) => allowed.includes(key));

/** Render ordered, print-sized pages and an independent manifest without editing the record. */
export function createDiagramBook(
  controller: RecordController,
  options: DiagramBookOptions,
): DiagramBook {
  if (!ownKeys(options, ['positions', 'title', 'sourceName', 'perPage', 'puzzles']))
    throw new TypeError('Invalid diagram book options');
  const title = text(options.title ?? 'Go diagrams', 100);
  const sourceName = text(options.sourceName ?? '', 160);
  const perPage = options.perPage ?? 4;
  if (!Number.isInteger(perPage) || perPage < 1 || perPage > DIAGRAM_BOOK_LIMITS.perPage)
    throw new RangeError('Diagrams per page must be 1 through 6');
  if (!Array.isArray(options.positions) || options.positions.length > DIAGRAM_BOOK_LIMITS.positions)
    throw new RangeError('Select between 1 and 32 record positions');
  const entries = Array.from({ length: options.positions.length }, (_, index) => {
    const entry = options.positions[index]!;
    if (!ownKeys(entry, ['target', 'caption', 'moveRange']))
      throw new TypeError('Invalid diagram book position');
    return {
      target: entry.target,
      caption: entry.caption === undefined ? undefined : text(entry.caption, 120),
      range: moveRange(entry.moveRange),
    };
  });
  const source = captureRecordSelection(
    controller,
    entries.map(({ target }) => target),
  );
  const attachments = options.puzzles ?? [];
  if (!Array.isArray(attachments) || attachments.length > DIAGRAM_BOOK_LIMITS.puzzles)
    throw new RangeError('Too many diagram book puzzle attachments');
  const encoder = new TextEncoder();
  const attachmentNames = new Set<string>();
  let puzzleBytes = 0;
  const puzzles = Array.from({ length: attachments.length }, (_, index) => {
    const original = text(attachments[index], DIAGRAM_BOOK_LIMITS.puzzleBytes);
    puzzleBytes += encoder.encode(original).length;
    if (puzzleBytes > DIAGRAM_BOOK_LIMITS.puzzleBytes)
      throw new RangeError('Puzzle attachments exceed 1 MiB');
    const puzzle = compilePuzzle(JSON.parse(original.replace(/^\uFEFF/, '')));
    const name = `${puzzle.id}.puzzle.json`;
    if (attachmentNames.has(name.toLowerCase()))
      throw new RangeError('Duplicate puzzle attachment ID');
    attachmentNames.add(name.toLowerCase());
    return Object.freeze({ name, text: original });
  });
  let bytes = puzzleBytes;
  const pages: DiagramBookFile[] = [];
  const listing: DiagramBook['manifest']['pages'][number][] = [];
  for (let offset = 0; offset < entries.length; offset += perPage) {
    const page = pages.length + 1;
    const manifestEntries: DiagramBookEntry[] = [];
    const drawings: string[] = [];
    for (const [cell, entry] of entries.slice(offset, offset + perPage).entries()) {
      const position = source.positions[offset + cell]!;
      const state = controller.inspectNode(position.nodeId);
      if (!state || !sameRecordSource(state, source))
        throw new RangeError('The selected record changed');
      const caption =
        entry.caption ?? `Game ${state.gameIndex + 1} · Move ${state.position.moveNumber}`;
      manifestEntries.push(
        Object.freeze({
          target: position.locator,
          caption,
          moveNumber: state.position.moveNumber,
          ...(entry.range ? { moveRange: entry.range } : {}),
        }),
      );
      const diagram = renderDiagramSvg(diagramSnapshot(state, true, entry.range), {
        width: 258,
        height: 258,
        title: caption,
        moveNumbers: true,
        theme: 'flat',
        idPrefix: `diagram-book-${page}-${cell + 1}`,
      });
      const x = 32 + 352 * (cell % 2),
        y = 82 + 305 * Math.floor(cell / 2);
      const lines = Array.from(caption);
      const name = [0, 40, 80]
        .map(
          (start, line) =>
            `<text x="${x}" y="${y + 266 + 13 * line}" font-size="12">${escapeDiagramXml(lines.slice(start, start + 40).join(''))}</text>`,
        )
        .join('');
      const drawing = diagram.replace('<svg ', `<svg x="${x}" y="${y}" `) + name;
      bytes += encoder.encode(drawing).length;
      if (bytes > DIAGRAM_BOOK_LIMITS.bytes) throw new RangeError('Diagram book exceeds 8 MiB');
      drawings.push(drawing);
    }
    const label = `Page ${page} / ${Math.ceil(entries.length / perPage)}`;
    const heading = `<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 744 1052" role="img"><title>${escapeDiagramXml(title)} · ${label}</title><rect width="744" height="1052" fill="white"/><g font-family="sans-serif" fill="#202124"><text x="32" y="42" font-size="24">${escapeDiagramXml(title)}</text><text x="32" y="64" font-size="12">${escapeDiagramXml(sourceName)}</text>`;
    const footer = `<text x="32" y="1030" font-size="12">${label}</text></g></svg>`;
    bytes += encoder.encode(heading).length + encoder.encode(footer).length;
    if (bytes > DIAGRAM_BOOK_LIMITS.bytes) throw new RangeError('Diagram book exceeds 8 MiB');
    const name = `page-${String(page).padStart(2, '0')}.svg`;
    pages.push(Object.freeze({ name, text: heading + drawings.join('') + footer }));
    listing.push(Object.freeze({ name, positions: Object.freeze(manifestEntries) }));
  }
  const manifest = Object.freeze({
    schemaVersion: 'banora.diagram-book/v1' as const,
    title,
    sourceName,
    pages: Object.freeze(listing),
    puzzles: Object.freeze(puzzles.map(({ name }) => name)),
  });
  if (bytes + encoder.encode(JSON.stringify(manifest)).length > DIAGRAM_BOOK_LIMITS.bytes)
    throw new RangeError('Diagram book exceeds 8 MiB');
  return Object.freeze({ manifest, pages: Object.freeze(pages), puzzles: Object.freeze(puzzles) });
}
