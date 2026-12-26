import type { CourseMergeChapter, CourseSourceCheck } from '@0disoft/banora/course';
import { translateUi as t } from '../ui-language.js';
export interface SourceRetry {
  files: File[];
  checks: readonly CourseSourceCheck[];
  replaced: Set<number>;
}
const reasons: Record<NonNullable<CourseSourceCheck['reason']>, string> = {
  'invalid-document': 'Unreadable or invalid document',
  unlinked: 'Source not linked to this course',
  origin: 'Source revision not verified',
  'merged-source': 'Merge not verified',
  material: 'Invalid study material',
  selection: 'Check selected positions and puzzles',
  'duplicate-document': 'Duplicate document',
  'duplicate-target': 'Duplicate target material',
};
export function renderSourceChecks(
  host: HTMLElement,
  state: SourceRetry,
  summary: (rows: readonly CourseMergeChapter[]) => string[],
  submit: (state: SourceRetry) => void,
  replaced: () => void,
) {
  host.replaceChildren();
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'button';
  retry.id = 'course-recheck';
  retry.textContent = t('Recheck all sources');
  retry.disabled = !state.replaced.size;
  retry.onclick = () => submit(state);
  for (const row of state.checks) {
    const reason = row.reason;
    if (!reason) continue;
    const index = row.fileNumber - 1;
    const line = document.createElement('p');
    const name = document.createElement('strong');
    const detail = document.createElement('span');
    const update = () => {
      name.textContent = '#' + row.fileNumber + ' · ' + state.files[index]!.name;
      detail.textContent = state.replaced.has(index)
        ? t('Awaiting recheck')
        : [
            t(reasons[reason]),
            ...(row.mergeChapters?.length
              ? summary(row.mergeChapters)
              : (row.chapters?.map((ch) => [ch.chapter, ...ch.assignments].join(' · ')) ?? [
                  t('Impact unknown'),
                ])),
          ].join(' · ');
    };
    update();
    const pick = document.createElement('input');
    pick.type = 'file';
    pick.accept = '.json,application/json';
    pick.hidden = true;
    pick.dataset.source = String(row.fileNumber);
    const replace = document.createElement('button');
    replace.type = 'button';
    replace.className = 'button';
    replace.textContent = t('Replace file') + ' #' + row.fileNumber;
    replace.onclick = () => pick.click();
    pick.onchange = () => {
      const file = pick.files?.[0];
      pick.value = '';
      if (!file || !host.contains(pick)) return;
      state.files[index] = file;
      state.replaced.add(index);
      retry.disabled = false;
      replaced();
      update();
    };
    line.append(name, ' ', replace, pick, document.createElement('br'), detail);
    host.append(line);
  }
  host.append(retry);
}
