import {
  parseAnalysisEngineIdentity,
  isAnalysisProviderId,
  isAnalysisRequestLimits,
  analysisVariationLimit,
} from '@0disoft/banora/analysis';
import { RecordController } from '@0disoft/banora/controller';
import { pass, play } from '@0disoft/banora/core';
import type { Point, Position } from '@0disoft/banora/core';
import { isSgfPass, pointToSgf, recordNodeAt } from '@0disoft/banora/sgf';
import { createPracticePuzzles, recordPracticeAttempt } from '@0disoft/banora/puzzle';
import { trainingLimits, sourceDigest } from './training-database.js';
import { portable } from './training-store.js';
import type { TrainingBundle, TrainingItem } from './training-store.js';

const magic = 'banora.personal-training/v1\n';
const headerSize = magic.length + 9 + 65;
const maxMetadata = 8 * 1024 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
type Entry = ReturnType<typeof portable>;
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid personal training file');
}
const integer = (n: number, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(n) && n >= 0 && n <= max;
function fields(value: object, names: string) {
  const keys = names.split(' ');
  check(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).every((k) => keys.includes(k)),
  );
}
function point(move: Point | null) {
  if (move === null) return 'pass';
  fields(move, 'x y');
  check(integer(move.x) && integer(move.y));
  return pointToSgf(move);
}
function candidate(
  c: TrainingItem['recommendation'],
  position: Position,
  approved: boolean,
  maxPv: number,
) {
  fields(c, 'move rank principalVariation scoreLoss visits winProbabilityBlack scoreLeadBlack');
  const pv = c.principalVariation;
  check(
    integer(c.rank, position.width * position.height) &&
      integer(c.visits, 1e9) &&
      Number.isFinite(c.scoreLoss) &&
      c.scoreLoss >= 0 &&
      Number.isFinite(c.winProbabilityBlack) &&
      c.winProbabilityBlack >= 0 &&
      c.winProbabilityBlack <= 1 &&
      Number.isFinite(c.scoreLeadBlack) &&
      Math.abs(c.scoreLeadBlack) <= 1e9,
  );
  check(
    Array.isArray(pv) &&
      pv.length <= analysisVariationLimit(maxPv) &&
      (!approved || (pv.length > 0 && pv.length <= 31 && c.visits)),
  );
  if (pv.length) check(point(pv[0]!) === point(c.move));
  for (const move of pv.length ? pv : [c.move]) {
    point(move);
    const next = move === null ? pass(position) : play(position, move);
    check(next.ok);
    position = next.position;
  }
}
function validate(entry: Entry, model: RecordController) {
  fields(
    entry,
    'id filename digest tag sourceBytes locator played loss moveNumber engine providerId limits visits rules origin measured approved recommendation progress incorrect',
  );
  const { incorrect, ...item } = entry;
  check(
    typeof incorrect === 'boolean' &&
      typeof item.id === 'string' &&
      /^mistake-[0-9a-f]{48}$/.test(item.id) &&
      typeof item.filename === 'string' &&
      typeof item.tag === 'string' &&
      item.tag.length <= 40 &&
      isAnalysisProviderId(item.providerId) &&
      typeof item.measured === 'boolean' &&
      [undefined, 'live', 'cache', 'file'].includes(item.origin),
  );
  check(
    Number.isFinite(item.loss) &&
      item.loss > 0 &&
      integer(item.moveNumber) &&
      integer(item.visits, 1e9),
  );
  fields(item.engine, 'engine executableSha256 modelSha256 configSha256');
  parseAnalysisEngineIdentity(item.engine);
  fields(item.limits, 'maxVisits maxPvLength includeOwnership');
  check(isAnalysisRequestLimits(item.limits));
  const { maxPvLength } = item.limits;
  const p = item.progress;
  if (p !== undefined) {
    fields(p, 'stage streak lastAttempt lastFailure independentAt due');
    const at = p.lastAttempt;
    check(
      integer(at, 8640000000000000) &&
        integer(p.streak) &&
        p.stage === Math.min(4, p.streak) &&
        integer(p.due, 8640000000000000),
    );
    check(
      (p.lastFailure === undefined || integer(p.lastFailure, at)) &&
        (p.independentAt === undefined || integer(p.independentAt, at)),
    );
    check(p.streak ? p.independentAt === at : p.lastFailure === at);
    const prior = Math.max(0, p.streak - 1);
    check(
      recordPracticeAttempt(
        { ...p, streak: prior, stage: Math.min(4, prior) },
        p.streak ? 'correct' : 'incorrect',
        at,
      ).due === p.due,
    );
  }
  fields(item.locator, 'gameIndex path');
  fields(item.played, 'color move');
  check(Array.isArray(item.approved) && item.approved.length > 0 && item.approved.length <= 32);
  const node = recordNodeAt(model.getState().record, item.locator);
  check(node);
  const pos = model.inspectNode(node.id)!.position;
  check(item.played.color === pos.toPlay);
  const property = pos.toPlay === 'black' ? 'B' : 'W';
  const move = point(item.played.move);
  const stack = [...node.children];
  let found = false;
  while (stack.length) {
    const child = stack.pop()!;
    const props = child.properties;
    if (props.AB || props.AW || props.AE || props.PL) continue;
    if (!props.B && !props.W) {
      stack.push(...child.children);
      continue;
    }
    const raw = props[property]?.[0];
    if (
      (move === 'pass' ? isSgfPass(raw, pos.width, pos.height) : raw === move) &&
      model.inspectNode(child.id)?.position.moveNumber === item.moveNumber
    ) {
      found = true;
      break;
    }
  }
  check(found);
  for (const c of item.approved) candidate(c, pos, true, maxPvLength);
  candidate(item.recommendation, pos, false, maxPvLength);
  check(item.recommendation.scoreLoss === 0);
  return { item, incorrect };
}

function validateSource(entries: Entry[], sgf: string) {
  const groups = new Map<string, number[]>();
  for (const [index, entry] of entries.entries()) {
    fields(entry.rules, 'ko suicide passStones');
    const { ko, suicide, passStones } = entry.rules;
    check(typeof ko === 'string' && typeof suicide === 'string' && typeof passStones === 'boolean');
    const key = JSON.stringify([ko, suicide, passStones]);
    const indices = groups.get(key);
    if (indices) indices.push(index);
    else groups.set(key, [index]);
  }
  const verified = new Array<TrainingItem>(entries.length);
  for (const indices of groups.values()) {
    const rules = entries[indices[0]!]!.rules;
    const model = new RecordController({ sgf, rules });
    let items: ReturnType<typeof validate>[];
    try {
      items = indices.map((index) => validate(entries[index]!, model));
    } finally {
      model.dispose();
    }
    const puzzles = createPracticePuzzles(
      { sgf, rules },
      items.map(({ item, incorrect }) => ({
        initial: item.locator,
        id: item.id,
        title: 'Practice',
        prompt: '',
        approved: item.approved.map((c) => c.principalVariation),
        ...(incorrect ? { incorrect: item.played.move } : {}),
      })),
    );
    items.forEach(({ item }, i) => {
      verified[indices[i]!] = { ...item, tree: puzzles[i]!.tree, revision: crypto.randomUUID() };
    });
  }
  return verified;
}

export async function encodeTraining(bundle: TrainingBundle) {
  const metadata = JSON.stringify({
    items: bundle.items.map(portable),
    sources: Array.from(bundle.blobs, ([digest, blob]) => ({ digest, bytes: blob.size })),
  });
  const bytes = new TextEncoder().encode(metadata);
  check(bytes.length <= maxMetadata);
  const header =
    magic +
    bytes.length.toString(16).padStart(8, '0') +
    '\n' +
    (await sourceDigest(metadata)) +
    '\n';
  const file = new Blob([header, bytes, ...bundle.blobs.values()], {
    type: 'application/octet-stream',
  });
  await decodeTraining(file);
  return file;
}
export async function decodeTraining(file: Blob): Promise<TrainingBundle> {
  check(file.size > headerSize && file.size <= headerSize + maxMetadata + trainingLimits.bytes);
  const header = decoder.decode(await file.slice(0, headerSize).arrayBuffer());
  check(
    header.startsWith(magic) && /^[a-f0-9]{8}\n[a-f0-9]{64}\n$/.test(header.slice(magic.length)),
  );
  const [, hex, hash] = header.split('\n');
  const size = parseInt(hex!, 16);
  let offset = headerSize + size;
  check(
    size > 0 &&
      size <= maxMetadata &&
      offset < file.size &&
      file.size - offset <= trainingLimits.bytes,
  );
  const text = decoder.decode(await file.slice(headerSize, offset).arrayBuffer());
  check((await sourceDigest(text)) === hash);
  const metadata: { items: Entry[]; sources: { digest: string; bytes: number }[] } =
    JSON.parse(text);
  fields(metadata, 'items sources');
  const { items, sources } = metadata;
  check(
    Array.isArray(items) &&
      items.length &&
      items.length <= trainingLimits.items &&
      Array.isArray(sources) &&
      sources.length &&
      sources.length <= items.length,
  );
  const blobs = new Map<string, Blob>();
  const ids = new Set<string>();
  const verified: TrainingItem[] = [];
  for (const source of sources) {
    fields(source, 'digest bytes');
    const { digest, bytes } = source;
    check(
      typeof digest === 'string' &&
        /^[0-9a-f]{64}$/.test(digest) &&
        !blobs.has(digest) &&
        integer(bytes) &&
        bytes > 0 &&
        offset + bytes <= file.size,
    );
    const entries = items.filter((item) => item.digest === digest);
    check(entries.length);
    const raw = await file.slice(offset, offset + bytes).arrayBuffer();
    offset += bytes;
    const sgf = decoder.decode(raw);
    check(!sgf.startsWith('\uFEFF') && (await sourceDigest(sgf)) === digest);
    blobs.set(digest, new Blob([raw]));
    for (const entry of entries) {
      check(!ids.has(entry.id) && entry.sourceBytes === bytes);
      ids.add(entry.id);
    }
    verified.push(...validateSource(entries, sgf));
  }
  check(offset === file.size && ids.size === items.length);
  return { items: verified, blobs };
}
