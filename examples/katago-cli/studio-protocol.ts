import type { AnalysisEngineIdentity } from '@0disoft/banora/analysis';

export const ENDPOINT = '/__banora/katago';
export const MAX_LINE = 1_048_576;
export const MAX_BUFFER = 4 * MAX_LINE;
export const MAX_PENDING = 2;

export const IDENTITY_REQUEST = Object.freeze({ id: 'banora-review-identity', action: 'identify' });
const identityType = 'banora.review-engine/v1';

// Keep type first so Studio can route replies without parsing every analysis result twice.
export function identityReply(engine: AnalysisEngineIdentity | null, profile?: string) {
  return JSON.stringify({ type: identityType, engine, profile });
}
export const IDENTITY_PREFIX = '{"type":"' + identityType + '",';
