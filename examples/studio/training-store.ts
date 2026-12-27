import { transaction, result, summary, verifySource, trainingLimits } from './training-database.js';
import type { TrainingItem, TrainingSummary, Usage } from './training-database.js';
export { sourceDigest } from './training-database.js';
export type { TrainingItem, TrainingSummary } from './training-database.js';
import { recordPracticeAttempt } from '@0disoft/banora/puzzle';
const writeStores = ['items', 'summaries', 'sources', 'blobs', 'metadata'];
export function listTraining() {
  return transaction(['summaries'], 'readonly', (tx) =>
    result<TrainingSummary[]>(tx.objectStore('summaries').getAll()),
  );
}
async function latest(tx: IDBTransaction, entry: TrainingSummary) {
  const item = await result<TrainingItem | undefined>(tx.objectStore('items').get(entry.id));
  if (!item || item.revision !== entry.revision || item.digest !== entry.digest)
    throw Error('Stale training item');
  return item;
}
export function readTrainingItem(entry: TrainingSummary) {
  return transaction(['items'], 'readonly', (tx) => latest(tx, entry));
}
export async function readTrainingSource(entry: TrainingSummary) {
  const { item, source } = await transaction(writeStores, 'readonly', async (tx) => {
    const item = await latest(tx, entry);
    let source = await result<Blob | undefined>(tx.objectStore('blobs').get(item.digest));
    if (!source && (await usage(tx)).legacy)
      source = await result<Blob>(tx.objectStore('sources').get(item.id));
    if (!source) throw Error('Missing training source');
    return { item, source };
  });
  return { item, sgf: await verifySource(item, source) };
}

function usage(tx: IDBTransaction) {
  return result<Usage>(tx.objectStore('metadata').get('usage'));
}
function commitUsage(tx: IDBTransaction, info: Usage) {
  // Keep the original v1 sources until the first successful mutation.
  if (info.legacy) {
    tx.objectStore('sources').clear();
    info.legacy = false;
  }
  tx.objectStore('metadata').put(info, 'usage');
}
function ensureCurrent(current: () => boolean) {
  if (!current()) throw Error('Training task no longer active');
}

export async function addTraining(item: TrainingItem, source: Blob, current: () => boolean) {
  ensureCurrent(current);
  if (source.size > trainingLimits.bytes) return 'full';
  await verifySource(item, source);
  return transaction<'saved' | 'duplicate' | 'full'>(writeStores, 'readwrite', async (tx) => {
    const items = tx.objectStore('items');
    const [existing, count, info] = await Promise.all([
      result(items.getKey(item.id)),
      result(items.count()),
      usage(tx),
    ]);
    ensureCurrent(current);
    if (existing !== undefined) return 'duplicate';
    const refs = info.references[item.digest] ?? 0;
    if (
      count >= trainingLimits.items ||
      info.bytes + (refs ? 0 : source.size) > trainingLimits.bytes
    )
      return 'full';
    if (!refs) {
      tx.objectStore('blobs').add(source, item.digest);
      info.bytes += source.size;
    }
    info.references[item.digest] = refs + 1;
    items.add(item);
    tx.objectStore('summaries').add(summary(item));
    commitUsage(tx, info);
    return 'saved';
  });
}
export function changeTraining(
  entry: TrainingSummary,
  action: 'delete' | 'correct' | 'incorrect',
  current: () => boolean,
) {
  const revision = crypto.randomUUID();
  const now = Date.now();
  return transaction(writeStores, 'readwrite', async (tx) => {
    const [item, info] = await Promise.all([latest(tx, entry), usage(tx)]);
    ensureCurrent(current);
    const items = tx.objectStore('items'),
      summaries = tx.objectStore('summaries');
    const refs = info.references[item.digest];
    if (!refs) throw Error('Missing training source reference');
    if (action === 'delete') {
      items.delete(item.id);
      summaries.delete(item.id);
      if (refs === 1) {
        tx.objectStore('blobs').delete(item.digest);
        delete info.references[item.digest];
        info.bytes -= item.sourceBytes;
      } else info.references[item.digest] = refs - 1;
      commitUsage(tx, info);
      return;
    }
    const next = { ...item, revision, progress: recordPracticeAttempt(item.progress, action, now) };
    items.put(next);
    summaries.put(summary(next));
    if (info.legacy) commitUsage(tx, info);
    return next;
  });
}
