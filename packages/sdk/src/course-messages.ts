import type { BanoraLocale } from './locale-codes.js';
const korean = {
  'Go lesson': '바둑 수업',
  Chapter: '장',
  Material: '자료',
  Diagram: '도해',
  Puzzle: '퍼즐',
  Move: '수',
  'Could not open the lesson.': '수업 자료를 열 수 없습니다.',
  'Progress is kept while this page is open. Download a copy to keep it.':
    '이 페이지를 여는 동안에만 풀이 기록을 보관합니다. 계속 사용하려면 기록을 다운로드하세요.',
  'Progress is cleared when you close the preview.': '미리보기를 닫으면 이 풀이 기록이 사라집니다.',
  Solved: '정답',
  Incorrect: '오답',
  Hints: '힌트',
  'Review list': '복습 목록',
  'ready to review': '복습 가능',
  'Review mistake': '오답 복습',
  'Hint used': '힌트 사용',
  'New puzzle': '새 문제',
  'Previous progress': '이전 풀이 기록',
  'Import progress': '풀이 기록 가져오기',
  'Download progress': '풀이 기록 다운로드',
  'Download all editions': '모든 개정판 기록 다운로드',
  'Could not import progress. Check that the file belongs to this course.':
    '풀이 기록을 열 수 없습니다. 같은 수업의 기록 파일인지 확인하세요.',
  'Could not refresh progress. Showing previous results.':
    '풀이 기록을 새로 불러오지 못했습니다. 이전 기록을 표시합니다.',
  'Could not save this attempt.': '풀이 기록을 저장하지 못했습니다.',
  'This course has reached its progress storage limit.':
    '이 수업의 풀이 기록 저장 한도에 도달했습니다.',
  'Could not export progress.': '풀이 기록을 내보내지 못했습니다.',
  'Could not start the progress download.': '풀이 기록 다운로드를 시작하지 못했습니다.',
  'Progress download started.': '풀이 기록 다운로드를 시작했습니다.',
  'Schedule ': '복습 주기 ',
  Classic: '기본',
  Adaptive: '숙련도별',
  'Review ': '복습 대상 ',
  Today: '오늘의 복습',
  Mistakes: '오답만',
  Hinted: '힌트 사용',
  'Puzzles ': '문제 수 ',
  Start: '시작',
  Resume: '이어하기',
  'End session': '세션 종료',
  'Assignment ID': '과제 ID',
  'Private practice': '개인 연습',
  'Restart current puzzle': '현재 문제 다시 시작',
  'Remaining ': '남은 문제 ',
  'Session complete': '복습 완료',
  'No puzzles to review.': '복습할 문제가 없습니다.',
  'Independent streak ': '독립 해결 연속 ',
  ' · Stage ': ' · 단계 ',
  'Review stages and sessions are kept only while this page is open.':
    '복습 단계와 세션은 현재 페이지에서만 유지됩니다.',
  'Previous progress is shown separately from this assignment.':
    '이전 기록을 따로 표시했습니다. 이 과제의 집계에는 포함되지 않습니다.',
  'Personal backup and learning history': '개인 백업과 학습 이력',
  'For this lesson only. Submit the ordinary progress file to your teacher. Restoring merges progress. Choose whether to replace the schedule and unfinished queue.':
    '이 교재 전용입니다. 교사에게는 일반 풀이 기록을 제출하세요. 복원할 때 진도는 병합되며 복습 설정과 대기열 교체 여부는 직접 선택합니다.',
  'Download personal backup': '개인 백업 다운로드',
  'Replace review state': '복습 상태 교체',
  'Merge saved events': '저장된 이력 병합',
  'Restore backup': '백업 복원',
  'Event history is optional. Backups include retained events. Turning recording off keeps earlier events until expiry or deletion.':
    '이력 기록은 선택 사항이며 보관 중인 이력은 백업에 포함됩니다. 기록을 꺼도 기존 이력은 만료 또는 삭제할 때까지 남습니다.',
  'Record events': '이력 기록',
  Days: '보관 일수',
  'Event limit': '최대 건수',
  'Delete history': '이력 삭제',
  'Retry storage and merge progress': '저장소 재연결 및 진도 병합',
  'not measured': '미측정',
  'Download event counts for teacher (no dates or event IDs)':
    '교사용 이력 집계 다운로드 (날짜·이벤트 ID 제외)',
  'Last 7 days': '최근 7일',
  'Attempts ': '풀이 ',
  'Hints ': '힌트 ',
  'Independent solves ': '독립 해결률 ',
  'Repeated errors ': '재발률 ',
  'Back up now': '백업 필요',
  'Local storage available': '로컬 저장 가능',
  'Last progress write ': '마지막 진도 저장 ',
  'History in memory': '이력은 메모리에 보관 중',
  'Operation failed. Check the lesson, file or storage.':
    '교재, 파일 또는 저장소를 확인하세요. 작업에 실패했습니다.',
  'Event count download started.': '이력 집계 다운로드를 시작했습니다.',
  'Personal backup download started.': '개인 백업 다운로드를 시작했습니다.',
  'Backup restored. Skipped conflicting entries ': '백업 복원 완료. 충돌로 제외한 항목 ',
  'Storage recovered.': '저장소 복구 완료.',
  'Use 1–365 days and 1–1000 events.': '1~365일, 1~1000건 범위로 입력하세요.',
  'Delete retained events?': '보관한 이력을 삭제할까요?',
  '{count} matching puzzles · {skipped} kept for other editions':
    '일치한 문제 {count}개 · 다른 개정판 문제 {skipped}개 보관',
  '{count} matching puzzles · {skipped} skipped': '일치한 문제 {count}개 · 건너뛴 문제 {skipped}개',
};
export type CourseMessages = Partial<Record<keyof typeof korean, string>>;
export function courseText(locale: BanoraLocale, messages?: CourseMessages) {
  if (messages !== undefined) {
    if (!messages || typeof messages !== 'object' || Array.isArray(messages))
      throw new TypeError('Invalid course messages');
    for (const [key, value] of Object.entries(messages)) {
      if (
        !Object.hasOwn(korean, key) ||
        typeof value !== 'string' ||
        !value.trim() ||
        value.length > 2048 ||
        JSON.stringify(value.match(/\{\w+\}/g)?.sort()) !==
          JSON.stringify(key.match(/\{\w+\}/g)?.sort())
      )
        throw new TypeError('Invalid course message');
    }
  }
  return (key: keyof typeof korean) =>
    messages && Object.hasOwn(messages, key) ? messages[key]! : locale === 'ko' ? korean[key] : key;
}
