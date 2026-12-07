# Course Lessons

In Studio, choose **Course lessons** from the board menu. Use **Add current
study** or **Add study files** to create ordered chapters. Give the course a
title, select a chapter, then choose the positions and puzzles to publish.
Use the up and down buttons to order chapters. **Replace source and reselect**
validates the replacement and clears the old selection for that chapter.

**Download course** saves the teacher's editable bundle. It contains the original
study project for every chapter, including each saved baseline, selected
variation, puzzle and optional review. **Download source study** recovers the
exact original project. Open a course file to restore its chapter order and
selections.

With Studio autosave enabled, edits also update one course recovery copy for
the current browser origin. Choose **Restore local course** after a reload.
Title, chapter order and selections are saved separately from the original
study bytes, which are stored once per source digest. When another window
has updated the recovery copy, Studio keeps the current work available for
download and asks before replacing the saved copy. Course recovery also reads
the saved copy when autosave is disabled.

**Download offline lesson** writes one HTML file. Open it directly in a browser
to browse diagrams or play the chosen puzzles. The player carries selected
board positions, their marks, captions and current-node comments, and the
selected puzzle definitions. Comments and captions appear as text. Source
game trees, saved baselines, review archives and unselected study entries are
kept in the teacher's bundle. A selected puzzle carries its own authored SGF
and answer tree.

Lesson results count correct and incorrect completions locally. The storage key
includes the lesson content version, chapter ID and puzzle ID. Editing the
published content creates a new version. With browser storage disabled, the
page keeps results in memory until closed.

## SDK and CLI

`@0disoft/banora/course` is a headless entrypoint and uses Web Crypto to
bind chapters to their exact UTF-8 study text. The chapter stores a
case-insensitively unique ID, title, source, SHA-256, ordered zero-based position
indexes, and ordered authored puzzle IDs. Opening a course validates every
source as `banora.study-project/v1` and checks that all referenced items exist.
The digest checks byte consistency. The host owns source authenticity.

```ts
import { createCourseChapter, openCourseBundle, serializeCourseBundle } from '@0disoft/banora/course';
import { exportCourseLesson } from '@0disoft/banora/course-lesson';

const chapter = await createCourseChapter(studyText, {
  id: 'opening', positions: [0], puzzles: ['first-problem'],
});
const text = serializeCourseBundle({
  schemaVersion: 'banora.course/v1', title: 'Opening lesson', chapters: [chapter],
});
const confirmed = await openCourseBundle(text);
const originalStudyText = confirmed.chapters[0]!.source;
const html = await exportCourseLesson(text);
```

Use `getCourseChapterDetails(chapter)` after creating a chapter or opening a
bundle to list the source positions and puzzles. `prepareCourseLesson(text)`
returns the selected learner data for hosts that provide their own presentation.
The HTML exporter embeds the versioned data, the compiled Viewer and Puzzle
runtime, and a content security policy that disables external resource loads.

For repeated exports from immutable study files, keep a `CourseLessonCompiler`
instance and use `prepare({ title, chapters })` with a `Blob` in each chapter's
`source` field. Pass the returned `PreparedCourseLesson` to `exportCourseLesson`.
The compiler verifies the source bytes on each call, then reuses validated
selected material for matching digests and selections. Studio runs this path
in its publishing worker and keeps that worker for the open course dialog.
The existing string-based export continues to accept portable course files.

```sh
banora course-export --input class.banora-course.json --output class.html
banora course-chapter --input class.banora-course.json --chapter opening --output opening.banora-study.json
```

Both commands take UTF-8 course data from a file or stdin and write an explicit
output path. File output is atomic and protects the source. The existing
`study-export` command continues to publish individual study projects.

A course file allows up to 12 chapters and 64 MiB total encoded JSON. Each
study source keeps its 32 MiB, 32-position and 8-puzzle limits. The 12 MiB
learner data budget includes the selected material and its serialized metadata.
A teacher bundle may contain empty selections during preparation. Every chapter
needs at least one selected position or puzzle to publish an offline lesson.
