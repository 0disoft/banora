import {
  COURSE_HISTORY_LIMITS,
  COURSE_LIMITS,
  COURSE_REFRESH_BYTES,
  isCourseLineage,
  readCourseHistory,
  serializeCourseHistory,
} from '@0disoft/banora/course';
import type {
  CourseMergeChapter,
  CourseRevisionComparison,
  CourseRevisionImpact,
} from '@0disoft/banora/course';
import type { StudyProject } from '@0disoft/banora/study-project';
import {
  featureText,
  type FeatureKey,
  lessonLanguage,
  setUiText,
  subscribeUiLanguage,
} from '../ui-language.js';
import { CourseAutosave } from './course-autosave.js';
import { renderSourceChecks, type SourceRetry } from './course-source-checks.js';
import { renderCourseImpact } from './course-impact-view.js';
import type { CourseDraft, CourseDraftChapter } from './course-jobs.js';
import type { CourseLibraryEntry } from './course-library.js';
import { attachCourseResults } from './course-results-controls.js';
import { StudyCourseInputError, StudyJobClient } from './study-project-client.js';
import type { StudyCourseIssue } from './study-project-jobs.js';
import './course.css';

type Label = FeatureKey<'course'>;
const label = featureText('course');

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
    '<button type="button" class="button" id="course-add" data-course="add"></button>' +
    '<button type="button" class="button" id="course-current" data-course="current"></button>' +
    '<input type="file" id="course-file" accept=".banora-course,.json,application/json,application/vnd.banora.course" hidden>' +
    '<input type="file" id="course-studies" accept=".json,application/json" multiple hidden>' +
    '<input type="file" id="course-replacement" accept=".json,application/json" hidden>' +
    '<input type="file" id="course-compare-file" accept=".banora-course,.json,application/json,application/vnd.banora.course" hidden>' +
    '</div>' +
    '<div class="course-actions"><label class="course-field"><span data-course="library"></span><select id="course-library"></select></label>' +
    '<button type="button" class="button" id="course-recover" data-course="recover"></button>' +
    '<button type="button" class="button" id="course-delete-local" data-course="deleteLocal"></button></div>' +
    '<label class="course-field"><span data-course="name"></span><input id="course-name"></label>' +
    '<div class="course-actions"><label class="course-field"><span data-course="assignment"></span><input id="course-assignment" maxlength="36" autocomplete="off" spellcheck="false"></label>' +
    '<button type="button" class="button" id="course-issue-assignment" data-course="issueAssignment"></button></div>' +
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
    '<section id="course-comparison" hidden><h3 data-course="comparison"></h3>' +
    '<p id="course-compare-summary" role="status"></p><ul id="course-compare-rows"></ul><div id="course-impact" hidden></div></section>' +
    '<div class="course-actions"><button type="button" class="button" id="course-import-history" data-course="importHistory"></button>' +
    '<button type="button" class="button" id="course-export-history" data-course="exportHistory"></button>' +
    '<input type="file" id="course-history-file" accept=".json,application/json" hidden></div>' +
    '<p id="course-history-status" role="status" hidden></p>' +
    '<div class="course-actions">' +
    '<button type="button" class="button" id="course-overwrite" data-course="overwrite" hidden></button>' +
    '<button type="button" class="button" id="course-save" data-course="save"></button>' +
    '<button type="button" class="button" id="course-compare" data-course="compare"></button>' +
    '<button type="button" class="button" id="course-preview" data-course="preview"></button>' +
    '<button type="button" class="button primary" id="course-publish" data-course="publish"></button>' +
    '<button type="button" class="button" id="course-close" data-course="close"></button>' +
    '</div><section class="course-updates"><h3 data-course="updates"></h3><div class="course-actions">' +
    '<button type="button" class="button" id="course-create-delta" data-course="createDelta"></button>' +
    '<input type="file" id="course-delta-base" accept=".banora-course" hidden>' +
    '<button type="button" class="button" id="course-apply-delta" data-course="applyDelta"></button>' +
    '<input type="file" id="course-delta-files" accept=".banora-course,.banora-delta" multiple hidden>' +
    '</div><p data-course="applyDeltaHelp"></p></section>' +
    '<section class="source-tracking"><h3 data-course="trackSource"></h3><p data-course="trackHelp"></p><fieldset id="course-track-panel">' +
    '<button type="button" class="button" id="course-track" data-course="open"></button><input type="file" hidden id="course-track-input" accept=".banora-course">' +
    '<p hidden role="status" id="course-tracking-changed" data-course="trackingChanged"></p><div id="course-track-data" hidden><label class="draft-selection"><span data-course="chapter"></span><select id="course-linked-source"></select></label>' +
    '<p id="course-linked-info" class="small" aria-live="polite"></p><div class="course-actions">' +
    '<button type="button" class="button" id="course-extract-source" data-course="extractSource"></button>' +
    '<button type="button" class="button" id="course-refresh-source" data-course="refreshSource"></button><input type="file" id="course-refresh-input" multiple hidden accept=".json,application/json"></div>' +
    '<div id="course-source-checks" class="small"></div><div id="course-update-info" class="small" aria-live="polite"></div><div id="course-track-impact" hidden></div><div class="course-actions">' +
    '<button type="button" class="button" id="course-save-edition" data-course="saveEdition"></button>' +
    '<button type="button" class="button" id="course-save-package" data-course="savePackageCopy"></button>' +
    '<button type="button" class="button" id="course-save-update" data-course="saveSourceDelta"></button></div></div></fieldset></section>' +
    '<details><summary data-course="legacyOptions"></summary><div class="course-actions">' +
    '<button type="button" class="button" id="course-legacy-save" data-course="legacySave"></button>' +
    '<button type="button" class="button" id="course-legacy-publish" data-course="legacyPublish"></button>' +
    '</div></details><section id="course-preview-panel" hidden>' +
    '<button type="button" class="button" id="course-close-preview" data-course="closePreview"></button>' +
    '<iframe id="course-preview-frame" sandbox="allow-scripts" referrerpolicy="no-referrer" hidden></iframe></section>' +
    '<details id="course-results"></details>';
  const find = <T extends HTMLElement = HTMLElement>(id: string) =>
    dialog.querySelector<T>('#course-' + id)!;
  const name = find<HTMLInputElement>('name');
  name.maxLength = COURSE_LIMITS.title;
  const select = find<HTMLSelectElement>('chapter');
  const file = find<HTMLInputElement>('file');
  const assignment = find<HTMLInputElement>('assignment');
  const studies = find<HTMLInputElement>('studies');
  const replacement = find<HTMLInputElement>('replacement');
  const compareFile = find<HTMLInputElement>('compare-file');
  const deltaBase = find<HTMLInputElement>('delta-base');
  const deltaFiles = find<HTMLInputElement>('delta-files');
  const library = find<HTMLSelectElement>('library');
  const previewPanel = find('preview-panel');
  const previewFrame = find<HTMLIFrameElement>('preview-frame');
  const urls = new Map<string, ReturnType<typeof setTimeout>>();
  let chapters: CourseDraftChapter[] = [];
  let courseId: string = crypto.randomUUID();
  let lineage: string | undefined = courseId;
  let assignmentId: string | undefined;
  let index = 0;
  let next = 0;
  let dirty = false;
  let work: AbortController | undefined;
  let previewTask: AbortController | undefined;
  let previewUrl: string | undefined;
  let entries: readonly CourseLibraryEntry[] = [];
  let listing = 0;
  let notice: Label | StudyCourseIssue | undefined;
  let storageNotice: Label | undefined;
  let storageConflict = false;
  let revision = 0;
  let report: CourseRevisionComparison | undefined;
  let impact: CourseRevisionImpact | undefined;
  let suggestion: { chapter: CourseDraftChapter; puzzles: readonly string[] } | undefined;
  const worker = new StudyJobClient();
  // Worker messages clone Files. Give each immutable upload its own identity,
  // independent of filenames, timestamps and learner labels.
  const fileIds = new WeakMap<Blob, string>();
  function fileId(file: Blob) {
    let id = fileIds.get(file);
    if (!id) {
      id = crypto.randomUUID();
      fileIds.set(file, id);
    }
    return id;
  }
  function submissions(learners: readonly import('@0disoft/banora/course').CourseResultLearner[]) {
    return {
      learners,
      fileIds: learners.map((row) =>
        row.submissions.map((file) => (typeof file === 'string' ? undefined : fileId(file))),
      ),
    };
  }
  const results = attachCourseResults(
    find<HTMLDetailsElement>('results'),
    (learners) => {
      void run(async (signal) => {
        const output = await worker.run(
          {
            kind: 'course-results',
            input: { draft: { ...draft(), title: name.value.trim() }, ...submissions(learners) },
          },
          signal,
        );
        signal.throwIfAborted();
        results.show(output);
        message();
      });
    },
    (report) =>
      download(
        'course.banora-results.json',
        new Blob([JSON.stringify(report) + '\n'], { type: 'application/json' }),
      ),
    event.signal,
    {
      calculate(assignments, learners) {
        void run(async (signal) => {
          const output = await worker.run(
            {
              kind: 'course-assignment-results',
              input: {
                assignments,
                ...submissions(learners),
                assignmentKeys: assignments.map(({ course }) =>
                  course instanceof Blob ? fileId(course) : crypto.randomUUID(),
                ),
              },
            },
            signal,
          );
          signal.throwIfAborted();
          results.showAssignments(output);
          message();
        });
      },
      saveJson(name, data) {
        download(name, new Blob([JSON.stringify(data) + '\n'], { type: 'application/json' }));
      },
      batch(selections, source, done) {
        void run(async (signal) => {
          const outputs = await worker.run(
            {
              kind: 'course-supplement-batch',
              input: {
                selections,
                source: source ?? { ...draft(), title: name.value.trim() },
                ...lessonLanguage(),
              },
            },
            signal,
          );
          signal.throwIfAborted();
          done(outputs, download);
          const records = outputs.flatMap((o) =>
            o.ok && o.record.publication.courseId === courseId ? [o.record] : [],
          );
          if (records.length) {
            const history = await readHistory(records);
            signal.throwIfAborted();
            historyNotice(history.temporary ? 'historyTemporary' : undefined);
          }
          message(outputs.some((o) => !o.ok) ? 'partialBatch' : 'batchReady');
        });
      },
      supplement(selection, source) {
        void run(async (signal) => {
          const { html, record } = await worker.run(
            {
              kind: 'course-supplement',
              input: {
                selection,
                source: source ?? { ...draft(), title: name.value.trim() },
                ...lessonLanguage(),
              },
            },
            signal,
          );
          signal.throwIfAborted();
          download('supplement.html', html);
          if (record.publication.courseId === courseId) {
            const history = await readHistory([record]);
            signal.throwIfAborted();
            historyNotice(history.temporary ? 'historyTemporary' : undefined);
          }
          message('saved');
        });
      },
      download(report) {
        download(
          'course.banora-assignment-results.json',
          new Blob([JSON.stringify(report) + '\n'], { type: 'application/json' }),
        );
      },
    },
  );
  const autosave = new CourseAutosave(autosaveEnabled, (status, entry) => {
    const labels = {
      saving: 'savingLocal',
      saved: 'savedLocal',
      conflict: 'conflictLocal',
      full: 'fullLocal',
      failed: 'failedLocal',
    } as const;
    if (entry) {
      listing++;
      entries = [entry, ...entries.filter(({ id }) => id !== entry.id)];
      renderLibrary(library.value || entry.id);
    }
    storageConflict = status === 'conflict';
    storageMessage(labels[status]);
  });

  function renderLibrary(preferred = library.value) {
    library.replaceChildren(
      ...entries.map(({ id, title }) => new Option(title.trim() || label('untitled'), id)),
    );
    library.value = entries.some(({ id }) => id === preferred) ? preferred : (entries[0]?.id ?? '');
    availability();
  }

  async function refreshLibrary(signal?: AbortSignal) {
    const attempt = ++listing;
    const saved = await autosave.list();
    signal?.throwIfAborted();
    if (!dialog.open || listing !== attempt) return;
    entries = saved.entries;
    renderLibrary();
    if (saved.unreadableLegacy && !storageNotice) storageMessage('unreadableLegacy');
  }

  function clearPreview() {
    if (previewTask && work === previewTask) {
      previewTask.abort();
      work = undefined;
    }
    previewTask = undefined;
    previewPanel.hidden = true;
    if (!previewUrl) return;
    previewFrame.removeAttribute('src');
    previewFrame.hidden = true;
    URL.revokeObjectURL(previewUrl);
    previewUrl = undefined;
  }

  function draft(): CourseDraft {
    return {
      title: name.value,
      chapters: [...chapters],
      lineage,
      courseId,
      assignmentId,
    };
  }

  function changed() {
    dirty = true;
    clearPreview();
    results.invalidate();
    invalidateComparison();
    autosave.schedule(draft());
  }

  function invalidateComparison() {
    revision++;
    report = undefined;
    impact = undefined;
    renderComparison();
  }

  function renderComparison() {
    renderCourseImpact(find('impact'), impact);
    const panel = find('comparison');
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

  function historyNotice(value?: Label) {
    const status = find('history-status');
    status.textContent = value ? label(value) : '';
    status.hidden = !value;
  }

  function storageMessage(value?: Label) {
    storageNotice = value;
    const status = find('storage-status');
    status.textContent = value ? label(value) : '';
    status.hidden = !value;
    const overwrite = find<HTMLButtonElement>('overwrite');
    overwrite.hidden = !storageConflict || !autosaveEnabled();
  }

  function mergeSummary(rows: readonly CourseMergeChapter[]) {
    return rows.map((row) =>
      [
        row.chapter,
        label('mergeAdopted') + ' ' + row.adopted,
        label('mergeRemoved') + ' ' + row.removed,
        label('mergeUnverified') + ' ' + row.unverified,
        ...row.assignments,
      ].join(' · '),
    );
  }
  function message(value?: Label | StudyCourseIssue) {
    notice = value;
    const chapter = typeof value === 'object' ? value.chapter : undefined;
    const reason = value ? label(typeof value === 'string' ? value : value.code) : '';
    const title = chapter && (chapters.find(({ id }) => id === chapter)?.title ?? chapter);
    const status = find('status');
    status.textContent = title ? title + ' · ' + reason : reason;
    if (typeof value === 'object' && 'mergeChapters' in value && value.mergeChapters)
      for (const text of mergeSummary(value.mergeChapters)) {
        const line = document.createElement('span');
        line.textContent = text;
        status.append(document.createElement('br'), line);
      }
  }

  function availability() {
    const current = chapters[index];
    const material = !!name.value.trim() && !!chapters.length;
    const publishable =
      material &&
      assignment.validity.valid &&
      chapters.every(({ positions, puzzles }) => positions.length || puzzles.length);
    const full = chapters.length >= COURSE_LIMITS.chapters;
    for (const id of [
      'add',
      'current',
      'read',
      'new',
      'recover',
      'delete-local',
      'overwrite',
      'source',
      'replace',
      'up',
      'down',
      'remove',
      'select',
      'clear',
      'save',
      'legacy-save',
      'legacy-publish',
      'issue-assignment',
      'compare',
      'create-delta',
      'apply-delta',
      'import-history',
      'export-history',
      'preview',
      'publish',
    ]) {
      const button = find<HTMLButtonElement>(id);
      const switching = id === 'read' || id === 'new' || id === 'recover' || id === 'delete-local';
      let disabled = !!work && !(switching && work === previewTask);
      if (id === 'add' || id === 'current') disabled ||= full;
      else if (id === 'delete-local') disabled ||= !library.value;
      else if (id === 'publish' || id === 'preview' || id === 'legacy-publish')
        disabled ||= !publishable;
      else if (id === 'save' || id === 'legacy-save' || id === 'compare' || id === 'create-delta')
        disabled ||= !material || !assignment.validity.valid;
      else if (
        id !== 'import-history' &&
        id !== 'export-history' &&
        id !== 'issue-assignment' &&
        id !== 'apply-delta' &&
        id !== 'read' &&
        id !== 'new' &&
        id !== 'recover' &&
        id !== 'overwrite'
      )
        disabled ||=
          !current || (id === 'up' && !index) || (id === 'down' && index === chapters.length - 1);
      button.disabled = disabled;
    }
    find<HTMLFieldSetElement>('track-panel').disabled = !!work;
    name.disabled = !!work;
    assignment.disabled = !!work;
    select.disabled = !!work;
    library.disabled = !!work && work !== previewTask;
    const matches = find<HTMLButtonElement>('matches');
    const proposed = current && suggestion?.chapter === current ? suggestion.puzzles.length : 0;
    matches.hidden = !proposed;
    matches.disabled = !!work;
    if (proposed) matches.textContent = label('matches') + ' · ' + proposed;
    for (const input of find('material').querySelectorAll('input')) input.disabled = !!work;
    results.update(publishable, !!work);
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
            name: caption || label('move', { number: String(moveNumber) }),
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

  async function run(
    operation: (signal: AbortSignal) => Promise<void>,
    preview = false,
    failure: Label = 'invalid',
  ) {
    if (work || !dialog.open) return;
    const task = new AbortController();
    work = task;
    if (preview) {
      previewTask = task;
      previewPanel.hidden = false;
    }
    message('busy');
    availability();
    try {
      await operation(task.signal);
    } catch (error) {
      if (!task.signal.aborted && work === task) {
        if (preview) previewPanel.hidden = true;
        message(error instanceof StudyCourseInputError ? error.issue : failure);
      }
    } finally {
      if (work === task) {
        work = undefined;
        if (previewTask === task) previewTask = undefined;
        render();
      }
    }
  }

  function allocate() {
    const ids = new Set(chapters.map(({ id }) => id.toLowerCase()));
    while (ids.has('chapter-' + (next + 1))) next++;
    return 'chapter-' + ++next;
  }

  function size(values: readonly CourseDraftChapter[]) {
    const unique = new Map(values.map(({ sourceSha256, source }) => [sourceSha256, source.size]));
    const total = [...unique.values()].reduce((sum, value) => sum + value, 0);
    if (total > COURSE_LIMITS.bytes) throw new RangeError('Course sources are too large');
  }

  function add(sources: readonly (File | StudyProject)[]) {
    void run(async (signal) => {
      if (chapters.length + sources.length > COURSE_LIMITS.chapters)
        throw new RangeError('Too many course chapters');
      const input = sources.map((source) => ({ source, id: allocate() }));
      const added = await worker.run({ kind: 'course-add', input }, signal);
      signal.throwIfAborted();
      size([...chapters, ...added]);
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
      if (dialog.open) return;
      dialog.showModal();
      void refreshLibrary().catch(() => {});
    },
    event,
  );
  type TrackingJobs = import('./course-jobs.js').CourseJobOutputs;
  let tracked: TrackingJobs['course-track'] | undefined;
  let refreshed: Exclude<TrackingJobs['course-refresh-source'], { checks: unknown }> | undefined;
  let retry: SourceRetry | undefined;
  function clearRetry() {
    retry = undefined;
    find('source-checks').replaceChildren();
  }
  const linked = find<HTMLSelectElement>('linked-source');
  const trackInput = find<HTMLInputElement>('track-input'),
    refreshInput = find<HTMLInputElement>('refresh-input');
  let reviewedHistory = '';
  function historyKey(history: Awaited<ReturnType<CourseAutosave['history']>>, id: string) {
    return JSON.stringify([
      history.temporary,
      history.entries.filter((r) => r.publication.courseId === id),
    ]);
  }
  async function readHistory(...args: Parameters<CourseAutosave['history']>) {
    const history = await autosave.history(...args);
    if (tracked && reviewedHistory !== historyKey(history, tracked.report.courseId)) {
      resetTracking();
      find('tracking-changed').hidden = false;
    }
    return history;
  }
  function resetTracking() {
    clearRetry();
    find('tracking-changed').hidden = true;
    find<HTMLButtonElement>('save-update').disabled = true;
    tracked = undefined;
    refreshed = undefined;
    linked.replaceChildren();
    find('track-data').hidden = true;
    find('update-info').textContent = '';
    renderCourseImpact(find('track-impact'));
    find('linked-info').textContent = '';
  }
  function renderTracking() {
    if (!tracked) return;
    const source = tracked.report.sources[linked.selectedIndex];
    if (!source) return;
    find('linked-info').textContent = [
      tracked.report.title,
      tracked.report.assignmentId,
      ...source.publications.map((item) => item.assignmentId),
      source.documentId.slice(0, 12) + ' @ ' + source.revisionId.slice(0, 12),
    ]
      .filter(Boolean)
      .join(' · ');
    find<HTMLButtonElement>('extract-source').disabled = !source.extractable;
    if (retry)
      renderSourceChecks(
        find('source-checks'),
        retry,
        mergeSummary,
        (current) => {
          if (current === retry && !work && tracked) refreshBatch(current.files);
        },
        () => message(),
      );
    const info = find('update-info');
    info.replaceChildren();
    if (refreshed) {
      for (const update of refreshed.updates) {
        const row = document.createElement('p');
        row.textContent = [
          update.documentId.slice(0, 12),
          update.fromRevision.slice(0, 12) + ' → ' + update.toRevision.slice(0, 12),
          'Δ ' + update.chapters.length,
          ...update.chapters,
          ...update.publications.map((pub) => pub.assignmentId),
        ]
          .filter(Boolean)
          .join(' · ');
        info.append(row);
        for (const text of mergeSummary(update.mergeChapters ?? [])) {
          const detail = document.createElement('p');
          detail.textContent = text;
          info.append(detail);
        }
      }
      const hashes = document.createElement('p');
      hashes.textContent =
        'SHA-256 · ' +
        refreshed.baseDigest.slice(0, 12) +
        ' → ' +
        refreshed.targetDigest.slice(0, 12);
      info.append(hashes);
    }
    renderCourseImpact(find('track-impact'), refreshed?.impact, refreshed?.hasHistory);
    find<HTMLButtonElement>('save-update').disabled = !refreshed?.updates.some(
      (update) => update.changed,
    );
  }
  on('track', () => trackInput.click());
  trackInput.addEventListener(
    'change',
    () => {
      const chosen = trackInput.files?.[0];
      trackInput.value = '';
      if (!chosen || work) return;
      resetTracking();
      void run(async (signal) => {
        const history = await readHistory();
        const value = await worker.run(
          {
            kind: 'course-track',
            input: { file: chosen, history: history.entries },
          },
          signal,
        );
        signal.throwIfAborted();
        tracked = value;
        reviewedHistory = historyKey(history, value.report.courseId);
        linked.replaceChildren(
          ...value.report.sources.map(
            (source) =>
              new Option(
                source.chapters.map((ch) => ch.title + ' (' + ch.id + ')').join(' · '),
                source.sha256,
              ),
          ),
        );
        find('track-data').hidden = false;
        renderTracking();
        message();
      });
    },
    event,
  );
  linked.addEventListener(
    'change',
    () => {
      if (retry?.files.length === 1) {
        clearRetry();
        message();
      }
      if (refreshed?.updates.length === 1) refreshed = undefined;
      renderTracking();
    },
    event,
  );
  on('extract-source', () => {
    if (!tracked) return;
    const edition = tracked.edition,
      chapter = tracked.report.sources[linked.selectedIndex]!.chapters[0]!.id;
    void run(async (signal) => {
      const source = await worker.run(
        { kind: 'course-extract-source', input: { edition, chapter } },
        signal,
      );
      signal.throwIfAborted();
      download('source.v3.banora.json', source);
      message('saved');
    });
  });
  on('refresh-source', () => refreshInput.click());
  refreshInput.addEventListener(
    'change',
    () => {
      const sources = Array.from(refreshInput.files ?? []);
      refreshInput.value = '';
      refreshBatch(sources);
    },
    event,
  );
  function refreshBatch(sources: File[]) {
    if (!sources.length || work || !tracked) return;
    refreshed = undefined;
    if (
      sources.length > COURSE_LIMITS.chapters ||
      sources.reduce((sum, file) => sum + file.size, 0) > COURSE_REFRESH_BYTES
    ) {
      if (sources !== retry?.files) clearRetry();
      renderTracking();
      return message('sourceBatchLimit');
    }
    clearRetry();
    const edition = tracked.edition,
      expected = linked.value;
    renderTracking();
    void run(
      async (signal) => {
        const history = await readHistory();
        signal.throwIfAborted();
        if (tracked?.edition !== edition) return message();
        const result = await worker.run(
          {
            kind: 'course-refresh-source',
            input: { edition, sources, history: history.entries },
          },
          signal,
        );
        signal.throwIfAborted();
        await readHistory();
        signal.throwIfAborted();
        if (tracked?.edition !== edition || (sources.length === 1 && linked.value !== expected))
          return;
        if ('checks' in result) {
          retry = { files: sources, checks: result.checks, replaced: new Set() };
          renderTracking();
          const mergeChapters = result.checks.flatMap((row) =>
            row.reason === 'merged-source' ? (row.mergeChapters ?? []) : [],
          );
          message(
            mergeChapters.length ? { code: 'merged-source', mergeChapters } : 'invalidSources',
          );
          return;
        }
        if (sources.length === 1 && result.updates[0]?.previousSha256 !== expected)
          throw new TypeError('Wrong source');
        refreshed = { ...result, hasHistory: result.hasHistory && !history.temporary };
        renderTracking();
        message();
      },
      false,
      'invalidSources',
    );
  }
  function saveTracked(editable: boolean) {
    if (!tracked) return;
    const candidate = refreshed ?? tracked;
    void run(async (signal) => {
      await readHistory();
      signal.throwIfAborted();
      if ((refreshed ?? tracked) !== candidate) return message();
      if (editable) download('editable.banora-course', candidate.legacyPackage);
      else download('tracked.banora-course', candidate.edition);
      message('saved');
    });
  }
  on('save-edition', () => saveTracked(false));
  on('save-package', () => saveTracked(true));
  on('save-update', () => {
    if (!tracked || !refreshed) return;
    const reviewed = refreshed;
    const input = {
      base: tracked.edition,
      target: reviewed.edition,
      baseDigest: reviewed.baseDigest,
      targetDigest: reviewed.targetDigest,
    };
    void run(async (signal) => {
      await readHistory();
      signal.throwIfAborted();
      if (refreshed !== reviewed) return message();
      const delta = await worker.run({ kind: 'course-edition-delta', input }, signal);
      signal.throwIfAborted();
      await readHistory();
      signal.throwIfAborted();
      if (refreshed !== reviewed || tracked?.edition !== input.base) return;
      download('source.banora-delta', delta);
      message('saved');
    });
  });
  const stop = () => {
    resetTracking();
    listing++;
    clearPreview();
    work?.abort();
    work = undefined;
    worker.close();
    results.reset();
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
  on('create-delta', () => deltaBase.click());
  on('apply-delta', () => deltaFiles.click());
  on('new', () => {
    if (dirty && !window.confirm(label('discardForNew'))) return;
    clearPreview();
    void run(async (signal) => {
      await autosave.flush();
      signal.throwIfAborted();
      autosave.accept();
      library.value = '';
      storageConflict = false;
      const identity = crypto.randomUUID();
      load({ title: '', chapters: [], courseId: identity, lineage: identity });
      storageMessage();
      message();
    });
  });
  on('recover', () => {
    if (dirty && !window.confirm(label('discardForRecovery'))) return;
    const selected = library.value;
    clearPreview();
    void run(async (signal) => {
      try {
        await refreshLibrary(signal);
        const id = selected || library.value;
        const saved = id ? await autosave.read(id) : undefined;
        signal.throwIfAborted();
        if (!saved) {
          message();
          storageMessage('noLocal');
          return;
        }
        const restored = await worker.run({ kind: 'course-restore', input: saved.draft }, signal);
        signal.throwIfAborted();
        autosave.accept(saved.entry);
        library.value = saved.entry.id;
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
  library.addEventListener('change', availability, event);
  on('delete-local', () => {
    const entry = entries.find(({ id }) => id === library.value);
    if (!entry || !window.confirm(label('confirmDelete'))) return;
    clearPreview();
    void run(async (signal) => {
      try {
        // Flush edits before deleting another draft. A changed selected revision must be re-confirmed.
        const active = await autosave.remove(entry, signal);
        if (active) storageConflict = false;
        signal.throwIfAborted();
        if (active) dirty = !!name.value || !!chapters.length;
        entries = entries.filter(({ id }) => id !== entry.id);
        renderLibrary();
        storageMessage('deletedLocal');
      } catch {
        if (signal.aborted) return;
        await refreshLibrary(signal).catch(() => {});
        if (!signal.aborted) storageMessage('failedDelete');
      }
      message();
    });
  });
  on('overwrite', () => {
    if (!autosaveEnabled() || !window.confirm(label('confirmOverwrite'))) return;
    void run(async (signal) => {
      const local = draft();
      try {
        const { entries: remote } = await autosave.list();
        signal.throwIfAborted();
        const latest = remote.find(({ id }) => id === autosave.id);
        if (!latest) {
          message();
          storageMessage('noLocal');
          return;
        }
        autosave.accept(latest);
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
    clearPreview();
    results.reset();
    invalidateComparison();
    suggestion = undefined;
    name.value = loaded.title;
    lineage = loaded.lineage;
    courseId = loaded.courseId ?? loaded.lineage ?? crypto.randomUUID();
    assignmentId = loaded.assignmentId;
    assignment.value = assignmentId ?? '';
    assignment.setCustomValidity('');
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
      clearPreview();
      void run(async (signal) => {
        await autosave.flush();
        signal.throwIfAborted();
        const loaded = await worker.run({ kind: 'course-open', input: chosen }, signal);
        signal.throwIfAborted();
        autosave.accept();
        library.value = '';
        storageConflict = false;
        storageMessage();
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
        const result = await worker.run(
          { kind: 'course-replace', input: { previous, source } },
          signal,
        );
        signal.throwIfAborted();
        if (chapters[selected] !== previous) return;
        size(chapters.map((chapter) => (chapter === previous ? result.chapter : chapter)));
        chapters[selected] = result.chapter;
        suggestion = { chapter: result.chapter, puzzles: result.matching };
        changed();
        message('replaced');
      });
    },
    event,
  );
  deltaBase.addEventListener(
    'change',
    () => {
      const base = deltaBase.files?.[0];
      deltaBase.value = '';
      if (!base || find<HTMLButtonElement>('create-delta').disabled) return;
      void run(async (signal) => {
        const artifact = await worker.run(
          {
            kind: 'course-create-delta',
            input: { base, draft: { ...draft(), title: name.value.trim() } },
          },
          signal,
        );
        signal.throwIfAborted();
        download('course.banora-delta', artifact);
        message('saved');
      });
    },
    event,
  );
  deltaFiles.addEventListener(
    'change',
    () => {
      const inputs = Array.from(deltaFiles.files ?? []);
      deltaFiles.value = '';
      if (!inputs.length || find<HTMLButtonElement>('apply-delta').disabled) return;
      if (inputs.length !== 2) {
        message('invalid-delta');
        return;
      }
      void run(async (signal) => {
        const output = await worker.run(
          { kind: 'course-apply-delta', input: [inputs[0]!, inputs[1]!] },
          signal,
        );
        signal.throwIfAborted();
        download('updated.banora-course', output);
        message('saved');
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
        const history = await readHistory();
        signal.throwIfAborted();
        const comparison = await worker.run(
          {
            kind: 'course-compare',
            input: { previous, draft: snapshot, history: history.entries },
          },
          signal,
        );
        signal.throwIfAborted();
        if (captured !== revision) return;
        report = comparison.comparison;
        impact = comparison.impact;
        renderComparison();
        message();
      });
    },
    event,
  );
  const historyFile = find<HTMLInputElement>('history-file');
  on('import-history', () => {
    if (!work) historyFile.click();
  });
  historyFile.addEventListener(
    'change',
    () => {
      const selected = historyFile.files?.[0];
      historyFile.value = '';
      if (!selected) return;
      void run(async (signal) => {
        let entries;
        try {
          if (selected.size > COURSE_HISTORY_LIMITS.bytes) throw new RangeError();
          entries = readCourseHistory(
            new TextDecoder('utf-8', { fatal: true }).decode(await selected.arrayBuffer()),
          );
        } catch {
          if (!signal.aborted) {
            message();
            historyNotice('historyInvalid');
          }
          return;
        }
        signal.throwIfAborted();
        const history = await readHistory(entries);
        signal.throwIfAborted();
        invalidateComparison();
        historyNotice(history.temporary ? 'historyTemporary' : 'historyImported');
        message();
      });
    },
    event,
  );
  on('export-history', () => {
    void run(async (signal) => {
      const history = await readHistory();
      signal.throwIfAborted();
      download(
        'course.banora-history.json',
        new Blob([serializeCourseHistory(history.entries) + '\n'], { type: 'application/json' }),
      );
      if (history.temporary) historyNotice('historyTemporary');
      message('saved');
    });
  });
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
  assignment.addEventListener(
    'input',
    () => {
      const value = assignment.value.trim();
      assignment.setCustomValidity(
        !value || isCourseLineage(value) ? '' : label('invalidAssignment'),
      );
      if (assignment.validity.valid) {
        assignmentId = value || undefined;
        changed();
      }
      availability();
    },
    event,
  );
  on('issue-assignment', () => {
    assignmentId = crypto.randomUUID();
    assignment.value = assignmentId;
    assignment.setCustomValidity('');
    changed();
    availability();
  });
  for (const id of ['save', 'legacy-save', 'publish', 'legacy-publish'] as const)
    on(id, () => {
      void run(async (signal) => {
        const snapshot = { ...draft(), title: name.value.trim() };
        if (id === 'save' || id === 'legacy-save') {
          const content = await worker.run(
            { kind: id === 'save' ? 'course-save' : 'course-save-legacy', input: snapshot },
            signal,
          );
          signal.throwIfAborted();
          download(id === 'save' ? 'course.banora-course' : 'course.banora-course.json', content);
        } else {
          const { html, record } = await worker.run(
            {
              kind: 'course-publish',
              input: {
                draft: snapshot,
                ...lessonLanguage(),
                legacy: id === 'legacy-publish',
              },
            },
            signal,
          );
          signal.throwIfAborted();
          download('course.html', html);
          if (record) {
            const history = await readHistory([record]);
            signal.throwIfAborted();
            historyNotice(history.temporary ? 'historyTemporary' : undefined);
          }
        }
        if (id === 'save') dirty = false;
        message('saved');
      });
    });

  on('preview', () => {
    clearPreview();
    void run(async (signal) => {
      const before = revision;
      const content = await worker.run(
        {
          kind: 'course-preview',
          input: {
            draft: { ...draft(), title: name.value.trim() },
            ...lessonLanguage(),
          },
        },
        signal,
      );
      signal.throwIfAborted();
      if (before !== revision || !dialog.open) return clearPreview();
      previewUrl = URL.createObjectURL(content);
      previewFrame.src = previewUrl;
      previewFrame.hidden = false;
      message();
      find('close-preview').focus();
    }, true);
  });
  on('close-preview', () => {
    clearPreview();
    message();
    availability();
    find('preview').focus();
  });

  function localize() {
    setUiText(opener, 'Course lessons');
    previewFrame.title = label('preview');
    for (const item of dialog.querySelectorAll<HTMLElement>('[data-course]'))
      item.textContent = label(item.dataset.course as Label);
    message(notice);
    storageMessage(storageNotice);
    renderLibrary();
    renderComparison();
    renderTracking();
    results.render();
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
