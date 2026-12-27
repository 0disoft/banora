import type { AnalysisReview } from '@0disoft/banora/analysis';
import type { PracticeProgress, PuzzleDefinition } from '@0disoft/banora/puzzle';

type Evidence = Awaited<ReturnType<AnalysisReview['practiceSource']>>;
export interface TrainingItem extends Omit<Evidence, 'candidates'> {
  filename: string;
  digest: string;
  tag: string;
  approved: Evidence['candidates'];
  recommendation: Evidence['candidates'][number];
  tree: PuzzleDefinition['tree'];
  sourceBytes: number;
  revision: string;
  progress?: PracticeProgress;
}

const database = 'banora.studio.personal-training';
export const trainingLimits = { items: 128, bytes: 32 * 1024 * 1024 } as const;
export type TrainingSummary = Pick<
  TrainingItem,
  | 'id'
  | 'filename'
  | 'tag'
  | 'progress'
  | 'moveNumber'
  | 'loss'
  | 'revision'
  | 'digest'
  | 'sourceBytes'
>;
export function summary({
  id,
  filename,
  tag,
  progress,
  moveNumber,
  loss,
  revision,
  digest,
  sourceBytes,
}: TrainingItem): TrainingSummary {
  return { id, filename, tag, progress, moveNumber, loss, revision, digest, sourceBytes };
}
export interface Usage {
  bytes: number;
  references: Record<string, number>;
  legacy: boolean;
}
export async function sourceDigest(sgf: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sgf));
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
}
export class InvalidTrainingSource extends Error {}
export async function verifySource(
  item: Pick<TrainingSummary, 'digest' | 'sourceBytes'>,
  blob: Blob,
) {
  if (
    !(blob instanceof Blob) ||
    !blob.size ||
    blob.size > trainingLimits.bytes ||
    blob.size !== item.sourceBytes
  )
    throw new InvalidTrainingSource('Missing training source');
  const text = await blob.text();
  if ((await sourceDigest(text)) !== item.digest)
    throw new InvalidTrainingSource('Training source changed');
  return text;
}

export function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

interface Migration {
  entries: TrainingItem[];
  blobs: Map<string, Blob>;
  usage: Usage;
}

// Finish asynchronous hashing before the exclusive upgrade. No file or crypto
// work may suspend the versionchange transaction.
async function preflight(db: IDBDatabase): Promise<Migration> {
  const tx = db.transaction(['items', 'sources']);
  const items = tx.objectStore('items');
  const sources = tx.objectStore('sources');
  const [entries, count] = await Promise.all([
    result<TrainingItem[]>(items.getAll(undefined, trainingLimits.items + 1)),
    result(sources.count()),
  ]);
  if (entries.length > trainingLimits.items || entries.length !== count)
    throw Error('Invalid training count');
  const logicalBytes = entries.reduce((total, entry) => total + entry.sourceBytes, 0);
  if (!Number.isSafeInteger(logicalBytes) || logicalBytes > trainingLimits.bytes)
    throw Error('Invalid legacy training size');
  const originals = await Promise.all(entries.map((entry) => result<Blob>(sources.get(entry.id))));
  const usage: Usage = { bytes: 0, references: {}, legacy: entries.length > 0 };
  const blobs = new Map<string, Blob>();
  for (const [index, item] of entries.entries()) {
    const blob = originals[index]!;
    if (!item.revision || !item.id) throw Error('Missing training revision');
    await verifySource(item, blob);
    if (!blobs.has(item.digest)) {
      usage.bytes += blob.size;
      if (usage.bytes > trainingLimits.bytes) throw Error('Training storage limit exceeded');
      blobs.set(item.digest, blob);
    }
    usage.references[item.digest] = (usage.references[item.digest] ?? 0) + 1;
  }
  return { entries, blobs, usage };
}

function open(migration?: Migration): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = migration ? indexedDB.open(database, 2) : indexedDB.open(database);
    let abandoned = false;
    const fail = (error: unknown) => {
      abandoned = true;
      clearTimeout(timer);
      reject(error);
    };
    const timer = setTimeout(
      () => fail(new DOMException('Training database open timed out', 'TimeoutError')),
      10000,
    );
    request.onblocked = () =>
      fail(new DOMException('Close other Studio tabs and retry', 'BlockedError'));
    request.onerror = () => fail(request.error);
    request.onupgradeneeded = (event) => {
      const tx = request.transaction!;
      if (abandoned) return tx.abort();
      // Once an exclusive transaction begins, its commit/abort is authoritative.
      clearTimeout(timer);
      const db = request.result;
      if (!migration) {
        db.createObjectStore('items', { keyPath: 'id' });
        db.createObjectStore('sources');
        return;
      }
      if (event.oldVersion !== 1) return tx.abort();
      const summaries = db.createObjectStore('summaries', { keyPath: 'id' });
      const blobs = db.createObjectStore('blobs');
      const metadata = db.createObjectStore('metadata');
      const check = tx.objectStore('items').getAll(undefined, trainingLimits.items + 1);
      check.onsuccess = () => {
        // V1 always updates the item and its source atomically. Reject even a
        // progress-only edit that committed while the old snapshot was hashed.
        if (abandoned || JSON.stringify(check.result) !== JSON.stringify(migration.entries))
          return tx.abort();
        for (const entry of migration.entries) summaries.add(summary(entry));
        for (const [key, blob] of migration.blobs) blobs.add(blob, key);
        metadata.add(migration.usage, 'usage');
      };
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      db.onversionchange = () => db.close();
      if (abandoned) db.close();
      else resolve(db);
    };
  });
}

async function connect() {
  const db = await open();
  if (db.version === 2) return db;
  let migration: Migration;
  try {
    if (db.version !== 1) throw Error('Unsupported training database version');
    migration = await preflight(db);
  } finally {
    db.close();
  }
  return open(migration);
}

// Callbacks await IndexedDB requests only. Resolve after commit, not after
// the last request, since quota errors can still abort the whole write.
export async function transaction<T>(
  names: string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction) => Promise<T>,
): Promise<T> {
  const db = await connect();
  try {
    const tx = db.transaction(names, mode);
    const committed = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? Error('Training transaction aborted'));
    });
    try {
      const value = await run(tx);
      await committed;
      return value;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* The request may already have aborted the transaction. */
      }
      await committed.catch(() => undefined);
      throw error;
    }
  } finally {
    db.close();
  }
}
