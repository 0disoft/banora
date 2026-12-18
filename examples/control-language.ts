import { formatUiFailure } from '@0disoft/banora/locale';

export interface ControlLanguage {
  localizeUi(root: Element): () => void;
  setUiText(element: HTMLElement, english: string): void;
  setUiFailure(element: HTMLElement, code: string): void;
}

export function controlText(
  translate: (english: string) => string,
  failure: (code: string) => string,
): Pick<ControlLanguage, 'setUiText' | 'setUiFailure'> {
  return {
    setUiText(element, text) {
      delete element.dataset.uiFailure;
      element.dataset.uiText = text;
      element.textContent = translate(text);
    },
    setUiFailure(element, code) {
      delete element.dataset.uiText;
      element.dataset.uiFailure = code;
      element.textContent = failure(code);
    },
  };
}
// Framework examples have fixed English controls and need no Studio catalogs.
export const englishControls: ControlLanguage = {
  localizeUi: () => () => {},
  ...controlText(
    (text) => text,
    (code) => formatUiFailure(code, { locale: 'en' }),
  ),
};
