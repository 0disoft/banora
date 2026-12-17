import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { createApp, h } from 'vue';
import { mount, unmount } from 'svelte';
import { RecordController } from '@0disoft/banora/controller';
import { createStudyProject, serializeStudyProject } from '@0disoft/banora/study-project';
import { CourseLessonCompiler } from '@0disoft/banora/course';
import { mountCoursePlayer, CourseProgressStore } from '@0disoft/banora/course-player';
import type { CoursePlayerOptions } from '@0disoft/banora/course-player';
import { CoursePlayer as ReactPlayer } from '@0disoft/banora-react/course-player';
import { CoursePlayer as VuePlayer } from '@0disoft/banora-vue/course-player';
import { CoursePlayer as SveltePlayer } from '@0disoft/banora-svelte/course-player';

async function example() {
  const record = new RecordController({ size: 5 });
  const puzzle = JSON.stringify({
    schemaVersion: 'banora.puzzle/v1',
    id: 'pass',
    title: 'End of play',
    prompt: 'Pass to finish.',
    sgf: '(;SZ[5])',
    tree: { id: 'root', children: [{ id: 'done', move: null, result: 'correct' }] },
  });
  const project = await createStudyProject(record, {
    title: 'Pass',
    positions: [],
    puzzles: [puzzle],
  });
  record.dispose();
  const compiler = new CourseLessonCompiler();
  const chapter = await compiler.createChapter(new Blob([serializeStudyProject(project)]), {
    id: 'one',
    positions: [],
    puzzles: ['pass'],
  });
  const course = await compiler.prepare({ title: 'First lesson', chapters: [chapter] });
  for (const framework of ['Vanilla', 'React', 'Vue', 'Svelte']) {
    const section = document.createElement('section'),
      title = document.createElement('h2'),
      host = document.createElement('div'),
      status = document.createElement('output'),
      remove = document.createElement('button');
    section.id = framework.toLowerCase();
    title.textContent = framework;
    remove.textContent = 'Unmount';
    section.append(title, host, status, remove);
    document.querySelector('#players')!.append(section);
    const options: CoursePlayerOptions = {
      course,
      reviewPolicy: 'adaptive',
      progressStore: (scope, pub) => new CourseProgressStore(scope, true, pub),
      onProgress(key, event) {
        status.textContent = key.puzzle + ' · ' + event.type;
      },
      onError() {
        status.textContent = 'Lesson unavailable';
      },
    };
    let dispose: () => void;
    if (framework === 'Vanilla') {
      const player = mountCoursePlayer(host, options);
      dispose = () => player.dispose();
    } else if (framework === 'React') {
      const root = createRoot(host);
      root.render(createElement(ReactPlayer, { options }));
      dispose = () => root.unmount();
    } else if (framework === 'Vue') {
      const app = createApp({ render: () => h(VuePlayer, { options }) });
      app.mount(host);
      dispose = () => app.unmount();
    } else {
      const app = mount(SveltePlayer, { target: host, props: { options } });
      dispose = () => void unmount(app);
    }
    remove.onclick = () => {
      dispose();
      remove.disabled = true;
    };
  }
}
void example();
