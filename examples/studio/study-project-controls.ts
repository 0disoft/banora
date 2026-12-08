import type { AnalysisSettings } from '@0disoft/banora/analysis';
import type { RecordCheckpointPreview } from '@0disoft/banora/controller';
import type { RulePolicy } from '@0disoft/banora/core';
import { prepareStudyProjectAsync, STUDY_PROJECT_LIMITS } from '@0disoft/banora/study-project';
import type { PreparedStudyProject, StudyProject } from '@0disoft/banora/study-project';
import { recordNodeAt } from '@0disoft/banora/sgf';
import type { RecordLocator, SgfRecord } from '@0disoft/banora/sgf';
import { PuzzleSession } from '@0disoft/banora/puzzle';
import { getUiLocale, setUiText, subscribeUiLanguage, translateUi } from '../ui-language.js';
import type { StudioBoard, StudioTabTask, StudioWorkspace } from './workspace.js';
import type { StudyDraftSnapshot } from './draft-store.js';
import { runStudyJob } from './study-project-client.js';
import type { PreparedTeachingFiles } from './study-project-jobs.js';
import './study-project.css';

type StudyReview = NonNullable<StudyProject['review']>;
type ReplaceCheckpoint = (
  checkpoint: RecordCheckpointPreview,
  filename: string,
  task: StudioTabTask,
  restored: () => void,
  message?: string,
) => Promise<void>;

interface StudyDraft {
  generation: number;
  edited?: boolean;
  title: string;
  positions: {
    nodeId: string;
    caption?: string;
    move: number;
    locator?: { record: WeakRef<SgfRecord>; target: RecordLocator };
  }[];
  puzzles: { id: string; text: string }[];
  review?: StudyReview;
}

const labels = {
  title: ['Study project', '학습 프로젝트'],
  name: ['Project title', '프로젝트 제목'],
  help: [
    'Keep a local file of this board, study positions, authored puzzles and an optional saved review.',
    '이 보드와 학습 국면, 직접 만든 퍼즐, 선택한 복기를 로컬 파일에 저장합니다.',
  ],
  open: ['Open project', '프로젝트 열기'],
  save: ['Download project', '프로젝트 다운로드'],
  publish: ['Publish materials', '교재 내보내기'],
  pin: ['Add current position', '현재 국면 추가'],
  puzzle: ['Attach puzzle file', '퍼즐 파일 첨부'],
  close: ['Close', '닫기'],
  positions: ['Study positions', '학습 국면'],
  puzzles: ['Authored puzzles', '직접 만든 퍼즐'],
  caption: ['Diagram caption', '도해 설명'],
  move: ['Move', '수'],
  go: ['Go to position', '이 국면으로 이동'],
  author: ['Create puzzle here', '이 국면에서 퍼즐 만들기'],
  up: ['Move up', '위로 이동'],
  down: ['Move down', '아래로 이동'],
  remove: ['Remove', '제거'],
  review: ['Open attached review', '첨부한 복기 열기'],
  detach: ['Remove attached review', '첨부한 복기 제거'],
  added: ['Position added to the study.', '학습 프로젝트에 국면을 추가했습니다.'],
  attached: ['Review attached.', '복기를 첨부했습니다.'],
  puzzleAdded: ['Puzzle attached.', '퍼즐을 첨부했습니다.'],
  duplicate: ['This entry already exists.', '이미 추가한 항목입니다.'],
  full: ['This project has reached its attachment limit.', '프로젝트 첨부 한도에 도달했습니다.'],
  missing: [
    'A study position no longer exists. Undo the edit or remove the position.',
    '학습 국면이 삭제되었습니다. 편집을 실행 취소하거나 해당 항목을 제거하세요.',
  ],
  invalid: [
    'Project validation failed. Check the title, references and attached review or puzzles.',
    '프로젝트 검증에 실패했습니다. 제목, 국면, 첨부한 복기와 퍼즐을 확인하세요.',
  ],
  opened: ['Study project opened.', '학습 프로젝트를 열었습니다.'],
  opening: ['Opening study project…', '학습 프로젝트를 여는 중…'],
  publishing: ['Preparing teaching materials…', '교재를 만드는 중…'],
  saving: ['Preparing project download…', '프로젝트 다운로드를 준비하는 중…'],
  saved: ['Project download started.', '프로젝트 다운로드를 시작했습니다.'],
  published: ['Materials are ready to download.', '교재를 다운로드할 수 있습니다.'],
  bundle: ['Download all materials (JSON)', '전체 교재 다운로드 (JSON)'],
  embed: ['Download web embed data (JSON)', '웹 임베드 데이터 다운로드 (JSON)'],
} as const;
type Label = keyof typeof labels;
const label = (key: Label) => labels[key][getUiLocale() === 'ko' ? 1 : 0];

const decode = async (file: File, bytes: number) => {
  if (file.size > bytes) throw RangeError('Study attachment too large');
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
    await file.arrayBuffer(),
  );
};

function attachablePuzzle(text: string) {
  const session = new PuzzleSession(JSON.parse(text.replace(/^\uFEFF/, '')));
  try {
    return { id: session.getState().id, text };
  } finally {
    session.dispose();
  }
}

export function mountStudyProject(
  panel: HTMLElement,
  workspace: StudioWorkspace,
  replace: ReplaceCheckpoint,
  openReview: (board: StudioBoard, attachment: StudyReview) => void,
  onDraftChange: () => void,
) {
  panel.innerHTML = `<div class="study-heading"><h2 id="study-title" tabindex="-1" data-study="title"></h2>
    <button type="button" class="button" id="study-close" data-study="close"></button></div>
    <p data-study="help"></p>
    <div class="study-actions">
      <button type="button" class="button" id="study-read" data-study="open"></button>
      <input type="file" id="study-file" accept=".json,application/json" hidden>
      <button type="button" class="button primary" id="study-save" data-study="save"></button>
      <button type="button" class="button" id="study-publish" data-study="publish"></button>
    </div>
    <label class="study-field"><span data-study="name"></span><input id="study-name" maxlength="${STUDY_PROJECT_LIMITS.title}"></label>
    <div class="study-actions">
      <button type="button" class="button" id="study-pin" data-study="pin"></button>
      <button type="button" class="button" id="study-puzzle" data-study="puzzle"></button>
      <input type="file" id="study-puzzle-file" accept=".json,application/json" hidden>
      <button type="button" class="button" id="study-review" data-study="review"></button>
      <button type="button" class="button" id="study-detach" data-study="detach"></button>
    </div>
    <h3 data-study="positions"></h3><ol id="study-positions"></ol>
    <h3 data-study="puzzles"></h3><ol id="study-puzzles"></ol>
    <p id="study-status" role="status"></p><div class="study-actions" id="study-downloads"></div>`;
  const find = <T extends HTMLElement = HTMLElement>(id: string) =>
    panel.querySelector<T>(`#study-${id}`)!;
  const opener = document.querySelector<HTMLButtonElement>('#study-open')!;
  const name = find<HTMLInputElement>('name');
  const abort = new AbortController();
  const event = { signal: abort.signal };
  const drafts = new WeakMap<StudioBoard, StudyDraft>();
  const draftAttachments = new WeakMap<
    StudyDraft,
    Pick<StudyDraftSnapshot, 'attachmentsId' | 'puzzles' | 'review'>
  >();
  const urls = new Map<string, ReturnType<typeof setTimeout>>();
  let shownBoard: StudioBoard | undefined;
  let shownRecord: SgfRecord | undefined;
  let work: StudioTabTask | undefined;
  // The archive was checked on open. Keep the board reference weak so edits can release it.
  const verifiedReviews = new WeakMap<
    StudyReview,
    { record: WeakRef<SgfRecord>; rules: RulePolicy }
  >();
  let notice: Label | undefined;
  let publication:
    | { board: StudioBoard; record: SgfRecord; draft: StudyDraft; materials: PreparedTeachingFiles }
    | undefined;

  function draftFor(board: StudioBoard): StudyDraft {
    const generation = board.controller.getState().recordGeneration;
    const draft = drafts.get(board);
    if (draft?.generation === generation) return draft;
    const created = {
      generation,
      title:
        board.filename.replace(/\.sgf$/i, '').slice(0, STUDY_PROJECT_LIMITS.title) || 'Go study',
      positions: [],
      puzzles: [],
    };
    drafts.set(board, created);
    return created;
  }

  function announce(message?: Label) {
    notice = message;
    find('status').textContent = message ? label(message) : '';
  }

  function setVisible(visible: boolean, focus = true) {
    panel.hidden = !visible;
    opener.setAttribute('aria-expanded', String(visible));
    if (visible) {
      render();
      if (focus) find('title').focus();
    } else if (focus) document.getElementById('app-menu')?.focus();
  }

  function button(title: string, action: () => void, disabled = false) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'button';
    control.textContent = title;
    control.disabled = disabled;
    control.addEventListener('click', action);
    return control;
  }

  function download(filename: string, file: Blob) {
    const link = document.createElement('a');
    const url = URL.createObjectURL(file);
    link.href = url;
    link.download = filename;
    link.click();
    urls.set(
      url,
      setTimeout(() => {
        URL.revokeObjectURL(url);
        urls.delete(url);
      }, 1_000),
    );
  }

  function fileStem(project: StudyDraft) {
    return (
      project.title.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'banora-study'
    );
  }

  function showDownloads() {
    const host = find('downloads');
    host.replaceChildren();
    const ready = publication;
    if (!ready || ready.board !== workspace.active || ready.record !== shownRecord) return;
    const { materials, draft } = ready;
    const stem = fileStem(draft);
    const publishButton = (description: string, filename: string, file: Blob) =>
      button(description, () => {
        if (
          publication === ready &&
          workspace.active === ready.board &&
          ready.board.controller.getState().record === ready.record
        )
          download(filename, file);
      });
    host.append(
      publishButton(label('bundle'), `${stem}.banora-materials.json`, materials.bundle),
      publishButton(label('embed'), `${stem}.banora-embed.json`, materials.embed),
    );
    for (const page of materials.pages) host.append(publishButton(page.name, page.name, page.file));
  }

  function changed() {
    publication = undefined;
    if (notice === 'published') announce();
    showDownloads();
  }

  function edited() {
    draftFor(workspace.active).edited = true;
    changed();
    onDraftChange();
  }

  function orderButtons<T>(items: T[], index: number) {
    const shift = (by: number) => {
      const next = index + by;
      [items[index], items[next]] = [items[next]!, items[index]!];
      edited();
      render();
    };
    return [
      button(label('up'), () => shift(-1), !!work || index === 0),
      button(label('down'), () => shift(1), !!work || index === items.length - 1),
      button(
        label('remove'),
        () => {
          items.splice(index, 1);
          edited();
          render();
        },
        !!work,
      ),
    ];
  }

  function render() {
    if (panel.hidden) return;
    const board = workspace.active;
    const draft = draftFor(board);
    if (name.value !== draft.title) name.value = draft.title;
    name.disabled = !!work;
    for (const id of ['read', 'save', 'publish', 'pin', 'puzzle', 'review', 'detach'])
      find<HTMLButtonElement>(id).disabled =
        !!work || (id === 'publish' && !draft.positions.length && !draft.puzzles.length);
    find('review').hidden = find('detach').hidden = !draft.review;
    find('positions').replaceChildren(
      ...draft.positions.map((position, index) => {
        const row = document.createElement('li');
        const captionLabel = document.createElement('label');
        const caption = document.createElement('input');
        caption.maxLength = STUDY_PROJECT_LIMITS.caption;
        caption.value = position.caption ?? '';
        caption.disabled = !!work;
        caption.addEventListener('input', () => {
          position.caption = caption.value || undefined;
          edited();
        });
        captionLabel.append(label('caption'), caption);
        const go = () => {
          if (board !== workspace.active || !board.controller.goTo(position.nodeId).ok) {
            announce('missing');
            return false;
          }
          return true;
        };
        row.append(
          `${label('move')} ${position.move}`,
          captionLabel,
          button(label('go'), go, !!work),
          button(
            label('author'),
            () => {
              if (go()) document.getElementById('puzzle-author-open')?.click();
            },
            !!work,
          ),
          ...orderButtons(draft.positions, index),
        );
        return row;
      }),
    );
    find('puzzles').replaceChildren(
      ...draft.puzzles.map((puzzle, index) => {
        const row = document.createElement('li');
        row.append(puzzle.id, ...orderButtons(draft.puzzles, index));
        return row;
      }),
    );
    showDownloads();
  }

  function addPosition(board: StudioBoard, nodeId: string): void {
    if (workspace.active !== board || work) return;
    setVisible(true, false);
    const draft = draftFor(board);
    const state = board.controller.inspectNode(nodeId);
    if (!state) return announce('missing');
    if (draft.positions.some((position) => position.nodeId === nodeId))
      return announce('duplicate');
    if (draft.positions.length === STUDY_PROJECT_LIMITS.positions) return announce('full');
    draft.positions.push({ nodeId, move: state.position.moveNumber });
    edited();
    render();
    announce('added');
  }

  function addPuzzles(
    board: StudioBoard,
    texts: readonly string[],
  ): 'added' | 'full' | 'duplicate' | 'invalid' {
    if (workspace.active !== board || !texts.length) return 'invalid';
    const draft = draftFor(board);
    const encoder = new TextEncoder();
    const bytes = draft.puzzles.reduce((sum, entry) => sum + encoder.encode(entry.text).length, 0);
    if (
      draft.puzzles.length + texts.length > STUDY_PROJECT_LIMITS.puzzles ||
      texts.reduce((sum, text) => sum + encoder.encode(text).length, bytes) >
        STUDY_PROJECT_LIMITS.puzzleBytes
    )
      return 'full';
    try {
      const puzzles = texts.map(attachablePuzzle);
      const ids = new Set(draft.puzzles.map(({ id }) => id.toLowerCase()));
      for (const { id } of puzzles) {
        const key = id.toLowerCase();
        if (ids.has(key)) return 'duplicate';
        ids.add(key);
      }
      draft.puzzles.push(...puzzles);
      edited();
      render();
      announce('puzzleAdded');
      return 'added';
    } catch {
      return 'invalid';
    }
  }

  async function addReviewPuzzles(task: StudioTabTask, texts: readonly string[]) {
    if (work || !task.current()) return 'invalid';
    const { board } = task.target;
    const draft = draftFor(board);
    if (draft.puzzles.length + texts.length > STUDY_PROJECT_LIMITS.puzzles) return 'full';
    try {
      const project = snapshot(board);
      if (!project) return 'invalid';
      const positions = JSON.stringify(project.positions);
      await runStudyJob(
        { kind: 'save', input: { ...project, puzzles: [...project.puzzles, ...texts] } },
        task.signal,
      );
      if (
        !task.current() ||
        work ||
        draftFor(board) !== draft ||
        draft.title !== project.title ||
        draft.review !== project.review ||
        draft.puzzles.length !== project.puzzles.length ||
        draft.puzzles.some(({ text }, index) => text !== project.puzzles[index]) ||
        JSON.stringify(locatePositions(board, draft)) !== positions
      )
        return 'invalid';
      return addPuzzles(board, texts);
    } catch {
      return 'invalid';
    }
  }

  function addPuzzle(board: StudioBoard, text: string): boolean {
    if (workspace.active !== board) return false;
    setVisible(true, false);
    const result = addPuzzles(board, [text]);
    if (result !== 'added') announce(result);
    return result === 'added';
  }

  async function run(kind: 'study-io' | 'replace', action: (task: StudioTabTask) => Promise<void>) {
    if (work) return;
    const task = workspace.beginTask(kind);
    work = task;
    const clear = () => {
      if (work === task) {
        work = undefined;
        if (notice === 'opening' || notice === 'publishing' || notice === 'saving') announce();
        render();
      }
    };
    task.signal.addEventListener('abort', clear, { once: true });
    render();
    try {
      await action(task);
    } catch {
      if (task.current()) announce('invalid');
    } finally {
      task.finish();
      task.signal.removeEventListener('abort', clear);
      clear();
    }
  }

  function attachReview(
    board: StudioBoard,
    settings: AnalysisSettings,
    save: () => Promise<string>,
  ) {
    if (board !== workspace.active || work) return;
    setVisible(true, false);
    void run('study-io', async (task) => {
      const archive = await save();
      if (!task.current()) return;
      draftFor(board).review = { settings, archive };
      edited();
      announce('attached');
    });
  }

  function locatePositions(board: StudioBoard, draft: StudyDraft) {
    const { record } = board.controller.getState();
    const reference = new WeakRef(record);
    const positions = [];
    for (const entry of draft.positions) {
      const target =
        entry.locator?.record.deref() === record
          ? entry.locator.target
          : board.controller.locateNode(entry.nodeId);
      if (!target) return;
      entry.locator = { record: reference, target };
      positions.push({
        target,
        ...(entry.caption === undefined ? {} : { caption: entry.caption }),
      });
    }
    return positions;
  }

  function captureDraft(board: StudioBoard): StudyDraftSnapshot | undefined {
    const draft = drafts.get(board);
    if (!draft?.edited || draft.generation !== board.controller.getState().recordGeneration) return;
    const positions = locatePositions(board, draft);
    if (!positions || !draft.title.trim()) throw Error('Invalid study draft');
    const puzzles = draft.puzzles.map(({ text }) => text);
    let attachments = draftAttachments.get(draft);
    if (
      !attachments ||
      attachments.review !== draft.review ||
      puzzles.length !== attachments.puzzles.length ||
      !puzzles.every((puzzle, index) => puzzle === attachments!.puzzles[index])
    ) {
      attachments = { attachmentsId: crypto.randomUUID(), puzzles, review: draft.review };
      draftAttachments.set(draft, attachments);
    }
    return { title: draft.title, positions, ...attachments };
  }

  function snapshot(board: StudioBoard): StudyProject | undefined {
    const draft = draftFor(board);
    const positions = locatePositions(board, draft);
    if (!positions) return;
    return {
      schemaVersion: 'banora.study-project/v1',
      checkpoint: board.controller.createCheckpoint(),
      title: draft.title,
      positions,
      puzzles: draft.puzzles.map(({ text }) => text),
      review: draft.review,
    };
  }

  async function emit(task: StudioTabTask, publish: boolean) {
    announce(publish ? 'publishing' : 'saving');
    const { board } = task.target;
    const project = snapshot(board);
    if (!project) return announce('missing');
    const draft = draftFor(board);
    if (!publish) {
      const file = await runStudyJob({ kind: 'save', input: project }, task.signal);
      if (!task.current()) return;
      download(`${fileStem(draft)}.banora-study.json`, file);
      announce('saved');
      return;
    }
    const proof = draft.review && verifiedReviews.get(draft.review);
    const rules = project.checkpoint.rules;
    const reviewVerified =
      proof?.record.deref() === board.controller.getState().record &&
      proof.rules.ko === rules.ko &&
      proof.rules.suicide === rules.suicide &&
      proof.rules.passStones === rules.passStones;
    const materials = await runStudyJob(
      { kind: 'publish', input: { project, reviewVerified } },
      task.signal,
    );
    if (!task.current()) return;
    publication = { board, record: board.controller.getState().record, draft, materials };
    render();
    announce('published');
  }

  opener.addEventListener('click', () => setVisible(true), event);
  find('close').addEventListener(
    'click',
    () => {
      work?.cancel();
      setVisible(false);
    },
    event,
  );
  name.addEventListener(
    'input',
    () => {
      draftFor(workspace.active).title = name.value;
      edited();
    },
    event,
  );
  find('pin').addEventListener(
    'click',
    () => {
      const board = workspace.active;
      addPosition(board, board.controller.getState().node.id);
    },
    event,
  );
  find('save').addEventListener(
    'click',
    () => void run('study-io', (task) => emit(task, false)),
    event,
  );
  find('publish').addEventListener(
    'click',
    () => void run('study-io', (task) => emit(task, true)),
    event,
  );
  find('review').addEventListener(
    'click',
    () => {
      const board = workspace.active;
      const attachment = draftFor(board).review;
      if (attachment) openReview(board, attachment);
    },
    event,
  );
  find('detach').addEventListener(
    'click',
    () => {
      delete draftFor(workspace.active).review;
      edited();
      render();
    },
    event,
  );
  const projectFile = find<HTMLInputElement>('file');
  const puzzleFile = find<HTMLInputElement>('puzzle-file');
  find('read').addEventListener('click', () => projectFile.click(), event);
  find('puzzle').addEventListener('click', () => puzzleFile.click(), event);
  projectFile.addEventListener(
    'change',
    () => {
      const file = projectFile.files?.[0];
      projectFile.value = '';
      if (!file) return;
      void run('replace', async (task) => {
        announce('opening');
        if (file.size > STUDY_PROJECT_LIMITS.bytes) throw RangeError('Study project too large');
        const bytes = await file.arrayBuffer();
        if (!task.current()) return;
        const { board } = task.target;
        const prepared = await prepareStudyProjectAsync(board.controller, bytes, {
          signal: task.signal,
          transfer: true,
        });
        if (!task.current()) return;
        await replace(
          prepared.preview,
          file.name.replace(/(?:\.banora-study)?\.json$/i, '') + '.sgf',
          task,
          () => restoreStudy(board, prepared),
          label('opened'),
        );
      });
    },
    event,
  );
  function restoreStudy(
    board: StudioBoard,
    { project, puzzleIds, positionMoves, reviewVerified }: PreparedStudyProject,
  ) {
    const { record, recordGeneration } = board.controller.getState();
    const reference = new WeakRef(record);
    if (project.review && reviewVerified)
      verifiedReviews.set(project.review, {
        record: new WeakRef(record),
        rules: project.checkpoint.rules,
      });
    drafts.set(board, {
      generation: recordGeneration,
      edited: true,
      title: project.title,
      positions: project.positions.map(({ target, caption }, index) => {
        const node = recordNodeAt(record, target)!;
        return {
          nodeId: node.id,
          move: positionMoves[index]!,
          caption,
          locator: { record: reference, target },
        };
      }),
      puzzles: project.puzzles.map((text, index) => ({ text, id: puzzleIds[index]! })),
      review: project.review,
    });
    changed();
    onDraftChange();
    render();
    announce('opened');
  }
  puzzleFile.addEventListener(
    'change',
    () => {
      const file = puzzleFile.files?.[0];
      puzzleFile.value = '';
      if (!file) return;
      void run('study-io', async (task) => {
        const text = await decode(file, STUDY_PROJECT_LIMITS.puzzleBytes);
        if (task.current()) addPuzzle(task.target.board, text);
      });
    },
    event,
  );
  const unsubscribeBoard = workspace.controller.subscribe((state) => {
    const board = workspace.active;
    if (board === shownBoard && state.record === shownRecord) return;
    if (board !== shownBoard) announce();
    shownBoard = board;
    shownRecord = state.record;
    if (publication && publication.record !== shownRecord) changed();
    render();
  });
  const localize = () => {
    setUiText(opener, 'Study project');
    for (const element of panel.querySelectorAll<HTMLElement>('[data-study]')) {
      const key = element.dataset.study as Label;
      element.textContent = key === 'title' ? translateUi('Study project') : label(key);
    }
    announce(notice);
    render();
  };
  const unsubscribeLocale = subscribeUiLanguage(localize);
  localize();
  return {
    addPosition,
    attachReview,
    restoreStudy,
    captureDraft,
    snapshot,
    addReviewPuzzles,
    hasPuzzle: (board: StudioBoard, id: string) =>
      draftFor(board).puzzles.some((puzzle) => puzzle.id.toLowerCase() === id.toLowerCase()),
    addPuzzle: (text: string) => !work && addPuzzle(workspace.active, text),
    dispose() {
      work?.cancel();
      abort.abort();
      unsubscribeLocale();
      unsubscribeBoard();
      for (const [url, timer] of urls) {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
      }
      urls.clear();
    },
  };
}
