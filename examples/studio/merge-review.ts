import type { DocumentSession } from '@0disoft/banora/automation';
import { translateUi } from '../ui-language.js';

type Preview = Awaited<ReturnType<DocumentSession['previewMerge']>>;
type Detail = ReturnType<Preview['inspectConflict']>['local'];
function button(key: string, action: () => void) {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'button';
  control.textContent = translateUi(key);
  control.addEventListener('click', action);
  return control;
}
function locationText(locator: Detail['locator']) {
  return locator
    ? '#' + (locator.gameIndex + 1) + ' / ' + locator.path.map((n) => n + 1).join('.')
    : 'SGF';
}
function pages(
  host: HTMLElement,
  count: number,
  show: (page: number, content: HTMLElement) => void,
) {
  let page = 0;
  const content = document.createElement('div');
  const indicator = document.createElement('output');
  const back = button('Previous page', () => render(page - 1));
  const next = button('Next page', () => render(page + 1));
  function render(index: number) {
    page = index;
    back.disabled = page === 0;
    next.disabled = page + 1 >= count;
    indicator.textContent = page + 1 + ' / ' + count;
    content.replaceChildren();
    show(page, content);
  }
  if (count > 1) host.append(back, indicator, next);
  host.append(content);
  render(0);
}
function fullText(host: HTMLElement, text: string) {
  const size = 2048;
  const boundary = (n: number) => (n > 0 && /[\uDC00-\uDFFF]/.test(text.charAt(n)) ? n - 1 : n);
  pages(host, Math.ceil(text.length / size), (index, content) => {
    const pre = document.createElement('pre');
    pre.textContent = text.slice(boundary(index * size), boundary((index + 1) * size));
    content.append(pre);
  });
}
export function conflictDetails(preview: Preview, key: string) {
  const details = document.createElement('details'),
    summary = document.createElement('summary'),
    body = document.createElement('div');
  summary.textContent = translateUi('Compare full text') + ' · ' + key;
  details.append(summary, body);
  details.addEventListener('toggle', () => {
    body.replaceChildren();
    if (!details.open) return;
    try {
      const versions = preview.inspectConflict(key);
      for (const [title, detail] of [
        ['Common ancestor', versions.base],
        ['Local version', versions.local],
        ['Incoming version', versions.incoming],
      ] as const) {
        const heading = document.createElement('strong');
        heading.textContent = translateUi(title) + ' · ' + locationText(detail.locator);
        body.append(heading);
        fullText(body, detail.text);
      }
    } catch {
      body.textContent = translateUi('Record changed. Preview again.');
    }
  });
  return details;
}

export function showMergeResult(host: HTMLElement, session: DocumentSession, base: string) {
  const after = session.getSnapshot(),
    before = session.getRevision(base);
  const diff = session.compareRevisions(base, after.revisionId);
  const rows = [...diff.removed, ...diff.modified, ...diff.added];
  const info = document.createElement('p');
  info.textContent =
    '+' +
    diff.added.length +
    '   −' +
    diff.removed.length +
    '   Δ' +
    diff.modified.length +
    ' · ◎ ' +
    locationText(before.locate(diff.before)) +
    ' → ' +
    locationText(after.locate(diff.after));
  host.replaceChildren(info);
  pages(host, Math.ceil(rows.length / 8), (page, content) => {
    for (const ref of rows.slice(page * 8, page * 8 + 8)) {
      const a = before.getNode(ref),
        b = after.getNode(ref);
      const title = document.createElement('strong');
      title.textContent =
        (!a ? '+ ' : !b ? '− ' : 'Δ ') +
        ref.nodeId +
        ' · ' +
        locationText((a ? before : after).locate(ref));
      content.append(title);
      const lines: string[] = [];
      for (const key of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) {
        const old = JSON.stringify(a?.[key] ?? null),
          next = JSON.stringify(b?.[key] ?? null);
        if (old !== next) lines.push(key + ' ' + old + ' → ' + next);
      }
      const children = (source: typeof before) =>
        source
          .getChildren(ref)
          .map((child) => child.nodeId)
          .join(', ');
      const old = children(before),
        next = children(after);
      if (old !== next) lines.push('↳ ' + old + ' → ' + next);
      fullText(content, lines.join('\n'));
    }
  });
  host.hidden = false;
}
