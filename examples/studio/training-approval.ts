import type { AnalysisReview } from '@0disoft/banora/analysis';
import type { TrainingItem } from './training-store.js';
import { canonical } from './training-store.js';
type Evidence = Awaited<ReturnType<AnalysisReview['practiceSource']>>;

export function matchApproval(item: TrainingItem, data: Evidence, digest: string) {
  const keys = [
    'id',
    'locator',
    'played',
    'loss',
    'moveNumber',
    'engine',
    'providerId',
    'limits',
    'visits',
    'rules',
    'measured',
  ] as const;
  if (
    item.digest !== digest ||
    keys.some((k) => canonical(item[k]) !== canonical(data[k])) ||
    canonical(item.recommendation) !== canonical(data.candidates.find((c) => c.scoreLoss === 0))
  )
    return;
  const chosen = new Map<number, number>();
  for (const c of item.approved) {
    const index = data.candidates.findIndex((candidate) => {
      const pv = candidate.principalVariation.length
        ? candidate.principalVariation
        : [candidate.move];
      return (
        canonical({
          ...candidate,
          principalVariation: pv.slice(0, c.principalVariation.length),
        }) === canonical(c)
      );
    });
    if (index < 0) return;
    chosen.set(index, c.principalVariation.length);
  }
  return chosen;
}
