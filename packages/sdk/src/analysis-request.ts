import { isAnalysisContext } from './analysis-context.js';
import { AnalysisError } from './analysis-types.js';
import type { AnalysisRequest, AnalysisRequestOptions } from './analysis-types.js';

export function isAnalysisProviderId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

function validPvLength(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= 256;
}

/** A PV includes the candidate in addition to its continuation. */
export function analysisVariationLimit(maxPvLength: number): number {
  if (!validPvLength(maxPvLength))
    throw new AnalysisError('invalid-request', 'Analysis request limits are invalid.');
  return maxPvLength + 1;
}

export function isAnalysisRequestLimits(limits: unknown): limits is AnalysisRequest['limits'] {
  return (
    !!limits &&
    typeof limits === 'object' &&
    'maxVisits' in limits &&
    typeof limits.maxVisits === 'number' &&
    'maxPvLength' in limits &&
    typeof limits.maxPvLength === 'number' &&
    'includeOwnership' in limits &&
    Number.isInteger(limits.maxVisits) &&
    limits.maxVisits >= 1 &&
    limits.maxVisits <= 1e6 &&
    typeof limits.includeOwnership === 'boolean' &&
    validPvLength(limits.maxPvLength)
  );
}

export function isAnalysisRequestValid(request: AnalysisRequest): boolean {
  return (
    Boolean(request) &&
    typeof request.id === 'string' &&
    request.id.length > 0 &&
    request.id.length <= 128 &&
    isAnalysisProviderId(request.providerId) &&
    isAnalysisContext(request.context) &&
    isAnalysisRequestLimits(request.limits)
  );
}

export function analysisRequestLimits(options: AnalysisRequestOptions): AnalysisRequest['limits'] {
  if (
    !options ||
    typeof options !== 'object' ||
    Array.isArray(options) ||
    Object.keys(options).some(
      (key) => !['maxVisits', 'maxPvLength', 'includeOwnership'].includes(key),
    )
  )
    throw new AnalysisError('invalid-request', 'Invalid analysis request options.');
  const maxVisits = options.maxVisits === undefined ? 1000 : options.maxVisits,
    maxPvLength = options.maxPvLength === undefined ? 16 : options.maxPvLength,
    includeOwnership = options.includeOwnership === undefined ? false : options.includeOwnership;
  const limits = { maxVisits, maxPvLength, includeOwnership };
  if (!isAnalysisRequestLimits(limits))
    throw new AnalysisError('invalid-request', 'Analysis request limits are invalid.');
  return Object.freeze(limits);
}
