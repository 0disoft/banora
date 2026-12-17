import { describe, expect, spyOn, test } from 'bun:test';
import {
  createSgfNode,
  decodeSgf,
  isSgfPass,
  parseSgf,
  pointFromSgf,
  serializeSgf,
} from '../src/sgf.js';
import type { SgfRecord, SgfResult } from '../src/sgf.js';
import { semanticRecord } from '../src/record-runtime.js';

function parsed(result: SgfResult): SgfRecord {
  if (!result.ok) throw new Error(result.diagnostics[0]!.message);
  return result.record;
}

describe('SGF FF4 preservation', () => {
  test('implicit move numbers stay safe on each branch and respect explicit resets', () => {
    const max = Number.MAX_SAFE_INTEGER;
    for (const move of ['B[aa]', 'W[]', 'B[tt]']) {
      const text = '(;MN[' + max + '](;C[note];' + move + ')(;B[bb]MN[1]))';
      for (const result of [parseSgf(text), decodeSgf(new TextEncoder().encode(text))]) {
        expect(result).toMatchObject({
          ok: false,
          diagnostics: [{ code: 'property', message: 'Invalid move number' }],
        });
      }
    }
    expect(parseSgf('(;MN[' + (max - 1) + '](;B[];C[note];W[aa]MN[1];B[])(;B[bb]))').ok).toBe(true);
  });

  test('pass classification distinguishes absent moves and respects both board dimensions', () => {
    expect(isSgfPass(undefined)).toBe(false);
    expect(isSgfPass('', 52, 52)).toBe(true);
    expect(isSgfPass('tt')).toBe(true);
    expect(isSgfPass('tt', 19, 20)).toBe(false);
    expect(isSgfPass('tt', 20, 19)).toBe(false);
    expect(isSgfPass('tt', 20)).toBe(false);
    expect(pointFromSgf('tt', 20)).toEqual({ x: 19, y: 19 });
    expect(pointFromSgf.bind(undefined, 'tt')).toThrow('Invalid SGF point');
    expect(parseSgf('(;SZ[19];B[tt])').ok).toBe(true);
    expect(parseSgf('(;SZ[19:20];B[tt])').ok).toBe(false);
    expect(parseSgf('(;SZ[20];B[tt])').ok).toBe(true);
  });

  test('byte decoding accepts the full safe integer range for the configured byte limit', () => {
    for (const source of ['(;SZ[9])', '(;CA[UTF-8]C[\uD55C\uAE00])']) {
      const bytes = new TextEncoder().encode(source);
      for (const maxBytes of [2 ** 52 - 1, 2 ** 52, Number.MAX_SAFE_INTEGER]) {
        expect(decodeSgf(bytes, { maxBytes })).toEqual(parseSgf(source, { maxBytes }));
      }
    }
  });

  test('UTF-8 BOM decoding validates and serializes once with real matching root declarations', () => {
    for (const declaration of ['', 'CA[UTF-8]', 'CA[UTF8]', 'CA[UTF_8]']) {
      const source = `(;SZ[9]${declaration}C[한글🙂]XX[a\\]b]AB[aa:bb];B[cc])`;
      const bytes = new TextEncoder().encode(`\uFEFF${source}`);
      const expected = parseSgf(source);
      const encode = spyOn(TextEncoder.prototype, 'encode');
      try {
        const result = decodeSgf(bytes);
        expect(encode.mock.calls.length).toBe(2);
        expect(result).toEqual(expected);
        expect(Object.isFrozen(parsed(result).games[0]!.properties.C)).toBe(true);
      } finally {
        encode.mockRestore();
      }
    }
  });
  test('BOM decoding preserves collection declaration policy and byte-probe failure offsets', () => {
    const bytes = (text: string) => new TextEncoder().encode(`\uFEFF${text}`);
    expect(decodeSgf(bytes('(;CA[UTF-8]C[한글])(;C[🙂])')).ok).toBe(true);
    for (const source of [
      '(;CA[UTF-8])(;CA[UTF8])',
      '(;CA[UTF8])(;C[한글])',
      '(;CA[alien]C[CA[UTF-8\\]])',
      '(;CA[ISO-8859-1]C[한글])',
    ])
      expect(decodeSgf(bytes(source)).ok).toBe(false);
    const incomplete = bytes('(;CA[UTF-8]C[한글];');
    expect(decodeSgf(incomplete)).toEqual({
      ok: false,
      diagnostics: [
        {
          code: 'syntax',
          message: 'Incomplete or empty SGF collection',
          offset: incomplete.length - 3,
        },
      ],
    });
    const expanded = bytes('(;CA[UTF-8]AB[aa:bb])');
    expect(decodeSgf(expanded, { maxExpandedPoints: 4 }).ok).toBe(true);
    expect(decodeSgf(expanded, { maxExpandedPoints: 3 }).ok).toBe(false);
    expect(decodeSgf(expanded, { maxBytes: expanded.length - 1 }).ok).toBe(false);
    for (const declaration of ['UTF-8', 'UTF8']) {
      const broken = new Uint8Array([...bytes(`(;CA[${declaration}]C[`), 255, 93, 41]);
      expect(decodeSgf(broken)).toEqual({
        ok: false,
        diagnostics: [
          {
            code: 'encoding',
            message: `Invalid bytes for SGF encoding: ${declaration.toLowerCase()}`,
          },
        ],
      });
    }
  });
  test('plain boundary scans reset across values and games and retain UTF-16 limit offsets', () => {
    const plain = '한🙂'.repeat(1024);
    const input = `(;XX[][${plain}][a\\]b][tail])(;C[other]XX[last])`;
    const record = parsed(parseSgf(input, { maxValueLength: plain.length }));
    expect(record.games[0]!.properties.XX).toEqual(['', plain, 'a]b', 'tail']);
    expect(record.games[0]!.rawProperties.XX).toEqual(['', plain, 'a\\]b', 'tail']);
    expect(record.games[1]!.properties.XX).toEqual(['last']);
    expect(parseSgf(`(;XX[${plain}])`, { maxValueLength: plain.length - 1 })).toEqual({
      ok: false,
      diagnostics: [
        { code: 'limit', message: 'SGF property value limit exceeded', offset: 5 + plain.length },
      ],
    });
  });

  test('raw value scanning retains long slices, escape boundaries and exact failure offsets', () => {
    const raw = '한🙂'.repeat(1400) + '\\]end\\\\';
    const input = `(;XX[${raw}][second]C[${raw}])`;
    const record = parsed(parseSgf(input, { maxValueLength: raw.length }));
    expect(record.games[0]!.rawProperties.XX).toEqual([raw, 'second']);
    expect(record.games[0]!.rawProperties.C).toEqual([raw]);
    expect(record.games[0]!.properties.XX).toEqual(['한🙂'.repeat(1400) + ']end\\', 'second']);
    expect(serializeSgf(record)).toContain(`XX[${raw}][second]`);
    expect(parseSgf(input, { maxValueLength: raw.length - 1 })).toMatchObject({
      ok: false,
      diagnostics: [
        { code: 'limit', message: 'SGF property value limit exceeded', offset: 5 + raw.length },
      ],
    });
    for (const [text, limit, code, message, offset] of [
      ['(;XX[abcd])', 3, 'limit', 'SGF property value limit exceeded', 9],
      ['(;XX[ab\\]cd])', 3, 'limit', 'SGF property value limit exceeded', 9],
      ['(;XX[abc\\', 9, 'syntax', 'Dangling value escape', 9],
      ['(;XX[abc', 9, 'syntax', 'Unclosed property value', 8],
      ['(;XX[abc\\]', 9, 'syntax', 'Unclosed property value', 10],
    ] as const) {
      expect(parseSgf(text, { maxValueLength: limit })).toEqual({
        ok: false,
        diagnostics: [{ code, message, offset }],
      });
    }
  });

  test('round-trips a multi-game collection, branches and escaped unknown properties', () => {
    const input =
      '(;FF[4]GM[1]SZ[9]PB[A]XX[one\\:two][bracket\\] and slash\\\\]C[hello\\\nworld](;B[aa]LB[bb:a\\:b])(;B[cc];W[]))(;SZ[13]PW[B])';
    const before = parsed(parseSgf(input));
    const output = serializeSgf(before);
    const after = parsed(parseSgf(output));
    expect(after.games.length).toBe(2);
    expect(after.games[0]!.children.length).toBe(2);
    expect(after.games[0]!.properties.C).toEqual(['helloworld']);
    expect(output).toContain('XX[one\\:two][bracket\\] and slash\\\\]');
    expect(semanticRecord(after)).toBe(semanticRecord(before));
    expect(Object.isFrozen(after.games[0]!.properties.XX)).toBe(true);
  });
  test('normalizes plain and escaped values without changing raw preservation', () => {
    for (const [raw, text, simple, unknown] of [
      ['한글 日本語 中文 🙂', '한글 日本語 中文 🙂', '한글 日本語 中文 🙂', '한글 日本語 中文 🙂'],
      ['', '', '', ''],
      ['a\tb\vc\fd', 'a b c d', 'a b c d', 'a\tb\vc\fd'],
      ['a\r\nb\n\rc\rd\ne', 'a\nb\nc\nd\ne', 'a b c d e', 'a\nb\nc\nd\ne'],
      ['a\\]b\\\\c\\:d', 'a]b\\c:d', 'a]b\\c:d', 'a]b\\c:d'],
      ['a\\\r\nb\\\n\rc', 'abc', 'abc', 'abc'],
    ]) {
      const record = parsed(parseSgf(`(;C[${raw}]N[${raw}]XX[${raw}]LB[aa:${raw}])`));
      const root = record.games[0]!;
      expect(root.properties.C).toEqual([text!]);
      expect(root.properties.N).toEqual([simple!]);
      expect(root.properties.XX).toEqual([unknown!]);
      expect(root.properties.LB).toEqual([`aa:${simple}`]);
      expect(root.rawProperties.XX).toEqual([raw!]);
      const output = serializeSgf(record);
      expect(output).toContain(`XX[${raw}]`);
      expect(semanticRecord(parsed(parseSgf(output)))).toBe(semanticRecord(record));
    }
  });
  test('freezes parser-owned values deeply while retaining defensive public construction', () => {
    const record = parsed(parseSgf('(;XX[first][second](;B[aa])(;W[bb]))(;C[other game])'));
    expect(Object.isFrozen(record)).toBe(true);
    expect(Object.isFrozen(record.games)).toBe(true);
    const pending = [...record.games];
    while (pending.length) {
      const node = pending.pop()!;
      for (const object of [node, node.children, node.properties, node.rawProperties])
        expect(Object.isFrozen(object)).toBe(true);
      for (const map of [node.properties, node.rawProperties]) {
        expect(Object.getPrototypeOf(map)).toBe(null);
        for (const values of Object.values(map)) {
          expect(Object.isFrozen(values)).toBe(true);
          expect(Reflect.set(values, 0, 'changed')).toBe(false);
        }
      }
      pending.push(...node.children);
    }
    const values = ['caller'],
      raw = ['caller'];
    const properties = { XX: values },
      rawProperties = { XX: raw };
    const node = createSgfNode('external', properties, [], rawProperties);
    values[0] = 'changed';
    raw[0] = 'changed';
    expect(Object.isFrozen(properties)).toBe(false);
    expect(Object.isFrozen(values)).toBe(false);
    expect(Object.isFrozen(rawProperties)).toBe(false);
    expect(Object.isFrozen(raw)).toBe(false);
    expect(node.properties.XX).toEqual(['caller']);
    expect(node.rawProperties.XX).toEqual(['caller']);
    expect(record.games[0]!.properties.XX).toEqual(['first', 'second']);
  });
  test('reused ASCII probes match strict decoding for every supported codec and ASCII code point', () => {
    const ascii = String.fromCharCode(...Array.from({ length: 128 }, (_, index) => index));
    const escaped = ascii.replace(/\\/g, '\\\\').replace(/\]/g, '\\]');
    for (const [label, decoder] of [
      ['UTF-8', 'utf-8'],
      ['UTF8', 'utf-8'],
      ['ISO-8859-1', 'iso-8859-1'],
      ['latin1', 'iso-8859-1'],
      ['windows-1252', 'windows-1252'],
      ['Shift_JIS', 'shift-jis'],
      ['SJIS', 'shift-jis'],
      ['GB18030', 'gb18030'],
      ['EUC-KR', 'euc-kr'],
    ]) {
      const text = `(;SZ[5]CA[${label}]XX[raw\\]value]C[${escaped}];B[aa])(;SZ[9]CA[${label}];W[])`;
      const bytes = new TextEncoder().encode(text);
      const decoded = new TextDecoder(decoder, { fatal: true }).decode(bytes);
      expect(decoded).toBe(text);
      expect(decodeSgf(bytes)).toEqual(parseSgf(decoded));
      expect(decodeSgf(bytes, { maxBytes: bytes.length })).toEqual(
        parseSgf(decoded, { maxBytes: bytes.length }),
      );
      expect(decodeSgf(bytes, { maxBytes: bytes.length - 1 }).ok).toBe(false);
    }
  });
  test('probe reuse preserves BOM policy, raw Latin-1 and strict decoded byte/value/point limits', () => {
    const bom = [0xef, 0xbb, 0xbf];
    for (const declaration of ['', 'CA[UTF-8]', 'CA[UTF8]']) {
      const text = `(;SZ[5]${declaration}C[ascii])`;
      expect(decodeSgf(new Uint8Array([...bom, ...new TextEncoder().encode(text)]))).toEqual(
        parseSgf(text),
      );
    }
    for (const declaration of ['CA[ISO-8859-1]', 'CA[windows-1252]', 'CA[Shift_JIS]'])
      expect(
        decodeSgf(new Uint8Array([...bom, ...new TextEncoder().encode(`(;${declaration})`)])).ok,
      ).toBe(false);
    const text = '(;SZ[5]CA[latin1]C[café]XX[a\\]b]AB[aa:bb])';
    const bytes = Uint8Array.from(text, (character) => character.charCodeAt(0));
    const length = new TextEncoder().encode(text).length;
    expect(decodeSgf(bytes)).toEqual(parseSgf(text));
    expect(decodeSgf(bytes, { maxBytes: length })).toEqual(parseSgf(text, { maxBytes: length }));
    expect(decodeSgf(bytes, { maxBytes: length - 1 })).toEqual(
      parseSgf(text, { maxBytes: length - 1 }),
    );
    const canonicalBytes = new TextEncoder().encode(serializeSgf(parsed(parseSgf(text)))).length;
    expect(decodeSgf(bytes, { maxBytes: canonicalBytes }).ok).toBe(true);
    expect(decodeSgf(bytes, { maxBytes: canonicalBytes - 1 })).toEqual(
      parseSgf(text, { maxBytes: canonicalBytes - 1 }),
    );
    expect(decodeSgf(bytes, { maxValueLength: 5 }).ok).toBe(false);
    expect(decodeSgf(bytes, { maxExpandedPoints: 3 }).ok).toBe(false);
    expect(decodeSgf(bytes, { maxExpandedPoints: 4 }).ok).toBe(true);
  });
  test('decodes declared UTF-8, falls back to true Latin-1, and ignores fake CA in comments', () => {
    const utf8 = parsed(decodeSgf(new TextEncoder().encode('(;CA[UTF-8]C[한글])')));
    expect(utf8.games[0]!.properties.C?.[0]).toBe('한글');
    const bytes = new Uint8Array([
      ...new TextEncoder().encode('(;C[CA[UTF-8\\] caf'),
      233,
      ...new TextEncoder().encode('])'),
    ]);
    const latin = parsed(decodeSgf(bytes));
    expect(latin.games[0]!.properties.C?.[0]).toBe('CA[UTF-8] café');
    expect(serializeSgf(latin)).toContain('CA[UTF-8]');
  });
  test('rejects unsupported/malformed encodings and mixed-encoding collections', () => {
    expect(decodeSgf(new TextEncoder().encode('(;CA[alien])')).ok).toBe(false);
    const broken = new Uint8Array([...new TextEncoder().encode('(;CA[UTF-8]C['), 255, 93, 41]);
    expect(decodeSgf(broken).ok).toBe(false);
    expect(decodeSgf(new TextEncoder().encode('(;CA[UTF-8])(;CA[ISO-8859-1])')).ok).toBe(false);
  });
  test('a successful byte probe cannot turn legacy comment text into mixed root declarations', () => {
    for (const [encoding, character] of [
      ['Shift_JIS', '‐'],
      ['GB18030', '乚'],
    ] as const) {
      const input = new Uint8Array([
        ...new TextEncoder().encode(`(;CA[${encoding}]C[`),
        0x81,
        0x5d,
        ...new TextEncoder().encode(')(;CA[alien'),
        0x81,
        0x5d,
        ...new TextEncoder().encode('C[tail])'),
      ]);
      const record = parsed(decodeSgf(input));
      expect(record.games).toHaveLength(1);
      const comment = `${character})(;CA[alien${character}C[tail`;
      expect(record.games[0]!.properties.C).toEqual([comment]);
      const output = serializeSgf(record);
      const reopened = parsed(decodeSgf(new TextEncoder().encode(output)));
      expect(semanticRecord(reopened)).toBe(semanticRecord(record));
      expect(
        parsed(
          decodeSgf(input, {
            maxNodes: 1,
            maxDepth: 1,
            maxValueLength: comment.length,
          }),
        ).games,
      ).toHaveLength(1);
      expect(decodeSgf(input, { maxValueLength: comment.length - 1 }).ok).toBe(false);
      expect(decodeSgf(input, { maxBytes: input.length - 1 }).ok).toBe(false);
      const mixed = new Uint8Array([...input, ...new TextEncoder().encode('(;CA[UTF-8])')]);
      expect(decodeSgf(mixed).ok).toBe(false);
    }
  });
  test('decodes multibyte characters whose trailing byte resembles an SGF escape', () => {
    for (const [encoding, bytes, expected] of [
      ['Shift_JIS', [0x83, 0x5c, 0x95, 0x5c], 'ソ表'],
      ['SJIS', [0x83, 0x5c], 'ソ'],
      ['GB18030', [0x81, 0x5c], '乗'],
    ] as const) {
      const input = new Uint8Array([
        ...new TextEncoder().encode(`(;SZ[9]CA[${encoding}]C[`),
        ...bytes,
        ...new TextEncoder().encode(']LB[aa:'),
        ...bytes,
        ...new TextEncoder().encode(']XX[keep])'),
      ]);
      const record = parsed(decodeSgf(input));
      expect(record.games[0]!.properties.C).toEqual([expected]);
      expect(record.games[0]!.properties.LB).toEqual([`aa:${expected}`]);
      const reopened = parsed(decodeSgf(new TextEncoder().encode(serializeSgf(record))));
      expect(semanticRecord(reopened)).toBe(semanticRecord(record));
      expect(reopened.games[0]!.properties.CA).toEqual(['UTF-8']);
    }
  });
  test('byte decoding applies property character limits to the decoded text', () => {
    const input = '(;CA[UTF-8]C[한글한글])';
    expect(
      parsed(decodeSgf(new TextEncoder().encode(input), { maxValueLength: 6 })).games[0]!.properties
        .C,
    ).toEqual(['한글한글']);
    expect(
      decodeSgf(new TextEncoder().encode('(;CA[UTF-8]C[한글한글한글한글])'), {
        maxValueLength: 6,
      }).ok,
    ).toBe(false);
    expect(
      parsed(decodeSgf(new TextEncoder().encode('\uFEFF(;C[한글])'), { maxValueLength: 3 }))
        .games[0]!.properties.C,
    ).toEqual(['한글']);
  });
  test('multibyte recovery still requires a real matching root encoding declaration', () => {
    const bytes = new Uint8Array([
      ...new TextEncoder().encode('(;C[CA[Shift_JIS\\] '),
      0x83,
      0x5c,
      ...new TextEncoder().encode('])'),
    ]);
    expect(decodeSgf(bytes).ok).toBe(false);
    const mixed = new Uint8Array([
      ...new TextEncoder().encode('(;CA[Shift_JIS]C['),
      0x83,
      0x5c,
      ...new TextEncoder().encode('])(;CA[UTF-8])'),
    ]);
    expect(decodeSgf(mixed).ok).toBe(false);
  });
  test('rejects invalid structure, conflicting setup, malformed points and other formats', () => {
    for (const input of [
      '()',
      '(;C[x]C[y])',
      '(;B[aa]W[bb])',
      '(;SZ[9]B[zz])',
      '(;AB[aa]AW[aa])',
      '(;B[aa]PL[W])',
      '(;GM[2])',
      '(;FF[3])',
      '(;MN[NaN])',
      '(;C[unfinished)',
    ]) {
      expect(parseSgf(input).ok).toBe(false);
    }
  });
  test('limits bytes, nodes, variation nesting and property values explicitly', () => {
    expect(parseSgf('(;C[long])', { maxBytes: 4 }).ok).toBe(false);
    expect(parseSgf('(;B[aa];W[bb])', { maxNodes: 1 }).ok).toBe(false);
    expect(parseSgf('(;B[aa](;W[bb]))', { maxDepth: 1 }).ok).toBe(false);
    expect(parseSgf('(;C[long])', { maxValueLength: 2 }).ok).toBe(false);
  });
  test('handles long linear records iteratively instead of exhausting the call stack', () => {
    const record = parsed(parseSgf(`(;SZ[9]${';B[];W[]'.repeat(3000)})`));
    expect(parsed(parseSgf(serializeSgf(record))).games.length).toBe(1);
  });
  test('bounds expanded point area across nodes and games for text and byte imports', () => {
    const source = '(;SZ[52]TR[aa:ZZ])(;SZ[52]AB[aa:ZZ])';
    for (const input of [source, new TextEncoder().encode(source)]) {
      // Both representations use the same collection-wide area budget.
      const run = (limit: number) =>
        typeof input === 'string'
          ? parseSgf(input, { maxExpandedPoints: limit })
          : decodeSgf(input, { maxExpandedPoints: limit });
      expect(run(5408).ok).toBe(true);
      const rejected = run(5407);
      expect(rejected.ok).toBe(false);
      if (!rejected.ok) expect(rejected.diagnostics[0]?.code).toBe('limit');
    }
    expect(parseSgf(`(;SZ[52]${';TR[aa:ZZ]'.repeat(400)})`).ok).toBe(false);
    expect(parseSgf('(;SZ[9]DD[]VW[]TB[]TW[])', { maxExpandedPoints: 1 }).ok).toBe(true);
    expect(() => parseSgf('(;)', { maxExpandedPoints: 0 })).toThrow(RangeError);
  });
  test('rectangle masks preserve overlap checks across the 32-bit and board boundaries', () => {
    expect(parseSgf('(;SZ[52]TR[aa:Fa][Ga:Za][ab:Zb])', { maxExpandedPoints: 104 }).ok).toBe(true);
    for (const points of ['[aa:Za][Fa]', '[Fa:Ga][Ga]', '[ZZ][ZZ]', '[aa:bb][bb:cc]'])
      expect(parseSgf(`(;SZ[52]TR${points})`).ok).toBe(false);
    expect(parseSgf('(;SZ[52]AB[aa:Ga]AW[Fa:Za])').ok).toBe(false);
    expect(parseSgf('(;SZ[52]AB[aa:Fa]AW[Ga:Za])').ok).toBe(true);
    expect(parseSgf('(;SZ[52]TR[bb:aa])').ok).toBe(false);
  });
  test('point list validation and content comparison agree for every FF4 point list', () => {
    for (const key of ['AB', 'AW', 'AE', 'CR', 'SQ', 'TR', 'MA', 'SL', 'DD', 'TB', 'TW', 'VW']) {
      const record = (values: string) => parseSgf('(;SZ[9]' + key + values + ')');
      expect(record('[aa:bb][bb]').ok).toBe(false);
      expect(semanticRecord(parsed(record('[aa:bb]')))).toBe(
        semanticRecord(parsed(record('[bb][ab][ba][aa]'))),
      );
    }
  });
  test('compressed point lists compare semantically to expanded lists', () => {
    expect(semanticRecord(parsed(parseSgf('(;SZ[9]TR[aa:bb])')))).toBe(
      semanticRecord(parsed(parseSgf('(;SZ[9]TR[aa][ba][ab][bb])'))),
    );
  });
});
