import { build } from 'vite';
import { resolve, sep } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';

const directory = resolve(import.meta.dirname, '../packages/sdk');
const output = resolve(directory, 'dist');
if (!output.startsWith(directory + sep))
  throw new Error('Browser output must stay inside the SDK package');
const license = await readFile(resolve(directory, 'LICENSE'), 'utf8');
await build({
  configFile: false,
  build: {
    target: 'es2022',
    outDir: output,
    emptyOutDir: false,
    lib: {
      entry: resolve(directory, 'src/index.ts'),
      name: 'Banora',
      formats: ['iife'],
      fileName: () => 'banora.global.js',
    },
  },
});
// Packaging follows minification so no downstream optimizer can discard the notice.
const artifact = resolve(output, 'banora.global.js');
await writeFile(
  artifact,
  `/*! Banora\n${license.replaceAll('*/', '* /')}*/\n${await readFile(artifact, 'utf8')}`,
);
await writeFile(
  resolve(output, 'banora.global.d.ts'),
  "export as namespace Banora;\nexport * from './index.js';\n",
);

const player = await Bun.build({
  entrypoints: [resolve(directory, 'src/course-offline.ts')],
  target: 'browser',
  format: 'iife',
  minify: true,
  define: { 'import.meta.url': 'undefined' },
});
if (!player.success || player.outputs.length !== 1)
  throw new AggregateError(player.logs, 'Standalone course player build failed');
const script = await player.outputs[0]!.text();
if (/\bimport\.meta\b/.test(script))
  throw new Error('Standalone course player must be a classic script');
// Fail the build if either ordinary entrypoint pulls in the lesson runtime.
for (const name of ['index', 'board']) {
  const graph = await Bun.build({
    entrypoints: [resolve(output, name + '.js')],
    target: 'browser',
    metafile: true,
  });
  if (
    !graph.success ||
    Object.keys(graph.metafile!.inputs).some((path) =>
      /course-(player|lesson|offline|review-session|progress-store)/.test(path),
    ) ||
    graph.outputs.some((file) => file.size === 0)
  )
    throw Error('Unexpected course runtime in ' + name);
}
const runtime = `/*! Banora\n${license.replaceAll('*/', '* /')}*/\n${script}`;
await writeFile(
  resolve(output, 'course-lesson.js'),
  "import { renderCourseLessonHtml } from './course.js';\n" +
    `const player = ${JSON.stringify(runtime)};\n` +
    'export function exportCourseLesson(input, locale,messages) { return renderCourseLessonHtml(input, player, locale,{messages}); }\n' +
    'export function exportCoursePreview(input, locale,messages) { return renderCourseLessonHtml(input, player, locale, { preview: true,messages }); }\n',
);
await writeFile(
  resolve(output, 'course-lesson.d.ts'),
  "import type { PreparedCourseLesson,CourseMessages } from './course.js'; import type {BanoraLocale} from './locale-codes.js';\n" +
    'export declare function exportCourseLesson(input: string | Blob | PreparedCourseLesson, locale?: BanoraLocale,messages?:CourseMessages): Promise<string>;\n' +
    'export declare function exportCoursePreview(input: string | Blob | PreparedCourseLesson, locale?: BanoraLocale,messages?:CourseMessages): Promise<string>;\n',
);
