import type {
  DocumentSnapshot,
  NodeReference,
  RevisionComparison,
} from '@0disoft/banora/automation';

function equal(left?: readonly string[], right?: readonly string[]) {
  return (
    left === right ||
    (left && right && left.length === right.length && left.every((v, i) => v === right[i]))
  );
}

/** Only call for references reported by compareRevisions on the visible page. */
export function describeChange(
  before: DocumentSnapshot,
  after: DocumentSnapshot,
  ref: NodeReference,
) {
  const a = before.getNode(ref),
    b = after.getNode(ref);
  const properties = [];
  for (const key of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) {
    if (!equal(a?.[key], b?.[key])) properties.push({ key, before: a?.[key], after: b?.[key] });
  }
  const children = (view: DocumentSnapshot) => view.getChildren(ref).map((child) => child.nodeId);
  const old = children(before),
    next = children(after);
  return {
    kind: !a ? '+' : !b ? '−' : 'Δ',
    nodeId: ref.nodeId,
    from: before.locate(ref),
    to: after.locate(ref),
    properties,
    children: equal(old, next) ? undefined : { before: old, after: next },
  };
}

/** Quote both sides when an absent or blank comment could look like literal SGF text. */
export function commentPair(before?: string, after?: string) {
  const quote = [before, after].some(
    (text) => text !== undefined && (text === '∅' || !text.trim()),
  );
  const display = (text?: string) =>
    text === undefined ? '∅' : quote ? JSON.stringify(text) : text;
  return { before: display(before), after: display(after) };
}

/** Use one-based branch numbers and keep each fork visible on long main lines. */
export function branchPath(path: readonly number[]) {
  const parts: string[] = [];
  for (let start = 0; start < path.length;) {
    let end = start + 1;
    while (end < path.length && path[end] === path[start]) end++;
    const n = String(path[start]! + 1);
    if (end - start >= 6) parts.push(n + '×' + (end - start));
    else for (let i = start; i < end; i++) parts.push(n);
    start = end;
  }
  return parts.join('.');
}

function boundary(text: string, index: number) {
  return index > 0 && /[\uDC00-\uDFFF]/.test(text.charAt(index)) ? index - 1 : index;
}

export function differenceWindow(before: string, after: string) {
  const limit = 120;
  if (Math.max(before.length, after.length) <= limit) return { before, after, clipped: false };
  let first = 0;
  while (first < before.length && before[first] === after[first]) first++;
  const start = boundary(before, Math.max(0, first - 40));
  function excerpt(text: string) {
    const end = boundary(text, start + limit);
    return (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  }
  return { before: excerpt(before), after: excerpt(after), clipped: true };
}

export function comparisonPages(diff: RevisionComparison, view: 'history' | 'merge') {
  const groups =
    view === 'history'
      ? [diff.added, diff.removed, diff.modified]
      : [diff.removed, diff.modified, diff.added];
  const size = view === 'history' ? 10 : 8;
  const total = diff.added.length + diff.removed.length + diff.modified.length;
  return {
    count: Math.max(1, Math.ceil(total / size)),
    read(page: number) {
      const rows: NodeReference[] = [];
      let offset = page * size;
      for (const group of groups) {
        for (let i = offset; i < group.length && rows.length < size; i++) rows.push(group[i]!);
        if (rows.length === size) break;
        offset = Math.max(0, offset - group.length);
      }
      return rows;
    },
  };
}
