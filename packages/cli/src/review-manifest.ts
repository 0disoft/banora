import { dirname, resolve } from 'node:path';
import { ANALYSIS_REVIEW_LIMITS } from '@0disoft/banora/analysis';
import type { AnalysisRequestOptions } from '@0disoft/banora/analysis';
import type { KataGoPerspective } from '@0disoft/banora/katago';
import type { RecordLocator } from '@0disoft/banora/sgf';
import { canonicalPath, CliError, json, pathKey, readInput } from './io.js';
import type { EnginePaths } from './katago-host/identity.js';

export type ReviewJob = {
  id: string;
  input: string;
  output: string;
  progress: string;
  branch: RecordLocator;
  limits: Required<AnalysisRequestOptions>;
};
type Engine = EnginePaths & { cwd: string; perspective: KataGoPerspective };
const schemaVersion = 'banora.review-batch/v1';
const manifestBytes = 1024 * 1024;
const maxJobs = 32;

function fields(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => keys.includes(key))
  );
}

const filePath = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= 8192 &&
  value !== '-' &&
  !value.includes('\0');

function integer(value: unknown, minimum: number, maximum: number): value is number {
  return (
    typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum && value <= maximum
  );
}

function readEngine(value: unknown, base: string): Engine {
  if (
    !fields(value, ['binary', 'model', 'config', 'cwd', 'perspective']) ||
    !filePath(value.binary) ||
    !filePath(value.model) ||
    !filePath(value.config) ||
    (value.cwd !== undefined && !filePath(value.cwd)) ||
    (value.perspective !== 'black' &&
      value.perspective !== 'white' &&
      value.perspective !== 'to-play')
  )
    throw new CliError(
      'input',
      'Specify KataGo executable, model, configuration and reporting perspective.',
    );
  return {
    binary: resolve(base, value.binary),
    model: resolve(base, value.model),
    config: resolve(base, value.config),
    cwd: resolve(base, value.cwd ?? '.'),
    perspective: value.perspective,
  };
}

function readJob(value: unknown, base: string, index: number): ReviewJob {
  const badJob = () => new CliError('input', `Invalid review job at manifest index ${index}.`);
  if (
    !fields(value, ['id', 'input', 'output', 'progress', 'branch', 'limits']) ||
    typeof value.id !== 'string' ||
    !/^[A-Za-z0-9_-]{1,64}$/.test(value.id) ||
    !filePath(value.input) ||
    !filePath(value.output) ||
    !filePath(value.progress)
  )
    throw badJob();
  const branch = value.branch === undefined ? { gameIndex: 0, path: [] } : value.branch;
  const limits = value.limits === undefined ? {} : value.limits;
  if (
    !fields(branch, ['gameIndex', 'path']) ||
    !integer(branch.gameIndex, 0, Number.MAX_SAFE_INTEGER) ||
    !Array.isArray(branch.path) ||
    branch.path.length >= ANALYSIS_REVIEW_LIMITS.nodes ||
    !branch.path.every((child) => integer(child, 0, Number.MAX_SAFE_INTEGER)) ||
    !fields(limits, ['maxVisits', 'maxPvLength', 'includeOwnership'])
  )
    throw badJob();
  const { maxVisits = 256, maxPvLength = 16, includeOwnership = false } = limits;
  if (
    !integer(maxVisits, 1, 256) ||
    !integer(maxPvLength, 1, 256) ||
    typeof includeOwnership !== 'boolean'
  )
    throw badJob();
  return {
    id: value.id,
    input: resolve(base, value.input),
    output: resolve(base, value.output),
    progress: resolve(base, value.progress),
    branch: { gameIndex: branch.gameIndex, path: branch.path },
    limits: { maxVisits, maxPvLength, includeOwnership },
  };
}

export async function readReviewManifest(path: string | boolean | undefined) {
  if (!filePath(path)) throw new CliError('usage', 'review-batch requires --manifest FILE.');
  const base = dirname(resolve(path));
  const value = json(await readInput(path, manifestBytes));
  if (
    !fields(value, ['schemaVersion', 'engine', 'jobs']) ||
    value.schemaVersion !== schemaVersion ||
    !Array.isArray(value.jobs) ||
    value.jobs.length < 1 ||
    value.jobs.length > maxJobs
  )
    throw new CliError('input', 'Expected banora.review-batch/v1 with 1 to 32 review jobs.');
  const engine = readEngine(value.engine, base);
  const jobs = value.jobs.map((job, index) => readJob(job, base, index));
  if (new Set(jobs.map(({ id }) => id.toLowerCase())).size !== jobs.length)
    throw new CliError('input', 'Review job IDs must be unique.');
  const inputs = [
    path,
    engine.binary,
    engine.model,
    engine.config,
    ...jobs.map(({ input }) => input),
  ];
  const keys = async (files: string[]) =>
    Promise.all(files.map(async (file) => pathKey(await canonicalPath(file))));
  const protectedPaths = new Set(await keys(inputs));
  const destinations = await keys(jobs.flatMap(({ output, progress }) => [output, progress]));
  if (
    new Set(destinations).size !== destinations.length ||
    destinations.some((key) => protectedPaths.has(key))
  )
    throw new CliError(
      'input',
      'Review outputs and progress files must be distinct from each other and from all inputs.',
    );
  return { engine, jobs, inputs };
}
