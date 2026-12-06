import { RecordController } from '@0disoft/banora/controller';
import type { DiagramBookOptions } from '@0disoft/banora/diagram-book';
import { basename } from 'node:path';
import { CliError, json } from './io.js';

export async function renderDiagramBookCommand(
  flags: Readonly<Partial<Record<string, string | boolean>>>,
  read: (path: string) => Promise<Buffer>,
) {
  if (typeof flags.input !== 'string' || typeof flags.request !== 'string')
    throw new CliError('usage', 'diagram-book requires --input SGF and --request JSON.');
  const input = await read(flags.input);
  const request = json(await read(flags.request)) as DiagramBookOptions;
  if (!request || typeof request !== 'object' || Array.isArray(request))
    throw new CliError('input', 'Diagram book request must be a JSON object.');
  const puzzle = typeof flags.puzzle === 'string' ? await read(flags.puzzle) : undefined;
  let createDiagramBook: typeof import('@0disoft/banora/diagram-book').createDiagramBook;
  try {
    ({ createDiagramBook } = await import('@0disoft/banora/diagram-book'));
    if (typeof createDiagramBook !== 'function') throw Error('Missing diagram book renderer');
  } catch {
    throw new CliError('input', 'Diagram books require the Banora SDK diagram-book entrypoint.');
  }
  let controller: RecordController | undefined;
  try {
    controller = new RecordController({ sgf: input });
    if (puzzle && request.puzzles !== undefined && !Array.isArray(request.puzzles))
      throw new TypeError('Invalid puzzle attachments');
    return createDiagramBook(controller, {
      ...request,
      sourceName: request.sourceName ?? (flags.input === '-' ? '' : basename(flags.input)),
      ...(puzzle === undefined
        ? {}
        : {
            puzzles: [
              ...(request.puzzles ?? []),
              new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(puzzle),
            ],
          }),
    });
  } catch {
    throw new CliError(
      'input',
      'Diagram book input, selection or options are invalid or exceed supported limits.',
    );
  } finally {
    controller?.dispose();
  }
}
