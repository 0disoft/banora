import { COURSE_RESULTS_LIMITS as limits, isCourseLearnerId } from '@0disoft/banora/course';
import { getUiLocale } from '../ui-language.js';

const t = (en: string, ko: string) => (getUiLocale() === 'ko' ? ko : en);
const schemaVersion = 'banora.course-roster/v1';
const maxBytes = 512 * 1024;
const validName = (name: unknown): name is string =>
  typeof name === 'string' && !!name && name.length <= 512 && !/[\\/]/.test(name);

function parse(text: string) {
  const input = JSON.parse(text);
  if (
    input?.schemaVersion !== schemaVersion ||
    !Array.isArray(input.learners) ||
    input.learners.length > limits.learners
  )
    throw Error();
  const roster = new Map<string, string[]>();
  for (const entry of input.learners) {
    if (
      !isCourseLearnerId(entry?.id) ||
      roster.has(entry.id) ||
      !Array.isArray(entry.files) ||
      entry.files.length > limits.perLearner ||
      !entry.files.every(validName)
    )
      throw Error();
    roster.set(entry.id, entry.files);
  }
  return roster;
}

export function mountRoster(
  host: HTMLFieldSetElement,
  roster: Map<string, readonly File[]>,
  save: (name: string, value: unknown) => void,
  changed: () => void,
  signal: AbortSignal,
) {
  host.innerHTML = `<legend></legend><div class="course-actions">
 <button class="button" type="button" id="course-roster-save"></button>
 <button class="button" type="button" id="course-roster-open"></button>
 <input type="file" hidden id="course-roster-input" accept=".json">
 <button class="button" type="button" id="course-roster-match"></button>
 <input type="file" hidden multiple id="course-roster-files" accept=".json"></div>
 <p></p><div id="course-roster-preview"></div><button class="button" type="button" hidden id="course-roster-confirm"></button>
 <div id="course-roster-status" role="status"></div>`;
  const find = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
    host.querySelector<T>('#course-roster-' + id)!;
  const input = find<HTMLInputElement>('input'),
    files = find<HTMLInputElement>('files'),
    confirm = find('confirm'),
    preview = find<HTMLElement>('preview'),
    status = find<HTMLElement>('status');
  let remembered = new Map<string, string[]>();
  let epoch = 0;
  let hashes = new WeakMap<File, Promise<string>>();
  function hash(file: File) {
    let promise = hashes.get(file);
    if (!promise) {
      promise = file
        .arrayBuffer()
        .then((bytes) => crypto.subtle.digest('SHA-256', bytes))
        .then((bytes) =>
          Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join(''),
        );
      hashes.set(file, promise);
    }
    return promise;
  }
  function cancel() {
    epoch++;
    preview.replaceChildren();
    confirm.hidden = true;
    confirm.onclick = null;
    status.textContent = '';
  }
  function update(busy: boolean) {
    host.disabled = busy;
    host.querySelector('legend')!.textContent = t('Class roster', '학급 명단');
    host.querySelector('p')!.textContent = t(
      'Exports contain labels and filenames only. Check each suggested match. Names do not verify identity.',
      '명단에는 이름표와 파일명만 저장됩니다. 파일명은 신원을 증명하지 않으므로 연결 후보를 확인하세요.',
    );
    find('open').textContent = t('Merge roster', '명단 가져와 합치기');
    find('save').textContent = t('Export roster', '명단 내보내기');
    find('match').textContent = t('Match files', '파일 연결 미리보기');
    confirm.textContent = t('Confirm file matches', '파일 연결 확인');
    find('save').disabled = find('match').disabled = !roster.size;
  }
  function fail() {
    status.textContent = t(
      'Check the roster, file sizes and submission limits.',
      '명단 형식, 파일 크기와 제출 한도를 확인하세요.',
    );
  }
  find('save').onclick = () => {
    const learners = Array.from(roster, ([id, entries]) => ({
      id,
      files: entries.length ? entries.map((f) => f.name) : (remembered.get(id) ?? []),
    }));
    const value = { schemaVersion, learners };
    if (
      learners.some((row) => !row.files.every(validName)) ||
      new Blob([JSON.stringify(value) + '\n']).size > maxBytes
    )
      return fail();
    save('class.banora-roster.json', value);
  };
  find('open').onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    cancel();
    const token = epoch;
    try {
      if (file.size > maxBytes) throw Error();
      const labels = parse(
        new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()),
      );
      if (token !== epoch || host.disabled) return;
      if (new Set([...roster.keys(), ...labels.keys()]).size > limits.learners) throw Error();
      for (const [id, names] of labels) {
        if (!roster.has(id)) roster.set(id, []);
        remembered.set(id, names);
      }
      changed();
      status.textContent = t('Roster merged', '명단 합치기 완료') + ' · ' + labels.size;
    } catch {
      if (token === epoch) fail();
    }
  };
  find('match').onclick = () => files.click();
  files.onchange = async () => {
    const picked = Array.from(files.files ?? []);
    files.value = '';
    cancel();
    const token = epoch;
    if (!picked.length) return;
    if (
      picked.length > limits.submissions ||
      picked.reduce((sum, f) => sum + f.size, 0) > limits.bytes
    )
      return fail();
    const seen = new Set<string>();
    const matches: { file: File; select: HTMLSelectElement }[] = [];
    const fragment = document.createDocumentFragment();
    try {
      for (const row of roster.values())
        for (const file of row) {
          if (token !== epoch) return;
          seen.add(await hash(file));
        }
      for (const file of picked) {
        const key = await hash(file);
        if (token !== epoch) return;
        const label = document.createElement('label'),
          select = document.createElement('select');
        select.add(new Option(t('Skip', '건너뛰기'), ''));
        const candidates = [];
        for (const [id, entries] of roster) {
          select.add(new Option(id, id));
          if (remembered.get(id)?.includes(file.name) || entries.some((f) => f.name === file.name))
            candidates.push(id);
        }
        const repeated = seen.has(key);
        if (!repeated && candidates.length === 1) select.value = candidates[0]!;
        seen.add(key);
        label.className = 'course-field';
        label.append(
          file.name + (repeated ? t(' · Duplicate content', ' · 중복 내용') : ''),
          select,
        );
        fragment.append(label);
        matches.push({ file, select });
      }
    } catch {
      if (token === epoch) fail();
      return;
    }
    preview.replaceChildren(fragment);
    confirm.hidden = false;
    confirm.onclick = () => {
      if (token !== epoch || host.disabled) return;
      const next = new Map(roster);
      for (const { file, select } of matches) {
        if (!select.value) continue;
        const row = next.get(select.value);
        if (!row || row.length >= limits.perLearner) return fail();
        next.set(select.value, [...row, file]);
      }
      if ([...next.values()].flat().reduce((sum, f) => sum + f.size, 0) > limits.bytes)
        return fail();
      for (const [id, row] of next) roster.set(id, row);
      changed();
    };
  };
  signal.addEventListener('abort', cancel, { once: true });
  return {
    update,
    cancel,
    forget(id: string) {
      remembered.delete(id);
    },
    reset() {
      cancel();
      remembered.clear();
      hashes = new WeakMap();
    },
    async markDuplicates(entries: readonly File[], items: HTMLElement[]) {
      const seen = new Set<string>();
      for (const [i, file] of entries.entries()) {
        if (!items[i]!.isConnected) return;
        const key = await hash(file).catch(() => undefined);
        if (!key) continue;
        if (seen.has(key)) items[i]!.append(t(' · Duplicate content', ' · 중복 내용'));
        seen.add(key);
      }
    },
  };
}
