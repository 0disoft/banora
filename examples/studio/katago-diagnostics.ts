import { featureText, type FeatureKey } from '../ui-language.js';

export type KataGoDiagnostic = Exclude<FeatureKey<'kataGo'>, 'probe'>;

export function formatKataGoDiagnostic(key: FeatureKey<'kataGo'>): string {
  return featureText('kataGo')(key);
}

export function formatKataGoProfile(name: string | undefined): string {
  if (!name) return '';
  return featureText('profile')('name', { name });
}
