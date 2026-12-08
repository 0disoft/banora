# Course Lessons

In Studio, choose **Course lessons** from the board menu. Use **Add current
study** or **Add study files** to create ordered chapters. Give the course a
title, select a chapter, then choose the positions and puzzles to publish.
Use the up and down buttons to order chapters. **Replace source and reselect**
validates the replacement and clears the old selection for that chapter.
**Select matching puzzles** then offers the previously selected puzzle IDs
whose starting position, rules and grading match the replacement. Select the
diagrams and changed problems manually.

**Download course** saves the teacher's editable bundle. It contains the original
study project for every chapter, including each saved baseline, selected
variation, puzzle and optional review. **Download source study** recovers the
exact original project. Open a course file to restore its chapter order and
selections. Open that same editable bundle to publish a new edition and continue
its progress history. **New course** starts an independent history.

**Compare previous edition** reads an earlier teacher bundle and previews the
current selection without editing the draft. The report lists retained, reset,
added and removed puzzles. It checks the course identity, chapter ID, puzzle ID
and playable fingerprint. Without a course identity, matching puzzles can keep
progress only for the exact lesson version. Changes to the draft clear the
report. The comparison covers puzzle progress.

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

## Learner progress

The offline player counts correct and incorrect solutions and hint use. For a
course with a saved identity, results continue across edits to titles, prompts,
comments, captions, hints and chapter order. An altered initial position,
rule policy or graded answer tree starts a separate record for that problem.
Chapter and puzzle IDs also need to match.

The **Review list** opens any published puzzle. It places mistakes and hints
first, followed by other due puzzles and new ones. Mistakes and unfinished
attempts with a hint are due immediately. A correct solution becomes due after
one day with a hint or three days without one. The chapter and material menus
are still available. Earlier totals without dates remain visible.

IndexedDB stores each puzzle's progress separately when the browser permits it.
Moving or renaming an HTML file can change its browser storage scope.
**Download progress** saves progress for the current lesson and uses the v1
format when it fits within 512 KiB, 192 puzzle identities and 24 progress
sources per identity. **Download all editions** uses the v2 archive format.
It includes previous fingerprints in the same course, up to 16 MiB, 1,024
identities and 48 progress sources per identity. Local storage uses the
archive's count limits, subject to the browser's quota. Full storage rejects
new identities or sources without deleting previous records.

**Import progress** accepts a v1 backup or a v2 archive for the same course.
It merges v1 entries that match the current lesson and keeps all entries from
a v2 archive. Only matching answers appear in the current lesson. Repeated
imports preserve the counts. These files contain progress and identifiers.
If browser storage fails, the open page keeps progress in memory and still
supports backups.

To carry over v0.12 and older results, first republish the original material
with v0.13 or later and open it at the original path in the browser that holds the
results. This imports the original correct and incorrect totals without adding
dates or hint counts. Then publish the revised material from the same teacher
bundle. The old HTML files continue to run their embedded player. The new
player also merges v0.13 IndexedDB results at the same storage scope when it
opens, regains focus or exports progress. An old player can receive matching
new results through a v1 backup. See the
[upgrade contract](compatibility.md#upgrade-from-0130-to-0140).

## SDK and CLI

`@0disoft/banora/course` is a headless entrypoint and uses Web Crypto to
bind chapters to their exact UTF-8 study text. The chapter stores a
case-insensitively unique ID, title, source, SHA-256, ordered zero-based position
indexes, and ordered authored puzzle IDs. Opening a course validates every
source as `banora.study-project/v1` and checks that all referenced items exist.
The digest checks byte consistency. The host owns source authenticity.
For edition continuity, set the optional `lineage` to a UUID v4 and persist it
with the course. Without a `lineage`, progress stays scoped to the exact lesson
version. See [compatibility](compatibility.md#upgrade-from-0120-to-0130) for older
readers.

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
`compareCourseRevisions(previousText, currentText)` validates both bundles
and returns the progress continuity and puzzle changes, including for drafts
with empty selections. `matchingCoursePuzzles(previous, replacement)` returns
the selected IDs that share the same grading fingerprints in both chapters.
The HTML exporter embeds the versioned data, the compiled Viewer and Puzzle
runtime, and a content security policy that disables external resource loads.

For repeated exports from immutable study files, keep a `CourseLessonCompiler`
instance and use `prepare({ title, chapters, lineage })` with a `Blob` in each chapter's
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

A course file allows up to 12 chapters and 64 MiB total encoded JSON, plus up
to 49 bytes for the optional course identity. Each study source keeps its 32
MiB, 32-position and 8-puzzle limits. The selected learner data has a 12 MiB
budget. Its separate progress identity metadata has an 8 KiB budget.
A teacher bundle may contain empty selections during preparation. Every chapter
needs at least one selected position or puzzle to publish an offline lesson.
