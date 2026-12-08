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

const main = document.querySelector<HTMLElement>('#lesson')!;
const preview = main.hasAttribute('data-preview');
const locale = document.documentElement.lang === 'ko' ? 'ko' : 'en';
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
  tooLarge: ko
    ? '이 수업의 풀이 기록 저장 한도에 도달했습니다.'
    : 'This course has reached its progress storage limit.',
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

function loadData<T>(id: string): T | undefined {
  const node = document.getElementById(id);
  if (!node) return;
  const data = JSON.parse(node.textContent ?? '') as T;
  node.remove();
  return data;
}

async function showLesson(lesson: CourseLesson, learning?: CourseLearning) {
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
  const learner = new CourseProgressStore(scope, preview, publication);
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
    preview || publication
      ? []
      : all.flatMap((key) => {
          const old = previousEdition(key);
          const { chapter, puzzle, fingerprint } = key;
          return old ? [{ chapter, puzzle, fingerprint, replicas: [old] }] : [];
        });
  if (all.length && !preview) await learner.refresh(historical);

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
      '#lesson-actions{display:flex;flex-wrap:wrap;gap:.6rem;margin-top:.8rem}',
      '@media print{#lesson-nav,#lesson-score,#lesson-progress{display:none}main{padding:0}}',
    ].join(''),
  );
  document.head.append(style);
  document.title = lesson.title;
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
  progressPanel.append(review, ...(preview ? [] : [actions, history]), storage, notice);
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

  function renderProgress() {
    const items = learner.items();
    const now = Date.now();
    const rows = all.map((entry) => {
      const info = progressSummary(items.get(progressKey(entry)));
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
    const focus = (document.activeElement as HTMLElement | null)?.dataset.reviewKey;
    let restoreFocus: HTMLButtonElement | undefined;
    list.replaceChildren(
      ...rows.map(({ entry, reason }) => {
        const item = element('li');
        const button = element('button', entry.label + ' · ' + reason);
        button.dataset.reviewKey = progressKey(entry);
        if (button.dataset.reviewKey === focus) restoreFocus = button;
        button.addEventListener('click', () => {
          chapterSelect.selectedIndex = entry.chapterIndex;
          showChapter(entry.itemIndex);
          name.focus();
        });
        item.append(button);
        return item;
      }),
    );
    restoreFocus?.focus();
    if (active) {
      const result = progressSummary(items.get(progressKey(active)));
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
    storage.textContent = preview ? text.preview : learner.persistent ? '' : text.local;
  }

  function record(key: PuzzleProgressKey, event: ProgressEvent) {
    void learner.record(key, event, Date.now()).then(
      () => {
        renderProgress();
      },
      () => {
        notice.textContent = text.tooLarge;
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
    try {
      const json = await learner.export(archive ? undefined : keys);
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
      notice.textContent = text.tooLarge;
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
  const lifecycle = new AbortController();
  if (all.length && !preview)
    window.addEventListener(
      'focus',
      () => {
        void learner.refresh(historical).then(renderProgress, () => {
          notice.textContent = text.tooLarge;
        });
      },
      { signal: lifecycle.signal },
    );
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    lifecycle.abort();
    clearInterval(timer);
    view?.dispose();
    learner.close();
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  });
  renderProgress();
  showChapter();
}

void (async () => {
  try {
    const lesson = loadData<CourseLesson>('lesson-data');
    if (!lesson) throw new TypeError('Invalid lesson');
    await showLesson(lesson, loadData<CourseLearning>('lesson-learning'));
  } catch {
    main.replaceChildren(element('p', text.unable));
  }
})();
