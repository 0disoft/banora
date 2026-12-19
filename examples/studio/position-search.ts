import { createAsyncPositionIndex, type RecordSearchHit } from '@0disoft/banora/record-search';
import type {
  PositionPattern,
  PositionSearchIndex,
  Continuation,
} from '@0disoft/banora/record-search';
import { expandSgfPoints } from '@0disoft/banora/sgf';
import type { RecordLocator, SgfRecord } from '@0disoft/banora/sgf';
import type { StudioWorkspace } from './workspace.js';
import { addRecord, listRecords, readSource, removeRecord } from './record-library.js';
import type { LibraryEntry } from './record-library.js';
import { featureText, type FeatureKey, subscribeUiLanguage } from '../ui-language.js';

import { LibraryLane } from './library-lane.js';
import { sliceResults, type LibraryPage } from './library-query.js';
const t = featureText('search');
export type OpenLibraryRecord = (
  bytes: Uint8Array,
  name: string,
  options: { locator?: RecordLocator },
) => Promise<void>;

export function mountPositionSearch(
  host: HTMLDetailsElement,
  workspace: StudioWorkspace,
  close: () => void,
  open: OpenLibraryRecord,
) {
  const lanes = [new LibraryLane(), new LibraryLane()];
  let currentIndex: { record: SgfRecord; index: PositionSearchIndex } | undefined;
  let entries: LibraryEntry[] = [];
  let work: AbortController | undefined;
  let revision = 0;
  const labels: [string, FeatureKey<'search'>][] = [];
  const label = (id: string, key: FeatureKey<'search'>) => {
    labels.push([id, key]);
    return '<span id="ps-' + id + '"></span>';
  };
  host.innerHTML = `<summary>${label('title', 'title')}</summary>
 <p>${label('legend', 'legend')}</p>
 <label class="search-editor">${label('shape', 'shape')}<textarea id="ps-rows" rows="5" maxlength="2756" spellcheck="false">XO\n.?</textarea></label>
 <div class="search-actions">
 <label>${label('crop-label', 'crop')}<input id="ps-crop" placeholder="aa:cc" maxlength="5" size="7" spellcheck="false"></label>
 <button type="button" class="button" id="ps-copy">${label('use', 'use')}</button>
 <label><input type="checkbox" id="ps-region" checked>${label('any', 'any')}</label>
 <label><input type="checkbox" id="ps-rotate">${label('turn', 'turn')}</label>
 <label><input type="checkbox" id="ps-reflect">${label('mirror', 'mirror')}</label>
 <button type="button" class="button primary" id="ps-current">${label('here', 'here')}</button>
 </div>
 <hr><p>${label('local', 'local')}</p>
 <div class="search-actions"><label>${label('add', 'add')}<input type="file" multiple accept=".sgf" id="ps-files"></label>
 <button type="button" class="button" id="ps-refresh">${label('reload', 'reload')}</button></div>
 <label class="search-editor">${label('filter-label', 'filter')}<input type="search" id="ps-filter"></label>
 <div id="ps-list"></div>
 <div class="search-actions">
 <button type="button" class="button" id="ps-all">${label('all-label', 'all')}</button>
 <button type="button" class="button" id="ps-text">${label('text-label', 'text')}</button>
 <button type="button" class="button" id="ps-stop" hidden>${label('cancel', 'cancel')}</button>
 </div><p id="ps-status" role="status"></p><div id="ps-stats"></div><div id="ps-hits"></div>`;
  const find = (id: string) => host.querySelector<HTMLElement>('#ps-' + id)!;
  const input = (id: string) => host.querySelector<HTMLInputElement>('#ps-' + id)!;
  const rows = host.querySelector<HTMLTextAreaElement>('#ps-rows')!;
  const stop = find('stop'),
    status = find('status'),
    list = find('list'),
    stats = find('stats'),
    hits = find('hits');
  const query = document.querySelector<HTMLInputElement>('#search-query')!;
  const field = document.querySelector<HTMLSelectElement>('#search-field')!;
  function button(text: string, action: () => void) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'button';
    el.textContent = text;
    el.onclick = action;
    return el;
  }
  function cancel() {
    revision++;
    work?.abort();
    work = undefined;
    stop.hidden = true;
    stats.replaceChildren();
    hits.replaceChildren();
    status.textContent = '';
  }
  function run(action: (signal: AbortSignal) => Promise<void>) {
    cancel();
    const job = (work = new AbortController());
    stop.hidden = false;
    void action(job.signal)
      .catch((error) => {
        if (!job.signal.aborted)
          status.textContent = error instanceof TypeError ? t('invalid') : t('failed');
      })
      .finally(() => {
        if (work === job) {
          stop.hidden = true;
        }
      });
  }
  function filtered() {
    const keyword = input('filter').value.trim().toLowerCase().replaceAll('x', '×');
    return entries.filter(
      (e) =>
        !keyword ||
        [e.name, e.metadata].some((v) => v.toLowerCase().replaceAll('x', '×').includes(keyword)),
    );
  }
  function openEntry(entry: LibraryEntry, locator?: RecordLocator) {
    run(async (signal) => {
      const bytes = await readSource(entry);
      signal.throwIfAborted();
      close();
      await open(bytes, entry.name, { locator });
    });
  }
  function draw() {
    list.replaceChildren();
    for (const entry of filtered()) {
      const line = document.createElement('div');
      line.append(
        button(entry.name, () => openEntry(entry)),
        document.createTextNode(' ' + entry.games + ' · ' + entry.metadata.slice(0, 220) + ' '),
        button(t('remove'), () => {
          if (!confirm(t('confirmRemove') + entry.name)) return;
          run(async (signal) => {
            await removeRecord(entry, signal);
            for (const lane of lanes) lane.stop();
            await reload(signal);
          });
        }),
      );
      list.append(line);
    }
    if (!list.childElementCount) list.textContent = t('empty');
  }
  async function reload(signal: AbortSignal) {
    const all = await listRecords();
    signal.throwIfAborted();
    const active = new Set(all.map((e) => e.digest));
    if (entries.some((old) => !active.has(old.digest))) for (const lane of lanes) lane.stop();
    entries = all;
    draw();
  }
  type FetchPage = (offset: number) => Promise<LibraryPage>;
  function show(first: LibraryPage, fetch: FetchPage, group: HTMLElement, entry?: LibraryEntry) {
    const token = revision,
      total = first.total;
    function navigate(hit: RecordSearchHit) {
      if (revision !== token) return;
      if (entry) {
        openEntry(entry, hit.target);
        return;
      }
      run(async (signal) => {
        const result = await workspace.active.controller.goToAsync(hit.nodeId, { signal });
        if (!signal.aborted && result.ok) close();
      });
    }
    function failed() {
      if (revision === token) status.textContent = t('failed');
    }
    function page(result: LibraryPage, offset: number) {
      if (revision !== token) return;
      const jump = (at: number) => void fetch(at).then((next) => page(next, at), failed);
      const title = document.createElement('strong');
      title.textContent = (entry?.name ?? t('open')) + ' · ' + total;
      const links = document.createElement('div');
      links.className = 'search-actions';
      if (offset) links.append(button('← ' + t('previous'), () => jump(offset - 10)));
      for (const [i, hit] of result.hits.entries()) {
        const link = button(
          '#' +
            (i + offset + 1) +
            ' · ' +
            t('game') +
            (hit.target.gameIndex + 1) +
            ' · ' +
            t('move') +
            hit.moveNumber,
          () => navigate(hit),
        );
        link.title = hit.excerpt;
        links.append(link);
      }
      if (offset + 10 < total) links.append(button(t('next') + ' →', () => jump(offset + 10)));
      group.replaceChildren(title, links);
    }
    page(first, 0);
    return (at: number) => void fetch(at).then((result) => navigate(result.hits[0]!), failed);
  }
  function summarize(
    sources: { moves: readonly Continuation[]; visit: (offset: number) => void }[],
  ) {
    const byMove = new Map<
      string,
      { samples: number; wins: number; decided: number; visit: () => void }
    >();
    for (const { moves, visit } of sources) {
      for (const row of moves) {
        const key =
          (row.color === 'B' ? '● ' : '○ ') +
          (row.move === 'outside'
            ? t('outside')
            : row.move === 'pass'
              ? featureText('drill')('pass')
              : row.move);
        const item = byMove.get(key) ?? {
          samples: 0,
          wins: 0,
          decided: 0,
          visit: () => visit(row.offset),
        };
        item.samples += row.samples;
        item.wins += row.wins;
        item.decided += row.decided;
        byMove.set(key, item);
      }
    }
    if (!byMove.size) return;
    const title = document.createElement('p');
    title.textContent = t('continuations');
    const links = document.createElement('div');
    links.className = 'search-actions';
    const sorted = [...byMove].sort((a, b) => b[1].samples - a[1].samples);
    function more(start: number) {
      for (const [key, item] of sorted.slice(start, start + 10)) {
        const rate = item.decided
          ? Math.round((item.wins * 1000) / item.decided) / 10 +
            '% (' +
            item.wins +
            '/' +
            item.decided +
            ')'
          : '—';
        links.append(button(key + ' × ' + item.samples + ' · ' + rate, item.visit));
      }
      if (start + 10 < sorted.length) {
        const next = button(t('next') + ' →', () => {
          next.remove();
          more(start + 10);
        });
        links.append(next);
      }
    }
    more(0);
    stats.replaceChildren(title, links);
  }
  function search(mode: 'current' | 'all' | 'text') {
    run(async (signal) => {
      const pattern: PositionPattern = {
        rows: rows.value.trim().toUpperCase().split(/\r?\n/),
        rotate: input('rotate').checked,
        reflect: input('reflect').checked,
        region: input('region').checked,
      };
      const criteria = {
        query: query.value,
        ...(field.value === 'comments' ? { properties: ['C'] } : {}),
      };
      const progress = (n: number) => {
        status.textContent = t('positions') + n;
      };
      const options = {
        signal,
        onProgress: ({ visited }: { visited: number }) => progress(visited),
      };
      if (mode === 'current') {
        const record = workspace.getState().record;
        if (currentIndex?.record !== record) {
          const index = await createAsyncPositionIndex(record, { signal, onProgress: progress });
          signal.throwIfAborted();
          currentIndex = { record, index };
        }
        const session = await currentIndex.index.searchAsync(pattern, options);
        signal.throwIfAborted();
        const group = document.createElement('section');
        hits.append(group);
        const visit = show(
          sliceResults(session, 0),
          async (offset) => sliceResults(session, offset),
          group,
        );
        summarize([{ moves: session.continuations ?? [], visit }]);
        status.textContent = '';
        return;
      }
      await reload(signal);
      const files = filtered();
      const batches = new Map<string, LibraryEntry[]>();
      const groups = new Map<LibraryEntry, HTMLElement>();
      for (const entry of files) {
        const batch = batches.get(entry.digest) ?? [];
        batch.push(entry);
        batches.set(entry.digest, batch);
        const group = document.createElement('section');
        groups.set(entry, group);
        hits.append(group);
      }
      const queue = batches.values();
      let total = 0,
        done = 0,
        failed = 0;
      const summaries = new Map<LibraryEntry, Parameters<typeof summarize>[0][number]>();
      const scan = async (lane: LibraryLane) => {
        for (const batch of queue) {
          signal.throwIfAborted();
          const fetch = (offset: number) =>
            lane.run(
              { entry: batch[0]!, offset, ...(mode === 'text' ? { criteria } : { pattern }) },
              signal,
            );
          try {
            const first = await fetch(0);
            signal.throwIfAborted();
            total += first.total * batch.length;
            if (first.total)
              for (const entry of batch) {
                const visit = show(first, fetch, groups.get(entry)!, entry);
                if (first.continuations)
                  summaries.set(entry, { moves: first.continuations, visit });
              }
          } catch (error) {
            signal.throwIfAborted();
            if (error instanceof TypeError) throw error;
            failed += batch.length;
            for (const entry of batch)
              groups.get(entry)!.textContent = entry.name + ' · ' + t('failed');
          }
          done += batch.length;
          status.textContent = done + ' / ' + files.length + ' · ' + t('matching') + total;
        }
      };
      try {
        await Promise.all(lanes.map(scan));
      } catch (error) {
        if (!signal.aborted) {
          status.textContent = error instanceof TypeError ? t('invalid') : t('failed');
          work?.abort();
        }
        return;
      }
      signal.throwIfAborted();
      summarize(files.flatMap((entry) => summaries.get(entry) ?? []));
      status.textContent = t('matching') + total + (failed ? t('failedCount') + failed : '');
    });
  }
  find('copy').onclick = () => {
    cancel();
    const { board, width, height } = workspace.getState().position;
    const area = input('crop').value.trim();
    let start = { x: 0, y: 0 },
      end = { x: width - 1, y: height - 1 };
    if (area) {
      try {
        const points = expandSgfPoints(area, width, height);
        start = points[0]!;
        end = points.at(-1)!;
      } catch {
        status.textContent = t('invalidArea');
        return;
      }
    }
    rows.value = Array.from({ length: end.y - start.y + 1 }, (_, y) =>
      board
        .slice((start.y + y) * width + start.x, (start.y + y) * width + end.x + 1)
        .map((c) => (c === 'black' ? 'X' : c === 'white' ? 'O' : '.'))
        .join(''),
    ).join('\n');
    input('region').checked = !!area;
  };
  find('current').onclick = () => search('current');
  find('all').onclick = () => search('all');
  find('text').onclick = () => search('text');
  stop.onclick = cancel;
  find('refresh').onclick = () => run(reload);
  input('filter').oninput = () => {
    cancel();
    draw();
  };
  input('files').onchange = () => {
    const files = Array.from(input('files').files ?? []);
    input('files').value = '';
    if (!files.length) return;
    run(async (signal) => {
      let saved = 0,
        skipped = 0;
      const failed: string[] = [];
      for (const file of files) {
        signal.throwIfAborted();
        try {
          const state = await addRecord(file, signal, (name) => confirm(t('replace') + name + '?'));
          if (state === 'saved') saved++;
          else skipped++;
        } catch {
          signal.throwIfAborted();
          failed.push(file.name);
        }
      }
      await reload(signal);
      status.textContent =
        t('saved') +
        saved +
        t('skipped') +
        skipped +
        t('failedCount') +
        failed.length +
        ' ' +
        failed.join(', ');
    });
  };
  const controls = [rows, input('region'), input('rotate'), input('reflect'), query, field];
  for (const control of controls) control.addEventListener('input', cancel);
  host.ontoggle = () => {
    if (host.open) run(reload);
    else cancel();
  };
  function language() {
    for (const [id, key] of labels) find(id).textContent = t(key);
    draw();
  }
  language();
  const languageStop = subscribeUiLanguage(language);
  return {
    reset(invalidate = false) {
      cancel();
      if (invalidate) currentIndex = undefined;
      host.open = false;
    },
    dispose() {
      cancel();
      currentIndex = undefined;
      for (const lane of lanes) lane.stop();
      languageStop();
      for (const control of controls) control.removeEventListener('input', cancel);
      host.ontoggle = null;
    },
  };
}
