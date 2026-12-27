import { result, transaction, trainingLimits, type TrainingSummary } from './training-database.js';
import { DailyConflict, resumeEntries, type DailyCheckpoint } from './training-session.js';

const key = 'daily-v1';

async function read(tx: IDBTransaction): Promise<DailyCheckpoint | undefined | null> {
  const value = await result<DailyCheckpoint | undefined>(tx.objectStore('metadata').get(key));
  if (value === undefined) return;
  if (
    !value ||
    typeof value.generation !== 'string' ||
    !value.generation ||
    !Number.isSafeInteger(value.completed) ||
    value.completed < 0 ||
    !Number.isSafeInteger(value.skipped) ||
    value.skipped < 0 ||
    !Array.isArray(value.remaining) ||
    !value.remaining.length ||
    value.completed + value.skipped + value.remaining.length > trainingLimits.items
  )
    return null;
  const ids = new Set<string>();
  for (const item of value.remaining) {
    if (
      !item ||
      typeof item.id !== 'string' ||
      !item.id ||
      ids.has(item.id) ||
      typeof item.revision !== 'string' ||
      !item.revision
    )
      return null;
    ids.add(item.id);
  }
  return {
    generation: value.generation,
    completed: value.completed,
    skipped: value.skipped,
    remaining: value.remaining.map(({ id, revision }) => ({ id, revision })),
  };
}

export function dailyLibrary() {
  return transaction(['summaries', 'metadata'], 'readonly', async (tx) => {
    const [entries, saved] = await Promise.all([
      result<TrainingSummary[]>(tx.objectStore('summaries').getAll()),
      read(tx),
    ]);
    return { entries, saved };
  });
}

async function compare(tx: IDBTransaction, expected: DailyCheckpoint | null | undefined) {
  const actual = await read(tx);
  if (JSON.stringify(actual) !== JSON.stringify(expected))
    throw new DailyConflict('Daily session changed');
}

export function claimDaily(
  expected: DailyCheckpoint | null | undefined,
  next: DailyCheckpoint | undefined,
  current: () => boolean,
) {
  return transaction(['summaries', 'metadata'], 'readwrite', async (tx) => {
    await compare(tx, expected);
    if (next)
      resumeEntries(await result<TrainingSummary[]>(tx.objectStore('summaries').getAll()), next);
    if (!current()) throw Error('Inactive daily session');
    const store = tx.objectStore('metadata');
    if (next) store.put(next, key);
    else store.delete(key);
  });
}

export async function advanceDaily(
  tx: IDBTransaction,
  expected: DailyCheckpoint,
  entry: TrainingSummary,
  skip: boolean,
  current: () => boolean,
) {
  await compare(tx, expected);
  const [head, ...remaining] = expected.remaining;
  if (!current() || head?.id !== entry.id || head.revision !== entry.revision)
    throw new DailyConflict('Daily exercise changed');
  const store = tx.objectStore('metadata');
  if (!remaining.length) store.delete(key);
  else
    store.put(
      {
        ...expected,
        remaining,
        completed: expected.completed + Number(!skip),
        skipped: expected.skipped + Number(skip),
      },
      key,
    );
}

export function skipDaily(
  expected: DailyCheckpoint,
  entry: TrainingSummary,
  current: () => boolean,
) {
  return transaction(['summaries', 'metadata'], 'readwrite', async (tx) => {
    const latest = await result<TrainingSummary | undefined>(
      tx.objectStore('summaries').get(entry.id),
    );
    if (latest?.revision !== entry.revision) throw new DailyConflict('Daily exercise changed');
    await advanceDaily(tx, expected, entry, true, current);
  });
}
