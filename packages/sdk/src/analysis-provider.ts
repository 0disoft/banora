import { analysisFailure } from './analysis-context.js';
import { AnalysisError } from './analysis-types.js';
import type { AnalysisFailure, AnalysisProvider, AnalysisSettings } from './analysis-types.js';

export function providerSnapshot(provider: AnalysisProvider): AnalysisProvider {
  if (
    !provider ||
    typeof provider.id !== 'string' ||
    !/^[A-Za-z0-9_-]{1,64}$/.test(provider.id) ||
    typeof provider.analyze !== 'function'
  )
    throw TypeError('An analysis provider requires an ASCII ID and analyze method');
  return Object.freeze({ id: provider.id, analyze: provider.analyze.bind(provider) });
}

export const settingsSnapshot = (settings: AnalysisSettings): AnalysisSettings =>
  Object.freeze({
    ...settings,
    ...(settings?.scoring === undefined ? {} : { scoring: Object.freeze({ ...settings.scoring }) }),
  });

export function providerFailure(error: unknown): AnalysisFailure {
  return error instanceof AnalysisError
    ? Object.freeze({
        ...analysisFailure(error.reason, error.message),
        messageSource: 'provider' as const,
      })
    : analysisFailure('provider', 'Analysis provider failed.');
}
