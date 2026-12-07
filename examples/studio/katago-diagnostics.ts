import { getUiLocale } from '../ui-language.js';

export const kataGoDiagnostics = {
  probe: ['Test local KataGo', '로컬 KataGo 연결 검사'],
  ready: ['Local KataGo analyzed this position.', '로컬 KataGo가 이 국면을 분석했습니다.'],
  launcher: [
    'Local KataGo is unavailable. Open Studio from the studio:katago launcher and try again.',
    '로컬 KataGo에 연결할 수 없습니다. studio:katago 실행기가 표시한 주소에서 다시 시도하세요.',
  ],
  unsupported: [
    'KataGo cannot analyze this rule policy or position history. Try another position or rule policy.',
    'KataGo가 이 규칙 또는 국면 이력을 분석할 수 없습니다. 다른 국면이나 규칙으로 시도하세요.',
  ],
  executable: [
    'The KataGo executable is missing or unreadable. Check the launcher profile.',
    'KataGo 실행 파일을 읽을 수 없습니다. 실행기 프로필을 확인하세요.',
  ],
  model: [
    'The KataGo model is missing or unreadable. Check the launcher profile.',
    'KataGo 모델을 읽을 수 없습니다. 실행기 프로필을 확인하세요.',
  ],
  config: [
    'The KataGo configuration is missing or unreadable. Check the launcher profile.',
    'KataGo 설정 파일을 읽을 수 없습니다. 실행기 프로필을 확인하세요.',
  ],
  changed: [
    'Engine files changed. Restart the launcher.',
    '엔진 파일이 변경됐습니다. 실행기를 다시 시작하세요.',
  ],
  engine: [
    'KataGo failed to start or return a valid result. Check the launcher configuration and try again.',
    'KataGo가 시작되지 않았거나 올바른 결과를 보내지 않았습니다. 실행기 설정을 확인한 뒤 다시 시도하세요.',
  ],
  timeout: [
    'The KataGo test timed out. Check the launcher and try again.',
    'KataGo 연결 검사 시간이 초과됐습니다. 실행기를 확인한 뒤 다시 시도하세요.',
  ],
} as const;

export type KataGoDiagnostic = Exclude<keyof typeof kataGoDiagnostics, 'probe'>;

export function formatKataGoDiagnostic(key: keyof typeof kataGoDiagnostics): string {
  return kataGoDiagnostics[key][getUiLocale() === 'ko' ? 1 : 0];
}

export function formatKataGoProfile(name: string | undefined): string {
  if (!name) return '';
  return getUiLocale() === 'ko' ? '프로필 ' + name : 'Profile ' + name;
}
