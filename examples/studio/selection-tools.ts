import { AnalysisBatchSession, ANALYSIS_BATCH_LIMITS } from '@0disoft/banora/analysis';
import type { AnalysisBatchState } from '@0disoft/banora/analysis';
import { createDiagramBook, DIAGRAM_BOOK_LIMITS } from '@0disoft/banora/diagram-book';
import { KataGoProvider } from '@0disoft/banora/katago';
import { getRuleProfile } from '@0disoft/banora/rules';
import { recordLocatorFor, recordNodeAt } from '@0disoft/banora/sgf';
import type { RecordLocator } from '@0disoft/banora/sgf';
import type { RecordController } from '@0disoft/banora/controller';
import { getUiLocale, subscribeUiLanguage } from '../ui-language.js';
import type { StudioKataGoConnection } from './katago-connection.js';
import {
  formatKataGoDiagnostic,
  formatKataGoProfile,
  kataGoDiagnostics,
} from './katago-diagnostics.js';
import type { KataGoDiagnostic } from './katago-diagnostics.js';
import type { StudioTabTask, StudioWorkspace } from './workspace.js';

const labels = {
  book: ['Diagram book', '교재용 도해'],
  title: ['Book title', '교재 제목'],
  perPage: ['Diagrams per page', '페이지당 도해 수'],
  first: ['First move number', '첫 수 번호'],
  last: ['Last move number', '마지막 수 번호'],
  puzzle: ['Attach puzzle JSON', '퍼즐 JSON 첨부'],
  build: ['Prepare SVG pages', 'SVG 페이지 만들기'],
  caption: ['Caption', '캡션'],
  analysis: ['Batch analysis', '선택 국면 일괄 분석'],
  engine: ['KataGo connection', 'KataGo 연결 방식'],
  local: ['Local engine', '로컬 엔진'],
  manualMode: ['Manual JSON Lines', 'JSON Lines 수동 입력'],
  localIdle: [
    'Start analysis to connect to the local engine.',
    '분석을 시작하면 로컬 엔진에 연결합니다.',
  ],
  connecting: ['Connecting to local KataGo…', '로컬 KataGo에 연결 중…'],
  connected: ['Local KataGo connected.', '로컬 KataGo에 연결되었습니다.'],
  unavailable: kataGoDiagnostics.launcher,
  probe: kataGoDiagnostics.probe,
  disconnect: ['Disconnect engine', '엔진 연결 끊기'],
  manual: [
    'Copy the outgoing KataGo JSON lines to your engine and paste its responses below.',
    '보낼 KataGo JSON을 엔진에 입력하고 응답을 아래에 붙여 넣으세요.',
  ],
  start: ['Analyze selected positions', '선택 국면 분석'],
  cancel: ['Cancel analysis', '분석 취소'],
  outgoing: ['Outgoing KataGo JSON', '보낼 KataGo JSON'],
  incoming: ['Incoming KataGo JSON', '받은 KataGo JSON'],
  clearOutgoing: ['Clear sent lines', '보낸 줄 지우기'],
  receive: ['Process responses', '응답 처리'],
  position: ['Position', '국면'],
  status: ['Status', '상태'],
  win: ['Black win probability', '흑 승률'],
  lead: ['Black score lead', '흑 점수 차'],
  visits: ['Visits', '탐색 수'],
  queued: ['Queued', '대기 중'],
  running: ['Analyzing', '분석 중'],
  ready: ['Ready', '완료'],
  error: ['Failed', '실패'],
  cancelled: ['Cancelled', '취소됨'],
  stale: [
    'The source changed. Select positions again.',
    '기보가 변경되었습니다. 국면을 다시 선택하세요.',
  ],
  invalid: [
    'Check the selected positions, options or puzzle and try again.',
    '선택 국면, 옵션 또는 퍼즐을 확인해 주세요.',
  ],
  badResponse: ['Enter valid KataGo JSON responses.', '유효한 KataGo JSON 응답을 입력해 주세요.'],
  count: [
    'Select at most 32 positions for these tools.',
    '이 도구에서는 국면을 최대 32개까지 선택할 수 있습니다.',
  ],
  manifest: ['Download manifest', '목록 다운로드'],
} as const;

type Label = keyof typeof labels;
const message = (key: Label) => labels[key][getUiLocale() === 'ko' ? 1 : 0];
const LINE_LIMIT = 1_048_576;
const CONSOLE_LIMIT = 4 * LINE_LIMIT;

export interface SelectedPosition {
  readonly nodeId: string;
  readonly target: RecordLocator;
  readonly gameIndex: number;
  readonly moveNumber: number;
}

function save(text: string, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function mountSelectionTools(
  host: HTMLElement,
  workspace: StudioWorkspace,
  local: StudioKataGoConnection,
) {
  host.innerHTML = `<p id="selection-tools-notice" role="status"></p>
    <details id="diagram-book-panel"><summary data-selection-label="book"></summary>
      <div class="search-actions">
        <label><span data-selection-label="title"></span><input id="diagram-book-title" maxlength="100"></label>
        <label><span data-selection-label="perPage"></span><select id="diagram-book-size"><option>1</option><option>2</option><option selected>4</option><option>6</option></select></label>
        <label><span data-selection-label="first"></span><input id="diagram-book-first" type="number" min="0" step="1"></label>
        <label><span data-selection-label="last"></span><input id="diagram-book-last" type="number" min="0" step="1"></label>
      </div>
      <ol id="diagram-book-captions"></ol>
      <label><span data-selection-label="puzzle"></span><input id="diagram-book-puzzle" type="file" accept=".json,application/json"></label>
      <button class="button" id="diagram-book-build" type="button" data-selection-label="build"></button>
      <div id="diagram-book-output" class="search-actions"></div>
    </details>
    <details id="batch-analysis-panel"><summary data-selection-label="analysis"></summary>
      <div class="search-actions">
        <label><span data-selection-label="engine"></span><select id="batch-analysis-mode">
          <option value="local" data-selection-label="local"></option>
          <option value="manual" data-selection-label="manualMode"></option>
        </select></label>
        <button class="button" id="batch-analysis-probe" type="button" data-selection-label="probe" hidden></button>
        <button class="button" id="batch-analysis-disconnect" type="button" data-selection-label="disconnect" hidden></button>
      </div>
      <p id="batch-analysis-connection" role="status" hidden></p>
      <p id="batch-engine-profile" hidden></p>
      <div class="search-actions">
        <button class="button" id="batch-analysis-start" type="button" data-selection-label="start"></button>
        <button class="button" id="batch-analysis-cancel" type="button" data-selection-label="cancel" disabled></button>
      </div>
      <div id="batch-analysis-manual">
        <p data-selection-label="manual"></p>
        <label><span data-selection-label="outgoing"></span><textarea id="batch-analysis-outgoing" rows="3" readonly></textarea></label>
        <button class="button" id="batch-analysis-clear-outgoing" type="button" data-selection-label="clearOutgoing"></button>
        <label><span data-selection-label="incoming"></span><textarea id="batch-analysis-incoming" rows="3" maxlength="${CONSOLE_LIMIT}"></textarea></label>
        <button class="button" id="batch-analysis-receive" type="button" data-selection-label="receive" disabled></button>
      </div>
      <table id="batch-analysis-results" hidden><thead><tr>
        <th data-selection-label="position"></th><th data-selection-label="status"></th>
        <th data-selection-label="win"></th><th data-selection-label="lead"></th><th data-selection-label="visits"></th>
      </tr></thead><tbody></tbody></table>
    </details>`;
  const find = <T extends HTMLElement>(id: string) => host.querySelector<T>(`#${id}`)!;
  const signal = new AbortController();
  const listener = { signal: signal.signal };
  const output = find('diagram-book-output'),
    captions = find('diagram-book-captions');
  const build = find<HTMLButtonElement>('diagram-book-build');
  const start = find<HTMLButtonElement>('batch-analysis-start');
  const cancel = find<HTMLButtonElement>('batch-analysis-cancel');
  const receive = find<HTMLButtonElement>('batch-analysis-receive');
  const outgoing = find<HTMLTextAreaElement>('batch-analysis-outgoing');
  const incoming = find<HTMLTextAreaElement>('batch-analysis-incoming');
  const results = find<HTMLTableElement>('batch-analysis-results');
  const rows = results.tBodies[0]!;
  const mode = find<HTMLSelectElement>('batch-analysis-mode');
  const disconnect = find<HTMLButtonElement>('batch-analysis-disconnect');
  const probe = find<HTMLButtonElement>('batch-analysis-probe');
  const profileNotice = find('batch-engine-profile');
  const manual = find('batch-analysis-manual');
  const connectionStatus = find('batch-analysis-connection');
  mode.value = new URLSearchParams(location.search).get('katago') === 'local' ? 'local' : 'manual';
  const unsubscribeConnection = local.subscribe(controls);
  let selected: readonly SelectedPosition[] = [];
  let bookTask: StudioTabTask | undefined;
  let analysisTask: StudioTabTask | undefined;
  let probeTask: StudioTabTask | undefined;
  let diagnostic: KataGoDiagnostic | undefined;
  let starting = false;
  let notice: Label | undefined;
  let batch: AnalysisBatchSession | undefined;
  let manualProvider: KataGoProvider | undefined;
  function announce(key?: Label) {
    notice = key;
    find('selection-tools-notice').textContent = key ? message(key) : '';
  }
  function positionTitle(item: SelectedPosition): string {
    const format = new Intl.NumberFormat(getUiLocale(), { useGrouping: false });
    return getUiLocale() === 'ko'
      ? `대국 ${format.format(item.gameIndex + 1)} · ${format.format(item.moveNumber)}수`
      : `Game ${format.format(item.gameIndex + 1)} · Move ${format.format(item.moveNumber)}`;
  }
  function controls() {
    const enabled = selected.length > 0 && selected.length <= DIAGRAM_BOOK_LIMITS.positions;
    const running = batch?.getState().status === 'running';
    build.disabled = !enabled;
    start.disabled = !enabled || running || starting;
    cancel.disabled = !running && !starting;
    receive.disabled = !running || !manualProvider;
    manual.hidden = mode.value !== 'manual';
    connectionStatus.hidden = !manual.hidden;
    const status = probeTask
      ? message('connecting')
      : diagnostic
        ? formatKataGoDiagnostic(diagnostic)
        : local.state === 'unavailable'
          ? formatKataGoDiagnostic(local.failure)
          : message(local.state === 'idle' ? 'localIdle' : local.state);
    if (connectionStatus.textContent !== status) connectionStatus.textContent = status;
    disconnect.hidden = !manual.hidden || local.state !== 'connected';
    probe.hidden = !manual.hidden;
    probe.disabled = Boolean(running || starting || probeTask);
    start.disabled ||= !!probeTask;
    profileNotice.hidden = !manual.hidden || !local.profile;
    profileNotice.textContent = formatKataGoProfile(local.profile);
  }
  function render(state: AnalysisBatchState) {
    results.hidden = state.status === 'stale';
    rows.replaceChildren();
    if (state.status !== 'stale') {
      const percentage = new Intl.NumberFormat(getUiLocale(), {
        style: 'percent',
        maximumFractionDigits: 1,
      });
      const number = new Intl.NumberFormat(getUiLocale(), { maximumFractionDigits: 1 });
      for (const [index, row] of state.rows.entries()) {
        const tr = rows.insertRow();
        tr.dataset.status = row.status;
        const position = tr.insertCell();
        position.textContent = positionTitle(selected[index]!);
        const status = tr.insertCell();
        status.textContent = message(row.status);
        if (row.status === 'error') status.title = row.error.message;
        const root = row.status === 'ready' ? row.result.root : undefined;
        for (const metric of root
          ? [
              percentage.format(root.winProbabilityBlack),
              number.format(root.scoreLeadBlack),
              number.format(root.visits),
            ]
          : ['–', '–', '–'])
          tr.insertCell().textContent = metric;
      }
    }
    controls();
  }
  function invalidateBook() {
    bookTask?.cancel();
  }
  function clearBook() {
    bookTask = undefined;
    output.replaceChildren();
  }
  function resetAnalysis() {
    if (analysisTask) analysisTask.cancel();
    else clearAnalysis();
  }
  function clearAnalysis() {
    const wasConnecting = analysisTask && starting && local.state === 'connecting';
    analysisTask = undefined;
    starting = false;
    batch?.dispose();
    manualProvider?.dispose();
    if (wasConnecting) local.disconnect();
    batch = undefined;
    manualProvider = undefined;
    rows.replaceChildren();
    results.hidden = true;
    outgoing.value = incoming.value = '';
    announce(selected.length > DIAGRAM_BOOK_LIMITS.positions ? 'count' : undefined);
    controls();
  }
  function reset() {
    probeTask?.cancel();
    diagnostic = undefined;
    invalidateBook();
    resetAnalysis();
  }
  function targets(controller: RecordController): readonly RecordLocator[] {
    const source = controller.getState();
    return selected.map((item) => {
      if (recordNodeAt(source.record, item.target)?.id === item.nodeId) return item.target;
      const state = controller.inspectNode(item.nodeId);
      const target = state && recordLocatorFor(source.record, state.gameIndex, state.path);
      if (!target) throw new RangeError('Unavailable selected position');
      return target;
    });
  }
  function batchSettings(controller: RecordController) {
    const { rules } = controller.getState().position;
    const profile = getRuleProfile(
      rules.passStones
        ? 'aga-area'
        : rules.suicide === 'allow'
          ? 'tromp-taylor'
          : 'japanese-territory',
    );
    return { scoring: profile.scoring };
  }
  function fileButton(task: StudioTabTask, name: string, text: string, type: string, title = name) {
    const button = document.createElement('button');
    button.className = 'button';
    button.type = 'button';
    button.textContent = title;
    button.onclick = () => {
      if (task.current()) save(text, name, type);
    };
    return button;
  }
  build.addEventListener(
    'click',
    async () => {
      const task = workspace.beginTask('diagram-book');
      bookTask = task;
      task.signal.addEventListener('abort', clearBook, { once: true });
      try {
        const chosen = find<HTMLInputElement>('diagram-book-puzzle').files?.[0];
        if (chosen && chosen.size > DIAGRAM_BOOK_LIMITS.puzzleBytes)
          throw new RangeError('Puzzle is too large');
        const puzzle =
          chosen &&
          new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
            await chosen.arrayBuffer(),
          );
        if (!task.current()) return;
        const { controller, filename } = task.target.board;
        const first = find<HTMLInputElement>('diagram-book-first').value;
        const last = find<HTMLInputElement>('diagram-book-last').value;
        if (Boolean(first) !== Boolean(last)) throw new RangeError('Supply both ends of the range');
        const book = createDiagramBook(controller, {
          title: find<HTMLInputElement>('diagram-book-title').value || message('book'),
          sourceName: filename,
          perPage: Number(find<HTMLSelectElement>('diagram-book-size').value),
          positions: targets(controller).map((target, i) => ({
            target,
            caption: captions.querySelectorAll('input')[i]?.value || positionTitle(selected[i]!),
            ...(first ? { moveRange: [Number(first), Number(last)] as const } : {}),
          })),
          ...(puzzle === undefined ? {} : { puzzles: [puzzle] }),
        });
        output.replaceChildren(
          fileButton(
            task,
            'diagram-book.json',
            JSON.stringify(book.manifest, null, 2) + '\n',
            'application/json',
            message('manifest'),
          ),
          ...book.pages.map((file) => fileButton(task, file.name, file.text, 'image/svg+xml')),
          ...book.puzzles.map((file) => fileButton(task, file.name, file.text, 'application/json')),
        );
        announce();
      } catch {
        if (task.current()) {
          task.cancel();
          announce('invalid');
        }
      }
    },
    listener,
  );
  find('diagram-book-panel').addEventListener('input', invalidateBook, listener);
  start.addEventListener(
    'click',
    async () => {
      resetAnalysis();
      diagnostic = undefined;
      const task = workspace.beginTask('analysis');
      analysisTask = task;
      task.signal.addEventListener('abort', clearAnalysis, { once: true });
      const { controller } = task.target.board;
      try {
        const positions = targets(controller);
        if (mode.value === 'local') {
          starting = true;
          controls();
        } else
          manualProvider = new KataGoProvider(
            {
              sendLine(line) {
                if (outgoing.value.length + line.length + 1 > CONSOLE_LIMIT)
                  throw new RangeError('Outgoing analysis buffer exceeds its limit');
                outgoing.value += line + '\n';
              },
            },
            {
              id: 'studio-manual-batch',
              perspective: 'black',
              maxPending: ANALYSIS_BATCH_LIMITS.concurrency,
            },
          );
        const provider =
          manualProvider ??
          (await local
            .connect()
            .then(async (connected) => {
              await local.identify();
              return connected;
            })
            .catch(() => undefined));
        if (!task.current()) return;
        starting = false;
        if (!provider) {
          diagnostic = local.failure;
          task.cancel();
          return;
        }
        batch = new AnalysisBatchSession(
          controller,
          provider,
          batchSettings(controller),
          positions,
          {
            concurrency: 2,
            request: { maxVisits: 256 },
          },
        );
        batch.subscribe((state) => {
          if (task.current()) render(state);
        });
        void batch.start();
      } catch {
        if (task.current()) {
          resetAnalysis();
          announce('invalid');
        }
      }
    },
    listener,
  );
  cancel.addEventListener(
    'click',
    () => {
      if (starting) resetAnalysis();
      else batch?.cancel();
    },
    listener,
  );
  mode.addEventListener(
    'change',
    () => {
      const hadAnalysis = analysisTask !== undefined;
      probeTask?.cancel();
      diagnostic = undefined;
      resetAnalysis();
      if (hadAnalysis) local.disconnect();
    },
    listener,
  );
  disconnect.addEventListener(
    'click',
    () => {
      probeTask?.cancel();
      diagnostic = undefined;
      batch?.cancel();
      local.disconnect();
    },
    listener,
  );
  probe.addEventListener(
    'click',
    async () => {
      if (probeTask || starting || batch?.getState().status === 'running') return;
      const task = workspace.beginTask('analysis');
      const controller = task.target.board.controller;
      const snapshot = controller.getState();
      probeTask = task;
      diagnostic = undefined;
      const clear = () => {
        if (probeTask !== task) return;
        probeTask = undefined;
        controls();
      };
      task.signal.addEventListener('abort', clear, { once: true });
      controls();
      try {
        const result = await local.probe(snapshot, batchSettings(controller), task.signal);
        if (task.current() && snapshot === controller.getState()) diagnostic = result;
      } finally {
        task.finish();
        clear();
      }
    },
    listener,
  );
  find('batch-analysis-clear-outgoing').addEventListener(
    'click',
    () => {
      outgoing.value = '';
    },
    listener,
  );
  receive.addEventListener(
    'click',
    () => {
      const input = incoming.value;
      if (!manualProvider || input.length > CONSOLE_LIMIT) return;
      let accepted = true;
      for (const line of input.split(/\r?\n/)) {
        if (!line.trim()) continue;
        if (line.length > LINE_LIMIT || !manualProvider.receiveLine(line).ok) accepted = false;
      }
      incoming.value = '';
      announce(accepted ? undefined : 'badResponse');
    },
    listener,
  );
  function localize() {
    for (const node of host.querySelectorAll<HTMLElement>('[data-selection-label]'))
      node.textContent = message(node.dataset.selectionLabel as Label);
    for (const [index, row] of [...captions.children].entries()) {
      const input = row.querySelector('input')!;
      const label = `${message('caption')} · ${positionTitle(selected[index]!)}`;
      row.querySelector('label > span')!.textContent = label;
      input.setAttribute('aria-label', label);
    }
    const manifest = output.firstElementChild;
    if (manifest) manifest.textContent = message('manifest');
    announce(notice);
    if (batch) render(batch.getState());
    else controls();
  }
  const unsubscribe = subscribeUiLanguage(localize);
  localize();
  host.hidden = true;
  return {
    setSelection(selection: readonly SelectedPosition[]) {
      if (
        selection.length === selected.length &&
        selection.every((item, i) => item === selected[i])
      )
        return;
      const preserved = new Map(
        selected.map((item, i) => [
          item.nodeId,
          captions.querySelectorAll('input')[i]?.value ?? '',
        ]),
      );
      selected = selection;
      reset();
      host.hidden = !selection.length;
      if (!selection.length)
        for (const id of [
          'diagram-book-title',
          'diagram-book-first',
          'diagram-book-last',
          'diagram-book-puzzle',
        ])
          find<HTMLInputElement>(id).value = '';
      for (const id of ['diagram-book-panel', 'batch-analysis-panel'])
        find(id).hidden = selection.length > DIAGRAM_BOOK_LIMITS.positions;
      captions.replaceChildren();
      if (selection.length <= DIAGRAM_BOOK_LIMITS.positions)
        for (const item of selection) {
          const row = document.createElement('li');
          const label = document.createElement('label');
          const input = document.createElement('input');
          input.maxLength = 120;
          input.value = preserved.get(item.nodeId) ?? '';
          label.append(document.createElement('span'), input);
          row.append(label);
          captions.append(row);
        }
      localize();
    },
    reset,
    dispose() {
      reset();
      unsubscribeConnection();
      unsubscribe();
      signal.abort();
      host.replaceChildren();
    },
  };
}
