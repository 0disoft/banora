import { controlText } from './control-language.js';
import type { BanoraLocale } from '@0disoft/banora/locale';
import { SUPPORTED_LOCALES, createUiMessages, formatUiFailure } from '@0disoft/banora/locale';
import { createTranslator, parseCatalog } from '@0disoft/saylo-core';
import { english as basePack, loadPack, type LanguagePack } from './ui-catalogs.js';
import type { FeatureCatalogs } from './locales/features-en.js';
import type { AuthorMessages } from './locales/puzzle-author.js';
type Features = FeatureCatalogs & { author: AuthorMessages };
export type FeatureKey<N extends keyof Features> = keyof Features[N] & string;

export function featureText<N extends keyof Features>(namespace: N) {
  return (key: FeatureKey<N>, values?: Record<string, string>, code: BanoraLocale = locale) =>
    translator(code).t(namespace + ':' + key, values);
}

let locale: BanoraLocale = 'en';
const listeners = new Set<() => void>();
function catalogs(code: BanoraLocale, pack: LanguagePack) {
  const { move, game } = createUiMessages({ locale: code });
  const parse = (namespace: string, messages: Record<string, string>) =>
    parseCatalog(JSON.stringify(messages), { namespace, locale: code });
  return [
    parse('studio', pack.ui),
    parse('status', { ...pack.patterns, move, game, title: pack.title }),
    parse('author', pack.author),
    ...Object.entries(pack.features).map(([namespace, messages]) => parse(namespace, messages)),
  ];
}
const baseCatalogs = catalogs('en', basePack);
const translators = new Map<BanoraLocale, ReturnType<typeof createTranslator>>();
const packs = new Map<BanoraLocale, LanguagePack>([['en', basePack]]);
function translator(code: BanoraLocale) {
  const result = translators.get(code);
  if (!result) throw new Error('Language not loaded: ' + code);
  return result;
}
function install(code: BanoraLocale, pack: LanguagePack) {
  const result = createTranslator({
    locale: code,
    baseCatalogs,
    translations: code === 'en' ? [] : catalogs(code, pack),
  });
  translators.set(code, result);
  packs.set(code, pack);
}
install('en', basePack);
export async function prepareLanguage(code: BanoraLocale) {
  if (!SUPPORTED_LOCALES.includes(code)) throw new TypeError('Unsupported UI locale');
  if (!packs.has(code)) {
    const pack = await loadPack(code);
    if (!packs.has(code)) install(code, pack);
  }
  return packs.get(code)!;
}
export function lessonLanguage() {
  return { locale, messages: packs.get(locale)?.lesson };
}
export const studioTitle = (code: BanoraLocale = locale) => translator(code).t('status:title');
export function statusText(
  key: 'move' | 'game' | 'opened' | 'captures',
  values: Record<string, string>,
) {
  return translator(locale).t('status:' + key, values);
}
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
  if (Object.hasOwn(basePack.ui, value)) return text.replace(value, () => t('studio:' + value));
  if (activeLocale === 'en') return text;
  const format = (
    key: keyof typeof basePack.patterns | 'move' | 'game',
    values?: Record<string, string>,
  ) => t('status:' + key, values);
  const errorPrefixes: Readonly<Record<string, keyof typeof basePack.patterns>> = {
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
    if (Object.hasOwn(basePack.ui, node.data.trim())) texts.push({ node, english: node.data });
  }
  for (const element of [root, ...root.querySelectorAll('*')]) {
    for (const name of ['aria-label', 'title', 'placeholder']) {
      const english = element.getAttribute(name);
      if (english && Object.hasOwn(basePack.ui, english))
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
let request = 0;
export async function setUiLocale(next: BanoraLocale): Promise<boolean> {
  const id = ++request;
  if (!packs.has(next)) {
    try {
      await prepareLanguage(next);
    } catch (error) {
      if (id !== request) return false;
      throw error;
    }
  }
  if (id !== request) return false;
  if (!SUPPORTED_LOCALES.includes(next)) throw new TypeError('Unsupported UI locale');
  locale = next;
  for (const listener of [...listeners]) listener();
  for (const element of document.querySelectorAll<HTMLElement>('[data-ui-text]'))
    element.textContent = translateUi(element.dataset.uiText!);
  for (const element of document.querySelectorAll<HTMLElement>('[data-ui-failure]'))
    element.textContent = formatUiFailure(element.dataset.uiFailure!, { locale });
  return true;
}
