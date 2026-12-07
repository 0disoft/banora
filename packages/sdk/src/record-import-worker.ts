import { decodeSgf } from './sgf.js';
import { prepareRecordCheckpoint } from './checkpoint-validation.js';
import { sameRecordContent } from './record-runtime.js';
import { encodeCheckpoint, encodeRecordForImport } from './record-import-wire.js';
import type { RecordWorkerOutputs, RecordWorkerRequest } from './record-import-wire.js';

function prepareCheckpoint(
  input: unknown,
  limits: RecordWorkerRequest['limits'],
): RecordWorkerOutputs['checkpoint'] {
  const parsed = prepareRecordCheckpoint(input, limits);
  return parsed.ok
    ? encodeCheckpoint(parsed, !sameRecordContent(parsed.record, parsed.baseline))
    : parsed;
}

self.addEventListener('message', ({ data }: MessageEvent<RecordWorkerRequest>) => {
  const result =
    data.kind === 'checkpoint'
      ? prepareCheckpoint(data.input, data.limits)
      : encodeRecordForImport(decodeSgf(data.bytes, data.limits));
  self.postMessage(result);
});
