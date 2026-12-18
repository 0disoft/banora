import { expect, test } from 'bun:test';
import { SUPPORTED_LOCALES } from '../packages/sdk/src/locale.js';
import { uiCatalogs, uiPatterns, localizedTitles } from '../examples/ui-catalogs.js';
import { englishFeatures, type FeatureCatalogs } from '../examples/locales/features-en.js';
import { koreanFeatures } from '../examples/locales/features-ko.js';
import { featureText, type FeatureKey, translateUi, studioTitle } from '../examples/ui-language.js';

test('all twelve Studio catalogs cover the same owned UI and dynamic placeholders', () => {
  expect(Object.keys(uiCatalogs).sort()).toEqual([...SUPPORTED_LOCALES].sort());
  const keys = Object.keys(uiCatalogs.en).sort();
  for (const locale of SUPPORTED_LOCALES) {
    expect(Object.keys(uiCatalogs[locale]).sort()).toEqual(keys);
    expect(Object.values(uiCatalogs[locale]).every((value) => value.trim().length > 0)).toBe(true);
    if (locale === 'en') continue;
    const patterns = uiPatterns[locale];
    for (const key of Object.keys(uiPatterns.ko) as (keyof typeof patterns)[]) {
      expect(patterns[key].match(/\{\w+\}/g)?.sort() ?? []).toEqual(
        uiPatterns.ko[key].match(/\{\w+\}/g)?.sort() ?? [],
      );
    }
  }
});

test('new locales translate dynamic counters and results while preserving literal authored values', () => {
  const name = '<tag>$& {number}.sgf';
  const detail = 'unsafe-input: /private/path <tag>$&';
  for (const locale of SUPPORTED_LOCALES) {
    expect(translateUi(`Opened ${name}.`, locale)).toContain(name);
    expect(translateUi(`Export failed: ${detail}`, locale)).toContain(detail);
    expect(translateUi('An authored comment with Black and White', locale)).toBe(
      'An authored comment with Black and White',
    );
    if (locale === 'en') continue;
    expect(translateUi('Move 12', locale)).not.toBe('Move 12');
    expect(translateUi('Board 3', locale)).not.toBe('Board 3');
    expect(translateUi('2 strokes on this node', locale)).not.toBe('2 strokes on this node');
    expect(
      translateUi(
        'Provisional: Black +5.5 · 2 dead stones · 3 seki stones · 4 neutral points',
        locale,
      ),
    ).not.toContain('dead stones');
    expect(
      translateUi('Choose the second point for this arrow. Escape cancels.', locale),
    ).not.toContain('Choose the second');
  }
  expect(() => translateUi('Open SGF', '__proto__' as never)).toThrow('Unsupported UI locale');
});

test('Saylo preserves every Studio label, surrounding whitespace and literal arguments across locale switches', () => {
  for (const locale of [...SUPPORTED_LOCALES, 'ko', 'en'] as const) {
    expect(studioTitle(locale)).toBe(localizedTitles[locale]);
    for (const [key, label] of Object.entries(uiCatalogs[locale])) {
      expect(translateUi('  ' + key + '  ', locale)).toBe('  ' + label + '  ');
    }
    const filename = "O'Brien {name} <b> $& $1.sgf";
    expect(translateUi('Opened ' + filename + '.', locale)).toBe(
      uiPatterns[locale].opened.replace('{name}', () => filename),
    );
    expect(translateUi('Captures  ● 123  ○ 4', locale)).toBe(
      uiPatterns[locale].captures.replace('{black}', '123').replace('{white}', '4'),
    );
  }
});

test('feature namespaces preserve all labels, ICU values and English fallback across languages', () => {
  const literal = "O'Brien <tag> $& {other}";
  function verify<N extends keyof FeatureCatalogs>(ns: N) {
    const render = featureText(ns);
    const english: Record<string, string> = englishFeatures[ns];
    const korean: Record<string, string> = koreanFeatures[ns];
    const keys = Object.keys(english) as FeatureKey<N>[];
    expect(Object.keys(koreanFeatures[ns]).sort()).toEqual([...keys].sort());
    for (const key of keys) {
      const en = english[key]!;
      const ko = korean[key]!;
      const tokens = (s: string) => s.match(/\{\w+\}/g)?.sort() ?? [];
      expect(tokens(ko)).toEqual(tokens(en));
      const args = Object.fromEntries(tokens(en).map((token) => [token.slice(1, -1), literal]));
      for (const locale of SUPPORTED_LOCALES) {
        const expected = (locale === 'ko' ? ko : en).replace(/\{\w+\}/g, () => literal);
        expect(render(key, args, locale)).toBe(expected);
      }
    }
  }
  for (const ns of Object.keys(englishFeatures) as (keyof FeatureCatalogs)[]) verify(ns);
});
