import type { CourseLesson } from './course.js';
import type { PuzzleOutcome } from './puzzle-types.js';
import { mountPuzzle } from './puzzle-view.js';
import { mountViewer } from './viewer.js';

const main = document.querySelector<HTMLElement>('#lesson')!;
const payload = document.getElementById('lesson-data')!;
const locale = document.documentElement.lang === 'ko' ? 'ko' : 'en';
const ko = locale === 'ko';
const labels = {
  chapter: ko ? '장' : 'Chapter',
  item: ko ? '자료' : 'Material',
  diagram: ko ? '도해' : 'Diagram',
  puzzle: ko ? '퍼즐' : 'Puzzle',
  move: ko ? '수' : 'Move',
  unable: ko ? '수업 자료를 열 수 없습니다.' : 'Could not open the lesson.',
  local: ko
    ? '이 파일을 열어 둔 동안 풀이 결과를 보관합니다.'
    : 'Progress is available while this page is open.',
  solved: ko ? '정답' : 'Solved',
  incorrect: ko ? '오답' : 'Incorrect',
};

interface Progress {
  readonly correct: number;
  readonly incorrect: number;
}

const memory = new Map<string, Progress>();
let persistent = true;

function previous(key: string): Progress {
  if (persistent) {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (
        value &&
        Number.isSafeInteger(value.correct) &&
        value.correct >= 0 &&
        Number.isSafeInteger(value.incorrect) &&
        value.incorrect >= 0
      )
        return { correct: value.correct, incorrect: value.incorrect };
    } catch {
      persistent = false;
    }
  }
  return memory.get(key) ?? { correct: 0, incorrect: 0 };
}

function record(key: string, result: 'correct' | 'incorrect'): Progress {
  const before = previous(key);
  const after = { ...before, [result]: Math.min(before[result] + 1, Number.MAX_SAFE_INTEGER) };
  memory.set(key, after);
  if (persistent) {
    try {
      localStorage.setItem(key, JSON.stringify(after));
    } catch {
      persistent = false;
    }
  }
  return after;
}

function element<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  value = '',
): HTMLElementTagNameMap[Tag] {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

function selector(id: string, text: string) {
  const label = element('label', text);
  const select = element('select');
  select.id = id;
  label.append(select);
  return { label, select };
}

function showLesson(lesson: CourseLesson) {
  if (lesson.schemaVersion !== 'banora.course-lesson/v1' || !lesson.chapters.length)
    throw new TypeError('Invalid lesson');
  const style = element(
    'style',
    [
      'html{color-scheme:light;background:#f5f3eb;color:#223329}',
      'body{margin:0;font:16px system-ui,sans-serif}',
      'main{max-width:58rem;margin:0 auto;padding:clamp(1rem,4vw,3rem)}',
      'h1{font-family:Georgia,serif;font-size:clamp(2rem,6vw,3rem);margin:0 0 1.4rem}',
      'h1,h2,p{overflow-wrap:anywhere}#lesson-nav{display:grid;gap:.85rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));margin:0 0 1.4rem}',
      '#lesson-nav label{display:grid;gap:.35rem;font-weight:600}',
      '#lesson-nav select{width:100%;min-height:2.75rem;padding:.35rem .55rem;font:inherit;color:inherit;background:#fff;border:1px solid #819184;border-radius:.3rem}',
      ':focus-visible{outline:3px solid #377255;outline-offset:2px}',
      '#lesson-comment{white-space:pre-wrap;line-height:1.6}',
      '#lesson-score,#lesson-storage{color:#395342}',
      '@media print{#lesson-nav,#lesson-score,#lesson-storage{display:none}main{padding:0}}',
    ].join(''),
  );
  document.head.append(style);
  document.title = lesson.title;
  const heading = element('h1', lesson.title);
  const nav = element('div');
  nav.id = 'lesson-nav';
  const { label: chapterLabel, select: chapterSelect } = selector('lesson-chapter', labels.chapter);
  const { label: itemLabel, select: itemSelect } = selector('lesson-item', labels.item);
  nav.append(chapterLabel, itemLabel);
  const name = element('h2');
  const display = element('div');
  display.id = 'lesson-display';
  const comment = element('p');
  comment.id = 'lesson-comment';
  const progress = element('p');
  progress.id = 'lesson-score';
  progress.setAttribute('role', 'status');
  const storage = element('p');
  storage.id = 'lesson-storage';
  main.replaceChildren(heading, nav, name, display, comment, progress, storage);
  let view: { dispose(): void } | undefined;

  function showItem() {
    view?.dispose();
    view = undefined;
    display.replaceChildren();
    comment.textContent = '';
    progress.textContent = '';
    storage.textContent = '';
    const chapter = lesson.chapters[chapterSelect.selectedIndex]!;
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
    const puzzle = chapter.puzzles[index - chapter.positions.length]!;
    const key = 'banora.lesson/v1/' + lesson.version + '/' + chapter.id + '/' + puzzle.id;
    function renderResult(result: Progress) {
      progress.textContent =
        labels.solved + ' ' + result.correct + ' · ' + labels.incorrect + ' ' + result.incorrect;
      storage.textContent = persistent ? '' : labels.local;
    }
    function terminal(outcome: PuzzleOutcome) {
      if (outcome === 'correct' || outcome === 'incorrect') renderResult(record(key, outcome));
    }
    renderResult(previous(key));
    view = mountPuzzle(display, {
      definition: puzzle,
      locale,
      onEvent(event) {
        if (event.type === 'answer') terminal(event.answer.outcome);
      },
    });
  }

  function showChapter() {
    const chapter = lesson.chapters[chapterSelect.selectedIndex]!;
    itemSelect.replaceChildren(
      ...chapter.positions.map(
        ({ caption, moveNumber }) =>
          new Option(
            caption ||
              (ko
                ? moveNumber + labels.move + ' ' + labels.diagram
                : labels.diagram + ' · ' + labels.move + ' ' + moveNumber),
          ),
      ),
      ...chapter.puzzles.map(({ title }) => new Option(labels.puzzle + ' · ' + title)),
    );
    showItem();
  }

  chapterSelect.replaceChildren(...lesson.chapters.map(({ title }) => new Option(title)));
  chapterSelect.addEventListener('change', showChapter);
  itemSelect.addEventListener('change', showItem);
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) view?.dispose();
  });
  showChapter();
}

try {
  const lesson: CourseLesson = JSON.parse(payload.textContent ?? '');
  payload.remove();
  showLesson(lesson);
} catch {
  main.replaceChildren(element('p', labels.unable));
}
