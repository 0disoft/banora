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
  ko: boolean,
  signal: AbortSignal,
  storage: () => ReviewStorage | undefined,
  refresh: (reviewChanged?: boolean) => void,
) {
  const t = (en: string, kr: string) => (ko ? kr : en);
  const details = document.createElement('details');
  details.id = 'lesson-learning-tools';
  details.innerHTML = `<summary>${t('Personal backup and learning history', '개인 백업과 학습 이력')}</summary>
 <p>${t('For this lesson only. Submit the ordinary progress file to your teacher. Restoring merges progress. Choose whether to replace the schedule and unfinished queue.', '이 교재 전용입니다. 교사에게는 일반 풀이 기록을 제출하세요. 복원할 때 진도는 병합되며 복습 설정과 대기열 교체 여부는 직접 선택합니다.')}</p>
 <div><button id="lesson-backup-export">${t('Download personal backup', '개인 백업 다운로드')}</button>
 <label><input type="checkbox" id="lesson-backup-review"> ${t('Replace review state', '복습 상태 교체')}</label>
 <label><input type="checkbox" id="lesson-backup-history"> ${t('Merge saved events', '저장된 이력 병합')}</label>
 <button id="lesson-backup-import">${t('Restore backup', '백업 복원')}</button>
 <input type="file" id="lesson-backup-file" hidden accept=".json,application/json"></div>
 <p>${t('Event history is optional. Backups include retained events. Turning recording off keeps earlier events until expiry or deletion.', '이력 기록은 선택 사항이며 보관 중인 이력은 백업에 포함됩니다. 기록을 꺼도 기존 이력은 만료 또는 삭제할 때까지 남습니다.')}</p>
 <div><label><input type="checkbox" id="lesson-events"> ${t('Record events', '이력 기록')}</label>
 <label>${t('Days', '보관 일수')} <input type="number" min="1" max="365" id="lesson-days"></label>
 <label>${t('Event limit', '최대 건수')} <input type="number" min="1" max="1000" id="lesson-limit"></label>
 <button id="lesson-clear-events">${t('Delete history', '이력 삭제')}</button></div>
 <p id="lesson-statistics"></p><button id="lesson-share-counts" hidden></button>
 <button id="lesson-recover">${t('Retry storage and merge progress', '저장소 재연결 및 진도 병합')}</button>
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
  function sync() {
    enabled.checked = history.settings.enabled;
    days.value = String(history.settings.days);
    limit.value = String(history.settings.limit);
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
    n === null ? t('not measured', '미측정') : Math.round(n * 100) + '%';
  const share = get('share-counts');
  share.textContent = t(
    'Download event counts for teacher (no dates or event IDs)',
    '교사용 이력 집계 다운로드 (날짜·이벤트 ID 제외)',
  );
  function render() {
    download.disabled = restore.disabled = busy;
    const info = history.summary();
    share.hidden = !publication?.assignmentId;
    share.disabled = busy || !history.entries().length;
    get('statistics').textContent =
      t('Last 7 days', '최근 7일') +
      ' · ' +
      t('Attempts ', '풀이 ') +
      info.attempts +
      ' · ' +
      t('Hints ', '힌트 ') +
      info.hints +
      ' · ' +
      t('Independent solves ', '독립 해결률 ') +
      percent(info.independentRate) +
      ' · ' +
      t('Repeated errors ', '재발률 ') +
      percent(info.recurrenceRate);
    const risk = !store.persistent || !session.persistent || !history.persistent;
    recover.hidden = !risk;
    recover.disabled = busy || (!store.persistent && !store.recover);
    const stamp = store.lastSavedAt;
    return [
      risk ? t('Back up now', '백업 필요') : t('Local storage available', '로컬 저장 가능'),
      stamp
        ? t('Last progress write ', '마지막 진도 저장 ') +
          new Date(stamp).toLocaleString(ko ? 'ko' : 'en')
        : '',
      !history.persistent && history.settings.enabled
        ? t('History in memory', '이력은 메모리에 보관 중')
        : '',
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
        notice.textContent = t(
          'Operation failed. Check the lesson, file or storage.',
          '교재, 파일 또는 저장소를 확인하세요. 작업에 실패했습니다.',
        );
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
      return t('Event count download started.', '이력 집계 다운로드를 시작했습니다.');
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
      return t('Personal backup download started.', '개인 백업 다운로드를 시작했습니다.');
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
      return (
        t('Backup restored. Skipped conflicting entries ', '백업 복원 완료. 충돌로 제외한 항목 ') +
        result.skipped
      );
    });
  };
  recover.onclick = () =>
    void run(async () => {
      if (!store.persistent) await store.recover?.();
      signal.throwIfAborted();
      if (!session.persistent || !history.persistent) session.retryStorage(storage());
      if (!store.persistent || !session.persistent || !history.persistent) throw Error();
      return t('Storage recovered.', '저장소 복구 완료.');
    });
  for (const control of [enabled, days, limit])
    control.onchange = () => {
      try {
        history.configure(enabled.checked, days.valueAsNumber, limit.valueAsNumber);
        notice.textContent = '';
      } catch {
        sync();
        notice.textContent = t(
          'Use 1–365 days and 1–1000 events.',
          '1~365일, 1~1000건 범위로 입력하세요.',
        );
      }
      refresh();
    };
  get('clear-events').onclick = () => {
    if (window.confirm(t('Delete retained events?', '보관한 이력을 삭제할까요?'))) {
      history.clear();
      refresh();
    }
  };
  return render;
}
