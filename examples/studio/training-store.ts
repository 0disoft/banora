import type { AnalysisReview } from '@0disoft/banora/analysis';
import { recordPracticeAttempt } from '@0disoft/banora/puzzle';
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
export async function sourceDigest(sgf: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sgf));
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
}
function transaction<T>(
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction, finish: (value: T) => void) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('banora.studio.personal-training', 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore('items', { keyPath: 'id' });
      open.result.createObjectStore('sources');
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(['items', 'sources'], mode);
        let output: T;
        tx.onabort = () => reject(tx.error ?? Error('Training write failed'));
        tx.oncomplete = () => resolve(output);
        run(tx, (value) => {
          output = value;
        });
      } catch (e) {
        reject(e);
      } finally {
        db.close();
      }
    };
  });
}
export function listTraining() {
  return transaction<TrainingItem[]>('readonly', (tx, finish) => {
    const request = tx.objectStore('items').getAll();
    request.onsuccess = () => finish(request.result);
  });
}
export async function readTrainingSource(item: TrainingItem) {
  const source = await transaction<Blob>('readonly', (tx, finish) => {
    const request = tx.objectStore('sources').get(item.id);
    request.onsuccess = () => finish(request.result);
  });
  if (!source || source.size !== item.sourceBytes) throw Error('Missing training source');
  const sgf = await source.text();
  if ((await sourceDigest(sgf)) !== item.digest) throw Error('Source changed');
  return sgf;
}
export function addTraining(item: TrainingItem, source: Blob, current: () => boolean) {
  return transaction<'saved' | 'duplicate' | 'full'>('readwrite', (tx, finish) => {
    const store = tx.objectStore('items');
    const request = store.getAll();
    request.onsuccess = () => {
      if (!current()) return tx.abort();
      const items: TrainingItem[] = request.result;
      if (items.some((entry) => entry.id === item.id)) return finish('duplicate');
      if (
        items.length >= 128 ||
        items.reduce((n, x) => n + x.sourceBytes, source.size) > 32 * 1024 * 1024
      )
        return finish('full');
      store.add(item);
      tx.objectStore('sources').add(source, item.id);
      finish('saved');
    };
  });
}
export function changeTraining(
  item: TrainingItem,
  action: 'delete' | 'correct' | 'incorrect',
  current: () => boolean,
) {
  const revision = crypto.randomUUID();
  const now = Date.now();
  return transaction<TrainingItem | undefined>('readwrite', (tx, finish) => {
    const store = tx.objectStore('items');
    const request = store.get(item.id);
    request.onsuccess = () => {
      const latest: TrainingItem | undefined = request.result;
      if (!current() || !latest || latest.revision !== item.revision) return tx.abort();
      if (action === 'delete') {
        store.delete(item.id);
        tx.objectStore('sources').delete(item.id);
        return finish(undefined);
      }
      try {
        const next = {
          ...latest,
          revision,
          progress: recordPracticeAttempt(latest.progress, action, now),
        };
        store.put(next);
        finish(next);
      } catch {
        tx.abort();
      }
    };
  });
}
