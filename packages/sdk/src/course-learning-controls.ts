import { maxLearningEvents, maxRetentionDays } from './course-learning-limits.js';
import type { BanoraLocale } from './locale-codes.js';
import type { courseText } from './course-messages.js';
import { summarizeLearningEvents } from './course-learning-history.js';
import { learningSummary } from './course-growth.js';
import type { CoursePublication } from './course-publication.js';
import { learningBackupBytes } from './course-review-session.js';
import type { CourseReviewSession, ReviewStorage } from './course-review-session.js';
import type { CoursePlayerStore } from './course-player-view.js';

export function mountLearningControls(
  host: HTMLElement,
  session: CourseReviewSession,
  store: CoursePlayerStore,
  publication: CoursePublication | undefined,
  t: ReturnType<typeof courseText>,
  locale: BanoraLocale,
  signal: AbortSignal,
  storage: () => ReviewStorage | undefined,
  refresh: (reviewChanged?: boolean) => void,
) {
  const html = (key: Parameters<typeof t>[0]) =>
    t(key).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const details = document.createElement('details');
  details.id = 'lesson-learning-tools';
  details.innerHTML = `<summary>${html('Personal backup and learning history')}</summary>
 <p>${html('For this lesson only. Submit the ordinary progress file to your teacher. Restoring merges progress. Choose whether to replace the schedule and unfinished queue.')}</p>
 <div><button id="lesson-backup-export">${html('Download personal backup')}</button>
 <label><input type="checkbox" id="lesson-backup-review"> ${html('Replace review state')}</label>
 <label><input type="checkbox" id="lesson-backup-history"> ${html('Merge saved events')}</label>
 <button id="lesson-backup-import">${html('Restore backup')}</button>
 <input type="file" id="lesson-backup-file" hidden accept=".json,application/json"></div>
 <p>${html('Event history is optional. Backups include retained events. Turning recording off keeps earlier events until expiry or deletion.')}</p>
 <div><label><input type="checkbox" id="lesson-events"> ${html('Record events')}</label>
 <label>${html('Days')} <input type="number" min="1" max="${maxRetentionDays}" id="lesson-days"></label>
 <label>${html('Event limit')} <input type="number" min="1" max="${maxLearningEvents}" id="lesson-limit"></label>
 <button id="lesson-clear-events">${html('Delete history')}</button></div>
 <p id="lesson-statistics"></p><button id="lesson-share-counts" hidden></button>
 <button id="lesson-recover">${html('Retry storage and merge progress')}</button>
 <p id="lesson-backup-notice" role="status"></p>`;
  host.append(details);
  const get = <T extends HTMLElement = HTMLButtonElement>(name: string) =>
    details.querySelector<T>('#lesson-' + name)!;
  const input = (name: string) => get<HTMLInputElement>(name);
  const download = get('backup-export'),
    restore = get('backup-import'),
    file = input('backup-file'),
    recover = get('recover'),
    notice = get<HTMLElement>('backup-notice');
  const history = session.history;
  const enabled = input('events'),
    days = input('days'),
    limit = input('limit');
  let shown = history.settings;
  function sync() {
    shown = history.settings;
    enabled.checked = shown.enabled;
    days.value = String(shown.days);
    limit.value = String(shown.limit);
  }
  sync();
  let url: string | undefined,
    busy = false;
  signal.addEventListener(
    'abort',
    () => {
      if (url) URL.revokeObjectURL(url);
    },
    { once: true },
  );
  const percent = (n: number | null) =>
    n === null ? t('not measured') : Math.round(n * 100) + '%';
  const share = get('share-counts');
  share.textContent = t('Download event counts for teacher (no dates or event IDs)');
  function render() {
    download.disabled = restore.disabled = busy;
    const now = Date.now();
    const events = history.entries();
    const info = summarizeLearningEvents(events, now);
    share.hidden = !publication?.assignmentId;
    share.disabled = busy || !events.length;
    const current = history.settings;
    if (
      current.enabled !== shown.enabled ||
      current.days !== shown.days ||
      current.limit !== shown.limit
    )
      sync();
    get('statistics').textContent =
      t('Last 7 days') +
      ' · ' +
      t('Attempts ') +
      info.attempts +
      ' · ' +
      t('Hints ') +
      info.hints +
      ' · ' +
      t('Independent solves ') +
      percent(info.independentRate) +
      ' · ' +
      t('Repeated errors ') +
      percent(info.recurrenceRate);
    const risk = !store.persistent || !session.persistent || !history.persistent;
    recover.hidden = !risk;
    recover.disabled = busy || (!store.persistent && !store.recover);
    const stamp = store.lastSavedAt;
    return [
      risk ? t('Back up now') : t('Local storage available'),
      stamp ? t('Last progress write ') + new Date(stamp).toLocaleString(locale) : '',
      !history.persistent && history.settings.enabled ? t('History in memory') : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  async function run(job: () => Promise<string>) {
    if (busy || signal.aborted) return;
    busy = true;
    notice.textContent = '';
    render();
    try {
      const message = await job();
      if (!signal.aborted) notice.textContent = message;
    } catch {
      if (!signal.aborted)
        notice.textContent = t('Operation failed. Check the lesson, file or storage.');
    } finally {
      busy = false;
      if (!signal.aborted) refresh();
    }
  }
  share.onclick = () =>
    void run(async () => {
      if (!publication) throw Error();
      const text = learningSummary(publication, history.entries());
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'lesson.banora-learning-summary.json';
      link.click();
      return t('Event count download started.');
    });
  download.onclick = () =>
    void run(async () => {
      const progress = await store.export();
      signal.throwIfAborted();
      const text = session.exportBackup(progress);
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'personal.banora-learning-backup.json';
      link.click();
      return t('Personal backup download started.');
    });
  restore.onclick = () => file.click();
  file.onchange = () => {
    const selected = file.files?.[0];
    file.value = '';
    if (!selected) return;
    const review = input('backup-review').checked ? 'replace' : 'keep',
      include = input('backup-history').checked;
    void run(async () => {
      if (selected.size > learningBackupBytes) throw new RangeError();
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await selected.arrayBuffer());
      signal.throwIfAborted();
      const result = await session.restoreBackup(text, store, { review, history: include, signal });
      if (!signal.aborted && review === 'replace') refresh(true);
      return t('Backup restored. Skipped conflicting entries ') + result.skipped;
    });
  };
  recover.onclick = () =>
    void run(async () => {
      if (!store.persistent) await store.recover?.();
      signal.throwIfAborted();
      const recoveringReview = !session.persistent;
      if (recoveringReview || !history.persistent) {
        session.retryStorage(storage());
        if (!signal.aborted) {
          sync();
          if (recoveringReview && session.persistent) refresh(true);
        }
      }
      if (!store.persistent || !session.persistent || !history.persistent) throw Error();
      return t('Storage recovered.');
    });
  for (const control of [enabled, days, limit])
    control.onchange = () => {
      try {
        // An older checkbox must not opt the learner back in when changing a limit.
        history.entries();
        const current = history.settings;
        history.configure(
          control === enabled ? enabled.checked : current.enabled,
          control === days ? days.valueAsNumber : current.days,
          control === limit ? limit.valueAsNumber : current.limit,
        );
        sync();
        notice.textContent = '';
      } catch {
        sync();
        notice.textContent = t(`Use 1–${maxRetentionDays} days and 1–${maxLearningEvents} events.`);
      }
      refresh();
    };
  get('clear-events').onclick = () => {
    if (window.confirm(t('Delete retained events?'))) {
      history.clear();
      refresh();
    }
  };
  return render;
}
