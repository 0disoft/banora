export interface HistoryBudget {
  readonly remainingRevisions: number;
  readonly remainingWork: number;
  readonly remainingBytes: number;
  readonly fits: boolean;
}
export function historyBudget(
  limits: { maxRevisions: number; maxBytes: number },
  revisions: number,
  work: number,
  bytes: number,
): HistoryBudget {
  const remainingRevisions = limits.maxRevisions - revisions;
  const remainingBytes = limits.maxBytes - bytes;
  const remainingWork = 2000000 - work;
  return {
    remainingRevisions,
    remainingWork,
    remainingBytes,
    fits: remainingRevisions >= 0 && remainingBytes >= 0 && remainingWork >= 0,
  };
}
