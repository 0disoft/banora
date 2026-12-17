import {
  createAsyncPositionIndex,
  createAsyncRecordSearchSession,
} from '@0disoft/banora/record-search';
import type {
  PositionPattern,
  PositionSearchIndex,
  RecordSearchSession,
} from '@0disoft/banora/record-search';
import { expandSgfPoints } from '@0disoft/banora/sgf';
import type { RecordLocator, SgfRecord } from '@0disoft/banora/sgf';
import type { StudioWorkspace } from './workspace.js';
import {
  addRecord,
  LibraryIndexes,
  listRecords,
  parseSource,
  readSource,
  removeRecord,
} from './record-library.js';
import type { LibraryEntry } from './record-library.js';
import { getUiLocale, subscribeUiLanguage } from '../ui-language.js';

const t = (en: string, ko: string) => (getUiLocale() === 'ko' ? ko : en);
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
  const indexes = new LibraryIndexes();
  let currentIndex: { record: SgfRecord; index: PositionSearchIndex } | undefined;
  let entries: LibraryEntry[] = [];
  let work: AbortController | undefined;
  let revision = 0;
  const labels: [string, string, string][] = [];
  const label = (id: string, en: string, ko: string) => {
    labels.push([id, en, ko]);
    return '<span id="ps-' + id + '"></span>';
  };
  host.innerHTML = `<summary>${label('title', 'Position search & local SGF library', '국면 검색 · 로컬 기보함')}</summary>
 <p>${label('legend', 'X black · O white · . empty · ? any. One row per line, starting at the top left.', 'X 흑 · O 백 · . 빈칸 · ? 무관. 왼쪽 위부터 한 줄씩 입력하세요.')}</p>
 <label class="search-editor">${label('shape', 'Pattern', '국면 모양')}<textarea id="ps-rows" rows="5" maxlength="2756" spellcheck="false">XO\n.?</textarea></label>
 <div class="search-actions">
 <label>${label('crop-label', 'SGF area (optional)', 'SGF 영역 (선택)')}<input id="ps-crop" placeholder="aa:cc" maxlength="5" size="7" spellcheck="false"></label>
 <button type="button" class="button" id="ps-copy">${label('use', 'Use current board', '현재 판 가져오기')}</button>
 <label><input type="checkbox" id="ps-region" checked>${label('any', 'Anywhere', '부분 일치')}</label>
 <label><input type="checkbox" id="ps-rotate">${label('turn', 'Rotate', '회전')}</label>
 <label><input type="checkbox" id="ps-reflect">${label('mirror', 'Reflect', '반사')}</label>
 <button type="button" class="button primary" id="ps-current">${label('here', 'Find in open record', '현재 기보에서 찾기')}</button>
 </div>
 <hr><p>${label('local', 'Added SGFs stay in this browser. Up to 64 files, 5 MiB each, 64 MiB total.', '직접 추가한 기보는 이 브라우저에 저장됩니다. 최대 64개, 개별 5 MiB, 합계 64 MiB.')}</p>
 <div class="search-actions"><label>${label('add', 'Add SGF files', '기보 추가')}<input type="file" multiple accept=".sgf" id="ps-files"></label>
 <button type="button" class="button" id="ps-refresh">${label('reload', 'Refresh', '새로고침')}</button></div>
 <label class="search-editor">${label('filter-label', 'Filter by name, players, date, result or size', '파일명 · 대국자 · 날짜 · 결과 · 크기 필터')}<input type="search" id="ps-filter"></label>
 <div id="ps-list"></div>
 <div class="search-actions">
 <button type="button" class="button" id="ps-all">${label('all-label', 'Find pattern in filtered files', '필터된 기보에서 국면 찾기')}</button>
 <button type="button" class="button" id="ps-text">${label('text-label', 'Search filtered files using text above', '위 검색어로 필터된 기보 찾기')}</button>
 <button type="button" class="button" id="ps-stop" hidden>${label('cancel', 'Cancel', '취소')}</button>
 </div><p id="ps-status" role="status"></p><div id="ps-hits"></div>`;
  const find = (id: string) => host.querySelector<HTMLElement>('#ps-' + id)!;
  const input = (id: string) => host.querySelector<HTMLInputElement>('#ps-' + id)!;
  const rows = host.querySelector<HTMLTextAreaElement>('#ps-rows')!;
  const stop = find('stop'),
    status = find('status'),
    list = find('list'),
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
          status.textContent =
            error instanceof TypeError
              ? t('Check the pattern or file.', '국면 모양 또는 파일을 확인하세요.')
              : t(
                  'Operation failed. Refresh the library and check browser storage.',
                  '작업 실패. 기보함을 새로고침하고 브라우저 저장소를 확인하세요.',
                );
      })
      .finally(() => {
        if (work === job) {
          work = undefined;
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
        button(t('Remove', '삭제'), () => {
          if (
            !confirm(t('Remove from this browser? ', '이 브라우저에서 삭제할까요? ') + entry.name)
          )
            return;
          run(async (signal) => {
            await removeRecord(entry, signal);
            indexes.forget(entry.digest);
            await reload(signal);
          });
        }),
      );
      list.append(line);
    }
    if (!list.childElementCount) list.textContent = t('No matching files', '일치하는 기보 없음');
  }
  async function reload(signal: AbortSignal) {
    const all = await listRecords();
    signal.throwIfAborted();
    const active = new Set(all.map((e) => e.digest));
    for (const old of entries) if (!active.has(old.digest)) indexes.forget(old.digest);
    entries = all;
    draw();
  }
  function show(session: RecordSearchSession, entry?: LibraryEntry) {
    const token = revision;
    const group = document.createElement('section');
    function page(offset: number) {
      group.replaceChildren();
      const title = document.createElement('strong');
      title.textContent = (entry?.name ?? t('Open record', '현재 기보')) + ' · ' + session.total;
      group.append(title);
      const links = document.createElement('div');
      links.className = 'search-actions';
      const end = Math.min(offset + 10, session.total);
      if (offset) links.append(button('← ' + t('Previous', '이전'), () => page(offset - 10)));
      // Individual locators also work for very deep SGF paths.
      for (let i = offset; i < end; i++) {
        const hit = session.page({ offset: i, limit: 1 }).hits[0]!;
        const link = button(
          '#' +
            (i + 1) +
            ' · ' +
            t('Game ', '대국 ') +
            (hit.target.gameIndex + 1) +
            ' · ' +
            t('Move ', '수 ') +
            hit.moveNumber,
          () => {
            if (revision !== token) return;
            if (entry) {
              openEntry(entry, hit.target);
              return;
            }
            run(async (signal) => {
              const result = await workspace.active.controller.goToAsync(hit.nodeId, { signal });
              if (!signal.aborted && result.ok) close();
            });
          },
        );
        link.title = hit.excerpt;
        links.append(link);
      }
      if (end < session.total) links.append(button(t('Next', '다음') + ' →', () => page(end)));
      group.append(links);
    }
    page(0);
    hits.append(group);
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
        status.textContent = t('Positions: ', '국면 수 ') + n;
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
        show(session);
        status.textContent = '';
        return;
      }
      await reload(signal);
      const files = filtered();
      let total = 0;
      for (const entry of files) {
        signal.throwIfAborted();
        const read = async () => parseSource(await readSource(entry), signal);
        const session =
          mode === 'text'
            ? await createAsyncRecordSearchSession(await read(), criteria, options)
            : await (
                await indexes.get(entry.digest, read, signal, progress)
              ).searchAsync(pattern, options);
        signal.throwIfAborted();
        if (session.total) show(session, entry);
        total += session.total;
      }
      status.textContent = t('Matching positions: ', '일치 국면 ') + total;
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
        status.textContent = t('Invalid SGF area. Try aa:bb.', '잘못된 SGF 영역입니다. 예: aa:bb');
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
          const state = await addRecord(file, signal, (name) =>
            confirm(t('Replace the stored copy of ', '저장된 기보를 교체할까요? ') + name + '?'),
          );
          if (state === 'saved') saved++;
          else skipped++;
        } catch {
          signal.throwIfAborted();
          failed.push(file.name);
        }
      }
      await reload(signal);
      status.textContent =
        t('Saved ', '저장 ') +
        saved +
        t(' · skipped ', ' · 건너뜀 ') +
        skipped +
        t(' · failed ', ' · 실패 ') +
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
    for (const [id, en, ko] of labels) find(id).textContent = t(en, ko);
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
      indexes.clear();
      languageStop();
      for (const control of controls) control.removeEventListener('input', cancel);
      host.ontoggle = null;
    },
  };
}
