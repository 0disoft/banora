/** A pass counts as a move. MN overrides this node's number even without a move. */
export function sgfMoveNumber(
  parent: number,
  hasMove: boolean,
  override: readonly string[] | undefined,
): number {
  return override ? Number(override[0]) : parent + Number(hasMove);
}

const pointLists = new Set([
  'AB',
  'AW',
  'AE',
  'CR',
  'SQ',
  'TR',
  'MA',
  'SL',
  'DD',
  'TB',
  'TW',
  'VW',
]);

export function isSgfPointList(key: string): boolean {
  return pointLists.has(key);
}

const winReasons = ['', 'R', 'Resign', 'T', 'Time', 'F', 'Forfeit'];
export const sgfReal = /^[+-]?\d+(?:\.\d+)?$/;

/** Imported records may use legacy letter case. New edits require canonical spelling. */
export function sgfWinner(text: string, ignoreCase = false): 'B' | 'W' | undefined {
  const color = ignoreCase ? text[0]?.toUpperCase() : text[0];
  if ((color !== 'B' && color !== 'W') || text[1] !== '+') return undefined;
  const suffix = text.slice(2);
  if (
    winReasons.includes(suffix) ||
    (ignoreCase && winReasons.some((reason) => reason.toLowerCase() === suffix.toLowerCase()))
  )
    return color;
  if (!sgfReal.test(suffix)) return undefined;
  // A nonzero negative decimal can underflow to -0. Preserve signed zero only.
  if (suffix.startsWith('-') && /[1-9]/.test(suffix)) return undefined;
  return Number.isFinite(Number(suffix)) ? color : undefined;
}

const simpleText = new Set([
  'N',
  'AP',
  'CA',
  'AN',
  'BR',
  'BT',
  'CP',
  'DT',
  'EV',
  'GN',
  'ON',
  'OT',
  'PB',
  'PC',
  'PW',
  'RE',
  'RO',
  'RU',
  'SO',
  'US',
  'WR',
  'WT',
  'LB',
]);

export function decodeValue(raw: string, key: string): string {
  // Most values have no escapes or line endings; retain their existing string.
  let decoded = raw;
  if (/[\\\r\n]/.test(raw)) {
    decoded = '';
    for (let i = 0; i < raw.length; i++) {
      let character = raw[i]!;
      if (character === '\\') {
        character = raw[++i] ?? '';
        if (character === '\r' || character === '\n') {
          if ((raw[i + 1] === '\r' || raw[i + 1] === '\n') && raw[i + 1] !== character) i++;
          continue;
        }
      } else if (character === '\r' || character === '\n') {
        if ((raw[i + 1] === '\r' || raw[i + 1] === '\n') && raw[i + 1] !== character) i++;
        character = '\n';
      }
      decoded += character;
    }
  }
  if (key === 'C' || key === 'GC') return decoded.replace(/[\t\v\f]/g, ' ');
  if (simpleText.has(key)) return decoded.replace(/[\n\t\v\f]/g, ' ');
  return decoded;
}

function escapeValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\]/g, '\\]');
}

export function encodedValue(
  key: string,
  value: string,
  raw: string | undefined,
  verified = false,
  root = false,
): string {
  const preserved =
    raw !== undefined &&
    (verified || decodeValue(raw, key) === value) &&
    !(root && ['FF', 'GM', 'CA'].includes(key));
  return preserved
    ? raw
    : key === 'LB'
      ? `${value.slice(0, 2)}:${escapeValue(value.slice(3)).replace(/:/g, '\\:')}`
      : escapeValue(value);
}
