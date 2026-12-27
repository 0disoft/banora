export interface MasteryState {
  readonly streak: number;
  readonly stage: number;
  readonly independentAt?: number;
}
const intervals = [3, 3, 7, 14, 30];
const day = 86400000;
type Attempt = { at: number; outcome: 'correct' | 'incorrect'; assisted: boolean };
function masteryStage(streak: number) {
  return Math.min(intervals.length - 1, streak);
}

export function hasValidMasteryStage(
  state: Pick<MasteryState, 'streak' | 'stage'> | null | undefined,
) {
  return (
    !!state &&
    Number.isSafeInteger(state.streak) &&
    state.streak >= 0 &&
    state.stage === masteryStage(state.streak)
  );
}

export function advanceMastery(old: MasteryState, successAt?: number): MasteryState {
  const streak = successAt === undefined ? 0 : Math.min(Number.MAX_SAFE_INTEGER, old.streak + 1);
  return { streak, stage: masteryStage(streak), independentAt: successAt ?? old.independentAt };
}
export function reviewDue(last: Attempt | undefined, hintAt: number, adaptive?: MasteryState) {
  if (hintAt > (last?.at ?? -1)) return hintAt;
  if (!last) return undefined;
  const days =
    last.outcome === 'incorrect'
      ? 0
      : last.assisted
        ? 1
        : adaptive?.independentAt === last.at
          ? intervals[adaptive.stage]!
          : 3;
  return Math.min(8640000000000000, last.at + days * day);
}
