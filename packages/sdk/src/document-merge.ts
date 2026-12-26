import { encodedValue } from './sgf-properties.js';
import type { RecordController } from './controller.js';
import type { SgfNode } from './sgf.js';
import { createSgfNode, serializeSgf, recordLocatorFor, isSgfPass, sgfBoardSize } from './sgf.js';
import type { DocumentOperation } from './document.js';

export type MergeChoice = 'local' | 'incoming';
export interface MergeConflict {
  readonly key: string;
  readonly nodeId: string | null;
  readonly property: string | null;
  readonly base: string;
  readonly local: string;
  readonly incoming: string;
}
interface Source {
  controller: RecordController;
  names: Map<string, string>;
}
function tree({ controller, names }: Source) {
  const { record, node } = controller.getState();
  const nodes = new Map<string, SgfNode>();
  const edges = new Map<string, string[]>();
  const passes = new Set<string>();
  for (const root of [...record.games].reverse()) {
    const { width, height } = sgfBoardSize(root);
    const pending = [root];
    while (pending.length) {
      const item = pending.pop()!;
      const id = names.get(item.id)!;
      if (isSgfPass(item.properties.B?.[0] ?? item.properties.W?.[0], width, height))
        passes.add(id);
      nodes.set(id, item);
      edges.set(
        id,
        item.children.map((child) => names.get(child.id)!),
      );
      for (const child of item.children) pending.push(child);
    }
  }
  return {
    passes,
    nodes,
    edges,
    roots: record.games.map((root) => names.get(root.id)!),
    selected: names.get(node.id)!,
    checkpoint: controller.createCheckpoint(),
  };
}
type Tree = ReturnType<typeof tree>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function edgeChanges(a: Tree, b: Tree) {
  return [...a.nodes.keys()].filter((id) => !same(a.edges.get(id), b.edges.get(id)));
}
function sameProperty(a: SgfNode, b: SgfNode, key: string) {
  const values = a.properties[key],
    other = b.properties[key];
  if (!values || !other) return values === other;
  if (values.length !== other.length) return false;
  return values.every((value, i) => {
    if (value !== other[i]) return false;
    // An editor may retain the original raw value after replacing the decoded text.
    const left = a.rawProperties[key]?.[i],
      right = b.rawProperties[key]?.[i];
    return left === right || encodedValue(key, value, left) === encodedValue(key, value, right);
  });
}
export function sameProperties(a: SgfNode, b: SgfNode) {
  const keys = Object.keys(a.properties);
  return (
    keys.length === Object.keys(b.properties).length && keys.every((key) => sameProperty(a, b, key))
  );
}
function editDeleted(base: Tree, kept: Tree, other: Tree) {
  for (const [id, node] of base.nodes) {
    const next = kept.nodes.get(id);
    if (
      next &&
      !other.nodes.has(id) &&
      (!sameProperties(node, next) || !same(base.edges.get(id), kept.edges.get(id)))
    )
      return true;
  }
  return false;
}
/** Only pruning is allowed. Each surviving edge must keep its original parent and order. */
function combineDeletions(base: Tree, left: Tree, right: Tree) {
  for (const side of [left, right]) {
    if (!same(base.roots, side.roots)) return null;
    for (const [id, children] of side.edges) {
      const original = base.edges.get(id);
      if (
        !original ||
        !same(
          children,
          original.filter((child) => side.nodes.has(child)),
        )
      )
        return null;
    }
  }
  const edges = new Map<string, string[]>();
  for (const [id, original] of base.edges) {
    const a = left.edges.get(id),
      b = right.edges.get(id);
    if (!a && !b) return null;
    if (!a || !b) continue;
    if (a.length !== original.length && b.length !== original.length) return null;
    edges.set(id, a.length < original.length ? a : b);
  }
  return edges;
}
function combineBranches(base: Tree, left: Tree, right: Tree) {
  const edges = new Map([...left.edges, ...right.edges]);
  for (const [id, original] of base.edges) {
    const a = left.edges.get(id),
      b = right.edges.get(id);
    if (!a || !b) return null;
    if (same(a, b) || same(b, original)) {
      edges.set(id, a);
      continue;
    }
    if (same(a, original)) continue;
    if (!original.every((v, i) => a[i] === v && b[i] === v)) return null;
    const added = new Set<string>();
    for (const [side, children] of [
      [left, a],
      [right, b],
    ] as const) {
      for (const child of children.slice(original.length)) {
        const value = move(side, child);
        if (!value || added.has(value)) return null;
        added.add(value);
      }
    }
    edges.set(id, [...a, ...b.slice(original.length)]);
  }
  return edges;
}
function move(side: Tree, id: string) {
  const p = side.nodes.get(id)!.properties;
  const color = p.B ? 'B' : p.W ? 'W' : null;
  if (!color) return null;
  return color + (side.passes.has(id) ? '' : p[color]![0]);
}
function describe(t: Tree) {
  return t.nodes.size + ' · ' + t.checkpoint.sgf.slice(0, 240);
}
export function planMerge(
  origin: Source,
  local: Source,
  incoming: Source,
  mergeIndependentDeletions = false,
) {
  const base = tree(origin),
    left = tree(local),
    right = tree(incoming);
  const conflicts: MergeConflict[] = [];
  const leftChanged = edgeChanges(base, left),
    rightChanged = edgeChanges(base, right);
  const deleted = editDeleted(base, left, right) || editDeleted(base, right, left);
  const edges = deleted
    ? null
    : !rightChanged.length
      ? left.edges
      : !leftChanged.length
        ? right.edges
        : (combineBranches(base, left, right) ??
          (mergeIndependentDeletions ? combineDeletions(base, left, right) : null));
  if (!edges)
    conflicts.push({
      key: 'tree',
      nodeId: null,
      property: null,
      base: describe(base),
      local: describe(left),
      incoming: describe(right),
    });

  const changes = new Map<string, { key: string; fields: string[]; conflict: boolean }[]>();
  // The controller edits these mutually dependent SGF properties as one value.
  const groups = [
    ['B', 'W', 'AB', 'AW', 'AE', 'PL', 'SZ'],
    ['TR', 'SQ', 'MA', 'CR', 'LB', 'SL'],
    ['BM', 'TE', 'DO', 'IT'],
  ];
  for (const [id, node] of base.nodes) {
    const a = left.nodes.get(id),
      b = right.nodes.get(id);
    if (!a || !b || b === node || a === b) continue;
    const fields = new Set([
      ...Object.keys(node.properties),
      ...Object.keys(a.properties),
      ...Object.keys(b.properties),
    ]);
    for (const field of fields) {
      const group = groups.find((keys) => keys.includes(field)) ?? [field];
      const keys = group.filter((key) => fields.delete(key));
      const equal = (first: SgfNode, second: SgfNode) =>
        keys.every((key) => sameProperty(first, second, key));
      if (equal(node, b) || equal(a, b)) continue;
      const name = keys.join('+'),
        key = id + '.' + name,
        conflict = !equal(node, a);
      const list = changes.get(id) ?? [];
      list.push({ key, fields: keys, conflict });
      changes.set(id, list);
      if (conflict) {
        const text = (n: SgfNode) =>
          JSON.stringify(keys.map((k) => n.properties[k] ?? null)).slice(0, 240);
        conflicts.push({
          key,
          nodeId: id,
          property: name,
          base: text(node),
          local: text(a),
          incoming: text(b),
        });
        if (conflicts.length > 512) throw new RangeError('Too many merge conflicts');
      }
    }
  }
  function capture(choices: Readonly<Record<string, MergeChoice>>): DocumentOperation {
    if (
      !choices ||
      typeof choices !== 'object' ||
      Array.isArray(choices) ||
      Object.keys(choices).length !== conflicts.length ||
      conflicts.some(
        (c) => !Object.hasOwn(choices, c.key) || !['local', 'incoming'].includes(choices[c.key]!),
      )
    )
      throw new TypeError('Unresolved merge conflicts');
    const graph = edges ?? (choices.tree === 'local' ? left : right).edges;
    const built = new Map<string, SgfNode>();
    const pending = [...base.roots].reverse(),
      order: string[] = [];
    const visited = new Set<string>();
    while (pending.length) {
      const id = pending.pop()!;
      if (visited.has(id) || visited.size >= 50000) throw new TypeError('Invalid merged tree');
      visited.add(id);
      order.push(id);
      const children = graph.get(id)!;
      for (let i = children.length - 1; i >= 0; i--) pending.push(children[i]!);
    }
    for (let i = order.length - 1; i >= 0; i--) {
      const id = order[i]!,
        a = left.nodes.get(id),
        b = right.nodes.get(id);
      const source = a ?? b!;
      const props = { ...source.properties },
        raw = { ...source.rawProperties };
      for (const change of changes.get(id) ?? []) {
        if (change.conflict && choices[change.key] === 'local') continue;
        for (const field of change.fields) {
          const values = b!.properties[field];
          if (values) props[field] = values;
          else delete props[field];
          const encoded = b!.rawProperties[field];
          if (encoded) raw[field] = encoded;
          else delete raw[field];
        }
      }
      built.set(
        id,
        createSgfNode(
          id,
          props,
          graph.get(id)!.map((child) => built.get(child)!),
          raw,
        ),
      );
    }
    const record = { games: base.roots.map((id) => built.get(id)!) };
    const selected = built.has(left.selected)
      ? left.selected
      : built.has(right.selected)
        ? right.selected
        : base.roots[0]!;
    const parents = new Map<string, string>();
    for (const [id, children] of graph) for (const child of children) parents.set(child, id);
    const path: string[] = [];
    for (let id: string | undefined = selected; id; id = parents.get(id)) path.push(id);
    path.reverse();
    const selection = recordLocatorFor(record, base.roots.indexOf(path[0]!), path)!;
    return {
      op: 'capture',
      checkpoint: { ...left.checkpoint, selection, sgf: serializeSgf(record) },
      nodeIds: order,
    };
  }
  return { conflicts: Object.freeze(conflicts.map((item) => Object.freeze(item))), capture };
}
