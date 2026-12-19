import { expect, test } from 'bun:test';
import { SUPPORTED_LOCALES } from '@0disoft/banora/locale';
import { type AuthorMessages, englishAuthorMessages } from '../examples/locales/puzzle-author.js';
import { puzzleDraftErrors } from '../examples/studio/puzzle-draft.js';
import type { BanoraLocale } from '@0disoft/banora/locale';
import { prepareLanguage } from '../examples/ui-language.js';
import { featureText, translateUi } from '../examples/ui-language.js';

const authorMessages = Object.fromEntries(
  await Promise.all(
    SUPPORTED_LOCALES.map(async (code) => [code, (await prepareLanguage(code)).author]),
  ),
) as Record<BanoraLocale, AuthorMessages>;

test('all twelve authoring catalogs cover every field, action and safe validation error', () => {
  expect(Object.keys(authorMessages).sort()).toEqual([...SUPPORTED_LOCALES].sort());
  for (const locale of SUPPORTED_LOCALES) {
    const messages = authorMessages[locale];
    expect(Object.keys(messages).sort()).toEqual(Object.keys(englishAuthorMessages).sort());
    for (const value of Object.values(messages))
      expect(typeof value === 'string' && value.trim().length > 0).toBe(true);
    for (const key of Object.keys(messages) as (keyof typeof messages)[]) {
      expect(featureText('author')(key, undefined, locale)).toBe(messages[key]);
    }
    expect(translateUi('Create puzzle', locale)).toBe(messages.create);
    if (locale !== 'en') expect(messages.create).not.toBe(englishAuthorMessages.create);
  }
  for (const [code, message] of Object.entries(puzzleDraftErrors))
    expect(englishAuthorMessages[code as keyof typeof puzzleDraftErrors]).toBe(message);
});
