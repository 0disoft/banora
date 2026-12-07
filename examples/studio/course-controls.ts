import { COURSE_LIMITS } from '@0disoft/banora/course';
import type { StudyProject } from '@0disoft/banora/study-project';
import { getUiLocale, setUiText, subscribeUiLanguage } from '../ui-language.js';
import type { CourseDraft, CourseDraftChapter } from './course-jobs.js';
import { runStudyJob } from './study-project-client.js';
import './course.css';

const text = {
  title: ['Course lessons', '수업 교재'],
  name: ['Course title', '수업 제목'],
  open: ['Open course file', '수업 파일 열기'],
  add: ['Add study files', '학습 파일 추가'],
  current: ['Add current study', '현재 학습 프로젝트 추가'],
  save: ['Download course', '수업 파일 다운로드'],
  publish: ['Download offline lesson', '오프라인 수업 다운로드'],
  close: ['Close', '닫기'],
  chapter: ['Chapter', '장'],
  source: ['Download source study', '원본 학습 파일 다운로드'],
  replace: ['Replace source and reselect', '출처 교체 후 다시 선택'],
  up: ['Move chapter up', '장을 위로 이동'],
  down: ['Move chapter down', '장을 아래로 이동'],
  remove: ['Remove chapter', '장 제거'],
  positions: ['Positions to publish', '배포할 국면'],
  puzzles: ['Puzzles to publish', '배포할 퍼즐'],
  none: ['No items in this source.', '이 출처에 항목이 없습니다.'],
  select: ['Select all material', '자료 모두 선택'],
  clear: ['Clear selection', '선택 해제'],
  move: ['Move', '수'],
  busy: ['Preparing course…', '수업을 준비하는 중…'],
  invalid: [
    'Could not read or publish the course. Check the sources, selections and file limits.',
    '수업을 열거나 내보낼 수 없습니다. 출처·선택 항목·파일 한도를 확인하세요.',
  ],
  saved: ['Download started.', '다운로드를 시작했습니다.'],
  reopened: ['Course opened.', '수업을 열었습니다.'],
  added: [
    'Choose the material to publish from each chapter.',
    '각 장에서 배포할 자료를 골라 주세요.',
  ],
  replaced: [
    'Choose the material again for the new source.',
    '새 출처에서 배포할 자료를 다시 골라 주세요.',
  ],
  discard: [
    'Replace the unsaved course with the chosen file?',
    '저장하지 않은 수업을 선택한 파일로 교체할까요?',
  ],
} as const;
type Label = keyof typeof text;
const label = (key: Label) => text[key][getUiLocale() === 'ko' ? 1 : 0];

export function mountCourseControls(
  dialog: HTMLDialogElement,
  snapshot: () => StudyProject | undefined,
) {
  const opener = document.querySelector<HTMLButtonElement>('#course-open')!;
  const abort = new AbortController();
  const event = { signal: abort.signal };
  dialog.innerHTML =
    '<h2 id="course-title" data-course="title"></h2>' +
    '<div class="course-actions">' +
    '<button type="button" class="button" id="course-read" data-course="open"></button>' +
    '<button type="button" class="button" id="course-add" data-course="add"></button>' +
    '<button type="button" class="button" id="course-current" data-course="current"></button>' +
    '<input type="file" id="course-file" accept=".json,application/json" hidden>' +
    '<input type="file" id="course-studies" accept=".json,application/json" multiple hidden>' +
    '<input type="file" id="course-replacement" accept=".json,application/json" hidden>' +
    '</div>' +
    '<label class="course-field"><span data-course="name"></span><input id="course-name"></label>' +
    '<label class="course-field" id="course-chapter-row"><span data-course="chapter"></span><select id="course-chapter"></select></label>' +
    '<div class="course-actions" id="course-source-actions">' +
    '<button type="button" class="button" id="course-source" data-course="source"></button>' +
    '<button type="button" class="button" id="course-replace" data-course="replace"></button>' +
    '<button type="button" class="button" id="course-up" data-course="up"></button>' +
    '<button type="button" class="button" id="course-down" data-course="down"></button>' +
    '<button type="button" class="button" id="course-remove" data-course="remove"></button>' +
    '</div>' +
    '<div id="course-material">' +
    '<div class="course-actions">' +
    '<button type="button" class="button" id="course-select" data-course="select"></button>' +
    '<button type="button" class="button" id="course-clear" data-course="clear"></button>' +
    '</div>' +
    '<fieldset><legend data-course="positions"></legend><div id="course-positions"></div></fieldset>' +
    '<fieldset><legend data-course="puzzles"></legend><div id="course-puzzles"></div></fieldset>' +
    '</div>' +
    '<p id="course-status" role="status"></p>' +
    '<div class="course-actions">' +
    '<button type="button" class="button" id="course-save" data-course="save"></button>' +
    '<button type="button" class="button primary" id="course-publish" data-course="publish"></button>' +
    '<button type="button" class="button" id="course-close" data-course="close"></button>' +
    '</div>';
  const find = <T extends HTMLElement = HTMLElement>(id: string) =>
    dialog.querySelector<T>('#course-' + id)!;
  const name = find<HTMLInputElement>('name');
  name.maxLength = COURSE_LIMITS.title;
  const select = find<HTMLSelectElement>('chapter');
  const file = find<HTMLInputElement>('file');
  const studies = find<HTMLInputElement>('studies');
  const replacement = find<HTMLInputElement>('replacement');
  const urls = new Map<string, ReturnType<typeof setTimeout>>();
  let chapters: CourseDraftChapter[] = [];
  let index = 0;
  let next = 0;
  let dirty = false;
  let work: AbortController | undefined;
  let notice: Label | undefined;

  function message(value?: Label) {
    notice = value;
    find('status').textContent = value ? label(value) : '';
  }

  function availability() {
    const current = chapters[index];
    const material = !!name.value.trim() && !!chapters.length;
    const full = chapters.length >= COURSE_LIMITS.chapters;
    for (const id of [
      'add',
      'current',
      'read',
      'source',
      'replace',
      'up',
      'down',
      'remove',
      'select',
      'clear',
      'save',
      'publish',
    ]) {
      const button = find<HTMLButtonElement>(id);
      let disabled = !!work;
      if (id === 'add' || id === 'current') disabled ||= full;
      else if (id === 'save' || id === 'publish')
        disabled ||=
          !material ||
          (id === 'publish' &&
            chapters.some(({ positions, puzzles }) => !positions.length && !puzzles.length));
      else if (id !== 'read')
        disabled ||=
          !current || (id === 'up' && !index) || (id === 'down' && index === chapters.length - 1);
      button.disabled = disabled;
    }
    name.disabled = !!work;
    select.disabled = !!work;
    for (const input of find('material').querySelectorAll('input')) input.disabled = !!work;
  }

  function update(
    current: CourseDraftChapter,
    positions: readonly number[],
    puzzles: readonly string[],
  ) {
    if (chapters[index] !== current || work) return;
    chapters[index] = { ...current, positions, puzzles };
    dirty = true;
    availability();
  }

  function render() {
    const current = chapters[index];
    select.replaceChildren(
      ...chapters.map(
        ({ title, positions, puzzles }) =>
          new Option(title + ' · ' + (positions.length + puzzles.length)),
      ),
    );
    select.selectedIndex = index;
    for (const id of ['chapter-row', 'source-actions', 'material']) find(id).hidden = !current;
    if (current) {
      const choices = <Value extends string | number>(
        entries: readonly { value: Value; name: string }[],
        selected: readonly Value[],
        save: (values: Value[]) => void,
      ) => {
        if (!entries.length) return [document.createTextNode(label('none'))];
        return entries.map(({ value, name }) => {
          const row = document.createElement('label');
          const input = document.createElement('input');
          input.type = 'checkbox';
          input.checked = selected.includes(value);
          input.addEventListener(
            'change',
            () => {
              const chapter = chapters[index];
              if (!chapter || chapter.id !== current.id) return;
              const values = typeof value === 'number' ? chapter.positions : chapter.puzzles;
              const checked = new Set(values as readonly Value[]);
              if (input.checked) checked.add(value);
              else checked.delete(value);
              save(entries.map((entry) => entry.value).filter((entry) => checked.has(entry)));
              select.options[index]!.text =
                chapter.title +
                ' · ' +
                (chapters[index]!.positions.length + chapters[index]!.puzzles.length);
            },
            event,
          );
          row.append(input, document.createTextNode(name));
          return row;
        });
      };
      const active = () => chapters[index]!;
      find('positions').replaceChildren(
        ...choices(
          current.details.positions.map(({ caption, moveNumber }, value) => ({
            value,
            name:
              caption ||
              (getUiLocale() === 'ko' ? moveNumber + '수' : label('move') + ' ' + moveNumber),
          })),
          current.positions,
          (positions) => update(active(), positions, active().puzzles),
        ),
      );
      find('puzzles').replaceChildren(
        ...choices(
          current.details.puzzles.map(({ id, title }) => ({ value: id, name: title })),
          current.puzzles,
          (puzzles) => update(active(), active().positions, puzzles),
        ),
      );
    }
    availability();
  }

  async function run(operation: (signal: AbortSignal) => Promise<void>) {
    if (work || !dialog.open) return;
    const task = new AbortController();
    work = task;
    message('busy');
    availability();
    try {
      await operation(task.signal);
    } catch {
      if (!task.signal.aborted && work === task) message('invalid');
    } finally {
      if (work === task) {
        work = undefined;
        render();
      }
    }
  }

  function allocate() {
    const ids = new Set(chapters.map(({ id }) => id.toLowerCase()));
    while (ids.has('chapter-' + (next + 1))) next++;
    return 'chapter-' + ++next;
  }

  function size(values: readonly Blob[]) {
    const total = values.reduce((sum, value) => sum + value.size, 0);
    if (total > COURSE_LIMITS.bytes) throw new RangeError('Course sources are too large');
  }

  function add(sources: readonly (File | StudyProject)[], replaceIndex?: number) {
    void run(async (signal) => {
      const old = replaceIndex === undefined ? undefined : chapters[replaceIndex];
      const remaining = old ? chapters.filter((entry) => entry !== old) : chapters;
      if (remaining.length + sources.length > COURSE_LIMITS.chapters)
        throw new RangeError('Too many course chapters');
      size([
        ...remaining.map(({ source }) => source),
        ...sources.filter((source) => source instanceof Blob),
      ]);
      const input = sources.map((source) => ({ source, id: old?.id ?? allocate() }));
      const added = await runStudyJob({ kind: 'course-add', input }, signal);
      signal.throwIfAborted();
      size([...remaining, ...added].map(({ source }) => source));
      if (replaceIndex === undefined) {
        index = chapters.length;
        chapters = [...chapters, ...added];
      } else {
        chapters[replaceIndex] = added[0]!;
        index = replaceIndex;
      }
      dirty = true;
      message(old ? 'replaced' : 'added');
    });
  }

  function download(filename: string, content: Blob) {
    const url = URL.createObjectURL(content);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    dialog.append(link);
    link.click();
    link.remove();
    urls.set(
      url,
      setTimeout(() => {
        URL.revokeObjectURL(url);
        urls.delete(url);
      }, 30_000),
    );
  }

  const on = (id: string, action: () => void) => find(id).addEventListener('click', action, event);
  opener.addEventListener(
    'click',
    () => {
      if (!dialog.open) dialog.showModal();
    },
    event,
  );
  const stop = () => {
    work?.abort();
    work = undefined;
    message();
    availability();
  };
  dialog.addEventListener('cancel', stop, event);
  dialog.addEventListener('close', stop, event);
  on('close', () => {
    stop();
    dialog.close();
  });
  on('read', () => file.click());
  on('add', () => studies.click());
  on('replace', () => replacement.click());
  on('current', () => {
    try {
      const project = snapshot();
      if (!project) return message('invalid');
      add([project]);
    } catch {
      message('invalid');
    }
  });
  file.addEventListener(
    'change',
    () => {
      const chosen = file.files?.[0];
      file.value = '';
      if (!chosen || (dirty && !window.confirm(label('discard')))) return;
      void run(async (signal) => {
        const draft = await runStudyJob({ kind: 'course-open', input: chosen }, signal);
        signal.throwIfAborted();
        name.value = draft.title;
        chapters = [...draft.chapters];
        index = 0;
        next = 0;
        dirty = false;
        message('reopened');
      });
    },
    event,
  );
  studies.addEventListener(
    'change',
    () => {
      const values = Array.from(studies.files ?? []);
      studies.value = '';
      if (values.length) add(values);
    },
    event,
  );
  replacement.addEventListener(
    'change',
    () => {
      const source = replacement.files?.[0];
      replacement.value = '';
      if (source && chapters[index]) add([source], index);
    },
    event,
  );
  select.addEventListener(
    'change',
    () => {
      index = select.selectedIndex;
      render();
    },
    event,
  );
  name.addEventListener(
    'input',
    () => {
      dirty = true;
      availability();
    },
    event,
  );
  for (const [id, direction] of [
    ['up', -1],
    ['down', 1],
  ] as const)
    on(id, () => {
      const target = index + direction;
      if (!chapters[target]) return;
      [chapters[index], chapters[target]] = [chapters[target]!, chapters[index]!];
      index = target;
      dirty = true;
      render();
    });
  on('remove', () => {
    chapters.splice(index, 1);
    index = Math.max(0, Math.min(index, chapters.length - 1));
    dirty = true;
    render();
  });
  for (const id of ['select', 'clear'] as const)
    on(id, () => {
      const chapter = chapters[index]!;
      update(
        chapter,
        id === 'select' ? chapter.details.positions.map((_, position) => position) : [],
        id === 'select' ? chapter.details.puzzles.map(({ id }) => id) : [],
      );
      render();
    });
  on('source', () => {
    const chapter = chapters[index]!;
    download(chapter.id + '.banora-study.json', chapter.source);
    message('saved');
  });
  for (const id of ['save', 'publish'] as const)
    on(id, () => {
      void run(async (signal) => {
        const draft: CourseDraft = { title: name.value.trim(), chapters };
        const content =
          id === 'save'
            ? await runStudyJob({ kind: 'course-save', input: draft }, signal)
            : await runStudyJob(
                {
                  kind: 'course-publish',
                  input: { draft, locale: getUiLocale() === 'ko' ? 'ko' : 'en' },
                },
                signal,
              );
        signal.throwIfAborted();
        download(id === 'save' ? 'course.banora-course.json' : 'course.html', content);
        if (id === 'save') dirty = false;
        message('saved');
      });
    });

  function localize() {
    setUiText(opener, 'Course lessons');
    for (const item of dialog.querySelectorAll<HTMLElement>('[data-course]'))
      item.textContent = label(item.dataset.course as Label);
    message(notice);
    render();
  }
  const unsubscribe = subscribeUiLanguage(localize);
  localize();
  return () => {
    work?.abort();
    dialog.close();
    abort.abort();
    unsubscribe();
    for (const [url, timer] of urls) {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
    }
    urls.clear();
  };
}
