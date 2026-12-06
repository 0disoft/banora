import { expect, test } from 'bun:test';
import { decodeSgf, recordNodeAt, serializeSgf } from '../src/sgf.js';
import { decodePreparedImport, encodeRecordForImport } from '../src/record-import-wire.js';
import { RecordController } from '../src/controller.js';

test('headless async preparation retains limits, selection, and issuing-controller approval', async () => {
  const controller = new RecordController({ size: 9, limits: { maxNodes: 4 } });
  const other = new RecordController({ size: 9 });
  try {
    const original = controller.getState();
    const input = new TextEncoder().encode('(;SZ[5]XX[retain];B[aa];W[bb])');
    const locator = { gameIndex: 0, path: [0, 0] };
    const prepared = await controller.prepareImportAsync(input, { locator });
    if (!prepared.ok) throw Error('Could not prepare valid SGF');
    expect(prepared.preview.node.properties.W).toEqual(['bb']);
    expect(controller.getState()).toBe(original);
    expect(other.applyImport(prepared.preview)).toEqual({ ok: false, reason: 'stale-preview' });
    const oversized = new TextEncoder().encode('(;SZ[5];B[];W[];B[];W[])');
    expect(await controller.prepareImportAsync(oversized)).toEqual(
      controller.prepareImport(oversized),
    );
    const cancel = new AbortController();
    cancel.abort();
    await expect(
      controller.prepareImportAsync(input, { signal: cancel.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(controller.applyImport(prepared.preview)).toEqual({ ok: true });
    expect(controller.getState().node).toBe(prepared.preview.node);
  } finally {
    other.dispose();
    controller.dispose();
  }
});

test('flat worker handoff preserves deep sequences, forks, encodings, and frozen raw data', async () => {
  const bytes = Buffer.from(
    `(;CA[ISO-8859-1]SZ[9]GN[café]XX[retain\\]me]${';B[];W[]'.repeat(6000)}(;C[one])(;C[two]))(;CA[ISO-8859-1]SZ[5]GN[Other])`,
    'latin1',
  );
  const parsed = decodeSgf(bytes);
  if (!parsed.ok) throw Error('Could not parse the test fixture');
  const signal = new AbortController().signal;
  const restored = await decodePreparedImport(
    structuredClone(encodeRecordForImport(parsed)),
    signal,
  );
  if (!restored.ok) throw Error('Could not restore the test fixture');
  const root = restored.record.games[0]!;
  const branch = { gameIndex: 0, path: [...Array<number>(12_000).fill(0), 1] };
  expect(serializeSgf(restored.record)).toBe(serializeSgf(parsed.record));
  expect(root.rawProperties.XX).toEqual(['retain\\]me']);
  expect(Object.getPrototypeOf(root.properties)).toBeNull();
  expect(Object.isFrozen(root.rawProperties.XX)).toBe(true);
  expect(Object.isFrozen(root.children)).toBe(true);
  expect(recordNodeAt(restored.record, branch)).toEqual(recordNodeAt(parsed.record, branch));
  const failure = decodeSgf(bytes, { maxNodes: 20 });
  expect(await decodePreparedImport(encodeRecordForImport(failure), signal)).toEqual(failure);
  const aborted = new AbortController();
  aborted.abort();
  await expect(
    decodePreparedImport(encodeRecordForImport(parsed), aborted.signal),
  ).rejects.toMatchObject({
    name: 'AbortError',
  });
});
