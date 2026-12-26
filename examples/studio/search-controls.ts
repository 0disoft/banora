import type { CommentBatchPreview, ControllerState } from '@0disoft/banora/controller';
import { createAsyncRecordSearchSession } from '@0disoft/banora/record-search';
import type { RecordSearchHit, RecordSearchSession } from '@0disoft/banora/record-search';
import { describeDiagnosticFailure } from '@0disoft/banora/diagnostics';
import type { StudioDiagnostics } from './diagnostics.js';
import { createUiMessages, formatUiMessage } from '@0disoft/banora/locale';
import { getUiLocale, localizeUi, setUiText, subscribeUiLanguage } from '../ui-language.js';
import { mountPositionSearch } from './position-search.js';
import type { OpenLibraryRecord } from './position-search.js';
import { mountSelectionTools } from './selection-tools.js';
import type { SelectedPosition } from './selection-tools.js';
import type { StudioWorkspace, StudioTabTask } from './workspace.js';
import type { StudioKataGoConnection } from './katago-connection.js';

/** Uses public SDK records/previews only; no saved query or implicit authored-data logging. */
export function mountSearchControls(
  host: HTMLElement,
  workspace: StudioWorkspace,
  local: StudioKataGoConnection,
  open: OpenLibraryRecord,
  diagnostics?: StudioDiagnostics,
): () => void {
  const { controller } = workspace;
  host.innerHTML = `<button id="search-open" class="button" type="button">Search record</button>
    <dialog id="search-dialog" aria-labelledby="search-title"><h2 id="search-title">Search record</h2>
    <form id="search-form" class="search-actions"><label><span>Search text</span><input id="search-query" type="search" maxlength="512"/></label>
    <label><span>Search field</span><select id="search-field"><option value="all">Record text</option><option value="comments">Comments</option></select></label>
    <label><span>Page size</span><select id="search-limit"><option value="1">1</option><option value="20" selected>20</option><option value="50">50</option></select></label>
    <button class="button" type="submit">Search</button><button class="button" id="search-stop" type="button" hidden>Cancel</button></form>
    <div class="search-actions"><button id="search-select-page" class="button" type="button">Select page</button><button id="search-clear" class="button" type="button">Clear selection</button>
    <span>Selected positions</span><span id="search-selected">0 / 256</span></div>
    <details id="position-search"></details>
    <div id="search-results" role="list" tabindex="0" aria-label="Search results"></div>
    <div class="search-actions"><button id="search-previous" class="button" type="button">Previous page</button><span id="search-count" role="status"></span><button id="search-next" class="button" type="button">Next page</button>
    <button class="button" id="search-back" type="button" disabled>Previous match</button>
    <button class="button" id="search-forward" type="button" disabled>Next match</button></div>
    <label class="search-editor"><span>Edit comments</span><textarea id="search-comment" rows="3" maxlength="65536"></textarea></label>
    <div class="search-actions"><button id="search-preview" class="button" type="button">Preview changes</button><button id="search-apply" class="button primary" type="button" disabled>Apply changes</button><button id="search-cancel" class="button" type="button" hidden>Cancel preview</button></div>
    <div id="search-diff" role="list" tabindex="0" aria-label="Comment changes"></div><p id="search-status" role="status"></p>
    <section id="search-selection-tools"></section>
    <div class="dialog-actions"><button id="search-close" class="button" type="button">Close</button></div></dialog>`;
  const find = <T extends HTMLElement>(id: string): T =>
    (host.querySelector<T>(`#${id}`) ?? dialog.querySelector<T>(`#${id}`))!;
  const dialog: HTMLDialogElement = find<HTMLDialogElement>('search-dialog');
  const query = find<HTMLInputElement>('search-query');
  const field = find<HTMLSelectElement>('search-field');
  const limit = find<HTMLSelectElement>('search-limit');
  const text = find<HTMLTextAreaElement>('search-comment');
  const status = find('search-status');
  const selected = new Map<string, SelectedPosition>();
  const select = (hit: RecordSearchHit) =>
    selected.set(hit.nodeId, {
      nodeId: hit.nodeId,
      target: hit.target,
      gameIndex: hit.target.gameIndex,
      moveNumber: hit.moveNumber,
    });
  let hits: readonly RecordSearchHit[] = [],
    offset = 0;
  let cache:
    | {
        record: ControllerState['record'];
        query: string;
        field: string;
        search: RecordSearchSession;
      }
    | undefined;
  let navigating: StudioTabTask | undefined;
  let pending: StudioTabTask | undefined;
  let pendingKey: string | undefined;
  let activeMatch = -1;
  const stop = find<HTMLButtonElement>('search-stop');
  const count = find('search-count');
  const back = find<HTMLButtonElement>('search-back');
  const forward = find<HTMLButtonElement>('search-forward');
  let preview: CommentBatchPreview | undefined;
  let navigationClose = false;
  let disposed = false;
  let previous = controller.getState(),
    applying = false;
  const abort = new AbortController(),
    { signal } = abort;
  // Modal ownership is independent of the temporarily borrowed menu controls.
  document.body.append(dialog);
  const disposeStatic = localizeUi(host);
  const disposeModalLanguage = localizeUi(dialog);
  const positionSearch = mountPositionSearch(
    find<HTMLDetailsElement>('position-search'),
    workspace,
    closeSearch,
    open,
  );
  const selectionTools = mountSelectionTools(find('search-selection-tools'), workspace, local);
  const title = (game: number, move: number) => {
    const ui = createUiMessages({ locale: getUiLocale() });
    return `${formatUiMessage(ui.game, { number: game + 1 })} · ${formatUiMessage(ui.move, { number: move })}`;
  };
  function controls() {
    selectionTools.setSelection([...selected.values()]);
    find('search-selected').textContent = `${selected.size} / 256`;
    find<HTMLButtonElement>('search-preview').disabled = !selected.size;
    find<HTMLButtonElement>('search-apply').disabled = !preview?.edits.length;
    find('search-cancel').hidden = !preview;
    find<HTMLButtonElement>('search-clear').disabled = !selected.size;
    find<HTMLButtonElement>('search-select-page').disabled = !hits.length || selected.size >= 256;
    for (const checkbox of find('search-results').querySelectorAll<HTMLInputElement>('input')) {
      checkbox.checked = selected.has(checkbox.dataset.node!);
      checkbox.disabled = !checkbox.checked && selected.size >= 256;
    }
  }
  function discardPreview() {
    preview = undefined;
    find('search-diff').replaceChildren();
    controls();
  }
  function closeSearch() {
    positionSearch.reset();
    cancelSearch();
    // Native close is queued; revoke approval before leaving the dialog.
    discardPreview();
    selectionTools.reset();
    dialog.close();
  }
  function pruneSelection() {
    const missing = new Set(selected.keys());
    const pending = [...controller.getState().record.games];
    while (pending.length && missing.size) {
      const node = pending.pop()!;
      missing.delete(node.id);
      pending.push(...node.children);
    }
    for (const id of missing) selected.delete(id);
  }
  function appendExcerpt(element: HTMLElement, value: string) {
    const needle = query.value.toLowerCase();
    const index = needle ? value.toLowerCase().indexOf(needle) : -1;
    if (index < 0) {
      element.textContent = value;
      return;
    }
    // Map folded UTF-16 offsets back to the authored code points.
    let start = 0,
      end = 0,
      folded = 0;
    for (const point of value) {
      if (folded >= index + needle.length) break;
      folded += point.toLowerCase().length;
      end += point.length;
      if (folded <= index) start = end;
    }
    const mark = document.createElement('mark');
    mark.textContent = value.slice(start, end);
    element.append(value.slice(0, start), mark, value.slice(end));
  }
  function renderResults() {
    const source = controller.getState(),
      page = hits;
    const stillCurrent = () => {
      if (disposed || !dialog.open || page !== hits) return false;
      const current = controller.getState();
      return (
        current.record === source.record && current.recordGeneration === source.recordGeneration
      );
    };
    const fragment = document.createDocumentFragment();
    if (!hits.length && !pending) {
      const empty = document.createElement('p');
      setUiText(empty, 'No results');
      fragment.append(empty);
    }
    for (const hit of hits) {
      const row = document.createElement('div');
      row.className = 'search-result';
      row.setAttribute('role', 'listitem');
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.node = hit.nodeId;
      const caption = document.createElement('span');
      caption.textContent = title(hit.target.gameIndex, hit.moveNumber);
      label.append(checkbox, caption);
      checkbox.addEventListener('change', () => {
        if (!stillCurrent()) return;
        if (checkbox.checked && selected.size < 256) select(hit);
        else selected.delete(hit.nodeId);
        discardPreview();
        setUiText(status, '');
      });
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'button';
      setUiText(go, 'Go to position');
      go.addEventListener('click', async () => {
        if (!stillCurrent()) return;
        const task = workspace.beginTask('navigate');
        navigating = task;
        stop.hidden = false;
        try {
          const result = await task.target.board.controller.goToAsync(hit.nodeId, {
            signal: task.signal,
          });
          if (!task.current() || !stillCurrent()) return;
          if (!result.ok) {
            setUiText(status, 'Record changed. Search again.');
            return;
          }
          navigationClose = true;
          closeSearch();
        } catch {
          if (task.current()) setUiText(status, 'Record changed. Search again.');
        } finally {
          task.finish();
          if (navigating === task) {
            navigating = undefined;
            stop.hidden = !pending;
          }
        }
      });
      const excerpt = document.createElement('p');
      appendExcerpt(excerpt, hit.excerpt);
      row.append(label, go, excerpt);
      fragment.append(row);
    }
    find('search-results').replaceChildren(fragment);
    controls();
  }
  function clearResults() {
    hits = [];
    activeMatch = -1;
    count.textContent = '';
    find('search-results').replaceChildren();
    find<HTMLButtonElement>('search-previous').disabled = true;
    find<HTMLButtonElement>('search-next').disabled = true;
    back.disabled = forward.disabled = true;
    controls();
  }
  function cancelSearch() {
    navigating?.cancel();
    navigating = undefined;
    stop.hidden = true;
    if (!pending) return;
    pending.cancel();
    pending = undefined;
    clearResults();
  }
  function focusMatch(index: number, focus: boolean) {
    activeMatch = index;
    back.disabled = index <= 0;
    forward.disabled = !cache || index >= cache.search.total - 1;
    const list = find('search-results');
    list.querySelector('[aria-current]')?.removeAttribute('aria-current');
    const row = list.children[index - offset];
    if (row && hits.length) {
      row.setAttribute('aria-current', 'true');
      if (focus) row.querySelector('button')?.focus();
    }
  }
  async function search(target?: number) {
    const { record } = controller.getState();
    const pageSize = Number(limit.value);
    const term = query.value;
    const scope = field.value;
    const key = JSON.stringify([term, scope, offset, pageSize]);
    if (pending?.current() && pendingKey === key) return;
    const complete = diagnostics?.begin('search');
    cancelSearch();
    const task = workspace.beginTask('search');
    try {
      if (cache?.record !== record || cache.query !== term || cache.field !== scope) {
        cache = undefined;
        pending = task;
        pendingKey = key;
        clearResults();
        stop.hidden = false;
        const session = await createAsyncRecordSearchSession(
          record,
          {
            query: term,
            ...(scope === 'comments' ? { properties: ['C'] } : {}),
          },
          {
            signal: task.signal,
            ...(offset === 0 && { previewLimit: pageSize }),
            onProgress({ visited, matched, preview }) {
              if (!task.current() || !dialog.open) return;
              count.textContent = matched + '+ · ' + visited + '…';
              if (preview) {
                hits = preview;
                renderResults();
              }
            },
          },
        );
        if (!task.current() || !dialog.open) return;
        cache = { record, query: term, field: scope, search: session };
        pending = undefined;
        stop.hidden = !navigating;
      }
      const session = cache.search;
      if (!session.total) offset = 0;
      else if (offset >= session.total)
        offset = Math.floor((session.total - 1) / pageSize) * pageSize;
      const result = session.page({ offset, limit: pageSize });
      count.textContent = `${result.hits.length ? offset + 1 : 0}–${offset + result.hits.length} / ${result.total}`;
      find<HTMLButtonElement>('search-previous').disabled = offset === 0;
      find<HTMLButtonElement>('search-next').disabled = !result.hasMore;
      if (
        hits.length === 0 ||
        hits[0]?.nodeId !== result.hits[0]?.nodeId ||
        hits.length !== result.hits.length
      ) {
        hits = result.hits;
        renderResults();
      }
      focusMatch(target ?? offset, target !== undefined);
      complete?.({ status: 'success' });
    } catch (error) {
      if (!task.current() || !dialog.open) return;
      complete?.({
        status: 'failure',
        failure: describeDiagnosticFailure(
          'sgf',
          error instanceof RangeError ? 'limit' : 'property',
        ),
      });
      clearResults();
      setUiText(status, 'Narrow search or reduce page size.');
    } finally {
      if (!task.current() || !dialog.open) complete?.({ status: 'cancelled' });
      if (pending === task) {
        pending = undefined;
        stop.hidden = !navigating;
      }
      task.finish();
    }
  }
  function stepMatch(delta: number) {
    if (!cache || pending || !hits.length) return;
    const index = activeMatch + delta;
    if (index < 0 || index >= cache.search.total) return;
    if (index >= offset && index < offset + hits.length) focusMatch(index, true);
    else {
      const size = Number(limit.value);
      offset = Math.floor(index / size) * size;
      void search(index);
    }
  }
  back.addEventListener('click', () => stepMatch(-1), { signal });
  forward.addEventListener('click', () => stepMatch(1), { signal });
  stop.addEventListener('click', cancelSearch, { signal });
  query.addEventListener(
    'input',
    () => {
      if (pending || navigating) cancelSearch();
      else clearResults();
    },
    { signal },
  );
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'F3') {
        event.preventDefault();
        stepMatch(event.shiftKey ? -1 : 1);
      }
    },
    { signal },
  );
  find('search-open').addEventListener(
    'click',
    () => {
      setUiText(status, '');
      pruneSelection();
      dialog.showModal();
      void search();
      query.focus();
    },
    { signal },
  );
  find('search-form').addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      offset = 0;
      setUiText(status, '');
      void search();
    },
    { signal },
  );
  for (const input of [query, field, limit])
    input.addEventListener(
      'change',
      () => {
        offset = 0;
        setUiText(status, '');
        void search();
      },
      { signal },
    );
  find('search-previous').addEventListener(
    'click',
    () => {
      offset = Math.max(0, offset - Number(limit.value));
      void search();
    },
    { signal },
  );
  find('search-next').addEventListener(
    'click',
    () => {
      offset += Number(limit.value);
      void search();
    },
    { signal },
  );
  find('search-select-page').addEventListener(
    'click',
    () => {
      for (const hit of hits) {
        if (selected.size >= 256) break;
        select(hit);
      }
      discardPreview();
      setUiText(status, '');
    },
    { signal },
  );
  find('search-clear').addEventListener(
    'click',
    () => {
      selected.clear();
      discardPreview();
      setUiText(status, '');
    },
    { signal },
  );
  text.addEventListener(
    'input',
    () => {
      discardPreview();
      setUiText(status, '');
    },
    { signal },
  );
  find('search-preview').addEventListener(
    'click',
    () => {
      discardPreview();
      const result = controller.previewComments(
        [...selected.keys()].map((nodeId) => ({ nodeId, text: text.value })),
      );
      diagnostics?.record(
        result.ok
          ? { operation: 'batch', status: 'success' }
          : {
              operation: 'batch',
              status: 'failure',
              failure: describeDiagnosticFailure('controller', result.reason),
            },
      );
      if (!result.ok) {
        setUiText(
          status,
          result.reason === 'limit'
            ? 'Select fewer positions or shorten the comment.'
            : 'Record changed. Search again.',
        );
        return;
      }
      preview = result.preview;
      const fragment = document.createDocumentFragment();
      for (const edit of preview.edits) {
        const row = document.createElement('section');
        row.className = 'search-change';
        row.setAttribute('role', 'listitem');
        const position = document.createElement('p');
        const hit = selected.get(edit.nodeId)!;
        position.dataset.searchPosition = edit.nodeId;
        position.textContent = title(hit.gameIndex, hit.moveNumber);
        const before = document.createElement('pre'),
          after = document.createElement('pre');
        const beforeLabel = document.createElement('strong'),
          afterLabel = document.createElement('strong');
        setUiText(beforeLabel, 'Before');
        setUiText(afterLabel, 'After');
        before.textContent = edit.before;
        after.textContent = edit.after;
        row.append(position, beforeLabel, before, afterLabel, after);
        fragment.append(row);
      }
      find('search-diff').replaceChildren(fragment);
      setUiText(status, preview.edits.length ? '' : 'No changes');
      controls();
    },
    { signal },
  );
  find('search-cancel').addEventListener(
    'click',
    () => {
      discardPreview();
      setUiText(status, '');
    },
    { signal },
  );
  find('search-apply').addEventListener(
    'click',
    () => {
      if (!preview) return;
      const approved = preview;
      applying = true;
      try {
        const result = controller.applyComments(approved);
        diagnostics?.record(
          result.ok
            ? { operation: 'batch', status: 'success' }
            : {
                operation: 'batch',
                status: 'failure',
                failure: describeDiagnosticFailure('controller', result.reason),
              },
        );
        discardPreview();
        if (result.ok) {
          selected.clear();
          void search();
          setUiText(status, 'Comments updated.');
        } else setUiText(status, 'Record changed. Preview again.');
        controls();
      } finally {
        applying = false;
      }
    },
    { signal },
  );
  find('search-close').addEventListener('click', closeSearch, { signal });
  dialog.addEventListener(
    'cancel',
    () => {
      positionSearch.reset();
      cancelSearch();
      discardPreview();
      selectionTools.reset();
    },
    { signal },
  );
  dialog.addEventListener(
    'close',
    () => {
      if (dialog.open) return;
      positionSearch.reset();
      cancelSearch();
      discardPreview();
      if (navigationClose)
        document.querySelector<SVGSVGElement>('#board svg[role="application"]')?.focus();
      else if (find('search-open').getClientRects().length)
        find('search-open').focus({ preventScroll: true });
      else document.getElementById('board-menu')?.focus({ preventScroll: true });
      navigationClose = false;
    },
    { signal },
  );
  const unsubscribeSwitch = workspace.beforeSwitch(() => {
    if (dialog.open) closeSearch();
  });
  const unsubscribe = controller.subscribe((state) => {
    const changed = previous.record !== state.record;
    const imported = previous.recordGeneration !== state.recordGeneration;
    previous = state;
    if (!changed && !imported) return;
    positionSearch.reset(imported);
    cancelSearch();
    cache = undefined;
    selectionTools.reset();
    const hadPreview = !!preview;
    if (imported) {
      selected.clear();
      offset = 0;
      hits = [];
      find('search-results').replaceChildren();
      find('search-count').textContent = '';
    } else if (selected.size && dialog.open) pruneSelection();
    discardPreview();
    if (dialog.open && !applying) {
      void search();
      if (hadPreview && !applying) setUiText(status, 'Record changed. Preview again.');
    }
  });
  const disposeLanguage = subscribeUiLanguage(() => {
    renderResults();
    if (cache && hits.length) focusMatch(activeMatch, false);
    for (const position of find('search-diff').querySelectorAll<HTMLElement>(
      '[data-search-position]',
    )) {
      const hit = selected.get(position.dataset.searchPosition!)!;
      position.textContent = title(hit.gameIndex, hit.moveNumber);
    }
    // Static and SDK-owned labels translate; authored before/after text stays literal.
  });
  controls();
  return () => {
    disposed = true;
    cancelSearch();
    unsubscribeSwitch();
    abort.abort();
    unsubscribe();
    disposeLanguage();
    positionSearch.dispose();
    selectionTools.dispose();
    disposeStatic();
    dialog.close();
    disposeModalLanguage();
    dialog.remove();
    host.replaceChildren();
  };
}
