import { advanceDaily } from './training-checkpoint.js';
import type { DailyCheckpoint } from './training-session.js';
import type { AnalysisReview } from '@0disoft/banora/analysis';
import {
  sourceDigest,
  transaction,
  result,
  summary,
  InvalidTrainingSource,
  verifySource,
  trainingLimits,
} from './training-database.js';
import type { TrainingItem, TrainingSummary, Usage } from './training-database.js';
export { sourceDigest } from './training-database.js';
export type { TrainingItem, TrainingSummary } from './training-database.js';
import { createPracticePuzzles, recordPracticeAttempt } from '@0disoft/banora/puzzle';
const writeStores = ['items', 'summaries', 'sources', 'blobs', 'metadata'];
export function listTraining() {
  return transaction(['summaries'], 'readonly', (tx) =>
    result<TrainingSummary[]>(tx.objectStore('summaries').getAll()),
  );
}
class ChangedApproval extends Error {}
async function latest(tx: IDBTransaction, entry: TrainingSummary) {
  const item = await result<TrainingItem | undefined>(tx.objectStore('items').get(entry.id));
  if (!item || item.revision !== entry.revision || item.digest !== entry.digest)
    throw new ChangedApproval('Stale training item');
  return item;
}
export function readTrainingItem(entry: TrainingSummary) {
  return transaction(['items'], 'readonly', (tx) => latest(tx, entry));
}
async function original(tx: IDBTransaction, item: TrainingSummary) {
  let source = await result<Blob | undefined>(tx.objectStore('blobs').get(item.digest));
  if (!source && (await usage(tx)).legacy)
    source = await result<Blob>(tx.objectStore('sources').get(item.id));
  if (!source || source.size !== item.sourceBytes)
    throw new InvalidTrainingSource('Missing training source');
  return source;
}
export async function readTrainingSource(entry: TrainingSummary) {
  const { item, source } = await transaction(writeStores, 'readonly', async (tx) => {
    const item = await latest(tx, entry);
    return { item, source: await original(tx, item) };
  });
  return { item, sgf: await verifySource(item, source) };
}

function usage(tx: IDBTransaction) {
  return result<Usage>(tx.objectStore('metadata').get('usage'));
}
async function commitUsage(tx: IDBTransaction, info: Usage, current: () => boolean) {
  // Keep the original v1 sources until the first successful mutation.
  if (info.legacy) {
    // The version upgrade verified every legacy source before preserving it.
    // Never clear the only copy of a still-referenced digest.
    const blobs = tx.objectStore('blobs');
    const keys = new Set(await result(blobs.getAllKeys()));
    const missing = Object.keys(info.references).filter((key) => !keys.has(key));
    if (missing.length) {
      const entries = await result<TrainingSummary[]>(tx.objectStore('summaries').getAll());
      for (const key of missing) {
        const entry = entries.find((item) => item.digest === key);
        if (!entry) throw Error('Missing training reference');
        blobs.add(await original(tx, entry), key);
      }
    }
    ensureCurrent(current);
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
  return insertTraining([item], source, current);
}

export type Approval = {
  evidence: Awaited<ReturnType<AnalysisReview['practiceSource']>>;
  approved: TrainingItem['approved'];
  incorrect: boolean;
};

export async function saveApprovals(
  approvals: Approval[],
  sgf: string,
  filename: string,
  current: () => boolean,
) {
  ensureCurrent(current);
  const source = new Blob([sgf]);
  if (source.size > trainingLimits.bytes || approvals.length > trainingLimits.items) return 'full';
  const rules = approvals[0]?.evidence.rules;
  if (!rules || approvals.some(({ evidence }) => canonical(evidence.rules) !== canonical(rules)))
    throw Error('Expected one rule policy');
  const puzzles = createPracticePuzzles(
    { sgf, rules },
    approvals.map(({ evidence, approved, incorrect }) => ({
      id: evidence.id,
      title: 'Practice',
      prompt: '',
      initial: evidence.locator,
      approved: approved.map((c) => c.principalVariation),
      ...(incorrect ? { incorrect: evidence.played.move } : {}),
    })),
  );
  const digest = await sourceDigest(sgf);
  const entries = approvals.map(({ evidence, approved }, i) => {
    const { candidates, ...proof } = evidence;
    const recommendation = candidates.find((c) => c.scoreLoss === 0);
    if (!recommendation) throw Error('Missing recommendation');
    return {
      ...proof,
      approved,
      recommendation,
      tree: puzzles[i]!.tree,
      filename,
      tag: '',
      revision: crypto.randomUUID(),
      digest,
      sourceBytes: source.size,
    };
  });
  return insertTraining(entries, source, current);
}

async function insertTraining(entries: TrainingItem[], source: Blob, current: () => boolean) {
  ensureCurrent(current);
  const digest = entries[0]!.digest;
  const ids = new Set(entries.map((item) => item.id));
  if (ids.size !== entries.length) return 'duplicate';
  return transaction<'saved' | 'duplicate' | 'full'>(writeStores, 'readwrite', async (tx) => {
    const items = tx.objectStore('items');
    const [keys, info] = await Promise.all([result(items.getAllKeys()), usage(tx)]);
    ensureCurrent(current);
    if (keys.some((key) => typeof key === 'string' && ids.has(key))) return 'duplicate';
    const refs = info.references[digest] ?? 0;
    if (
      keys.length + entries.length > trainingLimits.items ||
      info.bytes + (refs ? 0 : source.size) > trainingLimits.bytes
    )
      return 'full';
    if (!refs) {
      tx.objectStore('blobs').add(source, digest);
      info.bytes += source.size;
    }
    info.references[digest] = refs + entries.length;
    const summaries = tx.objectStore('summaries');
    for (const item of entries) {
      items.add(item);
      summaries.add(summary(item));
    }
    await commitUsage(tx, info, current);
    ensureCurrent(current);
    return 'saved';
  });
}
export function changeTraining(
  entry: TrainingSummary,
  action: 'delete' | 'correct' | 'incorrect',
  current: () => boolean,
  checkpoint?: DailyCheckpoint,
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
      await commitUsage(tx, info, current);
      return;
    }
    if (checkpoint) await advanceDaily(tx, checkpoint, item, false, current);
    const next = { ...item, revision, progress: recordPracticeAttempt(item.progress, action, now) };
    items.put(next);
    summaries.put(summary(next));
    if (info.legacy) await commitUsage(tx, info, current);
    return next;
  });
}

export interface TrainingBundle {
  items: TrainingItem[];
  blobs: Map<string, Blob>;
}

export function teachingSelection(selection: TrainingSummary[]) {
  return transaction(writeStores, 'readonly', async (tx) => {
    const items = await Promise.all(
      selection.map((entry) =>
        latest(tx, entry).catch((error: unknown) => {
          if (error instanceof ChangedApproval) return undefined;
          throw error;
        }),
      ),
    );
    const blobs = new Map<string, Blob>();
    const sources = new Map(items.flatMap((item) => (item ? [[item.digest, item] as const] : [])));
    for (const [digest, item] of sources) {
      try {
        blobs.set(digest, await original(tx, item));
      } catch (error) {
        if (!(error instanceof InvalidTrainingSource)) throw error;
      }
    }
    return { items, blobs };
  });
}

export async function selectedTraining(selection: TrainingSummary[]): Promise<TrainingBundle> {
  const { items, blobs } = await teachingSelection(selection);
  return {
    items: items.map((item) => {
      if (!item) throw new ChangedApproval('Stale training item');
      if (blobs.get(item.digest)?.size !== item.sourceBytes)
        throw new InvalidTrainingSource('Missing training source');
      return item;
    }),
    blobs,
  };
}

export function portable({ revision: _revision, tree, ...data }: TrainingItem) {
  return { ...data, incorrect: tree.children?.some((child) => child.id === 'played') ?? false };
}
export function canonical(value: unknown) {
  return JSON.stringify(value, (_key, value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    );
  });
}

export type Decision = 'keep' | 'replace';
function plan(local: TrainingItem[], incoming: TrainingItem[]) {
  const old = new Map(local.map((i) => [i.id, i]));
  const conflicts: TrainingItem[] = [];
  let identical = 0;
  for (const entry of incoming) {
    const existing = old.get(entry.id);
    if (!existing) continue;
    if (canonical(portable(existing)) === canonical(portable(entry))) identical++;
    else conflicts.push(existing);
  }
  return { local, conflicts, identical, added: incoming.length - identical - conflicts.length };
}
export function previewTraining(bundle: TrainingBundle) {
  return transaction(['items'], 'readonly', async (tx) =>
    plan(await result<TrainingItem[]>(tx.objectStore('items').getAll()), bundle.items),
  );
}
export type Preview = ReturnType<typeof plan>;
export function projected(
  preview: Preview,
  bundle: TrainingBundle,
  choices: Map<string, Decision>,
) {
  const next = new Map(preview.local.map((i) => [i.id, i]));
  const replacements = new Set(
    preview.conflicts.filter((item) => choices.get(item.id) === 'replace').map((i) => i.id),
  );
  const writes = bundle.items.filter((item) => !next.has(item.id) || replacements.has(item.id));
  for (const item of writes) next.set(item.id, item);
  const usage: Usage = { bytes: 0, references: {}, legacy: false };
  for (const item of next.values()) {
    if (!usage.references[item.digest]) usage.bytes += item.sourceBytes;
    usage.references[item.digest] = (usage.references[item.digest] ?? 0) + 1;
  }
  return {
    writes,
    usage,
    count: next.size,
    full: next.size > trainingLimits.items || usage.bytes > trainingLimits.bytes,
  };
}
export function restoreTraining(
  preview: Preview,
  bundle: TrainingBundle,
  choices: Map<string, Decision>,
  current: () => boolean,
) {
  return transaction(writeStores, 'readwrite', async (tx) => {
    const store = tx.objectStore('items');
    const local = await result<TrainingItem[]>(store.getAll());
    if (
      local.length !== preview.local.length ||
      local.some(
        (item, i) =>
          item.id !== preview.local[i]?.id || item.revision !== preview.local[i]?.revision,
      )
    )
      throw new DOMException('Stale training preview', 'InvalidStateError');
    const fresh = plan(local, bundle.items);
    if (fresh.conflicts.some((item) => !['keep', 'replace'].includes(choices.get(item.id) ?? '')))
      throw Error('Unresolved conflict');
    const { writes, usage: next, full } = projected(fresh, bundle, choices);
    if (full) throw Error('Training storage limit exceeded');
    const previous = await usage(tx);
    ensureCurrent(current);
    if (!writes.length) return 0;
    const blobs = tx.objectStore('blobs');
    for (const key of Object.keys(previous.references))
      if (!next.references[key]) blobs.delete(key);
    for (const [key, blob] of bundle.blobs) if (next.references[key]) blobs.put(blob, key);
    for (const item of writes) {
      const copy = { ...item, revision: crypto.randomUUID() };
      store.put(copy);
      tx.objectStore('summaries').put(summary(copy));
    }
    await commitUsage(tx, { ...next, legacy: previous.legacy }, current);
    return writes.length;
  });
}

export function reviseTraining(
  entry: TrainingItem,
  proposal: TrainingItem,
  backedUp: boolean,
  current: () => boolean,
) {
  return transaction(writeStores, 'readwrite', async (tx) => {
    const [old, info] = await Promise.all([latest(tx, entry), usage(tx)]);
    if (old.id !== proposal.id || old.digest !== proposal.digest)
      throw Error('Training source changed');
    const changed = canonical(old.tree) !== canonical(proposal.tree);
    if (changed && !backedUp) throw Error('Previous approval backup required');
    ensureCurrent(current);
    const next = { ...old, tag: proposal.tag, revision: crypto.randomUUID() };
    if (changed) {
      next.tree = proposal.tree;
      next.approved = proposal.approved;
      delete next.progress;
    }
    tx.objectStore('items').put(next);
    tx.objectStore('summaries').put(summary(next));
    if (info.legacy) await commitUsage(tx, info, current);
  });
}
