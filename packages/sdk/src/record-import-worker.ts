import { decodeSgf } from './sgf.js';
import type { SgfLimits } from './sgf.js';
import { encodeRecordForImport } from './record-import-wire.js';

interface ImportRequest {
  bytes: Uint8Array;
  limits: Partial<SgfLimits>;
}

self.addEventListener('message', ({ data }: MessageEvent<ImportRequest>) => {
  self.postMessage(encodeRecordForImport(decodeSgf(data.bytes, data.limits)));
});
