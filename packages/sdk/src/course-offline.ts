import { SUPPORTED_LOCALES } from './locale-codes.js';
import { courseText, type CourseMessages } from './course-messages.js';
import { showLesson } from './course-player-view.js';
import type { CourseLearning, CourseLesson } from './course.js';
const main = document.querySelector<HTMLElement>('#lesson')!;
const locale = SUPPORTED_LOCALES.find((code) => code === document.documentElement.lang) ?? 'en';
const lifecycle = new AbortController();
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) lifecycle.abort();
});
function loadData<T>(id: string): T | undefined {
  const node = document.getElementById(id);
  if (!node) return;
  const data = JSON.parse(node.textContent ?? '') as T;
  node.remove();
  return data;
}

void (async () => {
  let failure = courseText(locale)('Could not open the lesson.');
  try {
    const messages = loadData<CourseMessages>('lesson-messages');
    failure = courseText(locale, messages)('Could not open the lesson.');
    const lesson = loadData<CourseLesson>('lesson-data');
    if (!lesson) throw new TypeError('Invalid lesson');
    await showLesson(
      main,
      lesson,
      loadData<CourseLearning>('lesson-learning'),
      { locale, messages, preview: main.hasAttribute('data-preview') },
      lifecycle.signal,
      true,
    );
  } catch {
    lifecycle.abort();
    main.textContent = failure;
  }
})();
