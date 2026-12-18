import { controlText } from './control-language.js';
import type { BanoraLocale } from '@0disoft/banora/locale';
import { SUPPORTED_LOCALES, createUiMessages, formatUiFailure } from '@0disoft/banora/locale';
import { createTranslator, parseCatalog } from '@0disoft/saylo-core';
import { uiCatalogs, uiPatterns, localizedTitles } from './ui-catalogs.js';
import { englishFeatures, type FeatureCatalogs } from './locales/features-en.js';
import { koreanFeatures } from './locales/features-ko.js';
import { authorMessages, type AuthorMessages } from './locales/puzzle-author.js';

type Features = FeatureCatalogs & { author: AuthorMessages };
export type FeatureKey<N extends keyof Features> = keyof Features[N] & string;

export function featureText<N extends keyof Features>(namespace: N) {
  return (key: FeatureKey<N>, values?: Record<string, string>, code: BanoraLocale = locale) =>
    translator(code).t(namespace + ':' + key, values);
}

let locale: BanoraLocale = 'en';
const listeners = new Set<() => void>();
function catalogs(code: BanoraLocale) {
  const { move, game } = createUiMessages({ locale: code });
  const features: Partial<FeatureCatalogs> =
    code === 'en' ? englishFeatures : code === 'ko' ? koreanFeatures : {};
  const parse = (namespace: string, messages: Record<string, string>) =>
    parseCatalog(JSON.stringify(messages), { namespace, locale: code });
  return [
    parse('studio', uiCatalogs[code]),
    parse('status', { ...uiPatterns[code], move, game, title: localizedTitles[code] }),
    parse('author', authorMessages[code]),
    ...Object.entries(features).map(([namespace, messages]) => parse(namespace, messages)),
  ];
}
const baseCatalogs = catalogs('en');
const translators = new Map<BanoraLocale, ReturnType<typeof createTranslator>>();
function translator(code: BanoraLocale) {
  let result = translators.get(code);
  if (!result) {
    result = createTranslator({
      locale: code,
      baseCatalogs,
      translations: code === 'en' ? [] : catalogs(code),
    });
    translators.set(code, result);
  }
  return result;
}
export const studioTitle = (code: BanoraLocale = locale) => translator(code).t('status:title');
export const getUiLocale = () => locale;
export function subscribeUiLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function translateUi(text: string, activeLocale: BanoraLocale = locale): string {
  if (!SUPPORTED_LOCALES.includes(activeLocale)) throw new TypeError('Unsupported UI locale');
  const value = text.trim();
  const { t } = translator(activeLocale);
  if (Object.hasOwn(uiCatalogs.en, value)) return text.replace(value, () => t('studio:' + value));
  if (activeLocale === 'en') return text;
  const format = (
    key: keyof typeof uiPatterns.en | 'move' | 'game',
    values?: Record<string, string>,
  ) => t('status:' + key, values);
  const errorPrefixes: Readonly<Record<string, keyof typeof uiPatterns.en>> = {
    'Export failed': 'exportFailed',
    'Could not open file': 'couldNotOpenFile',
    'Diagram export failed': 'diagramExportFailed',
    'Texture unchanged': 'textureUnchanged',
    'Cannot calculate': 'cannotCalculate',
  };
  const patterns: [RegExp, (...values: string[]) => string][] = [
    [/^Move (\d+)$/, (number) => format('move', { number })],
    [/^Game (\d+)$/, (number) => format('game', { number })],
    [/^Board (\d+)$/, (number) => format('board', { number })],
    [/^Opened (.+)\.$/, (name) => format('opened', { name })],
    [/^(\d+) strokes? on this node$/, (number) => format('strokes', { number })],
    [/^Captures  ● (\d+)  ○ (\d+)$/, (black, white) => format('captures', { black, white })],
    [/^● Black to play$/, () => format('blackToPlay')],
    [/^○ White to play$/, () => format('whiteToPlay')],
    [
      /^Choose the second point for this (line|arrow)\. Escape cancels\.$/,
      (kind) => (kind === 'line' ? format('secondLine') : format('secondArrow')),
    ],
    [
      /^(Arrow|Line) (removed|added)\. Choose two points to draw another\.$/,
      (kind, action) =>
        kind === 'Line'
          ? action === 'added'
            ? format('lineAdded')
            : format('lineRemoved')
          : action === 'added'
            ? format('arrowAdded')
            : format('arrowRemoved'),
    ],
    [
      /^Provisional: (.+) · (\d+) dead stones · (\d+) seki stones · (\d+) neutral points$/,
      (winner, dead, seki, neutral) =>
        format('provisional', {
          winner: winner
            .replace('Black', t('studio:Black'))
            .replace('White', t('studio:White'))
            .replace('Draw', format('draw')),
          dead,
          seki,
          neutral,
        }),
    ],
    [
      /^(Export failed|Could not open file|Diagram export failed|Texture unchanged|Cannot calculate): (.*)$/,
      (prefix, detail) => format(errorPrefixes[prefix]!) + ': ' + detail,
    ],
  ];
  for (const [pattern, render] of patterns) {
    const matched = pattern.exec(value);
    if (matched) return render(...matched.slice(1));
  }
  return text;
}
/** Call only on SDK/example-owned UI text, never on authored SGF fields or inputs. */
export const { setUiText, setUiFailure } = controlText(translateUi, (code) =>
  formatUiFailure(code, { locale }),
);
/** Bind initial static UI once, before authored fields are populated. No DOM observer. */
export function localizeUi(root: Element): () => void {
  const texts: { node: Text; english: string }[] = [];
  const attributes: { element: Element; name: string; english: string }[] = [];
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (
      node.parentElement?.closest(
        'script,style,svg,textarea,[data-ui-text],[data-ui-failure],#game-name,#black-name,#white-name,#language',
      )
    )
      continue;
    if (Object.hasOwn(uiCatalogs.en, node.data.trim())) texts.push({ node, english: node.data });
  }
  for (const element of [root, ...root.querySelectorAll('*')]) {
    for (const name of ['aria-label', 'title', 'placeholder']) {
      const english = element.getAttribute(name);
      if (english && Object.hasOwn(uiCatalogs.en, english))
        attributes.push({ element, name, english });
    }
  }
  const update = () => {
    for (const { node, english } of texts)
      if (root.contains(node)) node.data = translateUi(english);
    for (const { element, name, english } of attributes)
      element.setAttribute(name, translateUi(english));
  };
  update();
  return subscribeUiLanguage(update);
}
export function setUiLocale(next: BanoraLocale): void {
  if (!SUPPORTED_LOCALES.includes(next)) throw new TypeError('Unsupported UI locale');
  locale = next;
  for (const listener of [...listeners]) listener();
  for (const element of document.querySelectorAll<HTMLElement>('[data-ui-text]'))
    element.textContent = translateUi(element.dataset.uiText!);
  for (const element of document.querySelectorAll<HTMLElement>('[data-ui-failure]'))
    element.textContent = formatUiFailure(element.dataset.uiFailure!, { locale });
}
