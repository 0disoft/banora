import { COURSE_LIMITS } from '@0disoft/banora/course';
import type { CourseCheckIssue, CourseRevisionComparison } from '@0disoft/banora/course';
import type { StudyProject } from '@0disoft/banora/study-project';
import { getUiLocale, setUiText, subscribeUiLanguage } from '../ui-language.js';
import { CourseAutosave } from './course-autosave.js';
import type { CourseDraft, CourseDraftChapter } from './course-jobs.js';
import { StudyCourseInputError, StudyJobClient } from './study-project-client.js';
import './course.css';

const text = {
  title: ['Course lessons', '수업 교재'],
  name: ['Course title', '수업 제목'],
  open: ['Open course file', '수업 파일 열기'],
  new: ['New course', '새 수업'],
  recover: ['Restore local course', '이 브라우저의 수업 복구'],
  overwrite: ['Replace local recovery copy', '로컬 복구본 교체'],
  add: ['Add study files', '학습 파일 추가'],
  current: ['Add current study', '현재 학습 프로젝트 추가'],
  save: ['Download course', '수업 파일 다운로드'],
  publish: ['Download offline lesson', '오프라인 수업 다운로드'],
  close: ['Close', '닫기'],
  chapter: ['Chapter', '장'],
  source: ['Download source study', '원본 학습 파일 다운로드'],
  replace: ['Replace source and reselect', '출처 교체 후 다시 선택'],
  matches: ['Select matching puzzles', '일치하는 퍼즐 선택'],
  compare: ['Compare previous edition', '이전 개정판과 비교'],
  comparison: ['Puzzle progress in this edition', '이 개정판의 퍼즐 진도'],
  retained: ['Progress retained', '기록 유지'],
  reset: ['New progress', '새 풀이 시작'],
  'edition-only': ['Depends on exact edition', '동일한 판본에서만 이어짐'],
  addedPuzzle: ['Added', '추가'],
  removedPuzzle: ['Removed', '제거'],
  differentCourse: ['The files have different course IDs.', '두 파일의 수업 ID가 다릅니다.'],
  editionOnly: [
    'A file has no course ID. Its progress is tied to the exact published edition.',
    '수업 ID가 없는 파일의 기록은 동일한 배포 판본에 연결됩니다.',
  ],
  noComparedPuzzles: ['No selected puzzles to compare.', '비교할 선택 퍼즐이 없습니다.'],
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
  'invalid-course': ['Choose a valid Banora course file.', '올바른 Banora 수업 파일을 선택하세요.'],
  'course-limit': [
    'The course is too large. Shorten its title or reduce the material.',
    '수업 파일 한도를 초과했습니다. 제목을 줄이거나 자료를 덜어내세요.',
  ],
  'source-limit': [
    'Choose a study file no larger than 32 MiB.',
    '32 MiB 이하의 학습 파일을 선택하세요.',
  ],
  'source-changed': [
    'The source differs from the saved chapter. Replace it and select the material again.',
    '저장된 장과 원본이 다릅니다. 출처를 교체하고 자료를 다시 선택하세요.',
  ],
  'invalid-study': ['Choose a valid Banora study file.', '올바른 Banora 학습 파일을 선택하세요.'],
  'invalid-selection': [
    'Some selected positions or puzzles are missing from the source.',
    '선택한 국면이나 퍼즐이 원본에 없습니다.',
  ],
  'empty-selection': [
    'Select at least one position or puzzle in this chapter.',
    '이 장에서 국면이나 퍼즐을 하나 이상 선택하세요.',
  ],
  'lesson-limit': [
    'The lesson is too large. Deselect some material and try again.',
    '오프라인 수업이 너무 큽니다. 일부 자료를 선택 해제한 뒤 다시 시도하세요.',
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
  discardForRecovery: [
    'Replace the unsaved course with the local recovery copy?',
    '저장하지 않은 수업을 로컬 복구본으로 교체할까요?',
  ],
  discardForNew: [
    'Start a new course and replace the unsaved draft?',
    '저장하지 않은 초안을 교체하고 새 수업을 시작할까요?',
  ],
  confirmOverwrite: [
    'Replace the local recovery copy with the course in this window?',
    '로컬 복구본을 현재 창의 수업으로 교체할까요?',
  ],
  savingLocal: ['Saving course draft locally…', '수업 초안을 이 브라우저에 저장하는 중…'],
  savedLocal: ['Course draft saved on this browser.', '이 브라우저에 수업 초안을 저장했습니다.'],
  restoredLocal: ['Local course restored.', '로컬 수업을 복구했습니다.'],
  noLocal: ['No local course recovery copy.', '로컬 수업 복구본이 없습니다.'],
  conflictLocal: [
    'Another window saved a course. Restore it or download your own course before replacing the recovery copy.',
    '다른 창에서 수업을 저장했습니다. 복구본을 열거나, 복구본을 교체하기 전에 이 창의 수업을 다운로드하세요.',
  ],
  failedLocal: [
    'Could not save the local course draft. Download the course to keep your changes.',
    '로컬 수업 초안을 저장할 수 없습니다. 변경 사항을 보관하려면 수업을 다운로드하세요.',
  ],
  failedRestore: ['Could not restore the local course.', '로컬 수업을 복구할 수 없습니다.'],
} as const;
type Label = keyof typeof text;
const label = (key: Label) => text[key][getUiLocale() === 'ko' ? 1 : 0];

export function mountCourseControls(
  dialog: HTMLDialogElement,
  snapshot: () => StudyProject | undefined,
  autosaveEnabled: () => boolean,
) {
  const opener = document.querySelector<HTMLButtonElement>('#course-open')!;
  const abort = new AbortController();
  const event = { signal: abort.signal };
  dialog.innerHTML =
    '<h2 id="course-title" data-course="title"></h2>' +
    '<div class="course-actions">' +
    '<button type="button" class="button" id="course-read" data-course="open"></button>' +
    '<button type="button" class="button" id="course-new" data-course="new"></button>' +
    '<button type="button" class="button" id="course-recover" data-course="recover"></button>' +
    '<button type="button" class="button" id="course-add" data-course="add"></button>' +
    '<button type="button" class="button" id="course-current" data-course="current"></button>' +
    '<input type="file" id="course-file" accept=".json,application/json" hidden>' +
    '<input type="file" id="course-studies" accept=".json,application/json" multiple hidden>' +
    '<input type="file" id="course-replacement" accept=".json,application/json" hidden>' +
    '<input type="file" id="course-compare-file" accept=".json,application/json" hidden>' +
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
    '<button type="button" class="button" id="course-matches" hidden></button>' +
    '</div>' +
    '<fieldset><legend data-course="positions"></legend><div id="course-positions"></div></fieldset>' +
    '<fieldset><legend data-course="puzzles"></legend><div id="course-puzzles"></div></fieldset>' +
    '</div>' +
    '<p id="course-status" role="status"></p>' +
    '<p id="course-storage-status" role="status" hidden></p>' +
    '<details id="course-comparison" hidden><summary data-course="comparison"></summary>' +
    '<p id="course-compare-summary" role="status"></p><ul id="course-compare-rows"></ul></details>' +
    '<div class="course-actions">' +
    '<button type="button" class="button" id="course-overwrite" data-course="overwrite" hidden></button>' +
    '<button type="button" class="button" id="course-save" data-course="save"></button>' +
    '<button type="button" class="button" id="course-compare" data-course="compare"></button>' +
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
  const compareFile = find<HTMLInputElement>('compare-file');
  const urls = new Map<string, ReturnType<typeof setTimeout>>();
  let chapters: CourseDraftChapter[] = [];
  let lineage: string | undefined;
  let index = 0;
  let next = 0;
  let dirty = false;
  let work: AbortController | undefined;
  let notice: Label | CourseCheckIssue | undefined;
  let storageNotice: Label | undefined;
  let storageConflict = false;
  let revision = 0;
  let report: CourseRevisionComparison | undefined;
  let suggestion: { chapter: CourseDraftChapter; puzzles: readonly string[] } | undefined;
  const worker = new StudyJobClient();
  const autosave = new CourseAutosave(autosaveEnabled, (status) => {
    const labels = {
      saving: 'savingLocal',
      saved: 'savedLocal',
      conflict: 'conflictLocal',
      failed: 'failedLocal',
    } as const;
    storageConflict = status === 'conflict';
    storageMessage(labels[status]);
  });

  function draft(): CourseDraft {
    return {
      title: name.value,
      chapters: [...chapters],
      lineage: (lineage ??= crypto.randomUUID()),
    };
  }

  function changed() {
    dirty = true;
    invalidateComparison();
    autosave.schedule(draft());
  }

  function invalidateComparison() {
    revision++;
    report = undefined;
    renderComparison();
  }

  function renderComparison() {
    const panel = find<HTMLDetailsElement>('comparison');
    panel.hidden = !report;
    const status = find('compare-summary');
    const rows = find('compare-rows');
    const labels = {
      retained: 'retained',
      reset: 'reset',
      'edition-only': 'edition-only',
      added: 'addedPuzzle',
      removed: 'removedPuzzle',
    } as const;
    if (!report) {
      status.textContent = '';
      rows.replaceChildren();
      panel.open = false;
      return;
    }
    const totals = new Map<keyof typeof labels, number>();
    for (const row of report.puzzles) totals.set(row.status, (totals.get(row.status) ?? 0) + 1);
    const count = (Object.keys(labels) as (keyof typeof labels)[])
      .filter((key) => totals.has(key))
      .map((key) => label(labels[key]) + ' ' + totals.get(key))
      .join(' · ');
    const continuity =
      report.continuity === 'different-course'
        ? label('differentCourse')
        : report.continuity === 'edition-only'
          ? label('editionOnly')
          : '';
    status.textContent = [continuity, count || label('noComparedPuzzles')]
      .filter(Boolean)
      .join(' ');
    rows.replaceChildren(
      ...report.puzzles.map((row) => {
        const item = document.createElement('li');
        item.dataset.status = row.status;
        item.textContent =
          row.chapterTitle + ' · ' + row.puzzleTitle + ' · ' + label(labels[row.status]);
        return item;
      }),
    );
  }

  function storageMessage(value?: Label) {
    storageNotice = value;
    const status = find('storage-status');
    status.textContent = value ? label(value) : '';
    status.hidden = !value;
    const overwrite = find<HTMLButtonElement>('overwrite');
    overwrite.hidden = !storageConflict || !autosaveEnabled();
  }

  function message(value?: Label | CourseCheckIssue) {
    notice = value;
    const chapter = typeof value === 'object' ? value.chapter : undefined;
    const reason = value ? label(typeof value === 'string' ? value : value.code) : '';
    const title = chapter && (chapters.find(({ id }) => id === chapter)?.title ?? chapter);
    find('status').textContent = title ? title + ' · ' + reason : reason;
  }

  function availability() {
    const current = chapters[index];
    const material = !!name.value.trim() && !!chapters.length;
    const full = chapters.length >= COURSE_LIMITS.chapters;
    for (const id of [
      'add',
      'current',
      'read',
      'new',
      'recover',
      'overwrite',
      'source',
      'replace',
      'up',
      'down',
      'remove',
      'select',
      'clear',
      'save',
      'compare',
      'publish',
    ]) {
      const button = find<HTMLButtonElement>(id);
      let disabled = !!work;
      if (id === 'add' || id === 'current') disabled ||= full;
      else if (id === 'save' || id === 'compare' || id === 'publish')
        disabled ||=
          !material ||
          (id === 'publish' &&
            chapters.some(({ positions, puzzles }) => !positions.length && !puzzles.length));
      else if (id !== 'read' && id !== 'new' && id !== 'recover' && id !== 'overwrite')
        disabled ||=
          !current || (id === 'up' && !index) || (id === 'down' && index === chapters.length - 1);
      button.disabled = disabled;
    }
    name.disabled = !!work;
    select.disabled = !!work;
    const matches = find<HTMLButtonElement>('matches');
    const proposed = current && suggestion?.chapter === current ? suggestion.puzzles.length : 0;
    matches.hidden = !proposed;
    matches.disabled = !!work;
    if (proposed) matches.textContent = label('matches') + ' · ' + proposed;
    for (const input of find('material').querySelectorAll('input')) input.disabled = !!work;
  }

  function update(
    current: CourseDraftChapter,
    positions: readonly number[],
    puzzles: readonly string[],
  ) {
    if (chapters[index] !== current || work) return;
    chapters[index] = { ...current, positions, puzzles };
    changed();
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
    } catch (error) {
      if (!task.signal.aborted && work === task)
        message(error instanceof StudyCourseInputError ? error.issue : 'invalid');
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

  function add(sources: readonly (File | StudyProject)[]) {
    void run(async (signal) => {
      if (chapters.length + sources.length > COURSE_LIMITS.chapters)
        throw new RangeError('Too many course chapters');
      size([
        ...chapters.map(({ source }) => source),
        ...sources.filter((source) => source instanceof Blob),
      ]);
      const input = sources.map((source) => ({ source, id: allocate() }));
      const added = await worker.run({ kind: 'course-add', input }, signal);
      signal.throwIfAborted();
      size([...chapters, ...added].map(({ source }) => source));
      index = chapters.length;
      chapters = [...chapters, ...added];
      changed();
      message('added');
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
    worker.close();
    invalidateComparison();
    void autosave.flush();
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
  on('compare', () => compareFile.click());
  on('new', () => {
    if (dirty && !window.confirm(label('discardForNew'))) return;
    load({ title: '', chapters: [] });
    autosave.schedule(draft());
    message();
    render();
  });
  on('recover', () => {
    if (dirty && !window.confirm(label('discardForRecovery'))) return;
    void run(async (signal) => {
      try {
        const saved = await autosave.read();
        signal.throwIfAborted();
        if (!saved) {
          message();
          storageMessage('noLocal');
          return;
        }
        const restored = await worker.run({ kind: 'course-restore', input: saved.draft }, signal);
        signal.throwIfAborted();
        autosave.accept(saved.revision);
        storageConflict = false;
        load(restored);
        message();
        storageMessage('restoredLocal');
      } catch (error) {
        if (signal.aborted) return;
        message(error instanceof StudyCourseInputError ? error.issue : undefined);
        storageMessage('failedRestore');
      }
    });
  });
  on('overwrite', () => {
    if (!autosaveEnabled() || !window.confirm(label('confirmOverwrite'))) return;
    void run(async (signal) => {
      const local = draft();
      try {
        const revision = await autosave.currentRevision();
        signal.throwIfAborted();
        autosave.accept(revision);
        autosave.schedule(local);
        await autosave.flush();
        signal.throwIfAborted();
        message();
      } catch {
        if (signal.aborted) return;
        message();
        storageMessage('failedLocal');
      }
    });
  });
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
  function load(loaded: CourseDraft) {
    invalidateComparison();
    suggestion = undefined;
    name.value = loaded.title;
    lineage = loaded.lineage;
    chapters = [...loaded.chapters];
    index = 0;
    next = 0;
    dirty = false;
  }
  file.addEventListener(
    'change',
    () => {
      const chosen = file.files?.[0];
      file.value = '';
      if (!chosen || (dirty && !window.confirm(label('discard')))) return;
      void run(async (signal) => {
        const loaded = await worker.run({ kind: 'course-open', input: chosen }, signal);
        signal.throwIfAborted();
        load(loaded);
        autosave.schedule(draft());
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
      const previous = chapters[index];
      if (!source || !previous) return;
      void run(async (signal) => {
        const selected = index;
        size(chapters.map((chapter) => (chapter === previous ? source : chapter.source)));
        const result = await worker.run(
          { kind: 'course-replace', input: { previous, source } },
          signal,
        );
        signal.throwIfAborted();
        if (chapters[selected] !== previous) return;
        chapters[selected] = result.chapter;
        suggestion = { chapter: result.chapter, puzzles: result.matching };
        changed();
        message('replaced');
      });
    },
    event,
  );
  compareFile.addEventListener(
    'change',
    () => {
      const previous = compareFile.files?.[0];
      compareFile.value = '';
      if (!previous || find<HTMLButtonElement>('compare').disabled) return;
      void run(async (signal) => {
        invalidateComparison();
        const captured = revision;
        const snapshot = { ...draft(), title: name.value.trim() };
        const comparison = await worker.run(
          { kind: 'course-compare', input: { previous, draft: snapshot } },
          signal,
        );
        signal.throwIfAborted();
        if (captured !== revision) return;
        report = comparison;
        renderComparison();
        find<HTMLDetailsElement>('comparison').open = true;
        message();
      });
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
      changed();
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
      changed();
      render();
    });
  on('remove', () => {
    chapters.splice(index, 1);
    index = Math.max(0, Math.min(index, chapters.length - 1));
    changed();
    render();
  });
  on('matches', () => {
    const current = chapters[index];
    if (!current || suggestion?.chapter !== current) return;
    update(
      current,
      current.positions,
      Array.from(new Set([...current.puzzles, ...suggestion.puzzles])),
    );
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
        const snapshot = { ...draft(), title: name.value.trim() };
        const content =
          id === 'save'
            ? await worker.run({ kind: 'course-save', input: snapshot }, signal)
            : await worker.run(
                {
                  kind: 'course-publish',
                  input: { draft: snapshot, locale: getUiLocale() === 'ko' ? 'ko' : 'en' },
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
    storageMessage(storageNotice);
    renderComparison();
    render();
  }
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'hidden') void autosave.flush();
    },
    event,
  );
  const unsubscribe = subscribeUiLanguage(localize);
  localize();
  return {
    autosaveChanged(enabled: boolean) {
      if (!enabled) {
        autosave.stop();
        storageMessage();
      } else if (storageConflict) storageMessage('conflictLocal');
      else if (dirty || chapters.length) autosave.schedule(draft());
    },
    dispose() {
      stop();
      dialog.close();
      abort.abort();
      autosave.dispose();
      unsubscribe();
      for (const [url, timer] of urls) {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
      }
      urls.clear();
    },
  };
}
