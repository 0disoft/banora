import type { CourseLearning, CourseLesson } from './course.js';
import { isCourseLineage } from './course-lineage.js';
import { coursePublicationScope, isCoursePublication } from './course-publication.js';
import {
  archiveSchema,
  COURSE_ARCHIVE_LIMITS,
  legacyProgress,
  mergeCourseProgress,
  parseCourseProgress,
  progressKey,
  progressSummary,
} from './course-progress.js';
import type { ProgressEvent, PuzzleProgress, PuzzleProgressKey } from './course-progress.js';
import { CourseProgressStore } from './course-progress-store.js';
import { mountPuzzle } from './puzzle-view.js';
import { mountViewer } from './viewer.js';

import { mountLearningControls } from './course-learning-controls.js';
import { CourseReviewSession } from './course-review-session.js';
import type {
  ReviewPolicy,
  ReviewStorage,
  ReviewMode,
  ReviewSize,
} from './course-review-session.js';
import type { CoursePublication } from './course-publication.js';
export interface CoursePlayerSettings {
  readonly locale?: 'en' | 'ko';
  readonly preview?: boolean;
  readonly reviewPolicy?: ReviewPolicy;
  readonly reviewStore?: ReviewStorage;
  readonly progressStore?: (scope: string, publication?: CoursePublication) => CoursePlayerStore;
  readonly onProgress?: (
    key: PuzzleProgressKey,
    event: ProgressEvent,
    item: PuzzleProgress,
  ) => void;
}
export type CoursePlayerStore = Pick<
  CourseProgressStore,
  'persistent' | 'refresh' | 'record' | 'merge' | 'export' | 'close'
> &
  Partial<Pick<CourseProgressStore, 'recover' | 'lastSavedAt'>> & {
    items(): ReadonlyMap<string, PuzzleProgress>;
  };
export async function showLesson(
  main: HTMLElement,
  lesson: CourseLesson,
  learning: CourseLearning | undefined,
  settings: CoursePlayerSettings,
  signal: AbortSignal,
  offline = false,
) {
  const { preview = false, locale = 'en' } = settings;
  if (signal.aborted) return;
  const ko = locale === 'ko';
  const text = {
    chapter: ko ? '장' : 'Chapter',
    item: ko ? '자료' : 'Material',
    diagram: ko ? '도해' : 'Diagram',
    puzzle: ko ? '퍼즐' : 'Puzzle',
    move: ko ? '수' : 'Move',
    unable: ko ? '수업 자료를 열 수 없습니다.' : 'Could not open the lesson.',
    local: ko
      ? '이 페이지를 여는 동안에만 풀이 기록을 보관합니다. 계속 사용하려면 기록을 다운로드하세요.'
      : 'Progress is kept while this page is open. Download a copy to keep it.',
    preview: ko
      ? '미리보기를 닫으면 이 풀이 기록이 사라집니다.'
      : 'Progress is cleared when you close the preview.',
    solved: ko ? '정답' : 'Solved',
    incorrect: ko ? '오답' : 'Incorrect',
    hints: ko ? '힌트' : 'Hints',
    review: ko ? '복습 목록' : 'Review list',
    due: ko ? '복습 가능' : 'ready to review',
    mistake: ko ? '오답 복습' : 'Review mistake',
    assisted: ko ? '힌트 사용' : 'Hint used',
    unseen: ko ? '새 문제' : 'New puzzle',
    historical: ko ? '이전 풀이 기록' : 'Previous progress',
    import: ko ? '풀이 기록 가져오기' : 'Import progress',
    export: ko ? '풀이 기록 다운로드' : 'Download progress',
    archive: ko ? '모든 개정판 기록 다운로드' : 'Download all editions',
    invalid: ko
      ? '풀이 기록을 열 수 없습니다. 같은 수업의 기록 파일인지 확인하세요.'
      : 'Could not import progress. Check that the file belongs to this course.',
    refreshFailed: ko
      ? '풀이 기록을 새로 불러오지 못했습니다. 이전 기록을 표시합니다.'
      : 'Could not refresh progress. Showing previous results.',
    writeFailed: ko ? '풀이 기록을 저장하지 못했습니다.' : 'Could not save this attempt.',
    tooLarge: ko
      ? '이 수업의 풀이 기록 저장 한도에 도달했습니다.'
      : 'This course has reached its progress storage limit.',
    exportFailed: ko ? '풀이 기록을 내보내지 못했습니다.' : 'Could not export progress.',
    downloadFailed: ko
      ? '풀이 기록 다운로드를 시작하지 못했습니다.'
      : 'Could not start the progress download.',
    exported: ko ? '풀이 기록 다운로드를 시작했습니다.' : 'Progress download started.',
  };

  const digest = /^[a-f0-9]{64}$/;
  const calendar = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });

  function element<Tag extends keyof HTMLElementTagNameMap>(
    tag: Tag,
    value = '',
  ): HTMLElementTagNameMap[Tag] {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  }

  function selector(id: string, value: string) {
    const label = element('label', value);
    const select = element('select');
    select.id = id;
    label.append(select);
    return { label, select };
  }

  if (
    lesson.schemaVersion !== 'banora.course-lesson/v1' ||
    !digest.test(lesson.version) ||
    !lesson.chapters.length
  )
    throw new TypeError('Invalid lesson');
  if (
    learning &&
    ((learning.schemaVersion !== 'banora.course-learning/v1' &&
      learning.schemaVersion !== 'banora.course-learning/v2') ||
      (learning.schemaVersion === 'banora.course-learning/v2' &&
        !isCoursePublication(learning.publication)) ||
      (learning.lineage !== undefined && !isCourseLineage(learning.lineage)) ||
      learning.fingerprints.length !== lesson.chapters.length ||
      lesson.chapters.some(({ puzzles }, index) => {
        const hashes = learning.fingerprints[index];
        return (
          !Array.isArray(hashes) ||
          hashes.length !== puzzles.length ||
          hashes.some((hash: unknown) => typeof hash !== 'string' || !digest.test(hash))
        );
      }))
  )
    throw new TypeError('Invalid lesson progress identities');

  const lessonPuzzles = lesson.chapters.map((chapter, index) =>
    chapter.puzzles.map((puzzle, offset) => ({
      chapter: chapter.id,
      puzzle: puzzle.id,
      fingerprint: learning?.fingerprints[index]?.[offset] ?? lesson.version,
      label: chapter.title + ' · ' + puzzle.title,
      chapterIndex: index,
      itemIndex: chapter.positions.length + offset,
    })),
  );
  const all = lessonPuzzles.flat();
  const keys = new Set(all.map(progressKey));
  const publication = learning?.publication;
  const legacyEdition = 'edition:' + lesson.version;
  const scope = publication
    ? coursePublicationScope(publication)
    : (learning?.lineage ?? legacyEdition);

  const learner =
    (!preview && settings.progressStore?.(scope, publication)) ||
    new CourseProgressStore(scope, preview, publication);
  if (signal.aborted) {
    learner.close();
    return;
  }
  signal.addEventListener('abort', () => learner.close(), { once: true });
  let reviewStorage: ReviewStorage | undefined;
  if (!preview) {
    reviewStorage = settings.reviewStore;
    if (!reviewStorage && !settings.progressStore)
      try {
        reviewStorage = localStorage;
      } catch {
        /* memory only */
      }
  }
  const session = new CourseReviewSession(
    scope + '/' + lesson.version,
    all,
    reviewStorage,
    settings.reviewPolicy,
    scope,
  );

  function previousEdition(key: PuzzleProgressKey) {
    try {
      return legacyProgress(
        localStorage.getItem(
          'banora.lesson/v1/' + lesson.version + '/' + key.chapter + '/' + key.puzzle,
        ),
        lesson.version,
      );
    } catch {
      return;
    }
  }
  const historical =
    preview || publication || settings.progressStore
      ? []
      : all.flatMap((key) => {
          const old = previousEdition(key);
          const { chapter, puzzle, fingerprint } = key;
          return old ? [{ chapter, puzzle, fingerprint, replicas: [old] }] : [];
        });
  if (all.length && !preview) await learner.refresh(historical);

  if (signal.aborted) return;
  const style = element(
    'style',
    [
      'html{color-scheme:light;background:#f5f3eb;color:#223329}',
      'body{margin:0;font:16px system-ui,sans-serif}',
      'main{max-width:58rem;margin:0 auto;padding:clamp(1rem,4vw,3rem)}',
      'h1{font-family:Georgia,serif;font-size:clamp(2rem,6vw,3rem);margin:0 0 1.4rem}',
      'h1,h2,p,button{overflow-wrap:anywhere}',
      '#lesson-nav{display:grid;gap:.85rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));margin:0 0 1.4rem}',
      '#lesson-nav label{display:grid;gap:.35rem;font-weight:600}',
      '#lesson-nav select,#lesson-actions button,#lesson-review button{min-height:2.75rem;padding:.35rem .55rem;font:inherit;color:inherit;background:#fff;border:1px solid #819184;border-radius:.3rem}',
      '#lesson-nav select{width:100%}button,summary{cursor:pointer}',
      ':focus-visible{outline:3px solid #377255;outline-offset:2px}',
      '#lesson-comment{white-space:pre-wrap;line-height:1.6}',
      '#lesson-score,#lesson-storage,#lesson-transfer{color:#395342}',
      '#lesson-progress{border-top:1px solid #a6ad9a;padding-top:1rem;margin-top:1.5rem}',
      '#lesson-review summary{font-weight:600}#lesson-review ol{padding-inline-start:1.6rem}',
      '#lesson-review li{margin:.4rem 0}#lesson-review button{text-align:start}',
      '#lesson-practice{display:flex;gap:.5rem;align-items:center;flex-wrap:wrap;margin-top:1rem}#lesson-practice p{flex-basis:100%;margin:0}#lesson-practice select,#lesson-practice button{font:inherit;min-height:2.5rem}',
      '#lesson-actions{display:flex;flex-wrap:wrap;gap:.6rem;margin-top:.8rem}',
      '#lesson-learning-tools{margin:1rem 0}#lesson-learning-tools summary{font-weight:600}#lesson-learning-tools div{display:flex;flex-wrap:wrap;align-items:center;gap:.75rem}#lesson-learning-tools button{font:inherit;min-height:2.6rem}#lesson-learning-tools input[type=number]{width:5rem;font:inherit}',
      '@media print{#lesson-nav,#lesson-score,#lesson-progress{display:none}main{padding:0}}',
    ].join(''),
  );
  if (offline) {
    document.head.append(style);
    document.title = lesson.title;
  } else main.before(style);
  signal.addEventListener('abort', () => style.remove(), { once: true });
  const heading = element('h1', lesson.title);
  const nav = element('div');
  nav.id = 'lesson-nav';
  const { label: chapterLabel, select: chapterSelect } = selector('lesson-chapter', text.chapter);
  const { label: itemLabel, select: itemSelect } = selector('lesson-item', text.item);
  nav.append(chapterLabel, itemLabel);
  const name = element('h2');
  name.tabIndex = -1;
  const display = element('div');
  display.id = 'lesson-display';
  const comment = element('p');
  comment.id = 'lesson-comment';
  const score = element('p');
  score.id = 'lesson-score';
  score.setAttribute('role', 'status');
  const progressPanel = element('section');
  progressPanel.id = 'lesson-progress';
  const storage = element('p');
  storage.id = 'lesson-storage';
  const review = element('details');
  review.id = 'lesson-review';
  const summary = element('summary');
  const list = element('ol');
  review.append(summary, list);
  const actions = element('div');
  actions.id = 'lesson-actions';
  const exportButton = element('button', text.export);
  exportButton.id = 'lesson-progress-export';
  const archiveButton = element('button', text.archive);
  archiveButton.id = 'lesson-progress-archive';
  const importButton = element('button', text.import);
  importButton.id = 'lesson-progress-import';
  const upload = element('input');
  upload.id = 'lesson-progress-file';
  upload.type = 'file';
  upload.accept = '.json,application/json';
  upload.hidden = true;
  const notice = element('p');
  notice.id = 'lesson-transfer';
  notice.setAttribute('role', 'status');
  const history = element('details');
  history.hidden = true;
  history.id = 'lesson-progress-history';
  const historySummary = element('p');
  history.append(element('summary', text.historical), historySummary);
  let historicalItems: readonly PuzzleProgress[] = [];
  actions.append(exportButton, ...(publication ? [] : [archiveButton]), importButton, upload);
  const practice = element('section');
  practice.id = 'lesson-practice';
  const policy = selector('lesson-policy', ko ? '복습 주기 ' : 'Schedule ');
  policy.select.add(new Option(ko ? '기본' : 'Classic', 'classic'));
  policy.select.add(new Option(ko ? '숙련도별' : 'Adaptive', 'adaptive'));
  policy.select.value = session.policy;
  const mode = selector('lesson-mode', ko ? '복습 대상 ' : 'Review ');
  for (const [value, title] of [
    ['today', ko ? '오늘의 복습' : 'Today'],
    ['mistakes', ko ? '오답만' : 'Mistakes'],
    ['hints', ko ? '힌트 사용' : 'Hinted'],
  ] as const)
    mode.select.add(new Option(title, value));
  const size = selector('lesson-size', ko ? '문제 수 ' : 'Puzzles ');
  for (const n of [5, 10, 20]) size.select.add(new Option(String(n), String(n)));
  size.select.value = String(session.size);
  mode.select.value = session.mode;
  const start = element('button', ko ? '시작' : 'Start');
  start.id = 'lesson-start';
  const resume = element('button', ko ? '이어하기' : 'Resume');
  resume.id = 'lesson-resume';
  const end = element('button', ko ? '세션 종료' : 'End session');
  end.id = 'lesson-end';
  const status = element('p');
  status.id = 'lesson-session';
  status.setAttribute('role', 'status');
  const mastery = element('p');
  mastery.id = 'lesson-mastery';
  practice.append(policy.label, mode.label, size.label, start, resume, end, status, mastery);
  progressPanel.append(review, practice, ...(preview ? [] : [actions, history]), storage, notice);
  const identity =
    publication &&
    element(
      'p',
      publication.assignmentId
        ? `${ko ? '과제 ID' : 'Assignment ID'} ${publication.assignmentId}`
        : ko
          ? '개인 연습'
          : 'Private practice',
    );
  if (identity) identity.style.overflowWrap = 'anywhere';
  main.replaceChildren(
    heading,
    ...(identity ? [identity] : []),
    nav,
    name,
    display,
    comment,
    score,
    progressPanel,
  );
  progressPanel.hidden = !all.length;
  let view: { dispose(): void } | undefined;
  let active: PuzzleProgressKey | undefined;
  let downloadUrl: string | undefined;

  let writing = 0;
  const nodes = new Map<string, HTMLLIElement>();
  const entries = new Map(all.map((entry) => [progressKey(entry), entry]));
  let completed = false,
    empty = false;
  const learningTools = preview
    ? undefined
    : mountLearningControls(
        progressPanel,
        session,
        learner,
        publication,
        ko,
        signal,
        () => settings.reviewStore ?? (settings.progressStore ? undefined : localStorage),
        (reviewChanged) => {
          if (reviewChanged) {
            policy.select.value = session.policy;
            mode.select.value = session.mode;
            size.select.value = String(session.size);
            completed = false;
            empty = false;
          }
          renderProgress();
        },
      );
  function openReview() {
    const next = session.pending[0];
    const entry = next && entries.get(next);
    if (!entry) return;
    chapterSelect.selectedIndex = entry.chapterIndex;
    showChapter(entry.itemIndex);
    name.focus();
  }
  start.onclick = () => {
    if (session.pending.length) return;
    completed = false;
    empty = !session.start(
      mode.select.value as ReviewMode,
      Number(size.select.value) as ReviewSize,
      learner.items(),
    ).length;
    if (!empty) openReview();
    else renderProgress();
  };
  resume.onclick = openReview;
  end.onclick = () => {
    session.clear();
    completed = false;
    empty = false;
    renderProgress();
  };
  policy.select.onchange = () => {
    session.policy = policy.select.value as ReviewPolicy;
    renderProgress();
  };
  function renderProgress() {
    if (signal.aborted) return;
    const pending = session.pending;
    start.disabled = !!writing || !!pending.length;
    mode.select.disabled = size.select.disabled = !!pending.length;
    resume.hidden = end.hidden = !pending.length;
    resume.textContent =
      active && pending[0] === progressKey(active)
        ? ko
          ? '현재 문제 다시 시작'
          : 'Restart current puzzle'
        : ko
          ? '이어하기'
          : 'Resume';
    status.textContent = pending.length
      ? (ko ? '남은 문제 ' : 'Remaining ') + pending.length
      : completed
        ? ko
          ? '복습 완료'
          : 'Session complete'
        : empty
          ? ko
            ? '복습할 문제가 없습니다.'
            : 'No puzzles to review.'
          : '';
    mastery.textContent = '';

    const items = learner.items();
    const now = Date.now();
    const rows = all.map((entry) => {
      const info = session.schedule(entry, items.get(progressKey(entry)));
      if (
        (info.last?.outcome === 'incorrect' && info.due! <= now) ||
        (info.due === undefined && info.incorrect)
      )
        return { entry, rank: 0, at: info.last?.at ?? 0, reason: text.mistake };
      if (info.hintAt > (info.last?.at ?? -1) && info.hintAt <= now)
        return { entry, rank: 0, at: info.hintAt, reason: text.assisted };
      if (info.due !== undefined && info.due <= now)
        return { entry, rank: 1, at: info.due, reason: text.due };
      if (info.due === undefined) {
        return info.correct
          ? { entry, rank: 3, at: 0, reason: text.historical }
          : { entry, rank: 2, at: 0, reason: text.unseen };
      }
      return { entry, rank: 4, at: info.due, reason: calendar.format(info.due) };
    });
    rows.sort((a, b) => a.rank - b.rank || (a.rank === 0 ? b.at - a.at : a.at - b.at));
    summary.textContent =
      text.review + ' · ' + rows.filter(({ rank }) => rank < 2).length + ' ' + text.due;
    const focused =
      main.getRootNode() instanceof ShadowRoot
        ? (main.getRootNode() as ShadowRoot).activeElement
        : document.activeElement;
    let cursor = list.firstElementChild;
    for (const { entry, reason } of rows) {
      const key = progressKey(entry);
      let li = nodes.get(key);
      if (!li) {
        li = element('li');
        const button = element('button');
        button.dataset.reviewKey = key;
        button.onclick = () => {
          chapterSelect.selectedIndex = entry.chapterIndex;
          showChapter(entry.itemIndex);
          name.focus();
        };
        li.append(button);
        nodes.set(key, li);
      }
      const button = li.firstElementChild!;
      const caption = entry.label + ' · ' + reason;
      if (button.textContent !== caption) button.textContent = caption;
      const current = active && progressKey(active) === key;
      if (current && !button.hasAttribute('aria-current'))
        button.setAttribute('aria-current', 'true');
      else if (!current && button.hasAttribute('aria-current'))
        button.removeAttribute('aria-current');
      if (cursor === li) cursor = cursor.nextElementSibling;
      else list.insertBefore(li, cursor);
    }
    if (focused instanceof HTMLElement && list.contains(focused) && !focused.matches(':focus'))
      focused.focus({ preventScroll: true });
    if (active) {
      const item = items.get(progressKey(active));
      const result = progressSummary(item);
      if (session.policy === 'adaptive') {
        const state = session.mastery(active, item);
        mastery.textContent =
          (ko ? '독립 해결 연속 ' : 'Independent streak ') +
          state.streak +
          (ko ? ' · 단계 ' : ' · Stage ') +
          state.stage;
      }
      score.textContent =
        text.solved +
        ' ' +
        result.correct +
        ' · ' +
        text.incorrect +
        ' ' +
        result.incorrect +
        ' · ' +
        text.hints +
        ' ' +
        result.hints;
    }
    renderStorage();
  }

  function renderStorage() {
    storage.textContent = preview
      ? text.preview
      : !learner.persistent
        ? text.local
        : session.persistent
          ? ''
          : ko
            ? '복습 단계와 세션은 현재 페이지에서만 유지됩니다.'
            : 'Review stages and sessions are kept only while this page is open.';
    if (learningTools)
      storage.textContent = [storage.textContent, learningTools()].filter(Boolean).join(' · ');
  }

  // A second attempt can arrive before the store commits the first one.
  // Chain their mastery snapshots in the same order as the serialized writes.
  let writeWarning: Text | undefined;
  const pendingWrites = new Map<string, { count: number; before: PuzzleProgress | undefined }>();
  function record(key: PuzzleProgressKey, event: ProgressEvent) {
    const id = progressKey(key);
    const batch = pendingWrites.get(id) ?? { count: 0, before: learner.items().get(id) };
    pendingWrites.set(id, batch);
    batch.count++;
    function finishWrite() {
      writing--;
      if (--batch.count === 0) pendingWrites.delete(id);
    }
    writing++;
    start.disabled = true;
    // A host store can throw before returning its promise. Keep submission
    // synchronous so an export in the same turn still queues behind this write.
    let write: Promise<void>;
    try {
      write = learner.record(key, event, Date.now());
    } catch (error) {
      write = Promise.reject(error);
    }
    void write.then(
      () => {
        finishWrite();
        if (signal.aborted) return;
        writeWarning?.remove();
        writeWarning = undefined;
        const item = learner.items().get(id);
        if (item) {
          const inSession = session.pending[0] === id;
          session.record(key, event, batch.before, item);
          batch.before = item;
          completed = inSession && !session.pending.length;
          empty = false;
        }
        renderProgress();
        if (item && settings.onProgress)
          settings.onProgress({ ...key }, { ...event }, structuredClone(item));
      },
      (error: unknown) => {
        finishWrite();
        if (signal.aborted) return;
        writeWarning = document.createTextNode(
          error instanceof RangeError ? text.tooLarge : text.writeFailed,
        );
        notice.replaceChildren(writeWarning);
        renderProgress();
      },
    );
  }

  function showItem() {
    view?.dispose();
    view = undefined;
    active = undefined;
    display.replaceChildren();
    comment.textContent = '';
    score.textContent = '';
    const chapterIndex = chapterSelect.selectedIndex;
    const chapter = lesson.chapters[chapterIndex]!;
    const index = itemSelect.selectedIndex;
    name.textContent = itemSelect.options[index]!.text;
    const diagram = chapter.positions[index];
    if (diagram) {
      renderProgress();
      comment.textContent = diagram.comment;
      view = mountViewer(display, {
        sgf: diagram.sgf,
        editable: false,
        comments: false,
        variations: false,
        locale,
      });
      return;
    }
    const offset = index - chapter.positions.length;
    const puzzle = chapter.puzzles[offset]!;
    // Store only the identity fields in the progress file.
    const {
      chapter: chapterId,
      puzzle: puzzleId,
      fingerprint,
    } = lessonPuzzles[chapterIndex]![offset]!;
    const key = { chapter: chapterId, puzzle: puzzleId, fingerprint };
    active = key;
    let assisted = false;
    renderProgress();
    view = mountPuzzle(display, {
      definition: puzzle,
      locale,
      onEvent(event) {
        if (event.type === 'hint') {
          assisted = true;
          record(key, { type: 'hint' });
        } else if (event.type === 'restart') {
          assisted = false;
        } else if (event.answer.outcome === 'correct' || event.answer.outcome === 'incorrect') {
          record(key, { type: event.answer.outcome, assisted });
        }
      },
    });
  }

  function showChapter(index = 0) {
    const chapter = lesson.chapters[chapterSelect.selectedIndex]!;
    itemSelect.replaceChildren(
      ...chapter.positions.map(
        ({ caption, moveNumber }) =>
          new Option(
            caption ||
              (ko
                ? moveNumber + text.move + ' ' + text.diagram
                : text.diagram + ' · ' + text.move + ' ' + moveNumber),
          ),
      ),
      ...chapter.puzzles.map(({ title }) => new Option(text.puzzle + ' · ' + title)),
    );
    itemSelect.selectedIndex = index;
    showItem();
  }

  async function downloadProgress(archive: boolean) {
    let json: string;
    try {
      json = await learner.export(archive ? undefined : keys);
    } catch (error) {
      if (!signal.aborted)
        notice.textContent = error instanceof RangeError ? text.tooLarge : text.exportFailed;
      return;
    } finally {
      if (!signal.aborted) renderStorage();
    }
    if (signal.aborted) return;
    try {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      downloadUrl = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const link = element('a');
      link.href = downloadUrl;
      link.download = archive
        ? 'all-editions.banora-lesson-progress.json'
        : 'lesson.banora-lesson-progress.json';
      link.click();
      notice.textContent = text.exported;
    } catch {
      notice.textContent = text.downloadFailed;
    }
  }
  exportButton.addEventListener('click', () => void downloadProgress(false));
  archiveButton.addEventListener('click', () => void downloadProgress(true));
  importButton.addEventListener('click', () => upload.click());
  upload.addEventListener('change', async () => {
    const file = upload.files?.[0];
    upload.value = '';
    if (!file) return;
    importButton.disabled = true;
    notice.textContent = '';
    try {
      if (file.size > COURSE_ARCHIVE_LIMITS.bytes) throw new RangeError();
      const input = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (signal.aborted) return;
      const payload = parseCourseProgress(input);
      if (publication) {
        if (
          !payload.publication &&
          (payload.course === learning?.lineage || payload.course === legacyEdition)
        ) {
          historicalItems = mergeCourseProgress(historicalItems, payload.items);
          const totals = historicalItems.reduce(
            (sum, item) => {
              const result = progressSummary(item);
              return {
                correct: sum.correct + result.correct,
                incorrect: sum.incorrect + result.incorrect,
                hints: sum.hints + result.hints,
              };
            },
            { correct: 0, incorrect: 0, hints: 0 },
          );
          historySummary.textContent = `${text.solved} ${totals.correct} · ${text.incorrect} ${totals.incorrect} · ${text.hints} ${totals.hints}`;
          history.hidden = false;
          history.open = true;
          notice.textContent = ko
            ? '이전 기록을 따로 표시했습니다. 이 과제의 집계에는 포함되지 않습니다.'
            : 'Previous progress is shown separately from this assignment.';
          return;
        }
      }
      if (payload.course !== scope || Boolean(payload.publication) !== Boolean(publication))
        throw new TypeError('Progress belongs to a different publication');
      const compatible = payload.items.filter((item) => keys.has(progressKey(item)));
      const archived = payload.schemaVersion === archiveSchema;
      const incoming = archived ? payload.items : compatible;
      if (incoming.length) await learner.merge(incoming);
      const skipped = payload.items.length - compatible.length;
      notice.textContent = archived
        ? ko
          ? `일치한 문제 ${compatible.length}개 · 다른 개정판 문제 ${skipped}개 보관`
          : `${compatible.length} matching puzzles · ${skipped} kept for other editions`
        : ko
          ? `일치한 문제 ${compatible.length}개 · 건너뛴 문제 ${skipped}개`
          : `${compatible.length} matching puzzles · ${skipped} skipped`;
      renderProgress();
    } catch (error) {
      notice.textContent = error instanceof RangeError ? text.tooLarge : text.invalid;
    } finally {
      importButton.disabled = false;
    }
  });
  chapterSelect.replaceChildren(...lesson.chapters.map(({ title }) => new Option(title)));
  chapterSelect.addEventListener('change', () => showChapter());
  itemSelect.addEventListener('change', showItem);
  const timer = setInterval(renderProgress, 60_000);

  let refreshWarning: Text | undefined;
  async function refreshOnFocus() {
    try {
      await learner.refresh(historical);
    } catch (error) {
      if (signal.aborted) return;
      refreshWarning = document.createTextNode(
        error instanceof RangeError ? text.tooLarge : text.refreshFailed,
      );
      notice.replaceChildren(refreshWarning);
      return;
    }
    if (signal.aborted) return;
    refreshWarning?.remove();
    refreshWarning = undefined;
    renderProgress();
  }
  if (all.length && !preview)
    window.addEventListener('focus', () => void refreshOnFocus(), { signal });
  signal.addEventListener(
    'abort',
    () => {
      clearInterval(timer);
      view?.dispose();

      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    },
    { once: true },
  );
  renderProgress();
  showChapter();
  return session;
}
