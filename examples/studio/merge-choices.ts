import type { DocumentSession, MergeChoice, MergeConflict } from '@0disoft/banora/automation';
import { translateUi } from '../ui-language.js';
import { conflictComparison } from './merge-review.js';

type Preview = Awaited<ReturnType<DocumentSession['previewMerge']>>;
const pageSize = 8;

function field(conflict: MergeConflict) {
  if (!conflict.property) return translateUi('Variations');
  return conflict.property === 'C' ? translateUi('Comments') : conflict.property;
}

/** Every mount owns just one preview. No rendered control is used as storage. */
export function mountConflictChoices(
  host: HTMLElement,
  preview: Preview,
  changed: (complete: boolean) => void,
) {
  const { conflicts } = preview;
  const decisions = new Map<string, MergeChoice>();
  let generation = 0;
  let page = 0;
  let cursor = -1;
  const toolbar = document.createElement('div');
  toolbar.className = 'conflict-toolbar';
  const counts = document.createElement('output');
  counts.id = 'conflict-counts';
  const filter = document.createElement('select');
  filter.id = 'conflict-filter';
  filter.setAttribute('aria-label', translateUi('All properties'));
  filter.add(new Option(translateUi('All properties'), ''));
  const fields = new Map(conflicts.map((item) => [item.property ?? 'tree', field(item)]));
  for (const [key, label] of fields) filter.add(new Option(label, key));
  const jump = control('Next unresolved');
  jump.id = 'conflict-jump';
  const list = document.createElement('div');
  const pager = document.createElement('div');
  pager.className = 'draft-actions';
  const back = control('Previous page'),
    next = control('Next page');
  back.id = 'conflict-prev';
  next.id = 'conflict-next';
  const position = document.createElement('output');
  position.id = 'conflict-page';
  pager.append(back, position, next);
  toolbar.append(counts);
  if (fields.size > 1) toolbar.append(filter);
  toolbar.append(jump);
  toolbar.hidden = !conflicts.length;
  host.replaceChildren(toolbar, list, pager);

  function control(key: string) {
    const button = document.createElement('button');
    button.className = 'button';
    button.type = 'button';
    button.textContent = translateUi(key);
    return button;
  }
  function update() {
    const remaining = conflicts.length - decisions.size;
    counts.textContent = [
      translateUi('Total') + ' ' + conflicts.length,
      translateUi('Resolved') + ' ' + decisions.size,
      translateUi('Unresolved') + ' ' + remaining,
    ].join(' · ');
    jump.disabled = remaining === 0;
    changed(!remaining);
  }
  const entries = conflicts.map((conflict, index) => ({ conflict, index }));
  let visible = entries;
  function render(focus?: number) {
    const pages = Math.max(1, Math.ceil(visible.length / pageSize));
    pager.hidden = pages <= 1;
    back.disabled = page === 0;
    next.disabled = page + 1 >= pages;
    position.textContent = page + 1 + ' / ' + pages;
    list.replaceChildren();
    let target: HTMLSelectElement | undefined;
    for (const { conflict, index } of visible.slice(page * pageSize, (page + 1) * pageSize)) {
      const label = document.createElement('label'),
        select = document.createElement('select');
      label.className = 'draft-selection';
      label.textContent = '#' + (index + 1) + ' · ' + field(conflict);
      label.title = conflict.key;
      select.dataset.conflict = conflict.key;
      select.add(new Option('—', ''));
      select.add(new Option(translateUi('Local version'), 'local'));
      select.add(new Option(translateUi('Incoming version'), 'incoming'));
      select.value = decisions.get(conflict.key) ?? '';
      select.addEventListener('focus', () => {
        cursor = index;
      });
      select.addEventListener('change', () => {
        if (!host.contains(select)) return;
        cursor = index;
        if (select.value === 'local' || select.value === 'incoming')
          decisions.set(conflict.key, select.value);
        else decisions.delete(conflict.key);
        generation++;
        update();
      });
      label.append(select);
      list.append(conflictComparison(preview, conflict), label);
      if (index === focus) target = select;
    }
    if (target) {
      target.focus({ preventScroll: true });
      target.closest('label')?.scrollIntoView({ block: 'center' });
    }
  }
  filter.addEventListener('change', () => {
    visible = filter.value
      ? entries.filter(({ conflict }) => (conflict.property ?? 'tree') === filter.value)
      : entries;
    page = 0;
    cursor = visible[0]!.index - 1;
    render();
  });
  function turn(delta: number) {
    page += delta;
    render(visible[page * pageSize]!.index);
  }
  back.addEventListener('click', () => turn(-1));
  next.addEventListener('click', () => turn(1));
  jump.addEventListener('click', () => {
    for (let step = 1; step <= conflicts.length; step++) {
      const index = (cursor + step) % conflicts.length;
      if (decisions.has(conflicts[index]!.key)) continue;
      let offset = visible.findIndex((row) => row.index === index);
      if (offset < 0) {
        filter.value = '';
        visible = entries;
        offset = index;
      }
      page = Math.floor(offset / pageSize);
      render(index);
      return;
    }
  });
  render();
  update();
  return () => {
    preview.assertFresh();
    if (decisions.size !== conflicts.length) throw Error('Missing choice');
    const version = generation;
    const choices: Record<string, MergeChoice> = Object.create(null);
    for (const { key } of conflicts) choices[key] = decisions.get(key)!;
    return {
      choices,
      assertCurrent() {
        preview.assertFresh();
        if (generation !== version || !host.contains(toolbar)) throw Error('Stale merge');
      },
    };
  };
}
