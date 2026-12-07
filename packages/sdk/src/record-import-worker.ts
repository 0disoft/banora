import { decodeSgf, serializeSgf } from './sgf.js';
import { prepareRecordCheckpoint } from './checkpoint-validation.js';
import { sameRecordContent } from './record-runtime.js';
import { encodeRecordForImport } from './record-import-wire.js';
import type { RecordWorkerOutputs, RecordWorkerRequest } from './record-import-wire.js';

function prepareCheckpoint(
  input: unknown,
  limits: RecordWorkerRequest['limits'],
): RecordWorkerOutputs['checkpoint'] {
  const parsed = prepareRecordCheckpoint(input, limits);
  if (!parsed.ok) return parsed;
  const { record, baseline, value } = parsed;
  const text = serializeSgf(record);
  return {
    ok: true,
    value,
    record: encodeRecordForImport({ ok: true, record, diagnostics: [] }),
    ...(record === baseline
      ? {}
      : {
          baseline: encodeRecordForImport({ ok: true, record: baseline, diagnostics: [] }),
        }),
    serialized: [text, record === baseline ? text : serializeSgf(baseline)],
    dirty: !sameRecordContent(record, baseline),
  };
}

self.addEventListener('message', ({ data }: MessageEvent<RecordWorkerRequest>) => {
  const result =
    data.kind === 'checkpoint'
      ? prepareCheckpoint(data.input, data.limits)
      : encodeRecordForImport(decodeSgf(data.bytes, data.limits));
  self.postMessage(result);
});
