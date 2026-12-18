import type { BanoraLocale } from '@0disoft/banora/locale';
import { koreanUi, koreanPatterns } from './ui-korean.js';
import { chineseUi, chinesePatterns } from './ui-chinese.js';
import { japaneseUi, japanesePatterns } from './ui-japanese.js';
import { hiUi, hiPatterns } from './locales/hi.js';
import { esUi, esPatterns } from './locales/es.js';
import { frUi, frPatterns } from './locales/fr.js';
import { ruUi, ruPatterns } from './locales/ru.js';
import { idUi, idPatterns } from './locales/id.js';
import { viUi, viPatterns } from './locales/vi.js';
import { thUi, thPatterns } from './locales/th.js';
import { msUi, msPatterns } from './locales/ms.js';
import type { UiPatterns } from './ui-pattern-types.js';

export type StudioUiCatalog = Readonly<Record<keyof typeof koreanUi, string>>;
export const uiCatalogs: Readonly<Record<BanoraLocale, StudioUiCatalog>> = {
  en: Object.fromEntries(Object.keys(koreanUi).map((key) => [key, key])) as StudioUiCatalog,
  ko: koreanUi,
  zh: chineseUi,
  ja: japaneseUi,
  hi: hiUi,
  es: esUi,
  fr: frUi,
  ru: ruUi,
  id: idUi,
  vi: viUi,
  th: thUi,
  ms: msUi,
};
export const uiPatterns: Readonly<Record<BanoraLocale, UiPatterns>> = {
  en: {
    board: 'Board {number}',
    opened: 'Opened {name}.',
    strokes: '{number} strokes on this node',
    captures: 'Captures  ● {black}  ○ {white}',
    blackToPlay: '● Black to play',
    whiteToPlay: '○ White to play',
    secondLine: 'Choose the second point for this line. Escape cancels.',
    secondArrow: 'Choose the second point for this arrow. Escape cancels.',
    lineAdded: 'Line added. Choose two points to draw another.',
    lineRemoved: 'Line removed. Choose two points to draw another.',
    arrowAdded: 'Arrow added. Choose two points to draw another.',
    arrowRemoved: 'Arrow removed. Choose two points to draw another.',
    draw: 'Draw',
    provisional:
      'Provisional: {winner} · {dead} dead stones · {seki} seki stones · {neutral} neutral points',
    exportFailed: 'Export failed',
    couldNotOpenFile: 'Could not open file',
    diagramExportFailed: 'Diagram export failed',
    textureUnchanged: 'Texture unchanged',
    cannotCalculate: 'Cannot calculate',
  },
  ko: koreanPatterns,
  zh: chinesePatterns,
  ja: japanesePatterns,
  hi: hiPatterns,
  es: esPatterns,
  fr: frPatterns,
  ru: ruPatterns,
  id: idPatterns,
  vi: viPatterns,
  th: thPatterns,
  ms: msPatterns,
};

export const localizedTitles: Record<BanoraLocale, string> = {
  en: 'Banora Studio — Go record workspace',
  ko: 'Banora Studio — 바둑 기보 작업 공간',
  zh: 'Banora Studio — 围棋棋谱工作区',
  ja: 'Banora Studio — 囲碁棋譜ワークスペース',
  hi: 'Banora Studio — गो रिकॉर्ड कार्यक्षेत्र',
  es: 'Banora Studio — Espacio de partidas de go',
  fr: 'Banora Studio — Espace de parties de go',
  ru: 'Banora Studio — Рабочее пространство партий го',
  id: 'Banora Studio — Ruang kerja catatan Go',
  vi: 'Banora Studio — Không gian kỳ phổ cờ vây',
  th: 'Banora Studio — พื้นที่ทำงานบันทึกหมากล้อม',
  ms: 'Banora Studio — Ruang kerja rekod Go',
};
