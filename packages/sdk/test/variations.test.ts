import { expect, spyOn, test } from 'bun:test';
import * as sgf from '../src/sgf.js';
import { RecordController } from '../src/controller.js';
import { getVariationRows, variationCandidates, variationPathKey } from '../src/variations.js';

test('bounded outlines inspect only requested siblings in a maximum-size wide fork', () => {
  const width = 49_999;
  const controller = new RecordController({ sgf: `(;SZ[9]${'(;B[])'.repeat(width)})` });
  try {
    const state = controller.getState();
    let reads = 0;
    const children = new Proxy(state.node.children, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, receiver);
      },
    });
    const root = { ...state.node, children };
    const observed = { ...state, node: root, record: { games: [root] } };
    for (const focused of [false, true]) {
      for (const limit of [1, 2, 500, 501, 50_000]) {
        reads = 0;
        const actual = getVariationRows(observed, focused, limit);
        expect(reads).toBe(Math.min(limit, width));
        expect(actual.truncated).toBe(limit <= width);
        expect(actual.rows.map((row) => row.node.id)).toEqual([
          state.node.id,
          ...state.node.children.slice(0, limit - 1).map((node) => node.id),
        ]);
        expect(actual.rows[0]).toMatchObject({
          depth: 0,
          indent: 0,
          moveNumber: 0,
          branch: false,
          collapsed: false,
        });
        expect(
          actual.rows
            .slice(1)
            .every(
              (row) =>
                row.depth === 1 &&
                row.indent === 1 &&
                row.moveNumber === 1 &&
                row.branch &&
                !row.collapsed,
            ),
        ).toBe(true);
      }
    }
  } finally {
    controller.dispose();
  }
});

test('fork candidates remain reachable while unselected and nested continuations stay folded', () => {
  const controller = new RecordController({
    sgf: '(;SZ[9];B[aa](;W[bb];B[cc](;W[dd];B[ee])(;W[]MN[20];C[pass note]))(;W[ff];B[gg]))',
  });
  const first = controller.getState().node.children[0]!;
  controller.goTo(first.id);
  const before = controller.prepareExport().text;
  expect(getVariationRows(controller.getState(), true).rows.map((row) => row.moveNumber)).toEqual([
    0, 1, 2, 2,
  ]);
  expect(variationCandidates(controller.getState()).map((candidate) => candidate.label)).toEqual([
    'A',
    'B',
  ]);
  const branch = first.children[0]!;
  controller.goTo(branch.id);
  const key = variationPathKey(controller.getState());
  expect(getVariationRows(controller.getState(), true).rows.map((row) => row.moveNumber)).toEqual([
    0, 1, 2, 3, 4, 20, 2,
  ]);
  controller.goTo(branch.children[0]!.id);
  expect(variationPathKey(controller.getState())).toBe(key);
  const pass = controller.getState().node.children[1]!;
  controller.goTo(pass.id);
  expect(getVariationRows(controller.getState(), true).rows.map((row) => row.moveNumber)).toEqual([
    0, 1, 2, 3, 4, 20, 20, 2,
  ]);
  expect(controller.prepareExport().text).toBe(before);
  controller.previous();
  controller.previous();
  controller.previous();
  expect(getVariationRows(controller.getState(), true).rows).toHaveLength(4);
  expect(getVariationRows(controller.getState(), false).rows).toHaveLength(10);
  expect(getVariationRows(controller.getState(), true, 2).truncated).toBe(true);
  controller.dispose();
});

test('pass, setup-only, duplicate and occupied candidates never become misleading board hints', () => {
  const controller = new RecordController({
    sgf: '(;SZ[9]AB[aa](;B[];W[cc])(;AB[dd];W[ee])(;B[bb])(;B[bb])(;B[aa]))',
  });
  expect(variationCandidates(controller.getState()).map((candidate) => candidate.point)).toEqual([
    { x: 1, y: 1 },
  ]);
  expect(getVariationRows(controller.getState(), true).rows).toHaveLength(6);
  controller.dispose();
});

test('bounded neighborhoods include distant selections with exact global depth, indent and MN', () => {
  const controller = new RecordController({
    sgf: `(;SZ[5]XX[keep]${';B[];W[]'.repeat(300)};MN[900]C[authored]${';B[];W[]'.repeat(100)})`,
  });
  try {
    const full = getVariationRows(controller.getState(), false, 50_000).rows;
    const authored = controller.prepareExport().text;
    for (const index of [499, 500, 501, 650, full.length - 1]) {
      expect(controller.goTo(full[index]!.node.id).ok).toBe(true);
      for (const limit of [1, 2, 7, 499, 500, 501]) {
        const result = getVariationRows(controller.getState(), false, limit);
        expect(result.rows.length).toBeLessThanOrEqual(limit);
        expect(result.rows.some((row) => row.node.id === full[index]!.node.id)).toBe(true);
        const start = full.findIndex((row) => row.node.id === result.rows[0]!.node.id);
        expect(result.rows).toEqual(full.slice(start, start + result.rows.length));
        expect(result.truncated).toBe(true);
      }
    }
    expect(controller.prepareExport().text).toBe(authored);
    for (const limit of [0, -1, 1.5, NaN, Infinity, 50_001])
      expect(() => getVariationRows(controller.getState(), true, limit)).toThrow(RangeError);
  } finally {
    controller.dispose();
  }
});

test('distant wide forks retain sibling choices and collapse rules within the same row cap', () => {
  const controller = new RecordController({
    sgf: `(;SZ[5]${Array.from({ length: 700 }, (_, i) => `(;B[]N[choice ${i}];W[])`).join('')})`,
  });
  try {
    const chosen = controller.getState().node.children[620]!;
    expect(controller.goTo(chosen.id).ok).toBe(true);
    const full = getVariationRows(controller.getState(), true, 50_000).rows;
    const result = getVariationRows(controller.getState(), true);
    expect(result.rows).toHaveLength(500);
    expect(result.truncated).toBe(true);
    const index = result.rows.findIndex((row) => row.node.id === chosen.id);
    expect(index).toBeGreaterThan(0);
    expect(result.rows[index + 1]!.node).toBe(chosen.children[0]!);
    expect(result.rows[index]!.indent).toBe(1);
    expect(result.rows[index]!.collapsed).toBe(false);
    expect(
      result.rows.some((row) => row.node.properties.N?.[0] === 'choice 619' && row.collapsed),
    ).toBe(true);
    const start = full.findIndex((row) => row.node === result.rows[0]!.node);
    expect(result.rows).toEqual(full.slice(start, start + 500));
  } finally {
    controller.dispose();
  }
});

test('deep linear outlines skip building a branch path and keep earlier comment rows independent', () => {
  const controller = new RecordController({ sgf: '(;SZ[9]' + ';B[];W[]'.repeat(600) + ')' });
  try {
    let node = controller.getState().node;
    for (let i = 0; i < 1000; i++) node = node.children[0]!;
    expect(controller.goTo(node.id).ok).toBe(true);
    const state = controller.getState();
    let pathIterations = 0;
    const path = new Proxy(state.path, {
      get(target, key, receiver) {
        if (key === Symbol.iterator) pathIterations++;
        return Reflect.get(target, key, receiver);
      },
    });
    const before = getVariationRows({ ...state, path }, true, 9);
    expect(pathIterations).toBe(0);
    expect(before.rows.map((row) => row.moveNumber)).toEqual([
      996, 997, 998, 999, 1000, 1001, 1002, 1003, 1004,
    ]);
    const primed = getVariationRows(state, true, 9);
    primed.rows.splice(0);
    expect(
      controller.setComments([
        { nodeId: node.id, text: 'edited' },
        { nodeId: node.children[0]!.id, text: 'next' },
      ]).ok,
    ).toBe(true);
    const after = getVariationRows(controller.getState(), true, 9);
    expect(after.rows.map((row) => row.node.id)).toEqual(before.rows.map((row) => row.node.id));
    expect(after.rows[4]!.node.properties.C).toEqual(['edited']);
    expect(after.rows[5]!.node.properties.C).toEqual(['next']);
    expect(before.rows[4]!.node.properties.C).toBeUndefined();
    expect(getVariationRows(state, true, 9).rows[4]!.node).toBe(node);
  } finally {
    controller.dispose();
  }
});

test('wide fork hints reuse the snapshot scan without sharing mutable results across reads or edits', () => {
  const controller = new RecordController({
    sgf: '(;SZ[9](;B[aa])' + '(;B[bb])'.repeat(1000) + '(;B[cc]))',
  });
  const state = controller.getState();
  const decode = spyOn(sgf, 'pointFromSgf');
  try {
    const first = variationCandidates(state);
    expect(first).toHaveLength(3);
    const [a, b, c] = first;
    if (!a || !b || !c) throw Error('Missing variation candidate');
    expect(state.node.children[0]).toBe(a.node);
    expect(state.node.children[1]).toBe(b.node);
    expect(state.node.children.at(-1)).toBe(c.node);
    expect(decode.mock.calls.length).toBeGreaterThan(0);
    a.label = 'changed';
    decode.mockClear();
    expect(variationCandidates(controller.getState()).map((c) => c.label)).toEqual(['A', 'B', 'C']);
    expect(decode).not.toHaveBeenCalled();
    expect(controller.setComments([{ nodeId: a.node.id, text: 'updated' }]).ok).toBe(true);
    expect(variationCandidates(controller.getState())[0]!.node.properties.C).toEqual(['updated']);
    expect(variationCandidates(state)[0]!.node.properties.C).toBeUndefined();
  } finally {
    decode.mockRestore();
    controller.dispose();
  }
});
