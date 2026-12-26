#!/usr/bin/env node
import {
  DocumentSession,
  MergeBaseError,
  DeltaBaseError,
  DOCUMENT_AUTOMATION_SCHEMA,
  executeDocumentAutomation,
  AUTOMATION_SCHEMA,
  executeAutomation,
} from '@0disoft/banora/automation';
import {
  createPositionIndex,
  PositionResearch,
  type PositionSearchIndex,
} from '@0disoft/banora/record-search';
import { decodeSgf, serializeSgf } from '@0disoft/banora/sgf';
import { CliError, json, readInput, saveOutput } from './io.js';
import metadata from '../package.json';
import { diagnose, diagnosticError } from './diagnostics.js';
import { getRecipe, listRecipes } from './recipes.js';
import { renderDiagramCommand } from './diagram.js';
import { renderDiagramBookCommand } from './diagram-book.js';
import { exportStudyCommand } from './study-export.js';
import {
  checkCourseCommand,
  courseCommand,
  courseImpactCommand,
  courseDeltaCommand,
  courseResultsCommand,
  publishCourseBatch,
} from './course.js';
import { saveResponse, stringifyResponse } from './json-response.js';

const commands = {
  'document-schema': [],
  'document-study-migrate': ['input', 'output', 'force'],
  'document-study-export': ['input', 'output', 'force'],
  'document-course-inspect': ['input', 'history'],
  'document-course-source': ['input', 'chapter', 'checkpoint', 'output', 'force'],
  'document-course-refresh': ['input', 'source', 'history', 'delta', 'output', 'force'],
  'document-course-migrate': ['input', 'output', 'force'],
  'document-course-export': ['input', 'output', 'force'],
  'document-course-diff': ['input', 'base', 'output', 'force'],
  'document-course-apply': ['input', 'base', 'output', 'force'],
  'document-migrate': ['input', 'output', 'force'],
  'document-inspect': ['input'],
  'document-position-search': [
    'input',
    'from',
    'to',
    'pattern',
    'region',
    'rotate',
    'reflect',
    'game',
    'offset',
    'limit',
  ],
  'document-review-merge': ['input', 'to', 'left', 'right', 'output', 'force'],
  'document-review-rebase': ['input', 'from', 'to', 'review', 'output', 'force'],
  'document-history': ['input'],
  'document-bases': ['input', 'revisions', 'output', 'force'],
  'document-delta': ['input', 'base', 'offer', 'output', 'force'],
  'document-merge-preview': ['input', 'delta', 'common'],
  'document-merge': ['input', 'delta', 'common', 'base', 'choices', 'output', 'force'],
  'document-compare': ['input', 'from', 'to'],
  'document-restore': ['input', 'base', 'revision', 'output', 'force'],
  'document-run': ['input', 'output', 'force'],
  'document-export': ['input', 'output', 'force'],
  schema: [],
  recipe: ['name'],
  run: ['request', 'output', 'force'],
  diagnose: ['request', 'output', 'force'],
  inspect: ['input', 'tree', 'profile'],
  'position-search': ['input', 'pattern', 'region', 'rotate', 'reflect', 'game', 'offset', 'limit'],
  search: ['input', 'query', 'properties', 'game', 'offset', 'limit', 'case-sensitive'],
  edit: ['input', 'operations', 'output', 'force', 'profile'],
  create: ['size', 'operations', 'output', 'force', 'profile'],
  snapshot: ['input', 'output', 'force'],
  diagram: ['input', 'state', 'game', 'path', 'options', 'output', 'force'],
  'diagram-book': ['input', 'request', 'puzzle', 'output', 'force'],
  'study-export': ['input', 'output', 'force'],
  'course-export': ['input', 'output', 'force', 'assignment'],
  'course-chapter': ['input', 'chapter', 'output', 'force'],
  'course-migrate': ['input', 'output', 'force'],
  'course-downgrade': ['input', 'output', 'force'],
  'course-publication': ['input', 'output', 'assignment', 'force'],
  'course-impact': ['previous', 'input', 'history', 'output', 'force'],
  'course-diff': ['base', 'input', 'output', 'force'],
  'course-apply': ['base', 'input', 'output', 'force'],
  'assignment-results': ['manifest', 'output', 'force', 'class-summary', 'growth'],
  'course-check': ['input', 'assignment'],
  'course-publish-batch': ['manifest', 'force'],
  'course-results': ['manifest', 'output', 'force', 'class-summary'],
  'review-batch': ['manifest', 'force', 'reuse-analysis'],
} as const;
const help = {
  schemaVersion: 'banora.cli/v1',
  ok: true,
  commands: Object.entries(commands).map(([name, flags]) => ({
    name,
    flags: flags.map((flag) => `--${flag}`),
  })),
  usage:
    'banora schema | recipe [--name NAME] | run --request FILE | diagnose --request FILE | inspect --input SGF | search --input SGF --query TEXT | position-search --input SGF --pattern XO/.? [--region] [--rotate] [--reflect] | edit --input SGF --operations JSON | create --size N | snapshot --input JSON | diagram --input SGF [--output SVG] | diagram-book --input SGF --request JSON [--output JSON] | study-export --input PROJECT [--output JSON] | course-export --input COURSE --output HTML | course-chapter --input COURSE --chapter ID --output PROJECT | course-check --input COURSE | course-publish-batch --manifest FILE [--force] | review-batch --manifest FILE [--force] [--reuse-analysis]',
  documents:
    'Use document-migrate to copy a v1 board or v2 backup to v3. document-history lists both parents. document-export drops history and stable references. Keep the original.',
  exchange:
    'Send document-delta --base ID, optionally with --offer FILE from document-bases. Preview with document-merge-preview. For ambiguous-base choose --common ID on preview and merge. document-merge --base must match the local head.',
  linked:
    'Use document-review-merge --left FILE --right FILE in parent order. document-course-refresh --source FILE --output FILE accepts a verified direct second parent. Add --delta for a replay-checked update.',
  stdin: 'Use - instead of a filename. run and diagnose default to stdin.',
  output:
    'One JSON response on stdout. --output saves successful SGF, normalized snapshot JSON or SVG; existing files require --force. Inputs are never overwritten.',
  diagram:
    'Use exactly one of --input SGF or --state JSON. SGF defaults to the selected game mainline end; --game is zero-based, --path accepts root or comma-separated child indices. --options reads DiagramSvgOptions JSON. Without --output, JSON contains svg; with --output, JSON contains the saved path instead.',
  diagramBook:
    'Read an SGF and ordered DiagramBookOptions JSON. --puzzle adds an authored v1 puzzle. Results contain a manifest and named SVG/puzzle files in JSON. --output saves the book atomically.',
  studyExport:
    'Read a Banora study project and publish an ordered bundle of printable SVGs and read-only embed data. --output saves the same bundle Studio downloads.',
  course:
    'course-migrate converts v0.20 course JSON into a portable package. course-downgrade writes v0.20 authoring JSON. course-export writes offline HTML and accepts --assignment UUID with a portable package. course-chapter extracts an original study project. course-check reports publication readiness. course-publish-batch reads a banora.course-publish/v1 or /v2 manifest.',
  courseResults:
    'course-results --manifest FILE [--class-summary] [--output FILE] compares teacher-grouped submissions against a course. Exit 3 includes a report with rejected submissions.',
  courseImpact:
    'course-publication records source references for one edition. course-impact compares --previous COURSE with --input DRAFT and optionally reads --history FILE.',
  courseDelta:
    'course-diff creates an update from --base COURSE to --input COURSE. course-apply reconstructs the complete course from --base COURSE and --input UPDATE. Both require --output FILE.',
  assignmentResults:
    'assignment-results --manifest FILE [--class-summary | --growth] compares teacher-grouped submissions across issued assignments and editions.',
  review:
    'review-batch runs local KataGo from a banora.review-batch/v1 manifest, saves resumable progress and writes Studio review archives. Exit 3 means at least one review did not complete.',
  coordinates: 'Zero-based x,y from top left. Discover operation fields with banora schema.',
  diagnostics:
    'diagnose executes a request once on isolated state and returns banora.cli-diagnostics/v1 without authored data. --output saves this report even on SDK failure; no SGF is saved.',
  exitCodes: { success: 0, usageOrInput: 2, commandFailed: 3, outputFailed: 4 },
  version: metadata.version,
};

function positionPage(index: PositionSearchIndex, flags: Record<string, boolean | string>) {
  if (typeof flags.pattern !== 'string')
    throw new CliError('usage', 'position-search requires --pattern.');
  for (const name of ['game', 'offset', 'limit'])
    if (typeof flags[name] === 'string' && !/^\d+$/.test(flags[name]))
      throw new CliError('usage', 'Expected a nonnegative decimal integer.');

  const session = index.search({
    rows: flags.pattern.split('/'),
    region: !!flags.region,
    rotate: !!flags.rotate,
    reflect: !!flags.reflect,
    ...(flags.game !== undefined ? { gameIndex: Number(flags.game) } : {}),
  });
  return session.page({
    offset: Number(flags.offset ?? 0),
    limit: Number(flags.limit ?? 50),
  });
}
async function main(): Promise<string> {
  const argv = process.argv.slice(2),
    command = argv.shift();
  if (!command || command === '--help' || command === 'help') {
    if (argv.length) throw new CliError('usage', 'Help accepts no additional arguments.');
    return stringifyResponse(help);
  }
  if (command === '--version') {
    if (argv.length) throw new CliError('usage', 'Version accepts no additional arguments.');
    return stringifyResponse({
      schemaVersion: 'banora.cli/v1',
      ok: true,
      version: metadata.version,
    });
  }
  if (!Object.hasOwn(commands, command))
    throw new CliError('usage', 'Unknown command. Run banora --help.');
  const allowed = commands[command as keyof typeof commands] as readonly string[];
  const flags: Record<string, string | boolean> = {};
  while (argv.length) {
    const token = argv.shift()!,
      name = token.slice(2);
    if (!token.startsWith('--') || !allowed.includes(name) || Object.hasOwn(flags, name))
      throw new CliError('usage', 'Unknown, positional or repeated argument. Run banora --help.');
    if (
      name === 'force' ||
      name === 'reuse-analysis' ||
      name === 'growth' ||
      name === 'class-summary' ||
      name === 'checkpoint' ||
      (command === 'document-course-refresh' && name === 'delta') ||
      name === 'tree' ||
      name === 'region' ||
      name === 'rotate' ||
      name === 'reflect' ||
      name === 'case-sensitive'
    )
      flags[name] = true;
    else {
      const value = argv.shift();
      if (value === undefined || value.startsWith('--') || (value === '' && name !== 'query'))
        throw new CliError('usage', `--${name} requires a value.`);
      flags[name] = value;
    }
  }
  if (command === 'schema') return stringifyResponse(AUTOMATION_SCHEMA);
  if (command === 'recipe') {
    if (typeof flags.name !== 'string') return stringifyResponse(listRecipes());
    const request = getRecipe(flags.name);
    if (!request) throw new CliError('usage', 'Unknown recipe. Run banora recipe.');
    return stringifyResponse(request);
  }
  if (command === 'course-check')
    return stringifyResponse(await checkCourseCommand(flags.input, flags.assignment));
  if (command === 'course-publish-batch')
    return stringifyResponse(await publishCourseBatch(flags.manifest, flags.force === true));
  if (command === 'course-results') return stringifyResponse(await courseResultsCommand(flags));
  if (command === 'assignment-results')
    return stringifyResponse(await courseResultsCommand(flags, command));
  if (command === 'course-diff' || command === 'course-apply')
    return stringifyResponse(await courseDeltaCommand(command, flags));
  if (command === 'course-impact') return stringifyResponse(await courseImpactCommand(flags));
  if (command === 'review-batch') {
    const { reviewBatchCommand } = await import('./review-batch.js');
    return stringifyResponse(
      await reviewBatchCommand(
        flags.manifest,
        flags.force === true,
        flags['reuse-analysis'] === true,
      ),
    );
  }
  if (flags.force && !flags.output) throw new CliError('usage', '--force requires --output.');
  const inputPaths: string[] = [];
  const read = async (path: string, maximumBytes?: number) => {
    if (path === '-' && inputPaths.includes('-'))
      throw new CliError('usage', 'Stdin may supply only one input.');
    inputPaths.push(path);
    return readInput(path, maximumBytes);
  };
  if (command === 'document-schema') return stringifyResponse(DOCUMENT_AUTOMATION_SCHEMA);
  if (
    command === 'document-course-inspect' ||
    command === 'document-course-source' ||
    command === 'document-course-refresh'
  ) {
    if (typeof flags.input !== 'string') throw new CliError('usage', 'Expected --input.');
    const course = await import('@0disoft/banora/course');
    const input = new Blob([await read(flags.input, 70 * 1024 * 1024)]);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const history =
      typeof flags.history === 'string'
        ? course.readCourseHistory(
            decoder.decode(await read(flags.history, course.COURSE_HISTORY_LIMITS.bytes)),
          )
        : [];
    const info = { schemaVersion: 'banora.cli/v3', ok: true, kind: command };
    if (command === 'document-course-inspect')
      return stringifyResponse({
        ...info,
        report: (await course.inspectCourseEdition(input, history)).report,
      });
    if (typeof flags.output !== 'string') throw new CliError('usage', 'Expected --output.');
    if (command === 'document-course-source') {
      if (typeof flags.chapter !== 'string') throw new CliError('usage', 'Expected --chapter ID.');
      const project = await course.extractCourseSource(input, flags.chapter);
      return saveResponse(
        flags.output,
        stringifyResponse(flags.checkpoint ? project.checkpoint : project),
        {
          ...info,
          documentId: project.checkpoint.documentId,
          revisionId: project.checkpoint.revisionId,
        },
        inputPaths,
        flags.force === true,
      );
    }
    if (typeof flags.source !== 'string')
      throw new CliError('usage', 'Expected --source study or checkpoint.');
    const source = decoder.decode(await read(flags.source, 96 * 1024 * 1024));
    const result = await course
      .refreshCourseSources(input, [source], history)
      .catch((error: unknown) => {
        const issue = course.getCourseIssue(error);
        if (issue?.code === 'merged-source') {
          const blocked = issue.mergeChapters
            ?.filter((row) => row.removed || row.unverified)
            .map((row) => row.chapter);
          throw new CliError(
            'input',
            'Check the direct second parent and selected moves.' +
              (blocked?.length ? ' Affected chapters: ' + blocked.join(', ') + '.' : ''),
          );
        }
        throw error;
      });
    const output = flags.delta
      ? await course.createVerifiedEditionDelta(result.base, result.edition, result)
      : result.edition;
    return saveResponse(
      flags.output,
      new Uint8Array(await output.arrayBuffer()),
      { ...info, update: result.updates[0] },
      inputPaths,
      flags.force === true,
    );
  }
  if (command.startsWith('document-course-') || command.startsWith('document-study-')) {
    if (typeof flags.input !== 'string' || typeof flags.output !== 'string')
      throw new CliError('usage', 'Expected --input and --output.');
    let content: string | Uint8Array;
    if (command.startsWith('document-study-')) {
      const study = await import('@0disoft/banora/study-project');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(
        await read(flags.input, 96 * 1024 * 1024),
      );
      content =
        command === 'document-study-migrate'
          ? await study.serializeStudyDocument(await study.migrateStudyDocument(text))
          : study.serializeStudyProject(
              await study.exportLegacyStudyDocument(await study.openStudyDocument(text)),
            );
    } else {
      const course = await import('@0disoft/banora/course');
      const load = async (path: string) => new Blob([await read(path, 70 * 1024 * 1024)]);
      const input = await load(flags.input);
      let file: Blob;
      if (command === 'document-course-migrate') file = await course.migrateCourseEdition(input);
      else if (command === 'document-course-export')
        file = (await course.openCourseEdition(input)).legacyPackage;
      else {
        if (typeof flags.base !== 'string') throw new CliError('usage', 'Expected --base.');
        const base = await load(flags.base);
        file =
          command === 'document-course-diff'
            ? await course.createEditionDelta(base, input)
            : await course.applyEditionDelta(base, input);
      }
      content = new Uint8Array(await file.arrayBuffer());
    }
    return saveResponse(
      flags.output,
      content,
      { schemaVersion: 'banora.cli/v3', ok: true, kind: command },
      inputPaths,
      flags.force === true,
    );
  }
  if (command.startsWith('document-')) {
    if (typeof flags.input !== 'string') throw new CliError('usage', 'Expected --input.');
    const input = json(await read(flags.input, DOCUMENT_AUTOMATION_SCHEMA.maxBytes));
    const info = { schemaVersion: 'banora.cli/v3', ok: true, kind: command };
    if (
      command === 'document-position-search' ||
      command === 'document-review-merge' ||
      command === 'document-review-rebase'
    ) {
      const document = DocumentSession.open(input);
      const target =
        typeof flags.to === 'string' ? document.getRevision(flags.to) : document.getSnapshot();
      const from = typeof flags.from === 'string' ? document.getRevision(flags.from) : undefined;
      if (command === 'document-position-search') {
        const research = new PositionResearch();
        if (from) await research.update(from);
        const { index, ...metrics } = await research.update(target);
        return stringifyResponse({ ...info, ...metrics, ...positionPage(index, flags) });
      }
      const { AnalysisReview, ANALYSIS_REVIEW_LIMITS } = await import('@0disoft/banora/analysis');
      const archive = async (path: string) =>
        new TextDecoder('utf-8', { fatal: true }).decode(
          await read(path, ANALYSIS_REVIEW_LIMITS.bytes),
        );
      const prepare = async () => {
        if (command === 'document-review-merge') {
          if (typeof flags.left !== 'string' || typeof flags.right !== 'string')
            throw new CliError('usage', 'Expected --left and --right in parent order.');
          const left = await archive(flags.left),
            right = await archive(flags.right);
          try {
            return await AnalysisReview.rebaseMerge(document, target.revisionId, left, right);
          } catch {
            throw new CliError(
              'input',
              'Select a two-parent merge and check both review files in parent order.',
            );
          }
        }
        if (!from || typeof flags.review !== 'string')
          throw new CliError('usage', 'Expected --from and --review.');
        return {
          review: await AnalysisReview.rebaseArchive(from, target, await archive(flags.review)),
        };
      };
      const { review: next, ...sources } = await prepare();
      const report = {
        ...sources,
        ...info,
        documentId: target.documentId,
        revisionId: target.revisionId,
        reused: next.readyCount,
        pending: next.plan().positions,
      };
      if (typeof flags.output !== 'string') return stringifyResponse(report);
      if (!next.readyCount) throw new CliError('input', 'No reusable analysis. Output unchanged.');
      return saveResponse(
        flags.output,
        await next.save(),
        report,
        inputPaths,
        flags.force === true,
      );
    }
    if (
      command === 'document-bases' ||
      command === 'document-delta' ||
      command === 'document-merge-preview' ||
      command === 'document-merge'
    ) {
      const session = DocumentSession.open(input);
      if (command === 'document-bases') {
        if (typeof flags.revisions !== 'string')
          throw new CliError('usage', 'Expected --revisions ID[,ID...].');
        const offer = await session.createBaseOffer(flags.revisions.split(','));
        if (typeof flags.output === 'string')
          return saveResponse(
            flags.output,
            stringifyResponse(offer),
            info,
            inputPaths,
            flags.force === true,
          );
        return stringifyResponse({ ...info, offer });
      }
      if (command === 'document-delta') {
        if (typeof flags.base !== 'string')
          throw new CliError('usage', 'Expected --base revision.');
        const offer =
          typeof flags.offer === 'string' ? json(await read(flags.offer, 64 * 1024)) : undefined;
        const delta = await session.createDelta(flags.base, { offer });
        if (typeof flags.output === 'string')
          return saveResponse(
            flags.output,
            stringifyResponse(delta),
            {
              ...info,
              digest: delta.digest,
              bases: delta.bases.length,
              entries: delta.entries.length,
            },
            inputPaths,
            flags.force === true,
          );
        return stringifyResponse({ ...info, delta });
      }
      if (typeof flags.delta !== 'string') throw new CliError('usage', 'Expected --delta file.');
      const preview = await session.previewMerge(
        json(await read(flags.delta, DOCUMENT_AUTOMATION_SCHEMA.maxBytes)),
        { commonRevision: typeof flags.common === 'string' ? flags.common : undefined },
      );
      const { resolve, ...summary } = preview;
      if (command === 'document-merge-preview') return stringifyResponse({ ...info, ...summary });
      if (flags.base !== preview.localRevision)
        throw new CliError('input', 'Expected --base matching the current revision.');
      const raw =
        typeof flags.choices === 'string'
          ? json(await read(flags.choices, DOCUMENT_AUTOMATION_SCHEMA.maxBytes))
          : {};
      if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        throw new CliError('input', 'Invalid merge choices.');
      const choices: Record<string, 'local' | 'incoming'> = Object.create(null);
      for (const [key, value] of Object.entries(raw)) {
        if (value !== 'local' && value !== 'incoming')
          throw new CliError('input', 'Expected local or incoming.');
        choices[key] = value;
      }
      const checkpoint = resolve(choices).createCheckpoint();
      const result = { ...info, mode: summary.mode, revisionId: checkpoint.revisionId };
      if (typeof flags.output === 'string')
        return saveResponse(
          flags.output,
          stringifyResponse(checkpoint),
          result,
          inputPaths,
          flags.force === true,
        );
      return stringifyResponse({ ...result, checkpoint });
    }
    if (
      command === 'document-history' ||
      command === 'document-compare' ||
      command === 'document-restore'
    ) {
      const session = DocumentSession.open(input);
      if (command === 'document-history')
        return stringifyResponse({
          ...info,
          documentId: session.getSnapshot().documentId,
          revisions: session.listRevisions(),
        });
      if (command === 'document-compare') {
        if (typeof flags.from !== 'string' || typeof flags.to !== 'string')
          throw new CliError('usage', 'Expected --from and --to.');
        return stringifyResponse({
          ...info,
          comparison: session.compareRevisions(flags.from, flags.to),
        });
      }
      if (typeof flags.revision !== 'string' || typeof flags.base !== 'string')
        throw new CliError('usage', 'Expected --base and --revision.');
      const view = session.restoreRevision(flags.revision, flags.base);
      const summary = { ...info, documentId: view.documentId, revisionId: view.revisionId };
      const checkpoint = session.createCheckpoint();
      if (typeof flags.output === 'string')
        return saveResponse(
          flags.output,
          stringifyResponse(checkpoint),
          summary,
          inputPaths,
          flags.force === true,
        );
      return stringifyResponse({ ...summary, checkpoint });
    }
    if (command === 'document-inspect') {
      const view = DocumentSession.open(input).getSnapshot();
      return stringifyResponse({
        ...info,
        revisionId: view.revisionId,
        selection: view.selection,
        children: view.getChildren(view.selection),
      });
    }
    const result =
      command === 'document-run'
        ? executeDocumentAutomation(input)
        : {
            checkpoint:
              command === 'document-migrate'
                ? DocumentSession.migrate(input).createCheckpoint()
                : DocumentSession.open(input).exportLegacy(),
          };
    if (typeof flags.output === 'string')
      return saveResponse(
        flags.output,
        stringifyResponse(result.checkpoint),
        { ...info, ...('receipt' in result ? { receipt: result.receipt } : {}) },
        inputPaths,
        flags.force === true,
      );
    return stringifyResponse({ ...result, ...info });
  }
  if (command === 'diagram') {
    const { svg, ...diagram } = await renderDiagramCommand(flags, read);
    const result = {
      schemaVersion: 'banora.cli/v1',
      ok: true,
      kind: 'diagram',
      format: 'svg',
      ...diagram,
    };
    if (typeof flags.output === 'string') {
      return saveResponse(flags.output, svg, result, inputPaths, flags.force === true);
    }
    return stringifyResponse({ ...result, svg });
  }
  if (command === 'diagram-book') {
    const book = await renderDiagramBookCommand(flags, read);
    const result = { schemaVersion: 'banora.cli/v1', ok: true, kind: 'diagram-book' };
    const content = stringifyResponse({ ...result, book });
    return typeof flags.output === 'string'
      ? saveResponse(flags.output, content + '\n', result, inputPaths, flags.force === true)
      : content;
  }
  if (command === 'study-export') {
    const materials = await exportStudyCommand(flags.input, read);
    const result = { schemaVersion: 'banora.cli/v1', ok: true, kind: 'study-export' };
    return typeof flags.output === 'string'
      ? saveResponse(
          flags.output,
          JSON.stringify(materials) + '\n',
          result,
          inputPaths,
          flags.force === true,
        )
      : stringifyResponse({ ...result, materials });
  }
  if (
    command === 'course-export' ||
    command === 'course-chapter' ||
    command === 'course-migrate' ||
    command === 'course-downgrade' ||
    command === 'course-publication'
  ) {
    const { output, content } = await courseCommand(command, flags, read);
    return saveResponse(
      output,
      content,
      { schemaVersion: 'banora.cli/v1', ok: true, kind: command },
      inputPaths,
      flags.force === true,
    );
  }
  if (command === 'diagnose') {
    let bytes: Buffer;
    try {
      bytes = await read(typeof flags.request === 'string' ? flags.request : '-');
    } catch (error) {
      process.exitCode = 2;
      return stringifyResponse(
        diagnosticError(error instanceof CliError ? error.code : 'input', 'io', 'read'),
      );
    }
    let input: unknown;
    try {
      input = json(bytes);
    } catch {
      process.exitCode = 2;
      return stringifyResponse(diagnosticError('input', 'automation', 'invalid-input'));
    }
    const result = diagnose(input);
    const response = stringifyResponse(result);
    if (typeof flags.output === 'string') {
      try {
        await saveOutput(
          flags.output,
          JSON.stringify(result, null, 2) + '\n',
          inputPaths,
          flags.force === true,
        );
      } catch {
        process.exitCode = 4;
        return stringifyResponse(diagnosticError('output', 'io', 'write', result));
      }
    }
    if (!result.ok) process.exitCode = 3;
    return response;
  }
  let request: unknown;
  if (command === 'run')
    request = json(await read(typeof flags.request === 'string' ? flags.request : '-'));
  else if (command === 'snapshot') {
    if (typeof flags.input !== 'string') throw new CliError('usage', 'snapshot requires --input.');
    request = {
      schemaVersion: 'banora.automation/v1',
      kind: 'snapshot',
      state: json(await read(flags.input)),
    };
  } else {
    let sgf: string | undefined;
    if (command !== 'create') {
      if (typeof flags.input !== 'string')
        throw new CliError('usage', `${command} requires --input.`);
      const parsed = decodeSgf(await read(flags.input));
      if (!parsed.ok)
        throw new CliError('input', parsed.diagnostics.map((item) => item.message).join('; '));
      if (command === 'position-search') {
        try {
          const result = positionPage(createPositionIndex(parsed.record), flags);
          return stringifyResponse({
            schemaVersion: 'banora.cli/v1',
            ok: true,
            kind: command,
            ...result,
          });
        } catch (error) {
          if (error instanceof RangeError)
            throw new CliError('input', 'Position search exceeded its limits. Reduce --limit.');
          if (error instanceof TypeError)
            throw new CliError(
              'usage',
              'Invalid pattern or bounds. Use X O . ? with / between rows.',
            );
          throw error;
        }
      }
      sgf = serializeSgf(parsed.record);
    }
    if (command === 'edit' && typeof flags.operations !== 'string')
      throw new CliError('usage', 'edit requires --operations JSON_FILE.');
    if (typeof flags.size === 'string' && !/^\d+$/.test(flags.size))
      throw new CliError('usage', 'Size must be an integer from 2 through 52.');
    for (const name of ['game', 'offset', 'limit'])
      if (typeof flags[name] === 'string' && !/^\d+$/.test(flags[name]))
        throw new CliError('usage', `--${name} requires a nonnegative decimal integer.`);
    request = {
      schemaVersion: 'banora.automation/v1',
      kind: 'record',
      ...(sgf === undefined ? {} : { sgf }),
      ...(typeof flags.size === 'string' ? { size: Number(flags.size) } : {}),
      ...(typeof flags.profile === 'string' ? { profile: flags.profile } : {}),
      ...(typeof flags.operations === 'string'
        ? { operations: json(await read(flags.operations)) }
        : {}),
      ...(flags.tree ? { includeTree: true } : {}),
      ...(command === 'search'
        ? {
            operations: [
              {
                op: 'search',
                query: flags.query ?? '',
                ...(typeof flags.properties === 'string'
                  ? { properties: flags.properties.split(',').map((key) => key.trim()) }
                  : {}),
                ...(typeof flags.game === 'string' ? { gameIndex: Number(flags.game) } : {}),
                ...(typeof flags.offset === 'string' ? { offset: Number(flags.offset) } : {}),
                ...(typeof flags.limit === 'string' ? { limit: Number(flags.limit) } : {}),
                ...(flags['case-sensitive'] ? { caseSensitive: true } : {}),
              },
            ],
          }
        : {}),
    };
  }
  const result = executeAutomation(request);
  if (!result.ok) {
    process.exitCode = 3;
    return stringifyResponse(result);
  }
  if (typeof flags.output === 'string') {
    const content =
      result.kind === 'record' ? result.sgf : JSON.stringify(result.snapshot, null, 2) + '\n';
    return saveResponse(flags.output, content, result, inputPaths, flags.force === true);
  }
  return stringifyResponse(result);
}
try {
  process.stdout.write((await main()) + '\n');
} catch (error) {
  const known = error instanceof CliError;
  process.exitCode = known && error.code === 'output' ? 4 : 2;
  process.stdout.write(
    JSON.stringify(
      process.argv[2] === 'diagnose'
        ? diagnosticError(known ? error.code : 'input')
        : {
            schemaVersion: process.argv[2]?.startsWith('document-')
              ? 'banora.cli/v3'
              : 'banora.cli/v1',
            ok: false,
            error: {
              code: known ? error.code : 'input',
              message:
                known || error instanceof MergeBaseError || error instanceof DeltaBaseError
                  ? error.message
                  : 'Request could not be processed.',
              ...(error instanceof DeltaBaseError && {
                reason: 'request-full-delta',
                baseRevision: error.baseRevision,
              }),
              ...(error instanceof MergeBaseError && {
                reason: error.code,
                candidates: error.candidates,
              }),
            },
          },
    ) + '\n',
  );
}
