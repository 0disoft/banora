import { maxLearningEvents, maxRetentionDays } from './course-learning-limits.js';
import type { ProgressEvent } from './course-progress.js';
import type { ReviewStorage } from './course-review-session.js';

export interface LearningEvent {
  readonly id: string;
  readonly key: string;
  readonly at: number;
  readonly type: ProgressEvent['type'];
  readonly assisted: boolean;
}
const day = 86400000;
type Settings = { enabled: boolean; days: number; limit: number };
const defaults: Settings = { enabled: false, days: 90, limit: 500 };
function valid(settings: Settings) {
  return (
    typeof settings.enabled === 'boolean' &&
    Number.isSafeInteger(settings.days) &&
    settings.days >= 1 &&
    settings.days <= maxRetentionDays &&
    Number.isSafeInteger(settings.limit) &&
    settings.limit >= 1 &&
    settings.limit <= maxLearningEvents
  );
}

export function readEvents(raw: unknown, ids: ReadonlySet<string>): LearningEvent[] {
  if (!Array.isArray(raw) || raw.length > maxLearningEvents)
    throw new TypeError('Invalid learning history');
  const result = new Map<string, LearningEvent>();
  for (const row of raw) {
    if (
      !row ||
      typeof row.id !== 'string' ||
      !/^[a-f0-9]{32}$/.test(row.id) ||
      !ids.has(row.key) ||
      !Number.isSafeInteger(row.at) ||
      row.at < 0 ||
      row.at > 8640000000000000 ||
      !['hint', 'correct', 'incorrect'].includes(row.type) ||
      typeof row.assisted !== 'boolean' ||
      (row.type === 'hint' && row.assisted)
    )
      throw new TypeError('Invalid learning event');
    const { id, key, at, type, assisted } = row;
    const entry = { id, key, at, type, assisted };
    const prior = result.get(id);
    if (prior && JSON.stringify(prior) !== JSON.stringify(entry))
      throw new TypeError('Conflicting learning event');
    result.set(id, entry);
  }
  return [...result.values()];
}

export class CourseLearningHistory {
  readonly #key: string;
  #settings: Settings = defaults;
  #events: LearningEvent[] = [];
  #failed = false;
  #settingsPending = false;
  #discardInvalid = false;
  #storedIds = new Set<string>();
  constructor(
    scope: string,
    private readonly ids: ReadonlySet<string>,
    private storage?: ReviewStorage,
  ) {
    this.#key = 'banora.learning-events/v1/' + scope;
    this.#load();
  }
  #load(mode: 'read' | 'retry' | 'clear' = 'read') {
    if (!this.storage || (this.#failed && mode === 'read')) return;
    let raw: string | null;
    try {
      raw = this.storage.getItem(this.#key);
    } catch {
      this.#failed = true;
      return;
    }
    let settings = defaults;
    let events: LearningEvent[] = [];
    if (raw !== null) {
      try {
        if (raw.length > 512 * 1024) throw Error();
        const data = JSON.parse(raw);
        if (!valid(data)) throw Error();
        settings = { enabled: data.enabled, days: data.days, limit: data.limit };
        events = readEvents(data.events, this.ids);
      } catch {
        // Only an explicit deletion may replace a readable but damaged history.
        if (mode !== 'clear' && !this.#discardInvalid) {
          this.#failed = true;
          return;
        }
        this.#discardInvalid = true;
      }
    }
    this.#failed = false;
    this.#events = events;
    if (!this.#settingsPending) this.#settings = settings;
    if (mode === 'retry') return;
    this.#storedIds = new Set(events.map((event) => event.id));
    if (mode === 'clear') return;
    const count = events.length;
    this.#trim();
    if (count !== this.#events.length) this.#save();
  }
  #beforeChange() {
    // A recovered writer must reconcile pending edits before replacing the shared snapshot.
    if (this.#failed) this.retry();
    else this.#load();
  }
  get settings() {
    return { ...this.#settings };
  }
  get persistent() {
    return !!this.storage && !this.#failed;
  }
  configure(enabled: boolean, days = this.#settings.days, limit = this.#settings.limit) {
    if (!valid({ enabled, days, limit })) throw new RangeError('Invalid retention settings');
    this.#beforeChange();
    this.#settings = { enabled, days, limit };
    this.#settingsPending = true;
    this.#trim();
    this.#save();
  }
  clear() {
    this.#load('clear');
    this.#events = [];
    this.#save();
  }
  #trim() {
    const since = Date.now() - this.#settings.days * day;
    this.#events = this.#events
      .filter((e) => e.at >= since)
      .sort((a, b) => a.at - b.at)
      .slice(-this.#settings.limit);
  }
  #save() {
    try {
      if (!this.storage || this.#failed) return;
      this.storage.setItem(this.#key, JSON.stringify({ ...this.#settings, events: this.#events }));
      this.#storedIds = new Set(this.#events.map((event) => event.id));
      this.#settingsPending = false;
      this.#discardInvalid = false;
      this.#failed = false;
    } catch {
      this.#failed = true;
    }
  }
  retry(storage?: ReviewStorage) {
    if (storage) this.storage = storage;
    if (!this.storage) return;
    const pending = this.#events;
    const settings = this.#settings;
    this.#load('retry');
    if (this.#failed) return;
    // Keep deletions on either side, and merge only genuinely new events.
    const retained = new Set(pending.map((event) => event.id));
    this.#events = this.#events.filter(
      (event) => !this.#storedIds.has(event.id) || retained.has(event.id),
    );
    this.#combine(pending.filter((event) => !this.#storedIds.has(event.id)));
    if (this.#failed) {
      this.#events = pending;
      // A readable opt-out still applies when the merged write fails.
      this.#settings = { ...settings, enabled: settings.enabled && this.#settings.enabled };
    }
  }
  record(key: string, event: ProgressEvent, at: number) {
    if (!this.#settings.enabled) return;
    this.#beforeChange();
    if (!this.#settings.enabled || !this.ids.has(key)) return;
    if (!Number.isSafeInteger(at) || at < 0 || at > 8640000000000000)
      throw new RangeError('Invalid event time');
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
      n.toString(16).padStart(2, '0'),
    ).join('');
    this.#events.push({
      id,
      key,
      at,
      type: event.type,
      assisted: event.type !== 'hint' && event.assisted,
    });
    this.#trim();
    this.#save();
  }
  entries() {
    this.#load();
    const length = this.#events.length;
    this.#trim();
    if (length !== this.#events.length) this.#save();
    return this.#events.map((e) => ({ ...e }));
  }
  merge(rows: readonly LearningEvent[]) {
    this.#beforeChange();
    this.#combine(rows);
  }
  #combine(rows: readonly LearningEvent[]) {
    const byId = new Map(this.#events.map((e) => [e.id, e]));
    for (const e of readEvents(rows, this.ids)) if (!byId.has(e.id)) byId.set(e.id, e);
    this.#events = [...byId.values()];
    this.#trim();
    this.#save();
  }
  summary(now = Date.now()) {
    return summarizeLearningEvents(this.entries(), now);
  }
}

export function summarizeLearningEvents(events: readonly LearningEvent[], now: number) {
  let attempts = 0,
    independent = 0,
    hints = 0,
    repeat = 0,
    followups = 0;
  const failed = new Set<string>();
  for (const event of events) {
    if (event.at > now) continue;
    const recent = event.at >= now - 7 * day;
    if (event.type === 'hint') {
      if (recent) hints++;
      continue;
    }
    if (recent) {
      attempts++;
      if (event.type === 'correct' && !event.assisted) independent++;
      if (failed.has(event.key)) {
        followups++;
        if (event.type === 'incorrect') repeat++;
      }
    }
    if (event.type === 'incorrect') failed.add(event.key);
    else failed.delete(event.key);
  }
  return {
    attempts,
    hints,
    independentRate: attempts ? independent / attempts : null,
    recurrenceRate: followups ? repeat / followups : null,
  };
}
