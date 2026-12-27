# Validation

## 3.19.0 release review · 3.15–3.19

Compare against f6d6635. For the local compatibility check, use the 3.14
training writer and a 132,233-byte synthetic SGF with 128 distinct positions
and 1,024-character node comments. Pass the resulting 293,560-byte v1 file
through the Studio codecs at 9fcb1e2, 45e68eb, 98fb339, dc3d343 and current,
reopening after each save. The 3.15–3.18 codecs used the current SDK source
for unchanged puzzle and analysis dependencies. Compare every tree and all
bytes, then open the final file with the 3.14 reader. Also compare paired
outcomes on an old assignment report against a fresh report from the
resaved course with duplicate legacy submissions.

Windows Bun, one warm-up and five measured runs. Local median decode was
589 ms on 3.14 and 30 ms on 3.19. Encode with self-validation was 626 ms
and 35 ms, respectively. The baseline loaded archived SDK sources and
the current run used workspace packages. Timing varies with environment.
Use the replay counts and byte equality as deterministic regression checks.

Run check and build:examples, then review, study and course browser scopes
on Chrome and Firefox. Exercise independent depth selection, abort the first
daily checkpoint write, verify source mismatch versus interrupted read, and
switch assignments with a queued supplement. The new comparison must have
zero recipients until selected. Clearing it restores manual suggestions.

## 3.19.0 paired growth and targeted supplements

Run bun run check and bun run build:examples. Run scripts/browser-smoke.ts
with --review-only, --study-only and --course-only in Chrome and Firefox.
scripts/course-growth.test.ts covers eight assignments, repeated attempts
and files, missing or ambiguous evidence, exact-set grouping and reversing
the pair. scripts/review-practice-scenario.js takes public training problems
through publication, compares ten labels with six paired attempts and two
improvements, then verifies a new assignment with exactly two recipients and
one public puzzle. Check both the teacher receipt and learner HTML.

## 3.18.0 teaching conversion and student preview

Run bun run check and bun run build:examples. Run scripts/browser-smoke.ts
with --review-only, --study-only and --course-only in Chrome and Firefox.
scripts/training-file.test.ts compares eight problems on one versus two
sources, grading and history refusals. scripts/review-practice-scenario.js
checks canceled selection, mixed failures, private IDs, unchanged personal
items, remaining capacity, unlisted moves, a wrong pass and correct moves
in the pre-attachment player, course preview and offline publication.

## 3.17.0 daily review recovery

Run bun run check and bun run build:examples. Run
bun scripts/browser-smoke.ts --review-only --browser=chrome and repeat with
--browser=firefox. The 3.17 review scenarios exercise pause, confirmed
replacement, canceled replacement, discard, restore conflicts, two tabs,
skip, reload before grading, transaction abort and reload on grade commit.
Check scripts/training-session.test.ts for the exact deadline, limits 1
and 128, saved order and counts. Keep training-file and ui-language checks.

## 3.16.0 personal training registration

Run bun run check and bun run build:examples, then run
bun scripts/browser-smoke.ts --review-only --browser=chrome and repeat with
--browser=firefox. scripts/training-batch-scenario.js uses the local KataGo
fixture and real IndexedDB. Verify the color filter, explicit answers, different
lengths and grading flags, eight items in one write with one source, duplicate
rejection, overlapping single insertion, capacity refusal, interrupted writes
and switching boards while hashing. Keep the single-item and teaching scenarios.

## 3.15.0 shared practice compilation

Run bun run check and bun run build:examples. Run the review scope in Chrome
and Firefox as in 3.12. Compare batch output against individual calls in
packages/sdk/test/personal-training.test.ts. Check scripts/training-file.test.ts
for mixed sources and policies, late failures, complete limits, empty PV
fallback, and disposal on both paths. Each distinct source and rule group
uses one evidence controller and one compiler controller, even for 128 items.

Local Bun timing for 128 distinct positions on one 132,233-byte SGF
(293,560-byte backup, one warm-up and five measured runs, median).
Decode changed from 885 to 162 ms and encode including self-validation
from 879 to 155 ms. Compare output bytes every time. These are local
measurements, not cross-machine timing assertions.

## 3.14.0 release review · 3.10–3.14

Run bun run check and bun run build:examples. Run bun scripts/browser-smoke.ts
with --analysis-only, --review-only, --recovery-only, --study-only,
--course-only, --menu-only and --locale-only, once with --browser=chrome
and once with --browser=firefox for each scope. Review uses a local engine
fixture. Also exercise Q11/R11 before move 45 of the 65-position sample
at 320, 390, 768 and 1360 CSS pixels. Alternating 50 pair selections must
keep the graph and candidate table attached with zero table child changes.

Use isolated profiles. Write eight items sharing one source using the
809ca8b v1 store, grade one, then migrate to v2. Check its revision,
stage and one pooled blob. Exercise a missing pooled blob before the
first tag change, a cancelled mutation and a quota error before commit.
Verify export works from the retained copy, successful edits repopulate
the pool and retire the old copies, and failed edits retire nothing.
The review smoke covers this fallback, a private ID used as a public ID,
and the end-to-end two-record teaching flow below.

### Local timing evidence

Windows, Chrome 159 and Firefox 162, four warm-ups and 20 samples per
case in isolated profiles. Median / nearest-rank p95 in ms. Browser
module comparisons used the indicated earlier implementation with shared
dependencies. They are not end-to-end user timing or release benchmarks.

| Work                             | Chrome reference | Chrome final | Firefox reference | Firefox final |
| -------------------------------- | ---------------: | -----------: | ----------------: | ------------: |
| Candidate selection              |     11.15 / 12.8 |   6.95 / 9.7 |         15.5 / 19 |         7 / 9 |
| Decode backup                    |      13.7 / 16.6 | 13.15 / 18.6 |           27 / 38 |       23 / 27 |
| Build eight teaching attachments |     25.55 / 31.7 | 20.05 / 27.8 |           21 / 25 |       21 / 28 |

- Compare the 7107f44 analysis view button with the preview API on a
  9×9 board with 32 candidates. Alternate ranks 0 and 1 and force table
  layout. Table child mutations fell from 33 to zero per selection.
- Compare the 7f50c24 reader with the current reader on the same 70,501
  byte file with eight approvals and one 60 KiB comment. Chrome p95 did
  not improve. Creating 100 daily queues of 128 entries took 3.3 / 4.1 ms
  and 8.5 / 16 ms respectively. No earlier daily queue exists.
- Compare a synthetic full-source control with the minimal teaching
  conversion, not an earlier public export feature. Use the same eight
  entries, send each to a warm worker, verify the digest, compile and
  return serialized definitions. Excludes project and HTML publication.
  Total UTF-8 attachment bytes fell from 494,536 to 2,832. Firefox p95
  increased 3 ms. Claim a size benefit, not a universal latency benefit.
- No observed Chrome long tasks overlapped the measured module operations.
  Firefox did not expose the long-task observer. No individual Firefox
  module sample took 50 ms or longer in the isolated rerun. An initial
  run overlapping other tests produced a 54 ms Firefox conversion p95.

A final 128-item list check against the saved 3.10 build used the 3.11
protocol below. Median (lower middle sample) / p95 for opening changed
from 76.2 / 175.1 to 44.8 / 104.5 ms in Chrome and 103 / 287 to
77 / 125 ms in Firefox. Sorting changed from 34.6 / 43.9 to 8.2 / 9.5 ms
and 44 / 100 to 20 / 28 ms respectively. Both browsers created zero new
elements on sort and read zero source blobs during steady-state list load.

## 3.14.0 Teaching from personal training

Run bun test scripts/training-file.test.ts, bun run build:examples and
bun scripts/browser-smoke.ts --review-only on Chrome and Firefox.
Use two saved approvals from different records and a clean target tab.
Check UTF-8 capacity, duplicate IDs, rejection of lost repetition history,
the sanitized lesson data, preview solves and offline file solves in an
isolated learner profile. Reimport the original personal backup to verify
no personal progress changed. Check tab closure and edits during validation.

## 3.13.0 Daily practice and approval changes

Run bun test scripts/training-session.test.ts scripts/training-file.test.ts.
Use fixed timestamps for exact deadlines, retries, double submission,
failed writes, skips, cancellation and the existing review intervals.
Build examples and run the 3.12 review smoke below on both browsers.
Verify tag edits preserve progress, answer replacement requires a backup,
unlisted moves do not finish a session, and restoring the old file recovers
the original grading and progress. Use two tabs to test stale answers.

## 3.12.0 Personal training transfer

Run bun test scripts/training-file.test.ts and bun run build:examples,
then bun scripts/browser-smoke.ts --review-only with --browser=chrome
and --browser=firefox. The review practice scenario uses isolated profiles
and a local engine fixture. Export selected mistakes, reject a damaged
source, cancel a preview, restore into a clean profile, check progress,
play a mistake and reopen the original. Verify no-op reimport, explicit
conflict choices and a stale restore after practice in another tab.
Do not use personal data or shared course backups for this check.

## 3.11.0 Personal training

Run bun run build:examples and bun scripts/browser-smoke.ts --review-only
with --browser=chrome and --browser=firefox. In an isolated profile,
exercise approval, duplicate handling, lazy evidence, sort identity,
failed v1 migration, repaired migration, practice and deletion down to
the last reference. Also test concurrent edits during migration, blocked
version changes, transaction abort, 128/129 items and a 32 MiB boundary.
Use 20 distinct mistakes backed by one 2 MiB SGF, then add a different
30 MiB SGF. A further distinct source must be refused.

Local Windows comparison against 809ca8b, 1360 × 880, isolated browser
contexts. Populate a v1 database with 128 synthetic rows sharing an SGF
with an 8 KiB comment, 8 lines of 15 moves per row and ascending losses.
Exclude the one-time migration. Reload Studio, open Review, time opening
Personal training through population and forced layout. Scroll the list
into view and wait two frames. Reverse the order via loss sort, measure
the change handler through forced layout and verify the visible first
item. Four warm-ups, then 20 samples per case. Values are milliseconds
(median / nearest-rank p95), not an end-to-end paint benchmark.

| Browser     |    Open 3.10 |   Open 3.11 |   Sort 3.10 | Sort 3.11 |
| ----------- | -----------: | ----------: | ----------: | --------: |
| Chrome 159  | 98.9 / 124.2 | 42.1 / 49.3 | 46.4 / 52.3 | 8.9 / 9.7 |
| Firefox 162 |     86 / 129 |    53 / 127 |     40 / 74 |   14 / 45 |

Opening created 1,024 → 896 elements. Sorting created 1,024 → 0.
Neither steady-state list read fetched SGF blobs. Firefox open p95 is
within normal timing noise. Count logical unique SGF bytes separately
from physical browser storage and temporary v1 fallback copies.

## Studio workspace renewal

Use the menu smoke to check direct desktop actions and focus return to
the invoking control. Verify that the review budget, request forecast
control and course update actions are visible without a disclosure.
Chromium uses CDP to zoom to 200% on a 390 × 844 viewport. Firefox checks
touch dismissal at 195 × 422 CSS pixels and reopening at normal size.
The latter checks constrained layout without emulating pinch zoom.

In the local Chrome build, open a 19×19 SGF with an annotated fork at
move 18. Check the workspace at 320, 375, 390, 700, 768, 1001, 1150,
1280 and 1440 CSS pixels after loading each supported locale. Check
the A/B comment pair and the shortened path in revision history.
Run the recovery, review and course smoke scopes in both browsers.

## 3.9.0 final roadmap review

Repeat the 3.6 Windows comparison protocol below against 66956d4. Open
the same 40,000-node checkpoint in each process. Compare the serialized
six results and their array order against synchronous results on every
round and check their combined digest across builds and browsers.
Four warm-ups and 20 measured rounds per case, browser-targeted document
bundles, Chrome 159 and Firefox 162. The first audit run found a Firefox
large deletion p95 of 24 → 30 ms, outside the 15% target. Reuse stable
node names and probe the smaller endpoint first for receipt comparisons.
The following paired run includes the fix.

| Metric (ms unless stated)                | Chrome old | Chrome final | Firefox old | Firefox final |
| ---------------------------------------- | ---------: | -----------: | ----------: | ------------: |
| Adjacent p95                             |        0.1 |          0.1 |           1 |            <1 |
| Distant tips p95                         |       15.2 |          0.1 |          19 |            <1 |
| Second parent p95                        |       77.5 |          0.1 |          59 |             1 |
| Reverse p95                              |       77.8 |          0.1 |          44 |            <1 |
| Large deletion p95                       |       16.2 |          5.9 |          22 |            18 |
| Large addition p95                       |       26.2 |          6.5 |          35 |            21 |
| Longest uninterrupted comparison segment |         89 |         24.4 |          71 |            17 |
| Segments at least 50 ms                  |         22 |            0 |           3 |             0 |
| Aborted out of 20 scheduled              |          0 |           19 |           0 |            20 |
| Cancellation trial elapsed p95           |       16.4 |         21.7 |          31 |             4 |
| Warm process tree working set (MiB)      |      842.6 |        857.4 |       792.1 |         802.8 |
| Final working set (MiB)                  |      809.6 |        869.0 |       839.7 |         820.5 |

Cancellation trial elapsed includes scheduling a zero-delay timer and
waiting for rejection or completion. One Chrome comparison finished
before the timer fired. Aborts delivered during a yield rejected with
the supplied reason. The baseline ran synchronously. Read the adjacent
row at timer resolution. The independent batched microbenchmark below
was not repeated. These working sets are process samples, not heap peaks.
A higher final sample on Chrome warrants monitoring.

Studio checks also cover literal marker and blank comment comparisons,
cancel followed by retry, a 257-visit archive blocked before restoring B,
and clearing approval on a 13-file batch. Run recovery, course, review,
workspace and locale smoke scopes in both browsers. The local KataGo
16-visit case below ran on Chrome and Firefox with the same files.

## 3.9.0 Course source recheck

Run bun run build:examples and bun run check. The course-tracking tests
cover 12 documents with concurrent malformed, duplicate and rejected
merge inputs, changed history, target collisions, invalid base, batch
limits and abort. Compare repaired and clean edition bytes and verify
the replayed delta. The packed consumer checks the installed course API.
The installed CLI checks document-course-apply against the approved file.

Run scripts/browser-smoke.ts with --course-only on Chrome and Firefox.
The impact scenario checks zero partial downloads, replacement by file
number, keyboard recheck, byte equality after replay and a separate
IndexedDB history write during a retry. No persistent file handles.

## 3.8.0 Revision analysis diagnostics and selected reanalysis

The recovery smoke includes an inactive merge target with conflicting
parent answers and zero reusable rows. It checks refusal, confirmation,
unsaved changes, the selected planner index and switching boards before
execution. The review smoke covers cache, budgets and forecasts.
The SDK tests in analysis-review.test.ts and revision-research.test.ts
verify source order, missing and unfinished rows, conflicts, immutable
evidence, engine inputs and unchanged archive content.

Windows live check with local KataGo, examples/katago-cli/analysis.cfg,
black perspective, 16 visits per position and the four-position 9x9
line B[aa], W[bb], B[cc]. A comment preserved all four results and cost
zero new requests. Changing scoring policy or komi from 6.5 to 7.5 left
zero compatible rows. In Chrome 159, importing the original archive,
selecting positions #2 and #4 and setting a 16-visit cap forecast one
request and one deferred position. The local process received exactly
one analysis request (one move, komi 7.5, 16 visits). In the SDK, reopening
the same zero-ready progress with the warmed cache reused #2 and issued
only #4. Two separately acquired conflicting parent answers for #3 were
withheld and selecting the conflict issued only #3. Counts exclude archive
preparation and engine identification. Independent live answers need not
always disagree, so a deterministic conflict fixture also runs in CI.

## 3.7.0 Paged conflict review

Build the examples and run `bun scripts/browser-smoke.ts --recovery-only`
with `--browser=chrome` and `--browser=firefox`. The 3.7 fixture uses a
root N conflict and 511 child comments. Navigate away and back, cancel,
reopen, filter to C and choose 511 incoming values across 64 pages. The
unresolved name must still block preview. Jump to it, change a decision
after preview and again during confirmation. Check the downloaded journal
for all 512 choices and reopen the same delivery to check duplicate handling.
Check overflow at 320 px. The SDK document-merge and document-delta tests
cover no conflicts, a single choice, full capacity, 513 conflicts, stale
inspection and approval after local edits, replay and duplicate delivery.

In a Windows Node 24 experiment using the same 512-conflict shape,
inspectConflict for every key took 16.73 ms p95 on 3.6.0 and 3.05 ms
with the lazy preview-local lookup map on 3.7.0. The last eight keys took
0.48 ms and 0.10 ms respectively. Each measurement used five warm-ups and
50 timed passes over the same preview. These are warm SDK inspection times
and exclude preview creation, index initialization and browser rendering.

## 3.6.0 Cooperative revision comparison

Build examples and run `bun scripts/browser-smoke.ts --recovery-only`
with Chrome and Firefox. The comparison scenario now also supersedes a
pair, cancels and retries, and cancels a proposed merge before its pending
comparison can enable Apply. Run `bun run check` for SDK, page-window and
packed-consumer checks.

Local Windows comparison experiment, 3.5.0 (66956d4) sync versus 3.6.0
(sync for adjacent, async otherwise). Browser-targeted bundles of packages/sdk/src/document.ts ran in
separate headless browser processes. Use a 9x9 root followed by 39,999
alternating passes, beginning with Black. Fork from the root revision,
make three successive root comment edits on each branch, and resolve
the conflict in favor of the first parent. Restore the origin and remove
the first child to form the large deletion revision. Compare the six
pairs below in order, four warm-up rounds then twenty measured rounds.
The second-parent case is the right tip to the merge, reversed in row 4.
The last case compares the deletion revision to the right tip. Results
were checked against the synchronous comparison in each build and across
both builds using the very same checkpoint. Graph
creation, serialization checks, merge resolution and UI rendering were
outside the timed calls.

| Metric (ms unless stated)                 | Chrome 159 old | Chrome 159 new | Firefox 162 old | Firefox 162 new |
| ----------------------------------------- | -------------: | -------------: | --------------: | --------------: |
| Adjacent p95                              |            0.1 |            0.1 |               1 |              <1 |
| Distant tips p95                          |            7.7 |            0.1 |              21 |               1 |
| Second parent p95                         |           45.1 |            0.1 |              44 |              <1 |
| Reverse p95                               |           41.3 |            0.1 |              44 |              <1 |
| Large deletion p95                        |            9.6 |            6.8 |              19 |              16 |
| Large addition p95                        |             13 |            6.1 |              20 |              19 |
| Longest uninterrupted comparison segment  |           51.4 |           24.6 |              62 |               6 |
| Segments at least 50 ms                   |              1 |              0 |               1 |               0 |
| Aborted attempts out of 20                |              0 |             20 |               0 |              20 |
| Abort request scheduling to rejection p95 |            n/a |           18.8 |             n/a |               4 |
| Browser working set after warm-up (MiB)   |          915.8 |          929.5 |           903.0 |           921.0 |
| Browser working set after rounds (MiB)    |          943.2 |         1002.5 |           896.7 |           940.7 |

Measure elapsed time with performance.now; sub-resolution values are
reported as bounds. Segment timing splits at MessageChannel post and
resume, including the additional cancellation trials. This approximates
continuous JS occupancy rather than timing full browser tasks. Queue a
zero-delay abort immediately before the large addition. The synchronous
call could only finish (p95 12.6 and 20 ms respectively). Windows process
tree working sets are point samples, include the browser and shared pages,
and are neither peak nor isolated heap measurements. Final samples were
higher in both new processes. No memory saving is inferred. These timings
vary with system load. For adjacent comparisons the standalone timings are
at timer resolution. A separate microbenchmark alternating 2,000-call
batches (5 warm-ups, 20 measured batches) gave p95 per-call averages
in microseconds of 0.55 → 1.0 (Chrome) and 2.0 → 2.5 (Firefox) using the
sync path. Explicitly awaiting every comparison took 1.4 and 6.0 µs.
The 15% relative target was missed for that batched microbenchmark.
Studio uses the sync path for one-page adjacent history changes. Root edits
favor sparse comparison; widely distributed changes may still scan both
indexes. The slice target cannot interrupt one expensive node comparison.

## 3.5.0 Studio revision and merge comparison

After building examples, run `bun scripts/browser-smoke.ts --recovery-only`
with `--browser=chrome` and `--browser=firefox`. Chrome 159 and Firefox 162
passed. A second game with a reordered branch, a deletion and nine pass
moves produced the same twelve changes in both views (10+2 versus 8+4).
A selection change alone showed both game numbers. In a two-parent merge,
long Korean comments with emoji showed the differing suffix, expanded to
the exact decoded values and collapsed again in both views. The existing
common-revision, cancellation and saved-parent checks also ran.

`scripts/revision-changes.test.ts` checks stable references, decoded values,
raw-only edits and UTF-16 excerpt boundaries. The comparison remains
synchronous. No stored data migration or registry publication is involved.

## 3.4.0 release candidate review

Windows, Node 24.24, Bun 1.5. The examples build and check passed with
840 tests across 124 files, the installed SDK consumer and 700 installed
CLI checks. Isolated React, Vue and Svelte consumers passed. Browser runs
used Chrome 159 and Firefox 162 against the production examples.

- A–C. The 6ded5b5 reader opened both original 2.9 fixtures after CLI
  conversion to separate v3 copies. Compared every revision checkpoint,
  selection, SGF, rules and redo with the current SDK. The old reader
  refused v3. Both browsers imported a v2 backup and v1 delta, reopened
  the join, and kept the old IndexedDB draft when autosaving a new copy.
  The packed CLI checks unknown schemas and forced input overwrite refusal.
- D. Two equal-depth editors resolving one incoming delta now generate
  independent transaction IDs. Exchanging their joins surfaces the actual
  comment conflict. The original IDs in existing files are never rewritten.
  Studio recovery exercised export from the second parent and explicit
  common revision selection.
- E. Repeated the 3.2 protocol below using the same stored 3.1 fixtures.
  At 32, 128 and 256 entries the offer path sent 2703, 2705 and 2706 bytes,
  respectively, with one replay each. At 256, p95 was 197.54 ms for 3.1,
  11.06 ms for the current single base and 7.53 ms with the offer. Peak
  RSS was 190.62, 77.71 and 73.42 MiB. Concurrent validation may affect
  timings. These are in-memory observations, not elapsed network times.
- F. The real local KataGo fixture below repeated 4, 2 and 1 requests.
  Both browsers passed review exchange, study-project and game-review.
  The latter two scenarios use the test engine bridge.
- G. Course and course-impact ran in both browsers, including the failed
  twelfth source and a publication change during refresh. CLI linked delta
  export now verifies replay before writing. The installed CLI rebuilt the
  approved edition byte for byte.

No registry publication, remote deployment or changes to stored schemas
were part of this review. Keep original v2 backups. If two older tools
already generated colliding merge transaction IDs, keep both journals
and replay the original deliveries from the pre-merge backups on 3.4.

## 3.4.0 course refresh after a merge

Windows, Bun 1.5 and Node 24.24. The course tracking tests cover published
second parents, indirect ancestors, differing source bytes, reordered
variations and replaced moves with either fresh or retained IDs. Twelve
linked sources update together. Replacing the last selection rejects the
batch and retains the original bytes. On success the base plus BANORD2
reproduces the entire approved edition byte for byte.

Chromium 159 and Firefox 162 ran the course and course-impact scenarios.
The latter checks chapter counts, actual downloads and replay, refusal
of the twelfth file with zero partial downloads and invalidation when an
independent IndexedDB write changes publication history between the initial
read and the worker reply. These tests use isolated browser contexts.

## 3.3.0 analysis reuse across two parents

Windows, Node 24.24 and Bun 1.5. On a 9x9 game with komi 6.5 and four
positions, a local KataGo process using examples/katago-cli/analysis.cfg
and a 16-visit limit produced answers for rows 0 and 1 on the first parent
and row 2 on the incoming continuation. Counting analysis requests on stdin
after preparing these archives gave 4 for a fresh run, 2 for one parent
and 1 for a saved and reopened combined review. All four rows were ready.
These counts depend on available matching archives and exclude source
preparation. CLI output reopened with only row 3 pending. Swapped branch
files and overwriting an input with --force were rejected.

SDK tests exercise foreign continuations, deleted branches with a matching
coordinate, changed komi, model, provider, limits and configuration, invalid
results, conflicting answers and a fresh run after complete disagreement.
The Studio recovery scenario checks two parent pickers, download and reset.

## 3.2.0 multi-base delivery

Windows, Node 24.24, three warmups and 20 measured samples per process,
explicit GC between samples. Two branches alternate comment edits in a
three-node 19x19 record. The receiver has both branches and lacks the final
join. Counts exclude the origin and include the join. Timed operations
include optional offer creation, delta creation from the origin, preview
and resolution in memory. Bytes include the 449-byte offer when used.
Peak RSS includes setup and verification. Times exclude transport and disk.

| Entries | Version and mode | Bytes  | Replays | p95 ms | Peak MiB |
| ------- | ---------------- | ------ | ------- | ------ | -------- |
| 32      | 3.1 single       | 22820  | 64      | 24.61  | 71.48    |
| 32      | 3.2 single       | 22820  | 1       | 3.89   | 47.79    |
| 32      | 3.2 offer        | 2703   | 1       | 4.37   | 47.71    |
| 128     | 3.1 single       | 87100  | 256     | 78.71  | 127.63   |
| 128     | 3.2 single       | 87100  | 1       | 6.77   | 58.25    |
| 128     | 3.2 offer        | 2705   | 1       | 5.89   | 58.73    |
| 256     | 3.1 single       | 172989 | 512     | 136.60 | 190.34   |
| 256     | 3.2 single       | 172989 | 1       | 7.47   | 77.30    |
| 256     | 3.2 offer        | 2706   | 1       | 5.51   | 72.27    |

Each compact delta carried only the join. All runs reproduced the target
checkpoint without conflicts. The 3.1 reader at ea4aaab resolved the same
compact deltas at all three sizes. Frame reuse is automatic. Fingerprint
exchange remains optional because it adds overhead on small histories.
Separate SDK tests compare conflict decisions and undo, reject stale bases
and check atomic failure at the history limit. Chromium 159 and Firefox 162
passed the Studio recovery scenario with fingerprint download and reuse.

## 3.1.0 repeated offline merge

Windows, Node 24.24 and Bun 1.5. The examples build and check passed
(827 tests, packed SDK and 659 installed CLI checks), along with isolated
React, Vue and Svelte consumers. Chrome 159 and Firefox 162 ran the
recovery scenario including crossed merges, explicit base selection,
candidate invalidation, cancellation and the downloaded resolution.
The SDK tests cover B2/B3 delivery in both orders, edits after resolution,
a common base reachable through the incoming second parent, and the
one-time shared checkpoint required after incomplete historical captures.

For rollback, document code from 602a755 generated the two parent histories.
The 3.1 resolver processed consecutive updates and crossed merges. The
3.0 reader reopened the resulting files with the same materialized board
and restored the first parent on undo. No new storage version was needed.

## 3.0.0 document graph transition

Windows, Node 24.24 and Bun 1.5. The examples build and check passed
(823 tests, packed SDK and 629 installed CLI checks). The packed React,
Vue and Svelte consumers passed type and server rendering checks.
Chrome 159 and Firefox 162 ran recovery and publication impact on the
production build. In isolated browser profiles both also opened a 2.9
backup, merged its v1 delta and downloaded and reopened a two-parent v3
checkpoint. An old draft retained its original bytes and revision after
a separate v3 autosave. A 2.9 reader reopened the original fixture after
CLI migration, with matching revision snapshots and redo.

The fixed input in packages/sdk/test/fixtures/document-2.9.json was created
with 6ded5b5. The document merge tests cover old allocation ordinals,
unrecoverable historical merge provenance, changed decisions, sibling order,
multiple bases, stale references and the joint history limit. These checks
do not establish a lossless downgrade of new merge graphs.

## 2.9.0 final roadmap verification

Windows, Node 24.24, Bun 1.5. The examples build and check passed
(805 tests, packed SDK and 626 CLI checks). Chrome 159 and Firefox 162
ran recovery, course, search and game review against the production build.
After the final history warning adjustment, both browsers checked the
256-revision limit, blocked capture and a v1 download retaining a pending
Korean comment and an unknown SGF property. Lint, formatting, TypeScript
and 42 document and draft tests also passed after that adjustment.

The original consumer and portable files
round-tripped from both 2.8.0 and 2.4.0 via 2.9.0. The older baseline used
the same probe with f860570 as its source. See the version sections below
for earlier stage-specific checks, including the older IndexedDB writer.

- 2.5: 127/128 operations accepted, 129 rejected with redo intact. The
  40,000-node comment procedure below on 2.9.0 produced 2,121 journal bytes
  (99.97% below 2.4.0), 7.12 s for ten edits with previews and saves,
  3.96 s to reopen and 1,189 MiB process peak RSS. One run, full legacy
  checkpoint compared after opening.
- 2.6: recovery includes cancelling history opt-out and replacing the
  history token between failed restore and board-only confirmation.
  The second action must stop and require a fresh restore attempt.
- 2.7: raw-only edits in deleted branches require an explicit choice.
  Chrome 159 and Firefox 162 exercised keyboard menu navigation and
  conflict selection, paging two comments with 2,400 common Korean
  characters, cancellation, preview, apply, v2 download, reopen and undo.
- 2.8: both budget policies sent 3/0/1/4/0 live KataGo requests for the
  five SDK cases below, then zero with no budget. A full 512-entry cache
  retained the predicted final hit through earlier live completions.
  Both browsers passed the game-review fixture. On Chrome 159 the two
  cold searches took 139.8 and 113.1 ms. The next 20 searches had a
  22.55 ms median, 33.7 ms nearest-rank p95, 58.3 MiB highest sampled
  JS heap and zero observed long tasks starting in those search windows.
- 2.9: switching the inspected source preserves a batch. Publishing a new
  edition invalidates its prior impact and blocks stale delta download.
  With the same 32 MiB fixture and a short chapter, changing two captions
  took 7.56 s for the candidate and 8.63 s for verified delta creation.
  Process RSS at each completion was 764 and 766 MiB, respectively.
  Cumulative high-water RSS including setup was 998 MiB. One Node run
  with GC before each timed phase, not a maximum 12-file browser run.

## 2.9.0 Multi-source revision and verified delivery

Windows Node 24 and Bun 1.5 passed build:examples and check (802 tests,
packed SDK consumers and 626 CLI checks). The original consumer and
portable files passed release-upgrade from 2.8.0 to 2.9.0 and back.
A temporary run of the same probe with the 2.4.0 baseline f860570 also
passed the round trip. Both older SDKs applied a three-source update
to the exact reviewed bytes. A combined UTF-8 input of 96 MiB plus one
byte was rejected.

Chrome 159 and Firefox 162 passed the course scenario including batch
selection, updated edition download, delta replay and invalidation on
duplicate input. Separate probes covered three source files, a missing
history notice, matching assignment history, reversed input order and
closing the dialog during verification with no additional download.
SDK tests covered a bad last revision, conflicting targets, missing
selections, cancellation, changed approval inputs and altered deltas.

One Node run changed a caption in each of two sources. One was the
32 MiB study-performance-fixture.ts project (verified SHA-256), the other
a small single-position project. After preparing inputs, candidate creation
and impact review took 7.85 s and delta generation with replay took 10.77 s.
Cumulative process peak RSS including setup was 1,051 MiB. The 33,564,237
byte delta was slightly larger than the 33,564,025 byte base since both
source blobs changed. This is not a browser or maximum-batch measurement.

## 2.8.0 Request forecasts and tab research

Windows Node 24 and Bun 1.5 passed build:examples, check (800 tests,
packed SDK consumers, 626 CLI checks) and the original consumer and
portable-file upgrade probe through 2.7.0 to 2.8.0 and back to 2.7.0.
Chrome 159 and Firefox 162 passed the game-review fixture including
zero-budget reuse and the research search scenario.

Chrome Studio with local CPU KataGo, three positions and 32 visits
per request sent 1, 1, 0 live queries as forecast on fresh, partially
cached and zero-budget passes. Identity checks sent no analysis queries.
A separate CPU SDK probe at four visits sent 3 at komi 6.5, 0 after a
comment, 1 after a pass, 4 at 7.5 and 0 on undo. All matched estimates.

Chrome 159 on the same machine used two 40,000-node 19x19 SGFs (root,
black aa or ba, then 19,999 pairs of passes). Alternate tabs, run a
full-board pattern requiring aa and ba empty, and wait for the single
root result. Measure from current-record search activation through the
first animation frame after completion, excluding import and tab switch.
One pair of cold searches then 20 revisits per version gave these results.

| Studio | Cold pair (ms) | Revisit median (ms) | Nearest-rank p95 (ms) | Highest sampled JS heap (MiB) |
| ------ | -------------- | ------------------: | --------------------: | ----------------------------: |
| 2.7.0  | 130, 127       |               100.5 |                   114 |                            89 |
| 2.8.0  | 122, 125       |                21.5 |                    33 |                            58 |

Heap readings are end-of-query samples, sensitive to GC, not process
peaks. A separate workspace probe counted 40,000 nodes replayed per
cold build vs zero on retained revisits and annotation, one for a new
branch and 40,000 on revisiting the evicted board after a third large
record. No cross-device or broad pattern-speed claim is implied.

## 2.7.0 Merge review

Windows Node 24 and Bun 1.5 passed build:examples and check (796 tests,
packed SDK consumers, 626 CLI checks). The original consumer and portable
files passed release-upgrade through 2.6.0 to 2.7.0 and back to 2.6.0.

SDK tests covered symmetric pruning, retained references and selection,
overlaps, edits versus deletion, same-parent decisions, reorder, additions,
long comments and invalidation after a new commit followed by undo. A
separate probe checked root fallback when both selections were removed.

Focused Chrome 159 and Firefox 162 Studio probes used shared v2 backups
and deltas. Keyboard navigation opened the menu, selected conflict sides,
previewed, cancelled and applied changes. The probes inspected paged Korean
comments sharing over 2,000 leading characters, invalidated a candidate
by changing a choice, and checked the removal count for independent
pruning. Downloaded backups reopened with 2.7 and 2.6 and a single undo
restored the exact local checkpoint. The complete browser matrix and
maximum-size performance benchmarks were not run.

## 2.6.0 Opt-in draft history

Windows Node 24 and Bun 1.5 passed build:examples and check, including
793 tests, packed SDK consumers and 626 CLI checks. The release-upgrade
probe built the original consumer and checked portable files through
2.5.0 to 2.6.0 and back to 2.5.0.

Chrome 159 and Firefox 162 passed the recovery scenario with the worker
write, fallback writer quota failure after the history put, last good
recovery, stale link rejection, explicit board-only restore and deletion.
In separate probes on both browsers a v2 backup with siblings, a selected
variation and redo was recovered after closing the page. The exported
journal matched the input and the SDK replayed redo. Under one origin
the 2.5 Studio build restored the 2.6 board and wrote a new v1 draft;
2.6 opened that draft without adopting unrelated history.

These checks cover page reopen, not an OS crash or browser eviction.
No new latency measurements for large journals were taken.

## 2.5.0 Compact document history

Windows Node 24.24.0 and Bun 1.5.0 passed build:examples, check (791 tests,
packed SDK and 626 CLI checks) and release-upgrade with the same consumer
and portable files through 2.4.0 → 2.5.0 → 2.4.0. Chrome 159 and Firefox 162
passed the recovery scenario and a focused menu, preview, Korean comment,
v2 download and history check. A separate SDK probe changed the comment
and selection after preview and verified fresh replay.

A single Node run per version used one 19x19 root with XX[test], 19,999
pairs of black and white passes and a final black pass (40,000 nodes).
After binding, edit the root comment to U+C8FC U+C11D followed by digits 0 through 9, saving each
time (including preview on 2.5). Measure UTF-8 JSON of revisions only,
then reopen the final checkpoint and compare the entire legacy checkpoint.
The 2.4 reader also opened the compact backup and passed undo/redo.

| Version | Journal bytes | Ten edits + saves |    Open | Process peak RSS |
| ------- | ------------: | ----------------: | ------: | ---------------: |
| 2.4.0   |     6,693,591 |           21.21 s | 18.97 s |        2,290 MiB |
| 2.5.0   |         2,121 |           11.23 s |  6.72 s |        1,230 MiB |

Timings are illustrative single runs under varying machine load. RSS
includes both sessions. This does not measure browser main-thread time,
full backup size reduction or compound edits. Work limits still apply.

## 2.4.0 Revision research and analysis

On Windows with Node 24 the SDK, CLI, three adapters and examples built.
Lint, formatting, repository boundaries, TypeScript, Svelte, 788 tests
(60 s test limit), packed SDK probes and 626 packed CLI checks passed.
The original consumer and portable files passed 2.3.0 → 2.4.0 → 2.3.0
with the upgrade process timeout set to 480 s outside the repository.

A local CPU KataGo run with four visits per position sent three initial
queries at komi 6.5, none for a comment and one for an appended move.
All four positions were requested again at 7.5. Undo restored eligibility
of the original four answers and excluded the 7.5 answers. Chrome 159 and
Firefox 162 exported the same three reused rows out of four as the CLI.
Both browsers returned the expected current-record hit counts through
annotation, pass and undo. The focused probe dispatched pass and undo
handlers directly because the menu controls were hidden.

A Windows Node benchmark alternated two immutable versions of the same
40,000-pass record differing only by root comment. Over seven iterations
the median asynchronous 2.3 rebuild took 631.4 ms and the 2.4 retained-index
update took 0.094 ms. Initial 2.4 construction took 655.6 ms in one run.
Encoded indexes matched. This excludes parsing, pattern queries and UI.
No comparable timing claim is made for changed game trees or other devices.

## 2.3.0 Course and assignment source tracking

Windows Node 24 built all five packages and Studio. Lint, formatting,
repository boundaries, TypeScript, Svelte and 781 tests passed (60 s test
limit). The packed SDK and 619 CLI checks passed. Original consumer builds
and portable files passed 2.2.0 → 2.3.0 → 2.2.0 with a 480 s process limit
outside the repository. A packed CLI regression exposed an SGF header
normalization mismatch. A permanent test now covers a BOM, absent headers,
exact no-op preservation and an actual edit.

Chrome 159 and Firefox 162 extracted a source, accepted an edited checkpoint,
updated both linked chapters, retained the assignment ID and downloaded
both the linked edition and the editable copy. Applying the update to the
original v2 course reproduced the full edition byte for byte. These were
targeted checks and did not exercise external publishing.

In a synthetic three-chapter course, a comment changed the source shared
by two chapters. The third retained 16 separate 32 KiB SGF values.
The linked edition was 1,051,555 bytes and BANORD2 was 2,672 bytes.
The 2.2.0 SDK reconstructed the exact target from the normalized v3 base.
This is a payload example. Maximum-size latency and memory remain unmeasured.

## 2.2.0 Offline change exchange

Windows and Node 24 passed the SDK, adapter, CLI and example builds, 776 tests
(60 s runner timeout), packed SDK checks and 598 packed CLI assertions.
The 2.1.0 consumer built and reopened its portable files through
2.1.0 → 2.2.0 → 2.1.0 using a 480 s process limit outside the repository.
The original SDK also reopened fast-forward and merged checkpoints and
performed undo and redo. The final upgrade rerun used fresh saved-file
output after the first rerun encountered the original fixture directory.

Chrome 159 and Firefox 162 exported a delta, imported a competing comment,
blocked unresolved application, accepted the incoming choice and downloaded
a merged backup. Reopening it and undoing recovered the local comment.
SDK cases include tampered inputs, stale previews after edit and undo,
different bases, deleted branches, competing markers, independent edits,
cumulative changes and duplicate delivery. These are focused browser checks.
Maximum-size merge latency and memory budgets remain UNDECIDED.

## 2.1.0 Revision history

On Windows with Node 24, SDK, adapters, CLI and Studio built. All 768 tests
passed with a 60 s runner limit. Packed SDK and CLI probes passed (580 CLI
checks). Chrome 159 and Firefox 162 compared two revisions in Studio,
restored the earlier selection and downloaded a v2 checkpoint with the
expected redo chain. Chrome also paged through a 14-move change, cancelled
a restore and preserved the original checkpoint. These were targeted probes.
An actual 2.0.0 SDK reopened the restored journal, redid the previous change
and round-tripped a journal containing a sibling branch. The original
consumer passed the 2.0.0 → 2.1.0 → 2.0.0 build and file probes. The initial
npm install exceeded the 180 s process limit. The same fixture and tarballs
were reused with the script's install and probe steps under a 480 s limit
without changing repository runner settings.

A synthetic 40,000-pass record with two successive root comment edits
took a median 0.016 ms for a direct parent comparison and 61.6 ms across
both edits (15 in-process samples each, excluding construction and rendering).
Distant comparisons still scan the indexes. These are local observations,
not cross-device budgets.

## 2.0.0 Document sessions

On Windows with Node 24, the SDK, CLI, adapters and examples built. The
full suite passed 766 tests with a 60 s runner timeout after the default
timeout interrupted process-heavy checks. The packed CLI passed 561 checks.
The original 1.17.0 consumer, examples and portable files passed the
1.17.0 → 2.0.0 → 1.17.0 sequence. The baseline npm install hit the
180 s process limit. The same fixture resumed with the release script's
install and probe steps and a 480 s process limit outside the repository.

Chrome 159 and Firefox 162 opened a v2 checkpoint with a pass transaction
and downloaded identical JSON from Local drafts. A Chrome runtime probe
mounted the React, Vue and Svelte subscriptions together and verified head
changes on edit and undo. These are targeted checks, not a full release
browser matrix. SDK tests cover stale references, journal validation,
reordering, deleted nodes, editor replacement, study projections and
exact-base edition updates. Legacy exports do not carry the new journal.

## 1.17.0 Saved research and continuation examples

Chrome 159 and Firefox 162 passed the search scenario for saved text and
pattern criteria, reload, removal and navigation to the sixth white pass
example in another file (parent at move 11). Both engines restored the active
record pattern and included an added SGF on rerun (42 to 43 matches).
The SDK tests cover rotated
and reflected matches, restored indexes, non-contiguous pages and missing
groups. Storage tests cover replacement, bounds, malformed data and failed
writes. Windows Node 24 passed the original consumer and portable files
through 1.16.0 → 1.17.0 → 1.16.0.

For a restored 19×19 index with AB at aa and 40,000 alternating passes,
a regional X search returned 40,001 nodes. Selecting the white pass group
and materializing its last parent (offset 19,999, path length 39,999)
took a median 1.46 ms over five Node 24 runs after warm-up. This excludes
index restoration, initial search, worker messaging and rendering.

## 1.16.0 Local position research

Chrome 159 and Firefox 162 passed the focused search scenario including
reload reuse, corrupt bytes, replacement and deletion, digest grouping,
cancel and restart, paging, statistics navigation and simulated worker
construction and cache quota failures. The original consumer and portable
files passed 1.15.0 → 1.16.0 → 1.15.0 on Windows with Node 24.

Windows, Node 24, median of five measured iterations after warm-up. Parse a
19×19 SGF with one black setup stone at aa and 40,000 alternating passes.
Search for X anywhere and require 40,001 hits. In 1.15 fresh parse, index
and search took 724 ms. In 1.16 SHA-256 verification, decode and search took
73 ms on an already loaded 1,846,847-byte cache. In-memory searches were
6 ms and 5 ms respectively. These figures exclude disk reads and initial writes.

A headless Chrome 159 Studio run used 64 distinct 19×19 files (numbered GN,
AB at aa, 1,000 alternating passes each, trailing spaces to 1 MiB each).
After import, both searches returned 64,064 hits. From click to first frame
after completion, 1.15 took 15,414 / 14,658 ms for first / repeat and the
1.16 development build took 3,659 / 146 ms. Maximum animation frame gaps
were 87 / 42 ms and 27 / 20 ms. Peak sampled page JS heap was about 43 / 55
and 19 / 20 MB. Worker heaps and native allocations are not included.
These single-run synthetic timings do not predict tournament workloads.

## 1.15.0 Studio and offline lesson languages

The 503 feature keys and 81 player labels in each new language have
machine-assisted translations. Tests check catalog membership, placeholders,
literal substitutions, technical terms and unchanged English strings.
These checks do not establish native fluency or Go terminology accuracy.

On Windows the original installed 1.14.0 consumer and its portable files
passed 1.14.0 → 1.15.0 → 1.14.0 on Node 24. Chrome 159 and Firefox 162
passed the full course scope and the language scenario including delayed
and failed chunk requests.
Chrome also passed preferences and puzzle authoring. The course preview
test checks a downloaded Japanese lesson with HTTP blocked, preserves the
authored title and verifies the result of a correct answer. Bring Studio
back to the foreground after testing the pupil tab. During diagnosis a
background preview frame received no pointer events during a Playwright
click and the score wait timed out.

The 1.14.0 Studio language chunk measured 93.48 kB gzip. The local
1.15.0 production build uses 31.71 kB gzip for the base language chunk
and one on-demand language chunk of approximately 15–19 kB for a
non-English locale. These are Vite compressed asset sizes, not total page
downloads or elapsed startup times.

## Studio feature translations

The feature catalog test checks 503 keys across 17 English/Korean namespaces
in all twelve Studio locales. It checks parameter parity, literal argument
handling and English fallback. Puzzle authoring uses a separate twelve-locale
Saylo namespace with named keys for every field and validation message.
The locale browser scenario checks live updates to course, position search,
review planning and training labels alongside the authored record checks.

## Studio translations with Saylo Core 2.48.0

The Windows Node 24 check passed 743 tests and 543 packed CLI checks.
The localization tests compare 338 static keys across all twelve catalogs,
including surrounding whitespace, title changes and literal filename arguments.
Chrome 158 and Firefox 162 passed the locale scope including reload, live
updates and SGF preservation. Chrome also passed framework, texture and
sharing scopes. Only Studio imports the production studio-language chunk.
Keep the generated third-party license file and Saylo NOTICE with the
examples. No additional package is required by SDK consumers.

## 1.14.0 Dependency refresh

Windows Node 24 and Bun 1.4.5 passed frozen installation, lint, formatting,
builds, type checks, 742 tests, documentation checks, installed SDK and
543 CLI checks. The isolated React, Vue and Svelte packages passed types
and SSR. Chrome 158 passed the framework scope and the standalone browser
example. The workspace pins `@playwright/cli` 0.1.26. Its Firefox 162.0
(build 1586) passed the offline course scope with the user agent confirmed.
Svelte packaging retains TypeScript 6.0.3 to satisfy its peer range.

## 1.14.0 Assignment growth and supplements

Local checks passed 742 tests in 116 files, the installed SDK consumer
and 543 packed CLI checks. Coverage includes grading boundaries, missing
attempts, duplicate submissions, optional counts, recommendations and a
failed selection between two successful independent publications.

The Windows Node 24 installed consumer and portable files passed the
1.13.0 → 1.14.0 → 1.13.0 round trip. Chrome 158 and Firefox 159 passed
the full course scope including event count export, mismatched counts,
grading changes, batch mapping, private labels and source preservation.
One earlier Chrome preview score wait timed out and passed on rerun with
unchanged preview assertions. Its cause remains unconfirmed.

Windows Node 24 aggregation benchmark against 1.13.0, one warm-up and five
alternating measured runs per build in fresh processes. Precompiled metadata
for 8 assignments with 96 puzzles each, 32 learners, 256 distinct v3 blobs
with 24 replicas per puzzle padded to 256 KiB each (64 MiB total).
Median session initialization plus class summary went from 915.5 to 839.2 ms.
Replacing one blob with the same bytes and recomputing the class summary
went from 47.5 to 14.2 ms (median of nine updates per run). Median process
peak RSS was 347.6 vs 343.4 MiB. This local synthetic comparison excludes
compilation, rendering and growth export. Input limits remain unchanged.

## 1.13.0 Personal learning backups

The local check passed 738 tests across 115 files, the installed SDK
consumer and 532 packed CLI checks. Windows Node 24 passed the installed
1.12.0 → 1.13.0 → 1.12.0 original-consumer and portable-file round trip.
SDK tests cover all three progress formats, selective restore, conflicting
mastery and queue entries, event retention, deletion, deduplication and
memory preservation on recovery failure.

The Chrome 158 and Firefox 159 course scenarios transfer a personal backup
twice to an isolated browser context, reload, resume the next puzzle and
verify that the ordinary submission excludes private state. They also
interrupt an IndexedDB write, retry storage and check the combined count
after reload. These checks simulate a second device on one Windows host.

## 1.12.0 Personal training

The local check passed 730 tests across 114 files, the installed SDK
consumer and 532 packed CLI checks. The Windows Node 24 installed consumer
and portable-file checks passed through 1.11.0 → 1.12.0 → 1.11.0.

Chrome 158 and Firefox 159 passed the focused review suite with the
fixture engine. The practice scenario saves a restricted estimate, rejects
implicit and conflicting grades, records an incorrect pass, rejects a
duplicate under a different filename, approves two lines, reloads, detects
a changed source, deletes one item and opens the other saved game.
Chrome 158 also passed the focused offline course suite. SDK tests exercise
both approved branches, an automatic reply, unlisted moves, provenance,
and independent progress with the same adaptive schedule as a course.

## 1.11.0 Selective review and session reuse

The standalone check passed 727 tests, the packed public SDK consumer
and 532 packed CLI checks. During a concurrent run the unrelated dirty
checkout recovery test exceeded five seconds. It passed unchanged in
1.35 seconds in the standalone run. Chrome 158 and Firefox 159 passed
the focused review, recovery, library and practice scenarios with a
fixture engine. Windows Node 24 passed the installed 1.10.0 → 1.11.0 →
1.10.0 original-consumer and portable-file round trip.

A local Windows CPU comparison used the KataGo executable with SHA-256
`0c162587d3cda7369b3f521ed3270382f76550c4035799e70f68318dc0620270`,
model `48d6754de3c4754f95bf6a5ca40957a49e5e915aaaeede133a17b9ccf8fa5fcb`,
`examples/katago-cli/analysis.cfg`, black perspective, Japanese territory
and the following input.

```sgf
(;SZ[9]KM[6.5];B[ee];W[cc];B[gg];W[cg];B[gc];W[de];B[ed];W[ef];B[fe];W[cf])
```

Each pass used a fresh engine. Timing covers one SDK run per pass after
readiness, excluding engine startup, UI and storage. Full analysis took
96.721 s for 2,816 visits. The 32-visit pass took 13.189 s for 352 visits.
Running the two largest positive losses again at 256 visits took 22.591 s
for 512 more visits. Both rankings started with indices 6 and 5. Repeating
the full request with a warm session cache took 27 ms with no new analysis
calls. Readiness probes are separate.

Relative to the full pass, the mean absolute score lead difference was
0.312 points for the quick pass and 0.330 with the two refined rows
substituted for comparison. Both matched the top move at 4 of 11 positions.
This single game does not establish playing strength or equivalent quality.

## 1.10.0 Position search and local SGF library

The local check passed 722 tests, the packed SDK consumer and 532 packed
CLI checks. Chrome 158 and Firefox 159 passed the focused search scenario
including board selection, library persistence, duplicate imports, filtering,
navigation, replacement and deletion. The Windows 1.9.0 → 1.10.0 → 1.9.0
installed-consumer round trip passed with the original consumer and portable files.

Using the 40,000-move generator described below, a local Node 24 run built
the synchronous position index for 40,200 nodes in 560 ms after loading the
controller. Seven regional searches for X?/?? on that index returned 40,000
matches each with a median of 9.6 ms. This measures SDK matching alone.
It excludes paging through the results, IndexedDB and browser rendering.
Other patterns and branch structures may have different costs.

## 1.9.0 Cooperative navigation

The local check passed 719 tests and 520 packed CLI checks. Chrome 158
passed the tree, search and workspace scenarios. Firefox 159 passed the
tree scenario. The Windows 1.8.0 → 1.9.0 → 1.8.0 installed-consumer
round trip passed with the original consumer and portable files. Navigation tests compare all three ko policies with ordinary
replay, check cancellation and stale requests across edits, replacement,
tab switches and disposal, and bound the replay work after a long jump.

A local Chrome 158 comparison used controller bundles from 259ffaf and
the candidate. The 19x19 input repeats 200 legal moves 200 times with
AE[aa:ss]PL[B] between runs. Generate the opening by trying row-major
intersection indices (137 * i) mod 361 for i starting at zero, skipping
illegal moves. The SGF SHA-256 was
`b4daad283471aec77742c6e3a8fe67da84c64acd0899f0a4dd46413dbde5caa4`.
After one warmup per build, five alternating samples per build gave
these medians in ms, excluding parsing and DOM rendering:

| Operation                                        | 1.8 synchronous | 1.9 cooperative |
| ------------------------------------------------ | --------------: | --------------: |
| First jump to move 40000                         |           198.6 |           213.0 |
| Longest uninterrupted replay segment             |           198.7 |            11.1 |
| Longest animation-frame gap within the jump      |           198.6 |           114.0 |
| Inspect node at zero-based depth 20000 afterward |           107.5 |            12.8 |

Segment timing includes setup before the first scheduler yield and
completion after the last yield. Yielding does not guarantee a paint.
Final positions matched. A separate three-run comparison after forced GC
gave median whole-page JS heap sizes of 22484 and 22547 KiB at the endpoint.
These are local observations, not cache-only measurements or CI thresholds.

## 1.8.0 Personal review and course player

The review tests cover classic scheduling after an adaptive streak,
hint and error resets, unobserved history, stale mastery, isolated scopes,
5/10/20 item limits, resume and storage denial. The course smoke uses
a standalone file with HTTP requests blocked and checks keyboard focus,
reused list nodes, remaining items after reload and progress export.
The embedded scenario mounts Vanilla JS, React, Vue and Svelte players
with independent injected stores and checks callbacks and removal.

A separate Chrome offline test imported a 1.7.0 v3 backup in its original
HTML and exported it to a republished 1.8.0 lesson. The independent streak
started at zero. One new solve changed the totals from 1 correct and 2
incorrect to 2 correct and 2 incorrect. The 1.7.0 HTML then imported the
new backup with the same totals and publication identity.

The installed 1.7.0 → 1.8.0 → 1.7.0 upgrade and rollback gate passed.
A separate replay of local upgrade fixtures from 1.2.0 through 1.7.0 checked
the original learning descriptors, historical v1/v2 and accepted v3 progress,
and byte-identical course delta reconstruction. Only the immediately previous
family was installed for this release's package round trip.

Chrome 158 and Firefox 159 on Windows passed the offline course and
embedded player scenarios. The full check passed 699 tests and 520 CLI
checks on rerun after the initial Git fixture setup timed out. Test timeouts
were unchanged. The browser build inspected the root and board dependency
graphs for lesson runtime imports.

## 1.7.0 Class statistics, rosters and supplements

A local parity check read the two assignments and two progress files in
the upgrade fixture's multi-submission manifest. The complete SDK summary,
Node CLI report with `--class-summary` and downloaded Studio JSON matched.
The 1.6.0 → 1.7.0 → 1.6.0 installation and portable file checks passed.
The upgrade probe also compares both summary commands with the SDK.

The course SDK tests cover repeated submissions, hints without answers,
empty learners, empty rosters and assignment isolation. Browser scenarios
cover a malformed roster, matching by filename with explicit confirmation,
duplicate content, filtering, grading separation, selection review, new
assignment identity and preservation of the original package and report.
The focused offline course suite passed on Chrome 158 and Firefox 159 on
Windows. The full check passed 697 tests and 520 packed CLI checks.

## 1.6.0 Course compilation and incremental results

On Windows with Bun 1.4.5, compare eight assignment IDs on a 98,979-byte
package with 12 chapters sharing one study. Each chapter selects the root
diagram of a 9×9 SGF with a 48,000-character ASCII comment. Use no learners
to isolate preparation and grouping. Clear shared course caches before each
call to `reportAssignmentProgress`, discard one warm-up and take nine samples.
In local development runs the median fell from 122.1 ms to 12.0 ms with
one Blob and from 140.7 ms to 20.3 ms with eight distinct same-content Blobs.
Alternating versions in a second run on the final build gave 76.8 ms versus
20.2 ms and 534.0 ms versus 71.5 ms respectively. Individual samples varied
widely under load. Treat these as local CPU and I/O timings, not UI budgets.
A separate 1.5.0 package with diagrams and a graded puzzle produced identical
versions, edition IDs, fingerprints and lesson HTML for eight assignment IDs.

The SDK course tests compare incremental and full reports at 32 learners
and 256 files. Reordering, deleting and replacing together read one new
file per session. In an isolated Bun experiment only, doubling the learner
and submission count limits allowed 64 learners with 512 small backups and
eight assignments. Initial comparison took 63.4 ms and a one-file change
took a median 2.1 ms over 21 updates. Peak process RSS was about 55 MiB
including the final full comparison. The fixture uses one puzzle and one
replica per backup. It does not establish memory use near the byte limit.
Production stays at 32 learners and 256 submissions.

Chrome 158 and Firefox 159 passed the offline course suite including removal,
reaggregation and reupload in the assignment comparison. The full check passed
697 tests and 520 packed CLI checks when run separately from installation.
The 1.5.0 → 1.6.0 → 1.5.0 consumer round trip passed. A fresh dependency
install for the final repack timed out. Reusing the installed consumer
dependencies, the same install, type, build and file probes passed with
the final tarballs and a new saved-file directory.

## 1.5.0 Review updates and practice

On Windows with Chrome 158.0.8127.108, both production Studio builds opened
the same 1.4.0 review archive. The synthetic 9×9 game used komi 6.5 and
511 alternating passes. A fixture returned one four-point loss per move,
with C7 as the alternative. At 512 ready positions, dispatch 24 synchronous
color changes cycling black, white and both. Discard the first cycle.
Median handler time fell from 24.1 ms to 2.0 ms over the remaining 21 calls.
This excludes layout, paint, engine time and file loading. In a separate
Bun run, reading `moves` and `canMeasure(0)` on each of 1,024 progress
notifications took 6,244 ms total before and 395 ms after. These are local
samples on a dense synthetic workload.

A separate Chrome run used local KataGo 1.18.1 and the example CPU config
for a four-position Studio review. All four requests sent komi 6.5 and all
four points appeared. A browser harness also verified komi 6.5 → −0.5 → 6.5
with Undo, cancellation and delayed genuine responses. The practice smoke
uses controlled candidates for reproducible mistakes. Chrome 158 and Firefox
159 passed the focused review suite, including a board click, pass, retry,
filtered practice, draft approval and archive reload. The SDK, CLI and
adapter packages retain the same external contracts and file schemas.
On Node 24.24.0 the installed 1.4.0 → 1.5.0 → 1.4.0 check rebuilt the
unchanged consumer and verified portable files at each step.

## 1.4.0 Progressive record search

Chrome 158.0.8127.108 on Windows ran the production Studio builds against
the same 40,000-move SGF. The fixture used a 9×9 root named Benchmark and
20,000 repetitions of `;B[]C[needle amber];W[]C[needle amber]`. After opening
Search, nine form submissions alternated needle and amber starting with needle.
All 40,000 moves matched each time. With the default page size of 20, median
time from requestSubmit to the first page being in the DOM fell from 33.8 ms
to 3.8 ms. Median time until the exact count was observed rose from 33.9 ms
to 41.2 ms. These measurements include DOM work and exclude SGF loading and
display paint. Later matches and misses require more traversal before a page
can be shown.

The SDK tests compare exact pages and order, cover mutation of caller-owned
criteria, cancellation on a miss, Unicode excerpts, late input-limit failure
and deep locator bounds. The Studio search scenario exercises cancellation,
replacement, cross-page navigation and switching or closing a tab before
the native close event runs. Chrome 158 and Firefox 159 passed the focused search
suite on Windows, including an in-flight comment change and Undo. The installed
1.3.0 → 1.4.0 → 1.3.0 consumer and saved-file round trip passed on Node 24.24.0.

## 1.3.0 Release checks and Studio diagnostics

On Windows with Node 24.24.0, the installed-consumer gate exercised the five
packages through 1.2.0 → 1.3.0 → 1.2.0. Both the retained 1.2.0 bundle and
the default Git baseline were exercised. The Git baseline run also generated
a delta with 1.2.0 and reconstructed the exact target bytes after upgrade
and rollback. Chrome 158 passed the search and review smoke suites, including
the local KataGo fixture and unsupported-position guidance.

Simulated publication tests cover delayed visibility beyond three minutes,
per-package and family polling limits, and a single upload per new version.
Archive checks cover temporary 404s, deadline exhaustion, immediate provider
failure and integrity checks before consumer installation. These tests use
local fixtures. Hosted publication and registry propagation require a release.

## 1.2.0 Exact-base course updates and assignment comparison

The SDK tests reconstruct exact target bytes, including noncanonical manifest
whitespace, and reject the wrong base, altered sources, truncated or extended
updates, and a different course ID. The tests also cover a removed base source
with invalid bytes. Assignment tests verify exact publication matching, separate
grading fingerprints, replayed progress files, distinct learner labels and
historical progress.

The original 32 MiB study fixture
(`5dc3750680339dd250b3be1543fa3529f74760d9ee1279491c9195011a74dc9e`)
was used for a title-only change. The full target was 33,556,544 bytes and the
delta was 2,176 bytes. Applying it returned the full target byte for byte.

The strict installed-consumer gate on WSL with Node 24.23.0 upgraded all
five packages from 1.1.0 to 1.2.0, checked exact reconstruction and results
across two editions, and reopened the reconstructed package on rollback to
1.1.0. The CLI rejected wrong-base, tampered and in-place applications before
publishing output. The Windows full suite passed 688 tests. The SDK package
consumer and classic bundle passed, and the packed Windows CLI passed 520
checks. Windows Node 24.21.0 also passed the installed v1.1.0 → v1.2.0 →
v1.1.0 round trip using the retained dependency lock.

The new production Studio scenario checks that the wrong base yields no
download, the correct base yields the exact saved course, and applying the
update leaves the current draft open. It also checks that two assignments
with matching grading share a comparison group, changed grading stays
separate, and a replayed submission keeps the same counts. The scenario and
all eight existing course scenarios passed on Chrome 158.
The full offline course smoke gate also passed on Windows Firefox 156,
including the new scenario. On Windows Firefox 159, the new scenario passed
three consecutive runs in fresh browser contexts. WSL Firefox 156 passed the
same scenario twice, then timed out waiting for the delta download on the
third run. On each passing run, the downloaded course matched the full target
byte for byte. The downloaded teacher report kept counts of 1, 2, and 3 across
the three assignments and placed them in grading groups of two and one.

An intermittent Windows Firefox 156 automation timeout was reproduced. In the
upload trace, Playwright located the input, then waited 35.7 seconds for the
Firefox automation connection to return its element handle. The request to
set the files had yet to be sent at the 30-second deadline. A standalone page
with a file input, a worker that echoes the file contents and a Blob download
reproduced a download-event timeout in two of seven fresh launches without
loading Studio. The underlying Firefox or host condition that causes the
intermittent delay was unconfirmed. The passing gate used the standard file
inputs and smoke timeout.

### Firefox 159 smoke configuration

The earlier workspace pin of `@playwright/cli` 0.1.25
selected Firefox 159.0, Playwright build 1578. The Windows smoke runner confirmed
the actual Firefox 159.0 user agent.

The second run of the initial series timed out while waiting for a score in
the existing downloaded-lesson scenario. The focused scenario passed five
runs with event tracing. Its assertions now report the check step and expected
score on failure.

After that diagnostic change, the standard
`bun scripts/browser-smoke.ts --browser=firefox --course-only` gate passed
three consecutive runs in fresh Windows browser sessions. Each run passed all
nine scenarios, including course updates and assignment comparison. The runs
took 119.5, 133.2, and 153.3 seconds with the standard deadlines. The example
build, TypeScript, lint, formatting, boundaries, documentation links, and
14 runner and package-policy tests passed. The frozen install passed, and the
dependency audit reported zero vulnerabilities at the high threshold.

## 1.1.0 Course revision impact and material reuse

The revision fixtures distinguish changed source bytes, chapter order,
caption-only edits, explicit item mappings, unresolved positions and changed
puzzle grading. They find other chapters and recorded publications that still
refer to the old source, including publications from a different course. A
cache regression verifies that two different Blob wrappers reuse only a
verified parse and projection, that a forged digest is rejected and that a
cold rebuild produces identical HTML and publication records.

The production Studio scenario publishes two assignments, revises one of two
chapters sharing the same study, reloads the saved draft and checks both
recorded assignments and the unchanged chapter in the impact report. Reimporting
the exported history keeps one record per publication and reference set.
The revision, library, learner, publication and retry scenarios passed on
Chrome 158 and Firefox 156.

The installed consumer gate upgraded v1.0.0 to v1.1.0 and rolled back to
v1.0.0 with all five packages and strict peer dependencies. It reopened the
portable course and matched a v3 submission produced by v1.0, exercised
`course-publication` and `course-impact`, and opened a revised package with
the prior SDK and CLI. The gate passed on WSL with Node 24.23.0. Windows
Node 24.21.0 also passed the installed round trip with a retained dependency
lock. The full unit suite passed 687 tests. The packed SDK consumer and
classic bundle passed, and the packed Windows CLI passed 520 checks. See the
[compatibility contract](docs/sdk/compatibility.md#upgrade-from-100-to-110).

Paired Windows Node 24.21.0 measurements used the existing 32 MiB
[study fixture](scripts/study-performance-fixture.ts). The second case shared
a 64 MiB source budget across two distinct 32 MiB Blobs. Each of 20 pairs per
case used the same portable package and changed only the course title, with a
fresh compiler on each side and alternating execution order. The v1.1 side
primed its runtime cache first. All 40 HTML pairs matched byte for byte, as
did a cache-disabled rebuild of each warmup. Time includes opening, preparing
and rendering the course using the same inline runtime.

| Unique study sources        | v1.0 median / p95 | v1.1 median / p95 |
| --------------------------- | ----------------- | ----------------- |
| 32 MiB plus a small chapter | 2.89 s / 3.36 s   | 0.10 s / 0.15 s   |
| Two 32 MiB sources          | 6.77 s / 8.02 s   | 0.18 s / 0.23 s   |

These are repeated compiler timings on one Windows host. Browser main-thread
occupancy, browser worker heap and cold-start speed were outside this paired
measurement.

## 1.0.0 Portable courses and assignment progress

The SDK fixtures validate manifest framing, reject changed source bytes, and
preserve a BOM-prefixed study through migration and downgrade. Position IDs
survive reordering the same study entries. Three chapters sharing one 32 MiB
source can publish from the portable package, and the v0.20 downgrade rejects
that package when its inline representation exceeds the old limit.

The seven production Studio course scenarios passed in Chrome 158 and Firefox 156. The assignment scenario restores a v0.20 library, shares one original
source across two chapters, publishes two assignments with the same material,
and reopens the portable download. The offline player keeps assignment scores
separate, rejects a sibling assignment's backup and displays v2 history
outside the active score. The original IndexedDB draft remains readable after
editing the migrated copy.

The installed upgrade gate on WSL with Node 24.23.0 installed the five v0.20.0
packages, upgraded the same typed consumer and examples to 1.0.0, and
reinstalled v0.20.0. The CLI tested an original study, checkpoint and analysis
review saved by the previous consumer, assigned progress alongside v1/v2
history, and opened the downgraded course after rolling back. On Windows with
Node 24.21.0, the same strict-peer upgrade and rollback passed using the
retained consumer dependency lock. Windows verification also ran 685 tests.
See the [v1.0 compatibility contract](docs/sdk/compatibility.md#upgrade-from-0200-to-100).

## 0.20.0 Learner Submissions and Installed Upgrade Gate

The SDK report tests preserve each learner's grouping, merge repeated v1/v2
submissions by replica, and distinguish current attempts from different
grading, removed puzzles, unchanged questions with no attempts, foreign
courses and malformed files. The tests also cover oversized submissions,
edition-only course identity and both SDK input forms.

Production Chrome and Firefox ran the course scenarios. The Studio submission
scenario groups files under three learner labels, compares the learner
counts and downloads the report. It discards the report on course edits and
discards the labels, attached files and pending worker reply when the course
editor closes. An opened edition-only teacher bundle preserves its scope.

The retained-archive tests require the consumer-upgrade check on v0.20.0 and
preserve verification of earlier receipts. The CI planner selects the new
check for package metadata and upgrade-runner changes.

The installed upgrade probe keeps the original typed consumer, Studio and
framework sources through both package installs. It checks the saved
checkpoint, review archive and review progress, lesson payload and preview,
and byte-identical BOM-prefixed chapter extraction. The installed CLI reads
both progress formats, agrees with the SDK's report, rejects replacement of
an input file and returns a partial report for a missing submission.

The full in-place upgrade passed on Windows with Node 24.21.0 and WSL
Ubuntu with Node 24.23.0. An additional Linux run used the verified local
candidate bundle as its exact tarball input. These runs cover the local
gate and candidate input. Hosted preparation, registry publication and
deployment are separate operations.

The Windows suite passed all 682 tests and the packed SDK and 520 installed
CLI checks passed. The production examples build, root and Svelte typechecks,
lint, formatting, module boundaries, documentation and file signals passed.

## 0.19.0 Studio Course Library and Learner Preview

The course-library scenario opens two Studio windows against the same IndexedDB.
Listing reads metadata without loading source Blobs, and a title change does
not rewrite a Blob. A stale save leaves the newer revision intact and the
losing window can still download its current version. A quota exception after
a candidate source write rolls back the whole transaction. Shared source bytes
survive deletion of the first draft and are removed after the last library
reference is deleted. A changed Blob under an existing digest is rejected on
restore even when the worker has the original source in memory. At 20 drafts,
updates to an existing draft still work. A new draft remains available for
portable download and autosave succeeds again after a slot is freed.

The preview scenario compares its HTML byte for byte with the downloaded lesson
after removing the preview-mode attribute. It checks chapter order, a caption
and a playable puzzle. A published lesson with existing progress stays at one
correct attempt. Each preview starts at zero and discards its temporary attempt.
Changing the draft or closing the editor cancels the pending preview. A reply
sent to the canceled worker after switching drafts cannot reopen the preview.

In Chrome, a production v0.16.0 Studio build created a single-slot draft with a
BOM-prefixed source. v0.19.0 restored the original editable course and source
byte for byte. After an edit in v0.19.0, the same browser opened the original
draft and study again in v0.16.0.

The isolated Node 24.21.0 consumer upgraded all five v0.18.0 packages with
strict peer checks. The existing typed consumer and v0.18.0 Studio and
framework examples built against the new packages. Embedded lesson data and
fingerprints, the review archive, and the extracted 32 MiB and BOM-prefixed
studies matched. The installed learner reopened v0.18.0 browser progress
and imported both v1 and v2 files without duplicate attempts.

The production Chrome and Firefox course scenarios, Chrome board-recovery
scenario, SDK consumer checks and 520 installed CLI checks passed. Firefox
ran the same scenario files directly through Playwright after the CLI
session stalled. The examples build, both typechecks, lint, formatting,
boundaries and documentation checks passed.
The final Windows test run passed all 680 tests with `--timeout 60000`.
The prior run timed out in the existing review-batch fixture. It passed
on the final run.

## 0.18.0 Shared KataGo Host and Resumable CLI Reviews

The shared host tests verify executable/model/configuration hashes, a changed
configuration, an unavailable asset, a preflight timeout and a fixed error
for malformed engine replies. The process tests cover bounded writes,
scoped cancellations, EOF, failure and confirmed shutdown. The CLI fixtures
stop a live batch after two positions of a variation have been checkpointed.
The rerun sends only the two missing positions, reuses the earlier successful
archive and refuses changed SGF bytes or engine configuration. A failed
position preserves its checkpoint and allows the next job to publish. Paths
aliased to inputs or other destinations are rejected before engine startup.
The Studio journal test holds the initial transaction while a newer batch of
results is queued. The saved notice follows the newer transaction's commit.

On Windows, KataGo 1.18.1 Eigen passed the four-visit Studio check with the
existing `classroom` launcher profile. The Node 24.21.0 CLI published an
ordinary review for each of two 9×9 SGFs, one with an explicitly selected
variation. The installed v0.18.0 CLI then reused all seven completed
positions. The v0.17.0 production Studio build opened both CLI archives in
Chrome and displayed the saved positions without connecting to an engine.
In a separate 21-position KataGo run, a handled SIGINT stopped the current
review. The rerun reused two positions and published all 21. Changing the
configuration then returned `resume-mismatch`, even with `--force`, and
preserved the published archive byte for byte.

The isolated Node 24.21.0 consumer upgraded all five v0.17.0 packages with
strict peers. The existing typed consumer, Studio and framework examples
built. The portable review, lesson payloads, course identities, and extracted
32 MiB and BOM-prefixed studies matched. The installed learner reopened old
progress and merged v1 and v2 backups without duplicate attempts.

The 680-test suite passed on Windows with `--timeout 60000`. The examples
and CLI builds, root and Svelte typechecks, lint, formatting, module
boundaries, documentation, repository file signals, SDK tarball checks,
and 520 existing installed CLI checks passed. Firefox's initial recovery
run exposed a stale saved notice. The focused game-review scenarios passed
in Chrome 158 and Firefox 156 after the journal change.

## 0.17.0 Course Recovery and Worker Memory

The SDK checks that a corrected selection reuses its source proof, recreates
an uncached diagram without rehashing the source, and keeps the same lesson
output. Attached review validation covers the saved layout, a reordered
layout, a damaged late row and malformed JSON. The browser scenario rejects
an oversized lesson, publishes the corrected selection on the same worker,
and identifies the chapter in a damaged previous edition. It injects a
transport error and verifies that the next publish uses a fresh worker.

Windows Chrome 158 compared the v0.16.0 and v0.17.0 production Studio builds
with the same 32 MiB source study and 67,108,913-byte course used in v0.16.0.
Each fixture had one warm-up pair and 20 measured pairs. The order alternated
and autosave was disabled. Elapsed time runs from file change or publish
click to the Studio status update. Sampled worker memory is V8 heap in use
plus CDP-reported backing storage. Sampling includes the observation window
after completion and can miss short-lived allocations. It does not measure
browser-process memory or distinguish live objects from uncollected objects.

| Fixture and operation                   | Elapsed median, ms | Elapsed p95, ms | Sampled worker peak median, MiB | Sampled worker peak p95, MiB |
| --------------------------------------- | -----------------: | --------------: | ------------------------------: | ---------------------------: |
| 32 MiB source course, open              |      2,596 → 2,763 |   3,119 → 4,073 |                   245.8 → 205.2 |                261.2 → 207.7 |
| 32 MiB source course, first publish     |        19.3 → 19.5 |     27.5 → 30.3 |                   190.6 → 151.5 |                190.7 → 165.4 |
| 32 MiB source course, changed selection |        13.4 → 13.2 |     14.4 → 15.3 |                   190.9 → 151.8 |                191.0 → 165.7 |
| Exact 64 MiB course, open               |      3,365 → 3,469 |   6,384 → 5,597 |                   308.8 → 317.0 |                405.8 → 329.9 |
| Exact 64 MiB course, first publish      |        17.8 → 19.5 |     27.1 → 80.1 |                   150.8 → 147.5 |                389.6 → 299.2 |
| Exact 64 MiB course, changed selection  |        13.7 → 13.4 |     14.5 → 14.4 |                     150.6 → 4.9 |                387.3 → 284.7 |

The maximum course met the 15% sampled worker peak p95 reduction target in
all phases: 18.7% on open, 23.2% on initial publish, and 26.5% after a selection
change. Chrome reported zero main-thread tasks of 50 ms or
longer during the timed operations. The median open time rose for both
fixtures, the 32 MiB source fixture's open p95 rose, and the maximum course's
first-publish latency p95 rose despite a nearly unchanged median. Two of the 20
candidate first publishes took 80 ms and 97 ms. Each
published HTML file matched its paired baseline byte for byte, including
after the selection change. The two large fixtures also produced the same
four HTML hashes through CLI batch publication, and the extracted 32 MiB
study matched the original file hash.

An instrumented Bun process timed the SDK's source reading, hashing and size
accounting separately from study validation and diagram/puzzle projection.
Across three measured opens after warm-up, the 32 MiB source fixture medians
were 235 → 192 ms, 3,451 → 3,052 ms, and 110 → 99 ms, respectively. For the
maximum course they were 374 → 287 ms, 5,083 → 4,911 ms, and 243 → 217 ms.
Study validation, including checkpoint replay and the attached review, was
the largest phase in both fixtures. These timings profile SDK work separately
from the browser comparison.

The 675-test suite passed with `--timeout 45000`. After the byte-counting
change, the focused review, study-project, and course suites passed 18 tests,
including rejection of an archive that fits the character limit and exceeds
the UTF-8 byte limit. Windows Chrome 158 and Firefox 156 passed the focused
course scenarios. Chrome also passed the study-project scenario. The examples
and CLI builds, TypeScript and Svelte checks, lint, formatting, module
boundaries, documentation, packed SDK consumer, and 520 installed CLI checks
passed.

An isolated Node 24.21.0 consumer upgraded all five v0.16.0 packages with
strict peers. The existing Studio and framework examples built, and the
lesson payloads, course and learner identities, review archive and extracted
32 MiB and BOM-prefixed studies matched. The installed learner reopened the
old progress and merged v1 and v2 backups without duplicate attempts.

Set `BANORA_COURSE_BASELINE` to a production v0.16.0 examples build and run
`bun scripts/browser-smoke.ts --course-workflow-only --browser=chrome` against
the built candidate. `BANORA_COURSE_SAMPLES` defaults to 20. The runner saves
raw pairs and input hashes to `output/playwright/course-workflow-samples.json`.

## 0.16.0 Course Validation and Batch Publishing

Windows Chrome 158 ran the same files in the v0.15.0 and v0.16.0 production
Studio builds. The two fixtures included a 32 MiB source study and a
67,108,913-byte course at the size limit with a course identity. Each
fixture and build had one warm-up and five measured sessions. A session opened
the file, published once, replaced the first selected position, and published
again. The baseline and candidate order alternated. Autosave was disabled.
Measurements start at the file change or publish click and end at the
corresponding Studio status update.

| Fixture and operation                   | Elapsed median, ms | Elapsed p95, ms | Sampled worker peak median, MiB | Sampled worker peak p95, MiB |
| --------------------------------------- | -----------------: | --------------: | ------------------------------: | ---------------------------: |
| 32 MiB source course, open              |      3,724 → 3,676 |   5,829 → 5,293 |                       287 → 238 |                    287 → 245 |
| 32 MiB source course, first publish     |         3,229 → 29 |     4,126 → 242 |                       309 → 191 |                    310 → 191 |
| 32 MiB source course, changed selection |         3,267 → 12 |      4,619 → 16 |                       407 → 191 |                    410 → 191 |
| Exact 64 MiB course, open               |      5,242 → 4,533 |   5,959 → 5,986 |                       446 → 300 |                    456 → 406 |
| Exact 64 MiB course, first publish      |         4,257 → 20 |      4,835 → 23 |                       353 → 150 |                    354 → 400 |
| Exact 64 MiB course, changed selection  |         2,648 → 13 |      3,569 → 15 |                       294 → 150 |                    297 → 363 |

Chrome reported zero main-thread long tasks of 50 ms or more for both builds
in these operation windows. The p95 is the largest of five measured sessions.
Worker memory is the highest sampled CDP V8 heap plus reported backing storage
during each operation and its observation window. Browser-process memory and
transient allocations between samples are outside that metric. For the
64 MiB file, the open p95 was roughly level and the publish memory p95 rose
while the median fell. Each published HTML file matched its paired baseline
byte for byte, including after the selection change.

The installed CLI passed 520 checks on Windows. These include chapter-specific
readiness errors, ordered partial batch results, locale selection, exclusive
publication, protection for every input and the manifest, and rejection of
duplicate output paths before writing. Batch publication produced the same
HTML bytes as Studio for both large inputs and both selections. Extracting the
32 MiB study from the maximum course produced the original SHA-256.

An isolated Node 24.21.0 consumer installed all five v0.15.0 tarballs and
upgraded to v0.16.0 with strict peers. Its existing Studio and framework
examples built. The teacher bundle, lesson and learner identity payloads,
review archive, and extracted 32 MiB and BOM-prefixed source files matched.
Chrome reopened existing progress at the same file path and imported v1
and v2 backups into a fresh profile without doubling the attempt count.

Windows Chrome 158 and Firefox 156 passed the course editor, recovery, and
offline learner scenarios, including cancellation of a pending edition
comparison when closing the editor. The production examples build, TypeScript
and Svelte checks, lint, formatting, module boundaries, documentation, and
packed SDK consumer checks passed. The full suite passed 673 tests with
`--timeout 45000`.

Set `BANORA_COURSE_BASELINE` to the saved v0.15.0 build directory and run
`bun scripts/browser-smoke.ts --course-workflow-only --browser=chrome` against
the built candidate. The command writes raw samples and input hashes under
`output/playwright/course-workflow-samples.json`.

## 0.15.0 Review Practice and Restricted KataGo Estimates

The focused SDK checks cover unavailable-loss classification, a separate
same-context estimate for a recorded pass and its reference, identical search
budgets, sidecar reopening, a changed configuration, a mismatched move,
cancellation, and byte-identical v1 export before and after measurement.
The launcher rejects excess visits, additional permitted moves, a restriction
below the root, and restrictions on legacy review requests.

Windows Chrome 158 and Firefox 156 selected two practice drafts, required
explicit grading and a scripted reply, and published both through the
current study without reimporting a file. Reopening the review recognized
the recorded positions as already added. Switching tabs while a study
worker was pending discarded the old batch before it could commit. The
scenario also reopens the measurement sidecar and terminates a held search.

Windows Chrome 158 and KataGo 1.18.1 Eigen evaluated a recorded pass missing
from the normal candidates and reference E5 at the same 9×9 position with
7.5 komi. Both restricted queries reached the real engine with a 64-visit
limit. Cancelling a subsequent search sent scoped termination and preserved
the verified estimate. Changing the locally tested configuration hash
blocked the next attempt before an analysis query was sent.

An isolated Node 24.21.0 consumer upgraded the five v0.14.0 tarballs to the
five v0.15.0 tarballs with strict peers. Existing Studio and framework examples
built. The teacher bundle, full lesson HTML, review archive, and extracted
32 MiB and BOM-prefixed study sources matched byte for byte.
Chrome reopened progress from the installed v0.14.0 lesson at the same path
and merged its v1 and v2 backups into a fresh v0.15.0 lesson without doubling
the attempt count.

The 671-test suite passed with `--timeout 45000`, along with the production
examples build, TypeScript and Svelte checks, lint, format, module boundaries,
documentation, the packed SDK consumer and 491 Windows packed CLI checks.

## 0.14.0 Puzzle-Scoped Progress and Edition Preview

The SDK checks edition continuity using the course identity, chapter ID,
puzzle ID and grading fingerprint. The regression fixtures cover chapter
reordering, changed instructions, a different answer, a separate course,
legacy edition scope, empty draft selections and a damaged source digest.
The archive fixtures distinguish v1 transfer limits from v2 archive limits
and check duplicate and unrelated imports.

Windows Chrome 158 and Firefox 156 passed the read-only preview, safe reselection
after a study replacement and cancellation when the course dialog closes.
For one graded attempt, IndexedDB issued one `put` and zero course-wide
`getAll` calls. After importing 220 older puzzle identities, the learner
saved a new attempt, downloaded all 221 records and transferred the one
current result in a v1 backup. The scenario also covers two concurrent
pages, duplicate backups and offline memory fallback.

Both browsers also opened HTML produced by the actual installed v0.13.0
and v0.14.0 packages at the same file path in one profile. The new player
read the old attempt, saved its own attempt and absorbed a later write by
the still-open v0.13.0 player on focus. Reimporting the original v1 backup
left the total at three, and exporting a new v1 backup carried the new
attempt back to the old player.

An isolated Node 24.21.0 consumer installed the five published v0.13.0
tarballs and upgraded to the five v0.14.0 tarballs with strict peer checking.
The original Studio and framework examples and the typed consumer built.
The teacher bundle, embedded lesson data and learning identities, completed
review archive, and the extracted 32 MiB and BOM-prefixed study sources
matched byte for byte.

The 669-test suite passed with `--timeout 45000` after subprocess timeouts
under the default limit during concurrent checks. The production examples,
TypeScript, Svelte, lint, format, module boundaries, documentation, packed
SDK consumer and 491 Windows packed CLI checks passed.

## 0.13.0 Course Revisions and Offline Puzzle Review

Windows Chrome 158 and Firefox 156 ran the course publishing and recovery
scenarios and the new offline learner scenario. Studio retained the course ID
through a teacher file and local recovery. A title, explanation and chapter
source edit kept the unchanged puzzle's totals. Changing the accepted move
started a separate record and the earlier edition still showed its own result.
Both browsers blocked network requests, opened a puzzle by keyboard from the
review list, distinguished wrong answers and hints, kept two concurrent writes
from the same browser, merged independent backups and rejected a different
course. Importing the same backup again preserved the totals. With both browser
storage APIs denied, the player used memory and could still transfer a backup.

Both browsers also solved a puzzle in a real HTML file generated by the
installed v0.12.0 package. Republishing the exact material from the installed
v0.13.0 package at the same path preserved the original result without adding
a date. A subsequent revised edition with the saved course ID retained it.

An isolated Node 24.21.0 consumer upgraded all five v0.12.0 tarballs to the
five v0.13.0 tarballs with strict peers. The untouched v0.12.0 Studio and
framework examples built. The teacher file, selected learner payload, extracted
32 MiB and BOM-prefixed study sources, and completed review archive matched
byte for byte. The new HTML runtime is embedded separately from the learner
payload. A second fixture covered exactly 67,108,864 bytes without a course ID
and 67,108,913 bytes with one. The SDK produced identical HTML through its
string and Blob compiler paths, rejected bundles one byte over their cap, and
the CLI extracted the expected source hash. Earlier SGF, checkpoint, puzzle,
automation, study and review fixtures passed their installed-consumer checks.

The 667-test suite, production examples, TypeScript and Svelte checks, lint,
format, module boundaries and documentation checks passed. The packed SDK
consumer and 491 Windows CLI checks passed. Chrome also passed the focused
study and game-review regressions. The learner storage evidence is from local
files on the two Windows browsers. Storage scope across locations, profiles
or devices is handled by explicit backup transfer.

## 0.12.0 Local KataGo Profiles and Review Library

The Windows KataGo 1.18.1 Eigen launch passed both profile creation and
profile-only preflight with a four-visit query. A separate 7.5-komi probe
returned turn 1 with White to play. The launcher distinguishes missing
executable, model and configuration files. Updating the test copy of the
model's file revision invalidated the identity on the already open connection.
Chrome 158 against the same engine displayed the profile and successfully
probed the selected 7.5-komi position. After moving to an SGF with two passes,
Batch analysis and Review game both reported unsupported history without
sending the invalid position to the engine.

Chrome 158 and Firefox 156 exercised recovery of the previous IndexedDB
single slot, exact source restoration even when two records produce the same
analysis contexts, a stale writer to the same job, and independent jobs.
They counted a single source/base write and one entry per completed row for
a paused job. Deleting a recovery copy frees a slot, and a fifth job leaves
the existing four entries available.

For a 512-position synthetic review with 16 saves at 32-position intervals,
full progress snapshots totaled 1,541,696 UTF-8 bytes. The same base and
appended terminal rows totaled 184,292 bytes, an 88.0% reduction. Each
reassembled snapshot matched the corresponding full v1 snapshot byte for
byte. These counts measure the encoded progress payload before IndexedDB
metadata and storage overhead. Engine speed is outside this comparison.

An isolated Node 24.21.0 consumer installed all five v0.11.0 tarballs and
upgraded to all five v0.12.0 tarballs with strict peers. The original
v0.11.0 Studio and framework examples still build. The v0.11.0 portable review
and progress file reopen byte-for-byte, resume only missing positions and
produce the same completed archive. The installed CLIs produce identical
course HTML and exact extracted sources from the original course bundle.
Older SGF, checkpoint, puzzle, automation, study and review fixtures also
passed their installed-consumer contracts.

## 0.11.0 Course Recovery and Repeat Publication

Studio uses an atomic browser-local recovery slot for the course editor. It
stores each original study Blob once per digest and updates only the recovery
manifest for title, order or selection edits. Explicit recovery validates the
sources before applying the saved course. Compare-and-swap protects the slot
when two windows edit the course.

Chrome 158 and Firefox 156 exercise reload recovery, chapter order, selections
and byte-exact source extraction with a UTF-8 BOM. They count IndexedDB Blob
writes during a title change, reject a stale writer while allowing its portable
download, restore or explicitly replace the newer copy, and check rollback
when the manifest write fails with a quota error. Turning autosave off leaves
the saved copy available for explicit recovery.

An isolated Node 24.21.0 consumer installs the five v0.10.0 tarballs and
upgrades to the five v0.11.0 tarballs with strict peers. The untouched v0.10.0
Studio, React, Vue and Svelte examples build with both sets. Existing TypeScript
course exports still compile. Both installed CLIs produce identical HTML and
exact original study files from the course saved by v0.10.0, including the
32 MiB study and a small study with a UTF-8 BOM. Older SGF, checkpoint, puzzle,
share, CLI automation, review and study fixture contracts also pass.

The Windows Chrome 158 paired benchmark compares the v0.10.0 Studio build
at `0c400fc` with this implementation. It measures the interval from clicking
**Download offline lesson** to the download confirmation, with autosave off
in both builds. Each fixture has one first publication and five alternating
paired repeats with a different title and identical chapter material.

| Course input                                      | First publish, before → after | Repeat median, before → after | Repeat p95, before → after |
| ------------------------------------------------- | ----------------------------: | ----------------------------: | -------------------------: |
| 32 MiB original study in a 46,319,263-byte course |              4,580 → 4,079 ms |                5,175 → 138 ms |             5,731 → 185 ms |
| 67,107,840-byte course with two large sources     |              5,215 → 4,517 ms |                5,450 → 116 ms |             7,930 → 154 ms |

All paired HTML SHA-256 values matched. Chrome's main-thread Long Tasks
observer recorded zero tasks of 50 ms or more in all publication intervals.
Open time and worker memory are outside this measurement. Re-run with
`BANORA_COURSE_BASELINE` set to the v0.10.0 examples directory and run
`bun scripts/browser-smoke.ts --course-performance-only` after building the
current examples. The raw timings and fixture digests are written to
`output/playwright/course-performance-samples.json`.

## 0.10.0 Course Bundles and Offline Lessons

The course SDK tests exercise native source round trips, ordered selections,
source fingerprint changes, missing and duplicate references, course and
chapter limits, and selected material with hostile-looking text. The installed
CLI exercises HTML publishing, byte-exact study extraction, and atomic output
with the same input-file guard as `study-export`.

The Chrome 158 and Firefox 156 Studio scenario adds the current board's study and independent
saved studies. It reorders chapters, replaces a source and clears stale
selections, downloads and reopens the course, and extracts the original source.
The standalone artifact is opened via `file://` with HTTP requests blocked.
The scenario renders the selected comment as text, completes a puzzle, reopens
its saved result, checks an identical puzzle ID in another chapter, and checks
progress isolation after replacing the same file with a revised lesson.

On Windows with Node 24, an exploratory two-chapter run included the unchanged
32 MiB study fixture and selected one diagram from each chapter. The course
file was 46,319,273 bytes and the offline HTML was 236,078 bytes. Preparation
and packing took 6.19 s, opening took 2.94 s, and publishing took 3.62 s in
that run. The SDK preserved the large native source and refused a bundle with
two copies that exceeded the aggregate limit. These are headless measurements.

An isolated Node 24.21.0 consumer installed all five package tarballs with
strict peers. The untouched v0.9.0 Studio and older framework and standalone
examples build with v0.10.0. SGF, checkpoint, portable review, resumable
review progress, and study files saved with the installed v0.9.0 SDK
round-trip byte-for-byte. The 32 MiB study produced the same material hash
with both versions.

## 0.9.0 Recoverable Local Reviews

Studio stores one proven review per browser origin. The IndexedDB transaction
binds its revision, exact checkpoint and validated progress. A reload or engine
exit leaves the last committed results available. The Chrome 158 review smoke
restores a seven-position review with four results and sends requests only for
positions 4–6 after explicit resume. It also stops the engine before completion
and exercises another window replacing the saved job while an older writer
still holds its revision. The SDK tests cover zero-result progress, portable
format separation, changed context, a missing played move and both perspectives
for score loss. The browser filters losses and opens a suggested pass PV in the
puzzle author with its grade unset.

The Windows loopback launcher ran a live four-visit, 7.5-komi probe using
KataGo 1.18.1 on the Eigen CPU backend. It returned the expected turn and
side to play. Separate launches produced the expected executable, model,
configuration and startup failure responses.

On that local engine, an exploratory comparison used the same move sequence,
model, Japanese rules, 6.5 komi, CPU config and 16-visit budget for
48 positions. Five alternating pairs, with an engine warm-up before each
trial, gave medians of 36.16 s for two concurrent single-position requests
and 38.40 s for one `analyzeTurns` request, about 6.2% slower. A separate
multi-turn request returned turns out of numeric order. A scoped termination
of turns 5 and 25 left the other 46 results available. These observations
apply to this CPU setup and search budget. Review dispatch keeps the existing
single-position request path.

The isolated Node 24.21.0 consumer installed all five package tarballs with
strict peers. Its unchanged CLI, React, Vue and Svelte examples and standalone
TypeScript compiled against 0.8.0 and 0.9.0. SGF, checkpoint, review and study
files generated by the installed 0.8.0 SDK round-tripped byte-for-byte with
0.9.0. Older Latin-1 SGF, share link, puzzle and CLI automation inputs also
passed. The 32 MiB study retained its material output hash.

## 0.8.0 Study Preparation and Recovery

The SDK prepares both saved editions in one study worker. It sends the verified
checkpoint to its owning controller for sliced reconstruction while it validates
the remaining references and review. Studio waits for both before prompting for
replacement. The checkpoint consumer builds its record index in the same
preparation stage. Plain SGF property values share their immutable raw storage.
Validated study locators are reused while the record is unchanged.

Study autosave uses the existing v1 IndexedDB database. One revision check and
one transaction cover the record and study descriptor, and a separate attachment
key carries puzzles and the review. Title, caption and reference edits reuse the
attachment key and revision. A worker handles the first large review write
so IndexedDB serialization runs off the main thread. Archive strings that
round-trip through UTF-8 use Blob storage. The Studio smoke
exercises project adoption, switch and close cancellation, same-revision
attachment reuse, reload recovery and portable backup recovery.

The isolated Node 24 consumer installed the SDK, CLI and all three adapters
with strict npm peer constraints. The same sources and saved artifacts passed
with the 0.7.0 and 0.8.0 packages. Checks covered legacy SGF and Latin-1,
checkpoint selection and dirty baseline, share links, puzzles, automation
requests, the saved review, the study observer and the installed study exporter.
The maximum study produced the same materials through the packaged SDK in
both versions. Unchanged Vite consumers built, and standalone types checked.

Run `bun scripts/browser-smoke.ts --study-performance-only` after building the
examples. Point `BANORA_STUDY_BASELINE` to a retained examples build to alternate
the baseline and candidate in the same Chromium process. Set
`BANORA_STUDY_SAMPLES` to the number of measured runs per variant. The scope
generates the same 33,554,432-byte input used in 0.7.0 and checks its SHA-256,
the adopted move and attachments, and the SHA-256 of every downloaded bundle.
It reports elapsed time from the file event or publish click through two frames
after the expected status, long-task durations and Chrome CDP's sampled main
JavaScript heap. The phase excludes file selection, download writes and worker
heap. Raw samples and nearest-rank percentiles are written to
`output/playwright/study-performance-samples.json`.
The paired gate requires at least 15% lower median open time, no increase in
median export time, and no increase in the p95 longest task for either phase.

The final comparison alternated a clean 0.7.0 build at `9608a13` and the 0.8.0
candidate on Windows under Headless Chrome 158. Each variant ran one warmup and
20 measured samples in fresh contexts with autosave enabled.

| Metric                           | 0.7.0 open | 0.8.0 open | 0.7.0 export | 0.8.0 export |
| -------------------------------- | ---------- | ---------- | ------------ | ------------ |
| Elapsed median                   | 4,348 ms   | 3,452 ms   | 2,327 ms     | 2,241 ms     |
| Elapsed p95                      | 6,165 ms   | 4,518 ms   | 3,138 ms     | 2,678 ms     |
| Longest task p95                 | 125 ms     | 115 ms     | 98 ms        | 71 ms        |
| Cumulative long tasks median     | 168 ms     | 106 ms     | 86 ms        | 68 ms        |
| Cumulative long tasks p95        | 182 ms     | 168 ms     | 98 ms        | 123 ms       |
| Sampled main JavaScript heap p95 | 152.1 MiB  | 104.1 MiB  | 159.1 MiB    | 106.0 MiB    |

All four paired targets passed. The cumulative export-tail time increased.
The 10,735,967-byte material bundle matched the retained SHA-256
`61fc5114f965ea7819379948dbfa4a1cccabd8081c650c0b8c6a8c7f48154137` on every run.

Local verification passed 411 package and script tests, 475 installed CLI
checks, packed SDK declarations and the classic global, root and Svelte
type checks, repository boundaries, lint, formatting and documentation links.
Chrome passed the study, recovery, file-drop and workspace scenarios.
Firefox 156 passed the study scenario. Physical-device measurements, the full
browser matrix and hosted CI execution were outside this run.

## 0.7.0 Study Projects and Teaching Materials

The [study project contract](docs/sdk/study-project.md) specifies checkpoint
adoption, read-only embedding and output limits. The SDK tests cover version,
size and reference rejection, a restored dirty baseline and variation, review
provenance, plain SVG captions, ordered puzzle definitions, and puzzle-only
publication. The focused Studio scenario is available through
`bun run smoke:browser --study-only`.

On Windows Chrome 158, the built Studio attaches a process-fixture review,
pins and reorders the study positions, and uses the existing author to mark
correct and incorrect answers. The exported SVG and embed data preserve that
order and replay through the existing Viewer and Puzzle View. A malformed
locator keeps the dirty source intact. Switching or closing tabs during a
delayed project read leaves the destination intact. A pending publication
cannot appear on a tab selected while its review fingerprint is blocked.
Reopening the study restores its dirty checkpoint and plays the saved review
without an engine query. The Studio and Node CLI material downloads are
byte-identical.

An isolated Node 24.21.0 consumer upgraded the five retained 0.6.0 tarballs to
0.7.0 under npm strict peer resolution. The existing examples built and their
standalone starter type-checked. The candidate retains all 28 ESM entrypoints
and 166 named exports. The 127 non-Banora lock entries were unchanged. All
seven saved input files matched their original bytes. A 0.6.0 analysis archive reopened
with its original engine identity, joined a study alongside the older puzzle
and checkpoint, and serialized back to the same review bytes. The installed
CLI produced the same SGF from the retained automation request.

The package suite passed 409 tests. Of the 247 script tests, 246 passed in the
combined run. One release I/O test hit the 30-second timeout and passed on an
isolated rerun. The installed SDK artifacts and CLI passed their consumer
checks, including 475 CLI assertions. Installed React, Vue and Svelte passed
type and SSR checks. Focused Studio checks also passed for the board menu,
review, puzzle authoring, recovery and tab workspace.

The functional browser validation covers Windows Chrome and a deterministic
local KataGo process.

### Maximum-size study project in Studio

The production Studio build from `9d3666f` ran in Chrome 158 on Windows 11
with an Intel Core i5-11400F and 32 GiB RAM. The foreground page was reloaded
before each trial. Each group excludes one warm-up. The local 32 MiB fixture
contained distinct 5 MiB current and baseline SGFs with 50,000 nodes each,
512 synthetic saved review rows with 140 candidates per row, 32 ordered
positions spanning 100,000 locator steps, and 8 puzzles totaling 1 MiB.
SGF comments supplied the remaining bytes within the checkpoint limit.

| Studio action                                 |    Default autosave, 5 runs |       Autosave off, 10 runs |
| --------------------------------------------- | --------------------------: | --------------------------: |
| Select local file to project visible          | 3.94 s median (3.80–4.49 s) | 4.03 s median (3.72–4.61 s) |
| Publish materials to download buttons visible | 3.33 s median (3.13–3.60 s) | 3.18 s median (2.93–3.51 s) |
| Click bundle download to Blob creation        | 0.11 s median (0.11–0.12 s) | 0.11 s median (0.10–0.13 s) |
| Publish and create download bundle            | 3.44 s median (3.25–3.71 s) | 3.29 s median (3.04–3.61 s) |

Timing started at the actual file-input change or button click. Project open
and publication ended two animation frames after the completion status
appeared. The two export phases exclude the gap between clicks and disk-write
time. All 15 measured downloads were byte-identical at 10,735,967 bytes and
contained 8 SVG pages, 32 positions, and 8 puzzles. The exported SGF,
selection, and puzzle texts matched the project. Under default autosave the
longest main-thread tasks reached 4.15 seconds during opening and 3.56 seconds
during publishing, so the page can defer interaction for several seconds.
These timings apply to this fixture and Windows Chrome host. Other browsers,
lower-spec devices, and additional project shapes remain unmeasured.

### Studio study-project responsiveness

The same 33,554,432-byte fixture was reopened in clean production builds of
`2c32a85` and the worker-based implementation, with default autosave enabled
and five foreground trials after one warm-up per build on the same host.
The input SHA-256 was
`5dc3750680339dd250b3be1543fa3529f74760d9ee1279491c9195011a74dc9e`.
The browser's Long Tasks API recorded work of at least 50 ms. Cumulative
time counts the portions of those tasks inside the action window. Export
combines publishing and download Blob creation, excluding the gap between
clicks and disk-write time.

| Studio action                                | Elapsed median, before → after | Cumulative long-task median, before → after | Longest observed task, before → after |
| -------------------------------------------- | -----------------------------: | ------------------------------------------: | ------------------------------------: |
| Open project                                 |               4.42 s → 10.54 s |                           4,201 ms → 304 ms |                     4,801 ms → 344 ms |
| Generate materials and start bundle download |                3.49 s → 6.64 s |                            3,443 ms → 87 ms |                     3,950 ms → 102 ms |
| Start bundle download alone                  |              116.6 ms → 1.2 ms |                             116.6 ms → 0 ms |                         172 ms → 0 ms |

Study validation, teaching-material rendering and bundle assembly run in a
dedicated worker. The checkpoint worker prepares both records and their
canonical SGF, then the controller reconstructs the records and replays the
selection in slices before committing the approved preview. The worker path
substantially reduces UI stalls and increases time to completion on this
fixture. It retains synchronous validation when Workers are unavailable.
Shorter main-thread tasks and other devices were outside this measurement.

All twelve downloads, including warm-ups, were byte-identical at 10,735,967
bytes with SHA-256
`61fc5114f965ea7819379948dbfa4a1cccabd8081c650c0b8c6a8c7f48154137`.
The bundle contained eight SVG pages and preserved SGF, selection, 32 study
positions and eight puzzle attachments. The reopened board showed the intended
move and retained the unsaved baseline in every trial.

### Studio study-project completion time

Stage marks in a separate instrumented build of `125e8cb` traced the same
32 MiB open and publish actions. Across two measured trials, the study
worker spent 2.43–2.74 s loading the project checkpoint before sending the
result. Only then did Studio start the SDK worker, which spent another
1.79–2.39 s parsing and replaying the checkpoint and 0.72–0.76 s encoding
the wire data. The UI reconstructed both records in slices over another
0.79–0.98 s. Publication spent 1.61–2.50 s reloading the checkpoint,
including its saved baseline, before validating the review and rendering
the material. Saved review row validation accounted for 0.62–0.92 s across
open and publish.

Studio now starts checkpoint preparation when the study worker reads the
validated envelope. The tab applies its preview only after both checkpoint
and full project validation succeed. Publishing from a live controller
validates and renders the current SGF directly. Its known saved baseline
still counts toward the project size limit. The same archived review can
reuse its validation while its original record and rules remain in use.
The archive still counts toward the size limit, and changes to the record,
rules or attachment require validating the review. The saved-file exporter
and CLI continue validating both editions. A terminal analysis candidate
with a direct legality proof no longer allocates a successor position.
Ko, suicide and longer continuations still use the full transition where
needed.

The timing comparison used clean production builds of `125e8cb` and the
optimized code in the same foreground Chrome 158 session, with default
autosave. The builds alternated order between pairs. Each build had a
warm-up followed by five measured trials using the exact same input SHA-256
as the earlier test. The stage marks were absent from these builds.

| Studio action                                | Elapsed median, before → after | Cumulative long-task median, before → after | Longest observed task, before → after |
| -------------------------------------------- | -----------------------------: | ------------------------------------------: | ------------------------------------: |
| Open project                                 |                6.36 s → 4.94 s |                             200 ms → 201 ms |                       139 ms → 159 ms |
| Generate materials and start bundle download |                3.63 s → 2.72 s |                               75 ms → 80 ms |                        81 ms → 121 ms |

The comparison uses a fresh measurement of the earlier build. Elapsed times
ranged from 3.62–9.88 s to 2.59–6.25 s for opening and from 2.10–11.65 s to
1.45–4.18 s for publication and download initiation. All 12 exported bundles,
including warm-ups, had the original 10,735,967-byte length and SHA-256.
Other browser engines, concurrent large project workloads and peak memory
were outside this timing comparison.

## 0.6.0 Mainline Game Review

The [review contract](docs/sdk/analysis.md#game-review) describes the additive
SDK API and the versioned analysis file. Single and selected-position
analysis now share detachable request work with game review. The 200-move SDK
fixture checks scoped cancellation, late responses, annotation-only
round trips, branch and duplicate move numbers, setup gaps, and rejection
of different komi, rules, model and modified request limits.

The Windows Chrome 158 `--review-only` smoke runs the built Studio with the
deterministic KataGo process. It gets four completed positions out of 201,
cancels two pending queries, downloads and reopens the partial file without
an engine query, and retries the remaining positions. The fixture fails move 130 once and
the final retry submits only that position. Dense graph clicks navigate by
the chart's coordinate and match the saved node. Closing a tab during the
review terminates its two pending queries and clears its results.

An official local launcher run with KataGo 1.18.1 Eigen CPU on Windows
analyzed four positions with a 256-visit request budget. The downloaded
executable, model and config hashes matched the actual local files. After
disconnect the same file reopened and displayed saved candidates without
another query. The 200-move scenario uses the deterministic process and is
not a measurement of live-engine throughput. Linux/macOS engines and other
browser engines have not been exercised for this milestone.

In an isolated Node 24.21.0 consumer, a strict-peer install upgraded all five
package artifacts from the retained 0.4.0 candidate to the local
0.6.0 tarballs. The existing consumer examples built and the unchanged
standalone starter type-checked. All 28 original ESM entrypoints and 160 named
exports were retained, and all 127 other lock entries matched. Seven consumer
scenarios reopened six retained files. The CLI emitted byte-identical SGF from
the saved request. The six input files matched their pre-upgrade bytes.

The installed headless SDK saved and reopened a review in Node 24.21.0. React,
Vue, and Svelte passed installed type and SSR checks, and the installed CLI
passed 459 checks. The SDK/package and script suites passed all 653 tests when
run separately with a 20-second test timeout. The five-second default test run
hit timeouts in release I/O checks while Chromium was running.

The current and retained 0.4.0 menu checks passed with their respective action
lists. A full Chromium run reached the menu before the new action was added to
the assertion. Its retry hit the placement-sound scenario's time limit.
Placement sound and the new review scenario passed in focused Chromium runs.

## 0.5.0 Studio Tab Task Ownership

The [Studio contract](docs/product/02-spec.md) ties async work to the source
tab's activation and record revision. Workspace tests cover cancellation on
switch, switch back, close, record edit and disposal, with independent tasks
surviving navigation and inactive-tab closure. A new replacement invalidates
an older one. Observer-driven switches suppress a successful replacement's old
UI completion. Tab histories, SDK APIs and persisted formats keep their contracts.

Windows Chrome 158 exercised delayed SGF file reads and worker replies, delayed
backup reads and queued native replacement approval. The destination record,
comments, dirty state and download count stayed consistent after tab switches
and closure. A shared-link approval queued before a tab switch also leaves both
records intact and publishes no late notice. The PNG regression reproduced a
stale download against the retained 0.4.0 build. The current build discards late
encoding completions and errors after switching or closing, and downloads the
surviving tab's PNG with its own filename and status. Closing a clean inactive
tab lets the active PNG finish. The workspace and sharing runners gate these
assertions for retained builds beginning with 0.5.0.

The local KataGo protocol fixture emits final replies after scoped termination.
The browser verifies old IDs never reach the destination after switch or close
and a new destination batch returns its own score and komi on the same socket.
A separate run against KataGo 1.18.1 on Windows exercised scoped cancellation,
connection reuse, per-game komi and 256-visit results. Tab switching cleared
the rows. Closing the source with two queries pending sent both scoped
terminations, left the destination empty and preserved explicit disconnect.
The protocol fixture forces a final reply from each terminated query.

The repository `check` passed 651 tests, the packed SDK smoke and 459 installed
CLI checks. The final workspace suite passed 22 tests and 130 assertions.

## 0.4.0 Retained Browser Gate

Chromium smoke exercises the 0.4.0 selected-position exports and local browser
connection against retained examples as well as the current build. The host
starts a deterministic KataGo-protocol child process. That process holds the
initial two queries until it receives scoped terminations and then emits their
late replies. The scenario checks that the bridge drops those replies, the
restarted batch shows the correct per-game komi in selection order, and
disconnect and board switching clear the connection or rows respectively.
The versioned gate also runs the 0.3.0 worker/import check on retained examples.
The workspace smoke owns a separate browser context. It can leave authored
tabs dirty and exercise the real exit guard without blocking the next scenario
with a native confirmation dialog.
The diagram parity check uses CPU-backed canvas readback. On Windows Chrome
158, GPU readback changed edge channels by one even when rasterizing identical
SVG twice. CPU readback preserves the per-channel equality assertion.

## Studio Local KataGo Connection

Windows Chrome opened the loopback Studio launcher and selected three positions
from two SGF games. No socket opened before the first analysis click. The first
two automatic queries reached KataGo 1.18.1 with the Eigen CPU backend and sent
two scoped terminations when cancelled. The next batch reused the connection,
submitted komi `-0.5`, `6.5` and `6.5`, and reported 256 visits for each
position in selection order. Those rows received their own responses after the
cancelled request IDs were dropped. Closing Search and switching tabs cleared
the comparison, and the disconnect control closed the socket. The launcher
shutdown awaited the process stop.

The launcher regression test checks same-origin admission, exact loopback Host,
one connection at a time, refusal of unscoped engine commands and static file
isolation. Existing process tests exercise ordered writes, EOF, forced stop and
pending request cleanup. The manual transport remains covered by the Chromium
Search smoke.

## 0.4.0 Selected Position Workflows

The SDK selection tests cover ordering, SGF and Undo preservation, authored
puzzle attachment bytes, move-number ranges, escaped captions, provider
concurrency, mismatched contexts, cancellation and record edit/Undo invalidation.
The SDK, package compatibility and Studio workspace suites passed 420 tests.

The Chromium Search smoke downloaded a two-page book and its manifest and authored
puzzle. It checked exact game and branch paths, escaped captions and page order.
The same browser test delivered responses out of order, switched tabs with two
positions pending and rejected a previous batch response during a new run.

A separate Windows Chrome run forwarded the Studio JSON-line queries to
KataGo 1.18.1 with the Eigen CPU backend. The first two queries carried komi
`-0.5` and `6.5`. A third query with komi `6.5` followed when a slot freed up.
All three results reached their selected rows at 256 visits, with order
preserved. Leaving Search and switching tabs cleared the rows and incoming
response handler. This run used the manual transport surfaced in Studio.

## 0.3.0 to 0.4.0 Upgrade Candidate

An isolated Node 24 consumer installed all five local 0.4.0 tarballs over the
archived 0.3.0 package set using strict npm peer resolution. All 127 non-Banora
lock entries and 127 example source files matched across the upgrade. Vite
built the existing examples and the standalone TypeScript starter checked
against the installed packages. React, Vue and Svelte packed consumers passed
their declaration and SSR checks separately.

Seven unchanged consumer checks covered the existing starter SGF, SGF
collection and branch selection, Latin-1 decoding, checkpoint and Undo
boundaries, share links, authored puzzle v1 and CLI checkpoint reopening.
The 0.4.0 CLI produced the same SGF bytes from the saved request. The archived
0.1.3 fixture set also reopened and its CLI SGF output matched the earlier
result. A comparison of 27 existing ESM entrypoints found all 150 retained
runtime export names. Diagram books added one selective SDK entrypoint.

## 0.2.0 to 0.3.0 Upgrade Candidate

The five package manifests and lockfile identified that candidate as `0.3.0`.
Its CLI and adapters accepted SDK versions `>=0.3.0 <0.4.0`. Strict npm peer
resolution rejects mixing the 0.3.0 SDK with any 0.2.0 CLI or adapter. See the
[upgrade contract](docs/sdk/compatibility.md#upgrade-from-020-to-030).

On Windows with Node 24.21.0, npm 11.20.0 and Bun 1.4.5, a copy of the
retained 0.2.0 consumer installation ran against the old SDK, CLI and adapters
first. Strict npm installation then replaced the five Banora packages with the
0.3.0 tarballs. All 127 non-Banora lock entries were identical across the upgrade.
All 27 SDK ESM entrypoints and 148 named exports across those entrypoints were
retained. The adapter export maps and CLI binary entry were unchanged.
The same consumer reopened the SGF collection and Latin-1 recording, restored
the selected dirty checkpoint branch and its export baseline, used the saved
share link, and solved the puzzle. Both installed CLI versions resumed the
same saved request and emitted byte-identical SGF. The incoming fixtures passed
their original SHA-256 checks after the upgrade. The archived 0.1.3 fixture set
also reopened directly under 0.3.0, with byte-identical CLI output to the original
0.1.3 run.

The existing example build and the standalone starter typecheck passed before
and after the upgrade. The consumer source and test harness retained all 128
checked file hashes. In Chrome 158, the upgraded builds of the existing React,
Vue and Svelte examples passed their lifecycle and variation behavior checks.
The plain SDK and all three adapters also passed the host-controlled board checks.

The packed SDK and classic-script consumer, installed CLI's 446 checks,
and isolated React, Vue and Svelte type and SSR checks passed. The rebuilt
Studio also passed the Chrome large-SGF and cancellation smoke. This is
local tarball evidence for Windows and Chrome.

## 0.3.0 Large SGF Import and Search Pages

Chrome 158.0.8127.38 on Windows ran the prior SDK build and the new build on
the same 40,000-pass SGF with a comment on every move. The input contained
948,941 bytes and its SHA-256 was
`1dabfdb8420b12beb9580e788c41589d2a7b70c5898cc6c0bcb1092c9106a28f`.
The local benchmark measured each build after one warmup, with five timed runs.
It exercised the built SDK in the browser, excluding file selection and the
Studio replacement dialog. The timer gap measures the longest interval between
callbacks on a 4 ms timer during preparation and application.

| Browser measure                                      | Before (ms) | After (ms) |
| ---------------------------------------------------- | ----------: | ---------: |
| Largest timer gap, median                            |       574.0 |       32.2 |
| Prepare and apply, median elapsed                    |       573.8 |     1200.7 |
| Subsequent search page, median (offset 999, limit 1) |        48.3 |        0.1 |
| Small synchronous SGF import, median                 |         0.5 |        0.6 |

The worker reduced the median peak timer gap by 94.4%. Starting the worker,
transferring its result and reconstructing the immutable tree add elapsed time.
The built Studio ran the actual module worker in Chrome. The browser smoke
held real worker responses until after manual cancellation, tab switch, tab
closure and a newer file selection. It verified that the current record was
preserved in each case, that dirty replacement still needed approval, and
that invalid large files reported parser diagnostics without replacement.
A successful Latin-1 import exported its original branch comments and raw
unknown property along with the correctly decoded game name.

Search page timings exclude the initial scan, which still runs once per record
and criteria. The search test checks identical result contents and no extra
traversal across multiple pages. The browser search scenario checks Undo and
rejects navigation from a stale row. These are local measurements from one
desktop and one large-SGF fixture.

## 0.1.3 to 0.2.0 Upgrade Candidate

The five workspace packages and the lockfile identified the tested candidate as
`0.2.0`. Its CLI and adapter SDK peers accepted `>=0.2.0 <0.3.0`. The
[upgrade contract](docs/sdk/compatibility.md#upgrade-from-013-to-020) records
the simultaneous install requirement and stable saved-file contracts.

The fixed checkpoint and CLI request fixtures were produced by the installed
0.1.3 SDK and CLI during the preceding upgrade check. The SDK test restores the
selected branch, raw SGF property, dirty state and saved baseline. The packed CLI
test resumes the unchanged JSON request and checks the SGF against the old CLI
output. The packed Svelte check uses the consumer's own Svelte and TypeScript.

On Windows with Node 24.21.0 and Bun 1.4.5, strict npm installation replaced
the five 0.1.3 tarballs in one consumer with the then-current working tree's five
0.2.0 tarballs. The old source and 127 non-Banora lock entries were retained.
All 26 previous SDK ESM entrypoints and 141 named exports across those entrypoints
remain available. Mixed installs with each 0.1.3 CLI or adapter failed peer
resolution. The old starter build and typecheck passed. SGF, Latin-1 import,
checkpoint, sharing link, puzzle and CLI recovery passed, with byte-identical
CLI SGF output. The full 641-test suite and installed SDK and classic-script
checks passed. The installed CLI passed 446 checks. The isolated React, Vue and
Svelte declarations and SSR checks passed. Chrome 158 ran the 0.1.3 framework
examples and host-controlled board scenarios against the upgraded consumer.
The tested 0.2.0 candidate remained local, with published-version evidence tracked
separately in the [release guide](docs/ops/release.md).

## Live KataGo Komi Edit and Undo

Chrome 158 ran Studio's game-information form and the built SDK analysis view
in a local test page. Its KataGo provider sent JSON to an actual Windows x64
KataGo 1.18.1 Eigen process over stdin. The executable and
`b6c96-s175395328-d26788732` model matched the hashes in the
[live-engine audit](docs/engineering/11-live-katago-evidence.md).

Six 32-visit queries analyzed the same 9×9 position with identical move history
and rules. Actual submitted komi was 6.5 initially, -0.5 after saving the
change, and 6.5 again after Undo. The view displayed engine metrics matching
the request ID, and Undo restored the authored `KM[+6.50]` and exact prior SGF.
Saving or Undo cleared the previous summary, candidate table, PV, and
ownership overlays. The test delayed delivery of genuine final stdout lines
until after the browser invalidated their requests. Both terminate acknowledgments
matched the previous IDs and turn, and delayed or repeated lines did not
repopulate the cleared view or replace the latest result.

Local evidence under `.tmp/katago-komi-browser` includes the browser harness,
engine stdin/stdout/stderr, screenshots and `evidence.json`. The browser,
engine and local test server shut down at completion. This was a targeted
local CPU check with a controlled response-delivery order.

## Date, Komi and Result Edits on Large Records

`setGameInfo` uses the validated root and exact collection byte check for all
six editable fields, including mixed patches. A fresh record still needs a full
canonical validation to establish its byte count. A failing root probe falls
back to full validation so error offsets refer to the actual collection.
The mixed-patch regression verifies selected-position reuse, untouched games and
branches, exact export and one-step Undo.

The Studio scoring smoke keeps the panel open during a date/result edit and a
komi change from 6.5 to -0.5. Date/result edits preserve the score. Komi and
White's total update on save and return to 6.5 on Undo. The SDK analysis test
checks immediate context and KataGo query updates, cancellation of obsolete
requests on both changes, late-response rejection, exact authored komi on
Undo, deletion, and explicit override precedence. The original SDK-only run
covered KataGo query encoding and a controlled provider.

The local Windows/Bun 1.4.5 benchmark reused the 40,000-pass, 948,941-byte SGF
described below. A snapshot of the preceding name-only optimization and this
checkout ran three alternating pairs per field, with five warmups and ten timed
calls per run after establishing canonical validation. Exact canonical exports
after editing and Undo matched in both builds.

| SDK edit | Median before → after (ms) | P90 before → after (ms) |
| -------- | -------------------------: | ----------------------: |
| Date     |            659.122 → 0.211 |        1040.855 → 0.411 |
| Komi     |            671.791 → 0.165 |        1050.965 → 0.424 |
| Result   |            833.599 → 0.192 |        1116.832 → 0.278 |

Timing covers the root `setGameInfo` call without attached scoring or analysis
consumers. The 640-test suite, lint, format, boundaries, types, builds, docs,
packed SDK and CLI checks, and Chrome game-information, scoring and analysis
smokes passed. Browser timings and other browser engines were outside this run.

## Game and Player Name Edits on Large Records

After the active record has validated canonical export bytes, `setGameInfo`
edits limited to GN/PB/PW validate the active game root and apply its exact
UTF-8 byte delta to the collection limit. The accepted edit refreshes the root
index entry and retains position caches. First edits on unverified imports,
mixed field changes and a failed root probe still use full candidate validation.
See the [Studio game-information contract](docs/product/02-spec.md).

Local Windows source benchmark with Bun 1.4.5, baseline `4dcb475` and the changed
checkout. Both received the same 40,000-pass SGF with a comment at every move
(948,941 bytes, SHA-256
`1dabfdb8420b12beb9580e788c41589d2a7b70c5898cc6c0bcb1092c9106a28f`).
Each repeated-edit workload used three paired runs per build, with five warmups
and 15 timed calls per run. The first edit used five fresh imports per build.

| `setGameInfo` workload        | Median before → after (ms) | P90 before → after (ms) |
| ----------------------------- | -------------------------: | ----------------------: |
| Repeated game title           |            413.103 → 0.153 |         486.708 → 0.238 |
| Repeated two-player names     |            398.994 → 0.126 |         487.446 → 0.197 |
| First game title after import |          428.902 → 366.719 |       486.609 → 389.354 |

The timer covered the SDK edit call at the root. File load, browser rendering,
SGF export and Undo were outside timing. The large-record checks verified exact
canonical exports after editing and Undo. SDK tests also cover raw escapes,
strict limits and error offsets, other games and branches, and retained selection.
The full 638-test suite, packed SDK and CLI checks, and Chrome Studio
`--game-info-only` smoke passed. Browser timing and other browser engines were
outside this run.

## Incremental Backward Variation Fork Keys

`variationPathKey` now updates its existing checkpoint on a proven adjacent
backward step. One scalar parent ID verifies the relation within the same
C-only topology epoch; only the current child count is read. At a fork the exact
departing-ID suffix is removed. No sibling scan, retained path/ancestor array,
history list or additional checkpoint is added. Other navigation/identity changes
retain full traversal, and public key formatting is unchanged.

Owning contracts: [SDK projections](docs/sdk/public-api.md) and
[performance evidence](docs/engineering/03-performance-budget.md#incremental-backward-variation-fork-keys).
The expanded linear regression fails on parent `9655a0a` with 999000 rather than
1000 child-list reads on a 1000-step reverse walk, then passes with the new code.
Two added regressions cover nested forks, C-only child replacement, non-parent
one-level jumps, forward recovery and zero sibling-index reads at a 1000-way fork.
Existing oracle coverage retains old frames, games/controllers, structural edits,
Undo/Redo and same-ID imports. No timing threshold is added.

Node 24.14.0 paired source bundles use four warmups and nine alternating samples,
with explicit GC outside timing and identical prepared immutable controller states.
1000 reverse steps: 92.633 -> 0.294 ms; 5000 reverse steps: 2776.733 -> 2.934 ms
(99.89% less), with 24,995,000 -> 5000 child-list reads. Forward and cold controls
retain their algorithms and measure 3.669 -> 3.638 ms and 1.047 -> 1.012 ms.
All keys match; ranges and limitations are retained in the performance document.
These are fork-key computation measurements, excluding navigation/path creation,
position replay, DOM/SVG painting, real UI latency, p95 and memory measurements.

Full SDK: 373 tests / 24,766 assertions pass. SDK/declaration/classic and prepared
example builds, types, lint, formatting, boundaries and docs pass, as do packed
public SDK, classic global, ambient declaration, entrypoint and license checks.
The existing controller size-review candidate and classic-script bundling notice
remain outside this change. Full root check, adapter/CLI suites and browser/device
interaction checks are skipped for
this isolated projection change; actual mounted navigation/render time remains
unmeasured. No public API, DB, dependency, repository-hygiene, CI/runner or release
changes. Skills: refactor and sdk; version remains manually managed at 0.1.3.

## Reuse KataGo Response Validation

KataGo final decoding and session completion previously replayed the same legal
candidate/PV transitions independently. A private proof now associates an exact
deeply SDK-owned frozen decoded input with its already prepared normalized
result. Request validation still runs first; reuse requires the same issued
context, input, request/provider IDs and all three limits. The normalizer's dense
indexed reader is shared with the decoder to establish ownership without host
array hooks. Both keys are weak and values hold no Positions/request wrappers.
Foreign inputs and changed limits retain complete validation; changed IDs or
contexts retain their existing identity failures.

Owning contracts: [KataGo](docs/sdk/katago.md), [analysis](docs/sdk/analysis.md) and
[performance evidence](docs/engineering/03-performance-budget.md#reuse-katago-response-validation).
Three new regressions cover one-time play/pass validation through the real
provider/session path; wrapper equivalence; raw order/absent ownership; foreign
copies and frozen invalid data; changed context/provider/ID/limits; dense SDK
ownership despite host hooks; source mutation and malformed-input rejection.
Full SDK: 371 tests / 21,711 assertions, including existing cancellation, stale
responses, reused IDs, disconnect, disposal and transport-failure recovery cases.

Paired Node 24.14.0 source bundles against parent `8102072` use four warmups and
nine alternating samples with explicit GC outside timing. A real headless session
and in-memory KataGo transport complete 8 x 16-move reports in 1.359 -> 0.839 ms
(38.27% less), and 32 x 256-move reports in 71.990 -> 38.998 ms (45.83% less).
The latter fixture needs 16,384 -> 8192 core transitions. The generic-provider
control remains fully validated and changes 35.241 -> 35.409 ms (+0.47%). Full
normalized payloads match after accounting for issued request/context identities.
This excludes engine/process/network/browser/GPU work and does not measure heap,
RSS, p95 or whole-application latency. Timing rows and limitations are retained.

SDK/declaration/classic and prepared example builds, SDK tests, types, lint,
formatting, boundaries and docs pass. Packed public SDK, classic global, ambient
declarations, entrypoints and license checks pass. The existing controller size
review candidate and prepared-example classic-script bundling notice remain.
Full root check, adapter/CLI suites, live engine/model runs and browser/device
interaction checks are skipped for this isolated response-validation change;
actual engine and UI latency remain unmeasured. No public API, DB, dependency,
repository-hygiene, CI/runner or release changes. Skills: refactor and sdk;
version remains manually managed at 0.1.3.

## Reuse Headless SVG Byte-accounting Storage

`renderDiagramSvg` now reuses one local 8192-byte UTF-8 destination rather than
allocating one byte array per primitive. `encodeInto` reads are advanced by
UTF-16 units; large escaped primitives are handled over multiple chunks. The
independent 8 MiB guard still checks every chunk before retaining its primitive.
No output cache, retained buffer or snapshot/painter change is introduced.

Owning contracts: [headless diagrams](docs/sdk/diagrams.md) and
[performance evidence](docs/engineering/03-performance-budget.md#reuse-svg-byte-accounting-storage).
The new regression accepts exactly 8 MiB of escaped/multibyte SVG with a long
root primitive and deferred masked labels, then rejects one extra byte. Full SDK:
368 tests / 21,659 assertions. Existing XML escaping, malformed scalars, geometry,
immutability, record projection and oversize fixtures pass.

Paired Windows / Node 24.14.0 source bundles against parent `382e8c7` use six
warmups and nine alternating samples with explicit GC outside timing. Per-render
medians: empty 19x19 1.471 -> 1.366 ms; 240-stone 19x19 4.654 -> 4.278 ms;
annotated 52x52 308.08 -> 285.50 ms (7.33% less). The last fixture replaces
23,499 encoded byte arrays totaling 3,206,203 bytes with one 8192-byte buffer.
All SVG bytes and oversize errors match in the separate parity cases. These are
headless export and destination-allocation measurements, not browser, PNG, p95,
RSS or total-heap claims. Full sample ranges and controls remain in the owner doc.

SDK/declaration/classic and prepared example builds, SDK tests, types, lint,
formatting, boundaries and docs pass. Packed public SDK, headless diagram,
classic-global, ambient declaration, entrypoint and license smoke checks pass.
The existing controller size-review candidate remains outside this change;
the prepared example build retains its classic-script bundling notice.
Full root check, framework/CLI suites and live browser/device tests are outside
this isolated synchronous exporter change; browser performance and actual device
execution remain unmeasured. No API, DB, dependency, repository-hygiene, CI/runner
or release changes. Skills: refactor and sdk; version remains manually managed
at 0.1.3.

## Advance Analysis PV Previews from One Checkpoint

Each analysis view now owns one preview checkpoint keyed by immutable root and
candidate identity. Same-step paints reuse the frozen preview, while adjacent
forward steps apply one normal core play/pass. Backward navigation, jumps and
changed inputs retain the original complete replay implementation. Mount rollback
and disposal clear the checkpoint. No PV position-history array, global cache,
source mutation, provider-validation or request behavior change is introduced.
Played-array snapshots still copy O(step) references.

Owning contracts: [analysis view](docs/sdk/analysis-view.md) and
[performance evidence](docs/engineering/03-performance-budget.md#advance-analysis-pv-previews-from-one-checkpoint).
Three new regressions verify capture/pass and full repetition-state parity,
unchanged source/held snapshots, one-transition forward work, same-step reuse,
backward/jump/root/candidate changes, clearing and invalid/empty-PV behavior.
Full SDK: 367 tests / 21,653 assertions. Existing view import/lifetime, model,
provider and locale checks pass.

Paired Windows / Node 24.14.0 source bundles compare parent 9b96545's stateless
preview reads with the new checkpoint. All 16/128-step forward/backward prefixes
match complete preview values and display SGF. Nine order-alternated timed samples
follow equal direct-core and per-fixture warmups, with identical explicit GC
outside timing. A 128-step forward walk creates 8256 versus 128 Positions, taking
144.72 versus 4.64 ms (96.79% less). A 100-read last-step batch, including its
first calculation, creates 12800 versus 128 Positions and takes 214.42 versus
3.38 ms. One unprimed 128-step read rises from 2.39 to 2.78 ms; the short 16-step
backward batch rises from 2.12 to 3.05 ms. All control rows are retained in the
performance document. These component timings exclude serialization/parsing,
DOM and painting; no whole-view latency, p95 or RSS/heap claim is made.

SDK/declaration/classic and prepared example builds, types, lint, formatting,
boundaries and docs pass, as do packed public SDK, classic global, ambient
declaration, entrypoint and license smoke checks. The existing controller size
review candidate remains outside this change. Full root check, adapter/CLI suites
and live browser/device interaction checks are skipped for this isolated preview
computation and wiring; real click/render latency and mounted lifecycle are not
newly measured. No public API, DB, dependency, hygiene, CI/runner or release
changes. Skills: refactor and sdk; version remains manually managed at 0.1.3.

## Parse UTF-8 BOM Records Once

UTF-8 BOM byte imports now first attempt strict UTF-8 decoding and a complete parse
under the original limits. Only success with uniform real UTF-8 root declarations
(including the existing BOM default) returns directly. This removes the full
Latin-1 probe parse for normal non-ASCII BOM records. Failures/conflicts follow
the original probe/recovery policy, reusing the canonical UTF-8 attempt locally.
No global cache, retained input, signature or encoding/limit policy change.

Owning contracts: [SGF API](docs/sdk/public-api.md) and
[performance evidence](docs/engineering/03-performance-budget.md#parse-utf-8-bom-records-once).
The new single-parse regression fails against parent e7dfc03 (four encoder calls
instead of two). Fixed checks cover missing/explicit/alias CA, frozen ownership,
raw escapes, mixed collections, false declarations, malformed-byte messages,
legacy byte-probe offsets and strict raw-byte/point budgets. Existing encoding/
character/value/normalized-byte tests pass. Full SDK: 364 tests / 21,610 assertions.

A separate Windows / Node 24.14.0 oracle matches exact results for 3,208 input/
limit combinations, including failures and offsets. Paired source bundles use
four warmups, nine samples and alternating order. With identical explicit GC
before each measured call, a 5,000-move / 115,021-byte CJK BOM file drops from
118.29 to 62.19 ms (47.43%); 500 moves drop from 15.60 to 7.26 ms (53.49%).
Non-BOM CJK, ASCII BOM and Latin-1 controls change by -1.28%, -2.52% and +0.25%
respectively. The original uncontrolled-GC series, including a variable Latin-1
control regression, is retained in the performance document. CJK BOM full parse/
normalization passes fall from two to one; encoder calls from four to two.
These are isolated decode timings and work counts, not browser/file I/O, RSS,
whole-product latency or p95 measurements.

SDK/declaration/classic builds, types, lint, formatting, boundaries and docs pass,
as do packed public SDK, classic global, ambient declaration, entrypoint and
license smoke checks. Boundaries retain the existing controller size-review
candidate, outside this SGF change. Full root check, adapter/CLI suites and live
browser/device checks are skipped for this headless decoder change; integration
and actual browser import timing are not newly measured. No API signature, DB,
dependency, hygiene, CI/runner or release changes. Skills: refactor and sdk;
version remains manually managed at 0.1.3.

## Reuse Decoded Ink in Warm Inspections

The existing eight requested-position slots now optionally retain frozen decoded
ink and its exact immutable BPN source-array identity. This removes repeat JSON
parsing, point validation/rounding and freezing during warm comparison endpoint
inspection. A replaced array decodes again, and snapshot record/node/history/
dirty metadata is still constructed afresh. Empty ink follows the old path.
Eviction, ordinary edits/imports/rule replacement and disposal clear the same
entries. C-only retention checks the BPN identity. No intermediate replay entry,
global cache, foreign display-input validation or public signature changes.

Owning contracts: [controller API](docs/sdk/public-api.md) and
[performance evidence](docs/engineering/03-performance-budget.md#reuse-decoded-ink-in-warm-inspections).
The three new ink regressions all fail against parent 228cc0e and pass after.
They verify no warm JSON parsing or notifications, frozen shared geometry, fresh
metadata, the existing eight-entry recency eviction, ink edits, Undo/Redo, same-ID
imports and unchanged held snapshots. Existing total 128-position, rule and
disposal checks pass. Full SDK: 362 tests / 21,587 assertions.

Windows / Node 24.14.0 paired source-bundle measurements use identical 19x19
two-sibling fixtures, full initial snapshot parity, four warmups, nine samples
and alternating order. For 1,000 warm alternating inspections, two 128-point
strokes per node fall from 61.64 to 1.45 ms (97.65%); eight 512-point strokes fall
from 788.47 to 1.32 ms (99.83%). Warm 100-read JSON parse counts fall from 200/800
to zero. The empty control rises from 1.41 to 1.44 ms (about 2.24%). These are
headless component timings, not cold/browser/UI/p95 measurements. Added retention
is at most eight nodes' ink: 32,768 points and 512 strokes, bounded arrays and
source-array references. RSS/heap usage is not measured.

SDK/declaration/classic builds and packed public SDK, classic global, ambient
declaration, entrypoint and license smoke checks pass. Types, lint, formatting,
module boundaries and docs checks pass. The boundary check records the
40,316-byte controller as one cohesive-extraction review candidate; this change
keeps the cache policy with its owning requested-position entries. Full root
check, adapter/CLI suites and
live browser/device checks are skipped for this controller-only reuse; their
lifecycles and actual rendering speed are not newly measured. No API signature,
DB, dependency, hygiene, CI/runner or release changes. Skills: refactor and sdk;
versions remain manually managed at 0.1.3.

## Own and Validate Nested Ink Points

The shared stroke normalizer now captures one bounded point-array length and
copies own indexed entries into an SDK-owned array, capturing each x/y value once
before validation and four-decimal rounding. It no longer invokes host map,
iterator or species hooks. Sparse/inherited points reject before snapshot or
record publication. Valid host arrays/points remain mutable; returned geometry is
independent and deeply frozen. Existing per-stroke (512), per-node (4096) and
stroke-count (64) bounds and BPN wire format are unchanged.

Owning contracts: [controlled boards](docs/sdk/controlled-board.md) and
[freehand record API](docs/sdk/public-api.md#freehand-record-format). Before this
fix, nested points were the exception to the snapshot factory's defensive indexed
copying. A host map could bypass geometry/length checks, supply unfrozen point
references, or make snapshot creation freeze the caller's own array. Native sparse
ink also escaped the normalizer and reached SGF validation, returning a misleading
limit failure instead of invalid-annotation.

Six new regressions all fail against parent a19a381 and pass after the fix. They
cover sparse command rejection without notifications/history changes, host hook
isolation, export/reopen/Undo/Redo, snapshot ownership, inherited/invalid points,
single reads and invalid-length rejection before indexed access. One additional
boundary control accepts eight 512-point strokes (4096 total) and rejects 4098.
The full SDK suite passes 359 tests / 21,543 assertions.

A separate Windows / Node 24.14.0 probe compares bundled source from a19a381 and
this change with identical 3-by-2 host snapshots. Three malformed fixtures
(sparse, inherited, and NaN/off-board points hidden by map) were accepted in three
of three pre-change cases, and zero of three after. An overridden map inflated
two indexed points to 4096 (eight times the single-stroke limit); after the fix,
only the two indexed points are copied and the hook is never called. A retained
host point mutation changed the old snapshot and no longer changes the new one;
the caller's array is no longer frozen. A changing x getter is read once instead
of four times, preserving its initially valid value rather than publishing NaN.
Ordinary valid geometry is identical. These are controlled correctness and work
counts, not production incident rates or latency/memory measurements.

SDK/declaration/classic builds and packed public SDK, classic global, ambient
declaration, entrypoint and license smoke checks pass. Types, lint, formatting,
boundaries and docs checks pass. Full root check, adapter/CLI suites, live browser
and device checks are skipped: the changed shared normalization is DOM-free and
the SDK suite exercises its record, snapshot and diagram consumers. Browser input
and adapter lifecycles are not newly measured. API signatures/exports and DB,
dependencies, repository hygiene, CI/runner and release settings are unchanged;
malformed ink is now rejected at the documented boundary. Skills: bugfix and sdk.
Versions remain manually managed at 0.1.3.

## Failed Autosave Capture Retains Accepted Write Waiters

The autosave capture-error branch previously returned an already resolved promise
even while its serial drain was active. Recovery teardown closes DraftStore after
`autosave.close()` settles, so a failed new capture could close storage before an
older accepted queued checkpoint submitted its transaction. The error branch now
returns the existing drain promise when present, matching its other early-return
branches. It retains invalid feedback for the uncaptured edit, revision checks,
serial ordering, pending-work cleanup and explicit-only retry. With no drain, it
still resolves immediately. This is a completion-order fix, not a timeout change.

Owning contracts: [recovery](docs/sdk/recovery.md) and
[ADR 0017](docs/adr/0017-studio-local-draft-storage.md). Three new regressions fail
against parent `7aa6a6d` because flush/close finishes before the held write. Fixed
draft-session/storage/restore checks pass 19 tests / 165 assertions. They retain
the queued checkpoint after either first-write success or quota failure, exact
revision accounting, invalid/dirty latest state, no automatic retry, explicit
retry recovery, and no-pending-write completion. The existing restore test's
final-validation spy now observes `prepareRecordCheckpoint`, the owning function
since the checkpoint replay-window refactor, instead of its unused public facade;
all validation-count, destination-limit, ownership, dirty and Undo assertions remain.

A separate Windows / Node 24.14.0 before/after probe uses the real built
RecordController, an injected new-capture exception and a deferred storage model.
It mirrors recovery's `close().finally(store.close)` order. Two checkpoints are
accepted before the exception. With a successful first write, committed
checkpoints rise from one to two; with a failed first write, from zero to one.
The queued valid second checkpoint is saved in both fixed cases. Premature close
occurs in two of two controlled pre-change cases and zero of two fixed cases;
closed-store submissions drop from two total to zero. Invalid feedback and the
latest unsaved in-memory edit remain unchanged. These counts establish the fault
ordering, not a production incidence rate, browser storage or abrupt-exit guarantee.

Prepared example build, types, lint, formatting, module boundaries and docs checks
pass. Full root `check`, SDK/adapter/CLI suites, installed-package smoke and live
browser/device/IndexedDB checks are skipped for this Studio-only promise fix;
the dependency-injected lifecycle tests cover the changed completion boundary.
No SDK/public API, DB schema, dependency, repository hygiene, CI/runner or release
changes. Skills: `bugfix`, `sdk` and `test-hardening`. Versions remain manually
managed at 0.1.3.

## Reuse Completed Comparison Paths

The existing eight requested-position entries now retain their complete frozen
ancestor paths. Alternating warm comparison inspections reuse both instead of
walking/copying the path again. Intermediate replay still has 120 slots, and the
combined position limit remains 128. The space tradeoff is retaining at most
eight already published path arrays (8 * D ID references at maximum resident
path length D); paths retain no record/node objects. Ordinary edit/replacement/
disposal invalidation and validated C-only retention are unchanged. Other snapshot
fields are constructed from current state; no whole-state cache is added.

Owning contracts: [controller API](docs/sdk/public-api.md) and
[performance evidence](docs/engineering/03-performance-budget.md#reuse-completed-comparison-paths).
The added warm-path regression fails against parent `9eb0b22`, which returns a
fresh path copy on each alternating inspection. At depth 5,000 one endpoint pair
requires 10,004 parent reads and two frozen path copies before, zero of each after.
Paired Windows / Node 24.14.0 measurements use four warmups and nine order-
alternated samples: 1,000 inspections drop from 262.06 to 1.45 ms. The already-fast
single-endpoint control rises about 3.5%; this is not a browser/UI latency claim.

The SDK suite passes 352 tests / 21,497 assertions. Focused tests retain exact
positions, selection and old snapshots; check no parent reads on warm hits,
frozen-path reuse, recency eviction at eight entries, the total 128-position
budget and disposal cleanup; and cover comment freshness, failed imports,
Undo/Redo, same-ID topology replacement and branch deletion. Existing checkpoint
rule/replay tests pass. SDK/declaration/classic builds, types, lint, formatting,
boundaries and docs checks pass, as do packed public SDK, classic global,
ambient declaration, entrypoint and license consumers.

Full root `check`, adapter/CLI suites and browser-engine/device checks are skipped
for this private controller cache change; SDK and installed consumers cover the
changed logic. No public signature/schema, DB, dependency, repository hygiene,
browser route or CI/runner changes. Skills: `refactor` and `sdk`. Versions remain
manually managed at 0.1.3.

## Stop Group Traversal at the First Proven Liberty

The private core group traversal now returns on its first liberty and reports
survival directly, avoiding a complete live-group scan and a liberty Set. Its
discovered stones all belong to the same surviving group. No-liberty groups
still enumerate every stone in the original order; capture removal, self-capture,
error precedence, simple/superko, immutable snapshots and public signatures are
unchanged. The own-group fallback also uses this proof. No new cache, dependency,
API/schema, DB, hygiene, browser route or CI/runner changes.

Owning contracts: [core API](docs/sdk/public-api.md#implemented-core-exports) and
[performance evidence](docs/engineering/03-performance-budget.md#stop-group-traversal-at-the-first-proven-liberty).
The new large-chain regression fails against parent `e6851bf` with 325 instead
of two neighbor enumerations. Fixed 19x19/52x52 cases use two instead of
325/2,602 for both ordinary play and replay. The regressions also cover a single
remote liberty, one live group touching all four sides, original multi-stone
capture order, recorded suicide and source snapshot preservation. The complete SDK
suite passes 349 tests / 21,437 assertions. A separate Node 24.14.0 before/after
oracle retains 67,968 complete MoveResults over exhaustive 2x2 and 200 seeded
3x3 layouts, both turns/suicide policies, four ko policies and play/replay.

Paired local measurements use four warmups and nine order-alternated samples.
For the 19x19 live-enemy fixture, 2,000 independent ordinary moves drop from
103.79 to 4.12 ms; recorded moves drop from 112.30 to 8.82 ms. Empty-board and
full-capture controls are recorded too, including 7.2% / 1.9% increases for
ordinary play; no general game/UI latency or memory claim is made.
SDK/declaration/classic builds, types, lint, formatting, module boundaries and docs
checks pass. Packed public SDK consumers, classic globals, ambient declarations,
entrypoints and license checks pass. Full root
`check`, adapter/CLI suites and browser-engine/device checks are skipped for this
private core traversal change; SDK rule/replay/puzzle/analysis tests and exact
old/new result comparison cover behavior. Skills: `refactor` and `sdk`.
Package versions remain manually managed at 0.1.3.

## File-Drop Cancellation Before the Second Download

The file-drop smoke could dispatch a new drop after Cancel hid the replacement
dialog but before its queued native `close` event settled the previous import.
Studio still had `opening = true` and rejected the new import. The next export
button therefore never appeared. Because a download waiter was already pending
while the click auto-waited, its 30-second rejection masked the missing dialog.
Deferring the cancellation close delivery by 500 ms reproduced both the missing
export button and the original 30-second download timeout. Unmodified ordinary
runs also passed; this is an event-order reproduction, not a measured flake rate.

The scenario now arms a one-shot close observer before the real Cancel click and
waits for its completion before the next synthetic drop. Its temporary DOM marker
is removed afterward. The export button must be visible before download waiting
starts; click and download promises are observed together. No timeout was raised,
no retry was added, and no production behavior, browser permissions, dependency,
API/schema, DB, CI job or new browser route changes. The same scenario retains
the ordinary native cancellation and adds a delayed-close cancellation regression.
Both real SGF downloads, Japanese encoding/edit/export/reopen, metadata escaping,
unknown properties, branches, dirty baseline, invalid bytes and stale file-read
success/error/new-record/sample protections remain covered.

Validation uses Windows Chrome 156, `bun scripts/browser-smoke.ts --drop-only`,
the current example build and the focused browser-runner unit tests (9 tests /
173 assertions). The fixed complete route passed three consecutive runs, each
including the ordinary and 500-ms deferred-close cases; the last two whole-run
wall times were 12.43 and 12.06 seconds. The induced pre-change case failed in
the original 30-second download wait. These are local completion observations,
not throughput or production latency measurements. Example builds, types, lint,
formatting, boundaries and docs checks pass. Full root `check`, SDK/CLI suites
and other browser engines/devices are skipped because this change only
synchronizes the existing smoke scenario; their behavior is unchanged. Skills:
`bugfix` and `test-hardening`. Versions remain manually managed at 0.1.3.

## Skip Raw-Proof Misses for Plain SGF Records

The parser weakly classifies its own fully frozen records when decoding leaves
every raw value unchanged. The serializer checks that exact record once and skips
per-node proof lookups, while retaining every ordinary decoded-value comparison.
Edited/unknown/mixed records retain the established proof/fallback path; escaped
nodes still reuse the original exact properties/raw-string proof. The call-local
changed-node Set is now allocated only when needed. One weak entry per plain
record owns no record/tree strongly; there are no per-node plain entries or new
public flags. Signatures, output bytes, root headers, diagnostics and all limits
are unchanged. No API/schema, DB, dependency, hygiene or CI/runner changes.

Owning contracts: [SGF API](docs/sdk/public-api.md) and
[performance evidence](docs/engineering/03-performance-budget.md#skip-raw-proof-misses-for-plain-sgf-records).
On the 5,001-node plain fixture, normalized-size serialization and later export
each drop from 5,001 WeakMap.get calls to zero. Escaped decode counts remain
5,002 during parsing / one during export. New tests check zero plain lookups,
mixed collections/wrappers and escaped edits after plain input. Existing tests
retain foreign frozen/getter, raw replacement, Text/SimpleText, canonical header
and boundary coverage. The SDK suite passes 346 tests / 21,391 assertions. A
567-case before/after oracle retains complete parse results/diagnostics and exact
export strings across Unicode/escapes and byte/value/node/expansion limits.
SDK/adapter/example builds, types, lint, formatting, boundaries and docs checks
pass. Packed public SDK, classic global, ambient declarations and entrypoints pass.
Windows Chrome 156 focused file-drop smoke passes on an unchanged-build retry;
the first run again timed out after 30 seconds waiting for the second download,
as recorded for the previous change. The cause is still not established and no
timeout/runner change was made. Full root `check` and other browser-engine/device
checks are skipped for this internal classification change. Three-way timing
evidence compares pre-proof/parent/changed code, including residual differences.

## Reuse Proven Immutable SGF Raw Values

SGF parsing previously decoded each raw property, then decoded it again while
serializing for normalized UTF-8 size validation. Every later export repeated
that comparison. A private weak map now records parser-owned frozen properties
and raw maps only on nodes whose decoded value differs from its raw text. The
serializer requires both that exact properties identity and an exact raw-string
match; edits and foreign/mismatched raw input use the previous decoded comparison.
No public signature/schema/export, root-header behavior, diagnostic or limit
changes. The metadata cannot retain nodes or record trees. Plain-only records
allocate no per-node weak entries; no unbounded strong cache is added.

Owning contracts: [SGF API](docs/sdk/public-api.md) and
[performance evidence](docs/engineering/03-performance-budget.md#reuse-proven-immutable-sgf-raw-values).
On a 5,001-node escaped-comment fixture, decodeValue calls during parse drop from
10,002 to 5,002, including the unchanged plain SZ root; later serialization drops
from 5,001 to one. New tests cover Text/SimpleText/unknown/label escapes, canonical
headers, edited properties, replaced raw maps, foreign frozen getters, reused
properties/root context, and no proof entries on plain-only input. The SDK suite
passes 343 tests / 21,382 assertions. A separate 567-case parent/current oracle
checks complete parse results/diagnostics and exact export strings across text,
Unicode, escape and byte/value/node/expansion-limit boundaries. SDK/adapter/example
builds, types, lint, formatting, boundaries and docs checks pass. Packed public SDK,
classic global, ambient declarations and entrypoint consumers pass. Windows Chrome
156 focused file-drop smoke passes encoding, guarded replacement, export/reopen
and malformed-byte preservation on an unchanged-build retry. The first run timed
out waiting 30 seconds for the second download; its cause is not established and
the runner/timeout was not changed. Full root `check` and other browser-engine/
device checks are skipped for this private SGF change. Local timings also record
the plain-text control regression, rather than claiming a universal speedup.
No DB, dependency, hygiene or CI/runner changes.

## Reuse the Validated Checkpoint Replay Window

Checkpoint restore previously validated the entire selected path, then replayed
it again during the first controller state notification. The private checkpoint
validator now returns the same bounded 120-position tail used by ordinary replay.
The controller adopts it only after full validation and the unsaved-change guard;
its existing eight requested-position slots, replacement generation, dirty state,
Undo/Redo/ticket reset and notification behavior are unchanged. The public parser
remains a facade with exactly its prior exports, signature and result fields;
validation/schema/types live in the internal headless module, classified in the
existing module-boundary map. No API/schema, DB, dependency, hygiene or CI change.

Owning contracts: [recovery](docs/sdk/recovery.md),
[ADR 0016](docs/adr/0016-portable-record-recovery.md) and
[performance evidence](docs/engineering/03-performance-budget.md#reuse-the-validated-checkpoint-replay-window).
For 5,000 recorded passes, applyRecordNode calls drop from 10,002 to 5,001;
immediate Previous/Next remains zero extra replays. New tests cover one complete
replay, the exact 120-position backward window and out-of-window fallback, public
parser shape/exports, root-only restore, unchanged prisoner/history state, dirty
refusal after validation, invalid input and an injected partial-replay failure.
Failed/refused work preserves the active snapshot, position cache and pending
export ticket. The SDK suite passes 336 tests / 21,352 assertions. SDK/adapter/
example builds, types, lint, formatting, boundaries and docs checks pass. Packed
SDK consumers pass public entrypoints, SSR, classic globals and declarations.
Windows Chrome 156 focused recovery smoke passes real IndexedDB, reload, two tabs,
quotas, backups, guards, deletion and locale/mobile controls. Broad root `check`
and other engine/device checks are skipped for this internal restore change;
focused consumer checks cover recovery. No browser route or CI job is added.

## Adjacent-Liberty Proof Before Own-Group Traversal

Legal play and recorded playback now skip full own-group traversal when a neighbor
of the placed stone is empty after enemy captures. The same neighbor indices are
reused from capture inspection. With no adjacent liberty, the complete existing
traversal still decides suicide and enumerates all self-captured stones. Enemy
group traversal, capture order, error precedence, ko/superko, immutable snapshots
and public signatures are unchanged. No cache or additional shared state is added.

Owning contracts: [core API](docs/sdk/public-api.md#implemented-core-exports) and
[performance evidence](docs/engineering/03-performance-budget.md#adjacent-liberty-proof-before-own-group-traversal).
New tests bound neighbor enumeration at 19x19 and 52x52 for legal play and replay,
check a remote-only liberty, capture-created liberty, and forbidden/allowed
multi-stone suicide with exact prisoner accounting and unchanged source snapshots.
The SDK suite passes 332 tests / 21,202 assertions. A separate before/after Node
oracle checks 67,968 complete MoveResults across all 2x2 layouts and 200 seeded
3x3 layouts, both turns, both suicide policies, all four ko policies and play/replay.
Results, including board/captures/history, are identical. No timing assertion is
added. Internal group work drops from 326 to one neighbor enumeration on the
documented 19x19 fixture and 2,603 to one on 52x52.

SDK/adapter/example builds, types, lint, formatting, module boundaries and docs
checks pass; Windows Chrome 156 focused repetition-rules smoke passes. Full root
`check`, packed-consumer and other browser-engine/device checks are skipped for
this narrow internal core change; focused builds and the existing rules browser
route cover integration. No browser route or timing threshold is added.
No public API/schema, DB, dependency, hygiene or CI/runner changes.

## Shared Hashes for Checked Superko Insertion

Legal placements now check and insert a candidate situation in one private
history operation, reusing computed hashes within that call. Positional lookup
still checks black before white and short-circuits; exact key equality still
resolves hash collisions. Wrong-turn, bounds, occupied, suicide and simple-ko
precedence is unchanged. Pass, setup and historical replay retain unconditional
history insertion and their existing behavior. No new cache, public API/schema,
DB, dependency, hygiene or CI/runner change.

Owning contracts: [public API](docs/sdk/public-api.md),
[ADR 0006](docs/adr/0006-explicit-repetition-and-rule-profile-boundaries.md) and
[performance evidence](docs/engineering/03-performance-budget.md#shared-hashes-for-checked-superko-insertion).
The separate old lookup/insertion is the test oracle across null history, turns,
nested tries, empty/max-length board keys and deliberate hash collisions. Other
tests check immutable history, positional short-circuit order, rejection precedence
and hash character reads: one 19x19 legal move drops from 724 to 362 under
situational superko and 1,086 to 724 under positional superko. The full SDK suite
passes 328 tests / 21,164 assertions. A separate Node before/after comparison checks
400 complete MoveResults, including board, captures and history, with exact parity.
Broader root `check`, packed consumer and other engine/device checks are skipped
for this internal history change; focused build/type/lint/docs and the existing
rules browser route cover the affected implementation and consumer behavior.
SDK/adapter/example builds, types, lint, formatting, module boundaries and docs
checks pass; Windows Chrome 156 focused repetition-rules smoke passes. No new
browser route or CI job is added. Paired Node timings and their scope are recorded
in the performance evidence; no timing threshold is added to tests.

## Owned Immutable Repetition Board Keys

Superko history updates now reuse a board-content key only for arrays registered
in the existing SDK-owned sealed-board WeakSet. A WeakMap does not keep boards
alive. Foreign mutable arrays and frozen accessor arrays still rebuild keys;
changed boards get separate entries. History hashing/insertion and exact
equality, rule/rejection order, pass prisoners, out-of-turn replay, setup resets
and immutable snapshots are unchanged. No public API/schema, DB, dependency,
repository hygiene or CI/runner change.

Owning contracts: [public API](docs/sdk/public-api.md) and
[performance evidence](docs/engineering/03-performance-budget.md#owned-immutable-repetition-board-keys).
New tests cover both superko policies on 52x52 boards, 1,000 consecutive passes,
post-play/setup changes, out-of-turn recorded passes, mutable/frozen getter
inputs, history membership and the absence of key work under simple/no ko.
The full SDK suite passes 324 tests / 20,602 assertions, including existing
triple-ko, hash-collision, self-capture and controller history tests. In a separate
5,000-pass run key constructions drop from 5,000 to one; Node 24.14.0 / Windows
52x52 median drops from 354.75 to 52.77 ms (one warmup/five samples per version).
These are direct-transition measurements, excluding import, UI and GC guarantees.
Broad root `check`, packed-consumer and other engine/device checks are skipped
for this private core cache; focused build/type/lint/docs and rules browser checks
cover the affected implementation and consumer path.
SDK/adapter/example builds, types, lint, formatting, module boundaries and docs
checks pass; Windows Chrome 156 focused repetition-rules smoke passes. The
existing rules route is reused, with no new CI job or browser route.

## Incremental Variation Fork-Path Keys

Studio/focused Viewer reuse checks now compute `variationPathKey` incrementally
for same-node reads and direct-child moves in the same immutable/C-only context.
One weak checkpoint holds the selected node, depth, game, key and fork count;
no ancestor arrays or historical records are cached. Backward/branch jumps, game
switches, non-comment edits and imports retain the original full-path calculation.
The exported signature, key strings, row bounds/collapse and UI cache policy are
unchanged. No public API/schema, DB, dependency, hygiene or CI/runner changes.

Owning contracts: [public API](docs/sdk/public-api.md) and
[performance evidence](docs/engineering/03-performance-budget.md#incremental-variation-fork-path-keys).
On Bun 1.4.4 / Windows, a 5,000-move linear record followed across 5,001 states
produces identical empty keys while parent `children` reads drop from 25,005,000
to 5,000. New tests bound linear work and cover repeat reads, nested forks, old
states, interleaved controllers, games, C-only replacement of child objects,
comment batches/Undo/Redo, branch removal/Undo/Redo and same-ID imports. The full
SDK suite passes 321 tests / 20,547 assertions. Broader root `check`, packed
consumer and other browser-engine/device checks are skipped for this internal
projection change; SDK/adapter/example builds and the existing focused tree
browser route cover the actual consumer behavior.
Types, lint, formatting, module boundaries and docs checks pass. Windows Chrome
156 focused tree smoke passes keyboard focus, bounded tail rows, game/record/
language changes, comment Undo and export/reopen. No new browser route is added.

## Comment-Only Live-Board Paint Retention

After a completed paint, unpinned record boards retain their SVG on validated
C-only replacement at the same node/game/import generation. The existing weak
comment-only provenance key proves all display properties are unchanged. The
current frame, input cancellation/preview cleanup, animation and announcements
still refresh. Pinned/controlled behavior, non-comment redraws, navigation,
import and explicit presentation updates are preserved; no extra record cache
or public API/schema, DB, dependency, version, hygiene or CI runner change.

Owning contracts: [public API](docs/sdk/public-api.md) and
[performance evidence](docs/engineering/03-performance-budget.md#comment-only-live-board-paint-retention).
The new comment-paint scenario extends the existing hover/full browser routes.
Windows Chrome 156 on a 5,003-node selected path with move numbers, variation
hints and a comparison reference measured 20 comment edits: SVG element creation
2,740 -> 0; direct root replacement 20 -> 0; surface/stone identity retained.
Retained markup matches forced fresh painting. Comment Undo/Redo, cross-game
batches, child comment/fork hints, navigation, marker invalidation, option
rotation, size imports and same-board MN imports are checked. Full SDK tests
pass 318 tests / 17,458 assertions. Broad root `check`, packed consumer and other
engine/device runs are skipped for this internal DOM-only optimization.
SDK/adapter/example builds, types, lint, formatting, module boundaries and docs
checks pass. Chrome hover/comment, animation, touch and comparison routes pass,
including pending keyboard ink cancellation and active touch/magnifier cleanup.

## Comment-Only Move-Number Reuse

Validated single/batch comment commits now share an opaque weak numbering key.
Same-node projections reuse an isolated map/counter; direct-child checks use IDs
across comment-only node replacements. All candidate validation, preview ownership
and freshness checks, non-comment/import invalidation, selected-path fallbacks and
independent old frames are retained. Tokens contain no record/history references.
Owning contracts: [public API](docs/sdk/public-api.md) and
[performance evidence](docs/engineering/03-performance-budget.md#comment-only-numbering-reuse).

Focused cases cover a 5,003-node legal opening/pass path (initial 5,003 numbering
calls; each comment and comment Undo/Redo zero; next step one), batch comments
across branches/games, replaced child objects, delayed frames, defensive map
isolation, setup removal, MN imports with identical board/node IDs and stale or
foreign previews. The complete SDK suite passes 318 tests / 17,458 assertions.
No public API/schema, DB, dependency, version, hygiene or CI runner changes.
Broad root `check`, packed-consumer and other engine/device runs are outside
this internal cache change; targeted build, type/lint/docs and playback regression
checks cover its implementation and existing consumer behavior.
Windows Chrome 156 playback smoke passed (speed/pause/end, keyboard guards,
import/SGF preservation and six consumer lifecycles); SDK/adapter/example builds,
typecheck, lint, module boundaries and docs checks passed. The private token
module is classified as headless in the existing boundary map; no rules are relaxed.

## Selected-Path Scoring Replay

Manual scoring now materializes just the selected game's ancestor prefix through
a shared, immutable example helper also used by Studio puzzle drafting. All
ancestor properties/raw escapes are preserved, selection identity is checked,
and the temporary locator is rebased to game zero/single-child indices. Source
collection validation, temporary SGF validation, rule-preset replay, AGA pass
prisoners, historical move behavior and auxiliary-controller disposal are retained.
The live Position, source selection/history/baseline and scoring cache/confirmation
behavior are unchanged. No public SDK API/schema, DB, dependency, version, hygiene
or CI configuration change; focused cases extend existing test/browser routes.

Owning contracts: [public API](docs/sdk/public-api.md),
[specification](docs/product/02-spec.md), [puzzle authoring](docs/sdk/studio-puzzles.md)
and [performance evidence](docs/engineering/03-performance-budget.md#selected-path-scoring-reconstruction).
Focused tests compare complete old/new Positions and score reports for every
preset across roots, captures, passes, setup/turn resets, historical occupied-point
replacement, branches and multiple games. They check marks/adjustments, raw
properties, source/checkpoint identity, stale-path and semantic/limit rejection,
and disposal on success/failure. Existing puzzle-draft/scoring/result tests are
retained. Windows Chrome 156 scoring/result smoke passes with the new 20,000-move
collection case, all presets, manual marks, mobile touch, preview preservation
and explicit undoable RE confirmation. Browser timing is not claimed.
The focused run passed 19 tests / 462 assertions; types, lint, example/adapter
builds, boundaries and docs passed. The separate Chrome puzzle-authoring route
also passed after sharing the prefix helper. Full root `check`, installed-package
and other browser-engine/device checks are skipped for this example-only change;
public SDK sources/exports and package formats are unchanged.

## CLI Deep Tree Response and Output Ordering

Compact CLI JSON now uses an explicit frame stack rather than recursive object
serialization, preserving the nested `games` response and existing JSON field
order/escaping/omission semantics. File-producing commands prepare their final
response before atomic publication. The exact prepared response is then written
to stdout; there is no second fallible tree traversal after the save. Diagnostic
reports still save on SDK failure, and existing file/alias protection and exit
codes remain unchanged. This does not promise transactional stdout delivery.
Owning CLI contract: [CLI guide](packages/cli/README.md).

Focused tests compare ordinary responses with native JSON.stringify, check shared
references/cycles/BigInt, assert zero save calls on serialization failure, and run
the current CLI source on Node with 2,000 moves and the 50,000-node SGF maximum.
They inspect actual saved bytes, nested trees, force replacement, inspect --tree,
default omitted trees, invalid SGF and input-file protection. Existing I/O cleanup,
diagram checks passed. The SDK-wide/focused CLI run passed 330 tests / 17,547
assertions; installed-package CLI passed 441 checks on Windows Node 24.14.0.
CLI/SDK builds, root types, lint, formatting, boundaries, docs and security file
signals passed. Full root `check`/framework consumer builds are not rerun for
this parser/CLI scope; existing relevant validation was retained. No public SDK/API/DB,
dependency, version, hygiene or runner configuration change; tests join the
existing scripts test glob. Browser/physical-device checks do not cover this
terminal-only change and are not rerun.

## SGF Rendered Annotation Bounds

The existing collection-wide expanded-point budget now also charges each label
and line/arrow entry. A node may contain at most 4,096 classic marker points,
labels and connections combined. Rectangles charge their expanded area, and
duplicate label coordinates reject with a property diagnostic. Text and byte
imports use the same validation; neither imports nor edits truncate annotations.
No SDK signature/schema, DB, dependency, version, hygiene or runner change.
Owning contracts: [public API](docs/sdk/public-api.md) and
[product specification](docs/product/02-spec.md).

Focused regressions cover exact 4,096/4,097 bounds, mixed annotation kinds,
collection budgets across games/nodes, original coordinate/duplicate/direction
checks, 32-bit coordinate boundaries, 100,000-entry label/arrow inputs, canonical
round trips and rejected import/edit retention of source escapes, selection,
dirty state, checkpoint and Undo/Redo. Existing SGF/controller/checkpoint/automation
tests passed: 66 tests / 4,953 assertions, plus types, lint, boundaries and docs.
Browser timing and broad packaging checks are not claimed
for this headless input-validation change.

## Studio Puzzle Authoring Integration

The board/header menu opens a localized authoring dialog directly. It owns a
bounded draft, position preview and optional interactive puzzle widget. Explicit
outcomes/replies, exclusions, text feedback/hints, trial restart and JSON download
reuse the existing puzzle semantics. Closing/source replacement releases the
draft and views; late submissions and older queued close events cannot affect a
fresh draft. Export never acknowledges the source SGF dirty baseline.

Owning contracts: [Studio puzzles](docs/sdk/studio-puzzles.md),
[product specification](docs/product/02-spec.md),
[public API](docs/sdk/public-api.md) and
[follow-up plan](docs/engineering/35-sdk-follow-up.md).
No SDK API, DB/storage schema, dependency, version, hygiene or CI workflow change.
The existing browser runner gains a focused `--puzzle-author-only` route and
includes the same scenario in desktop smoke. Source artifacts remain ignored.

Focused unit/SDK puzzle/runner tests passed: 22 tests and 810 assertions.
Root typecheck, lint, formatting, boundaries (no size candidates), documentation
(151 documents / 768 links), security file signals and example builds passed.
These cover conversion and every twelve-locale field/action/error.
Windows Headless Chrome 156 checks direct discovery from both menus, explicit
grades/replies without inference, correct/incorrect trials and restart, downloaded
JSON playback through PuzzleSession, byte-identical source export, retained
dirty status, all-locale authored-text/progress preservation, 390px layout,
Escape/focus, stale-source revocation and close/reopen ordering.
Desktop/mobile screenshots are inspected under `output/playwright/`.
The existing menu smoke also passed with the added direct action, all twelve
menu locales at 320/1440px, modal launch/close/focus and retained editing controls.
Full `check`, packed-consumer, other engines and physical-device checks are not
rerun for this Studio-only integration; SDK exports and package artifacts do not
change. Existing focused SDK puzzle tests remain selected for semantic coverage.

## Studio Puzzle Draft Conversion

The Studio consumer projects a selected immutable node and its descendants into
the existing puzzle format, with owned explicit grades/replies and a pruned SGF
prefix that preserves the selected game's history and unknown properties.
Annotation-only nodes are not passes, setup branches are blocked unless excluded,
and canonical PuzzleSession validation retains strict legality and reachability.
Input tree/metadata/text/output bounds reject rather than truncate. No public SDK
API, controller history, DB/schema, dependency, version, hygiene or CI change.
Owning conversion contract: [Studio puzzles](docs/sdk/studio-puzzles.md).

Focused tests cover JSON/session replay, correct/incorrect paths, explicit reply
reachability, terminal pruning, annotation/setup handling, historical illegal
colors/occupied points, passes, other-game selection, source identity/SGF
preservation, preview positions and limits. The authoring UI/browser evidence
will be recorded with its separate integration increment.

## CLI SVG Diagram Output

The additive `diagram` command accepts exactly one bounded SGF or external
snapshot input, optional SVG-options JSON and explicit game/child-path selection.
SGF defaults to mainline end and imports once. Historical replay semantics remain
the controller's, including self-capture and occupied-point replacement. A
temporary controller is disposed in finally. Successful stdout is one JSON
envelope containing SVG or an atomically saved output path; source/options files
are protected even with force, and rejected rendering leaves no partial output.
Invalid null/scalar SVG settings are rejected instead of silently defaulted.
Missing optional SDK diagram capability reports safe guidance while existing CLI
commands continue to run; no peer/version/publication claim is expanded.

Passed on Windows/Bun 1.4.4/Node 24.14.0: 41 focused tests / 474 assertions,
SDK/CLI builds, typecheck, lint, formatting, boundaries, docs (150 documents / 761
relative links), and file/permission signals (539 files; not a full security scan).
The installed Node CLI passed 441 checks, retaining prior command coverage and
adding mainline/root/fork/collection selection, snapshot/SGF stdin, options/text,
output replacement/input preservation, structured errors, byte-limit rejection
and an isolated SDK export-capability downgrade with restoration. SDK installed
declarations/SSR/classic and Chrome 156 SVG/PNG/pixel-parity evidence is recorded
below. Full `check`, other engine/device matrices and publication were not run;
focused checks cover the changed API, rendering, I/O and ownership boundaries.

Owning contracts updated: product specification, public API/diagram/automation
guides, package READMEs and SDK follow-up plan. The public SVG API, CLI command and
focused browser route are additive. DB/storage, dependencies, versions, repository
hygiene and CI jobs are unchanged. All commits remain local on main; no push.

## DOM-free SVG API

`renderDiagramSvg` is an additive root/classic/selective `diagram` export for a
controller state, rules Position or controlled BoardSnapshot. The mounted and
headless renderers share static primitives, dimming, move-number projection and
export dimension policy. Snapshots retain their input limits, selected-path SGF
budgets and an independent 8 MiB UTF-8 output cap. Authored XML text is escaped;
no DOM shim, external asset, mutable global counter or retained record is added.

Passed on Windows/Bun 1.4.4/Node 24.14.0: 36 focused tests / 421 assertions,
typecheck, lint, module boundaries, SDK/framework/example production builds and
installed SDK declarations/entrypoints/classic checks. The headless declaration
consumer compiles without DOM libraries; runtime getters reject any document,
window, DOMParser or XMLSerializer access. Chrome 156 `--diagram-only` preserves
existing standalone SVG/PNG, texture, text, dimension, encoding-failure and
cancellation checks, plus exact canvas pixel parity for rectangular rotated/
reflected annotated positions with unrestricted, partial and empty visibility.
Empty masks retain the background/edge coordinates, matching mounted boards.

Owning contracts: product specification, public API and diagram guide. API and
package export lists are additive; module classification gains pure primitives
and diagram modules, and the existing browser runner gains one focused route.
DB/storage, dependencies, version, repository hygiene and CI jobs are unchanged.
Full test/browser/device matrices are not rerun for this bounded export addition;
other engines and physical devices remain unverified. This one-position API does
not claim batch pages, numbering resets or replay footnotes. No push/publication.

## Explicit Studio Scoring Result Confirmation

Studio opts in to a consumer-owned confirmation that displays old/new RE, used
komi and manual-status/pass warnings. Only an accepted current preview calls the
existing setGameInfo API with RE. Default callers remain preview-only; calculation,
Cancel/Escape and stale native-close events cannot save. Changes to the source,
selected game/node/tab or scoring options revoke approval. Temporary dead/seki
marks, komi and live rules are not persisted. Closing/disposal releases preview
snapshots and confirmation listeners. A pure result formatter preserves draws and
finite tiny scores without exponent-form SGF numbers.

Passed on Windows/Bun 1.4.4: typecheck, lint, the five focused unit files for
game information/scoring/result formatting/locale/browser options (21 tests,
729 assertions), example production build and existing Chrome 156 scoring smoke
extended with a separate confirmation scenario. Original preview/group/preset,
adjustment, touch, lifecycle and unchanged-source assertions remain intact.
New browser checks cover old/new results, Cancel, atomic Undo/Redo, draws,
unchanged stored komi, other-game/tab isolation, changed options, late approval,
queued close/reopen, all twelve locales and the 390px Korean confirmation.
Downloaded before/after SGF differs only in the selected game's RE. The Korean
mobile confirmation was visually reviewed. Full browser/framework matrices and
physical devices are outside this bounded consumer change. SDK API, DB/schema,
dependency versions, repository hygiene and CI jobs are unchanged; the existing
scoring runner scope includes the new scenario. No automatic version bump or
publication is included. Owning contracts: product specification/public API guide.

## Studio Game Information Editor

Studio's localized six-field dialog uses the existing public game-information
API. Only fields changed from the opening snapshot are submitted; unchanged legacy
dates/results and absent komi remain untouched. One successful save is one Undo
unit. Cancel/Escape, record/game/tab replacement and selection changes revoke the
snapshot, including native-close/tab-switch ordering before queued close events.
Modal keyboard interaction cannot invoke Studio's global Undo shortcut.

Passed: typecheck, SDK game-information/locale/browser-option tests (14 tests,
638 assertions), SDK/adapters/example builds, focused Chrome 156
`--game-info-only` smoke, lint, documentation links and repository boundaries.
The browser scenario covers no-ops, invalid leap dates, atomic Undo/Redo, literal
authored input in all twelve languages, export/reopen, other-game/unknown-property
preservation, late submissions and a 390px Korean dialog (visually reviewed).
Existing SDK tests cover checkpoint restoration. Full browser/framework matrices
and physical devices were not rerun for this consumer-only increment. Public SDK
API signatures, DB/schema, dependencies and CI jobs are unchanged; no version bump
or publication is included. A focused runner scope was added to the existing
browser harness. Owning contracts: product specification and public API guide.

## Single-Priority Refactor: Retain the Board During Ink Preview Updates

Baseline b757185 rebuilt the entire SVG on every active drawing pointermove,
including moves rejected by the existing 0.01-intersection sampling distance.
In Chrome 155, a 19x19 board with 361 setup stones and a 20-step native mouse drag
created 8,280 SVG elements. The controller frame was unchanged during the drag;
the board and preview nodes were replaced while accumulating 21 sampled points.

The board painter now returns its view-owned ink preview. Accepted samples update
that polyline's points through the same helper used for full paints, preserving
its style, transformation and drawing order. Rejected/outside samples skip painting.
Cancellation/limit exhaustion, missing previews and commits retain full-render
fallbacks. Preview references are reset before repaint and on disposal. SVG
element construction changes from O(P*N) to O(N) for P drag steps on an N-element
frame, including initial preview creation. Point-string serialization still costs
O(K) for K retained samples per update, with the unchanged 512-point limit.

The existing ink browser scenario adds the dense native drag, requiring exactly
20 pointermoves, 21 samples, zero SVG creations, retained board/preview nodes and
an unchanged controller frame. Release must commit one stroke and one Undo must
restore the clean record. Existing cancellation, touch, keyboard, transform,
SGF/diagram and framework checks remain in that scenario. A registered
`--ink-only` scope runs this existing scenario independently; parser tests still
reject unknown/duplicate options and now accept the new registered scope. The
full browser suite keeps its original ink call; no CI job/dependency was added.
The owning contract is docs/sdk/public-api.md. Public API signatures, DB/schema,
repository hygiene and package versions are unchanged; no automatic bump applies.

Passed on Windows/Bun 1.4.3: SDK plus browser-option tests (305 tests / 17,438
assertions), typecheck, example/framework builds, focused Chrome ink smoke,
packed SDK consumer/declarations/classic-global smoke, lint, format, boundaries,
docs (147 documents / 750 links), security file/permission signals (520 files)
and git diff --check. The Chrome allocation case passed with zero SVG creations.
Physical devices, other engines and the full browser matrix were not rerun for
this bounded input-rendering change. No end-user latency or total-memory reduction
is inferred from the SVG construction counts.

## Single-Priority Refactor: Pan Touch Aim Without Repainting the Board

Baseline 86a8aab reused SVG content within one rounded target, but still repainted
the full board and cloned its magnifier whenever a drag crossed an intersection.
In Chrome 155 mobile emulation, 20 distinct targets on a 19x19 board with 361 setup
stones created 8,300 SVG elements and cloned 8,200 elements. Each native move was
awaited through its displayed logical target before measuring completion, avoiding
counting an accepted but not yet delivered CDP touch event as processed.

The board painter now owns a transient touch layer at the original drawing order.
The pointer handler updates its retained circle instead of painting the board.
The magnifier retains one patch per fully painted frame, updating its viewBox and
aim-circle center when the target changes. The preview layer is excluded from
clones and diagram exports. Full frame changes still rebuild the patch; outside
targets, cancellation, confirmation, focus, options and disposal keep their prior
paths. A missing touch layer falls back to a full paint rather than reusing a
partially failed render. Private layer references are cleared on repaint/disposal.

The existing native touch scenario checks zero SVG creations and zero cloned
elements across the same 20 target changes, retained board/lens DOM, an unchanged
controller frame and the final target. Lens center/viewBox alignment and exclusion
of transient previews are also checked across crop/rotation/reflection cases.
This is SVG allocation evidence after initial aim, not a physical-device latency
or total JavaScript-allocation measurement. No public API signature, DB/schema,
dependency, version, repository hygiene, runner flag or CI job changes are needed.
The owning contract is docs/sdk/public-api.md; SDK versioning has no automatic bump.

Passed on Windows/Bun 1.4.3: SDK tests (300 tests / 17,286 assertions), typecheck,
example/framework builds, packed SDK consumer/declarations/classic-global smoke,
focused Chrome touch smoke, lint, format, boundaries, docs (147 documents / 750
links), security file/permission signals (520 files) and git diff --check. The
unchanged-target allocation regression, focus-frame invalidation, record-edit
cancellation, localized confirmation, export isolation and framework touch cases
also passed. Other engines, physical devices and the full browser matrix were not
rerun for this bounded change. SVG construction/cloning for P target changes on a
frame with N elements changes from O(P*N) to O(N+P), including initial aim creation;
browser style/layout costs and total JavaScript allocations are not measured here.

## Single-Priority Refactor: Reuse Unchanged Touch Aim Content

Baseline ca4c0ca repainted the entire board and cloned a new magnifier patch on
every touch pointermove, even when the rounded intersection remained unchanged.
In actual Chrome 155 mobile emulation, a 19x19 setup with 361 stones and 20 native
touch moves within the center intersection created 8,300 SVG elements and cloned
8,200 elements. Both board and lens content identities changed. These are DOM
operation counts, not a real-device latency or memory measurement.

The pointer handler now repaints only when the logical target changes; other
movement refreshes the existing touch UI. The lens reuses exactly one patch when
the rendered board's first-child identity and displayed target match. Full paints
replace that child, invalidating the patch even for a focus-only redraw.
Screen position and inherited colors still refresh. Hiding/disposal clears the
cache; target changes, cancellation, confirmation and record edits retain their
existing paths. This does not optimize full paints when the intersection changes.

The existing touch browser scenario adds the measured case, checks exactly 20
pointermoves with zero SVG creations/cloned elements, stable board/lens content,
moving lens position, unchanged controller state and correct target. A same-node
edit must cancel the gesture and clear the patch; a focus event must rebuild it.
Existing locale, crop/transform, cancellation, export, Studio and framework adapter cases
remain in the same scenario. No new runner flag, CI job or dependency was added.
The owning contract is docs/sdk/public-api.md. Public API signatures, DB/schema,
repository hygiene and package versions are unchanged; no automatic bump applies.

Passed on Windows/Bun 1.4.3: SDK plus Studio workspace/draft session/store tests
(329 tests / 17,477 assertions), typecheck, lint, format, boundaries, docs
(147 documents / 750 links), security file/permission signals (520 files),
example/framework builds, packed SDK consumer/declarations/classic-global smoke,
focused Chrome touch smoke and git diff --check. The browser case also verifies
that restoring the shared fixture explicitly discards its authored test comment.
The full browser matrix, physical touch devices and other engines were not rerun;
this is measured SVG allocation avoidance, not an end-user latency claim.

## Single-Priority Refactor: Forced Draft Connection Closure Recovery

Baseline 61d8a1c cached a resolved IndexedDB connection promise until versionchange,
but did not invalidate it when the browser forcibly closed the connection.
An actual Chrome 155 Storage.clearDataForOrigin operation emitted the database's
close event; the following Studio Refresh failed and left the deleted draft's
old option visible. Later requests reused the same closed database rather than
opening a connection. This is an observed recovery failure, not a timing claim.

Successful opening now installs a close handler that invalidates only its own
cached promise. Versionchange shares that identity guard, so a stale old event
cannot evict a newer connection. No event handler opens a connection or retries
an operation: the next explicit storage request opens once and reuses that
connection normally. CAS revision checks, transaction boundaries, limits, schema
and failure codes are unchanged. Reopening does not recover deleted disk data.
The owning contract is docs/sdk/recovery.md; SDK public API, DB/schema, dependency
versions and repository hygiene are unchanged. No automatic version bump applies.

The existing recovery browser scenario now adds a Chromium-only native forced
closure check in an isolated browser context, with CDP/context cleanup in finally.
The app's opening count is exactly two after initial save plus explicit refresh;
the stale listing becomes empty, current comment/dirty work is retained, and the
next edit still fails CAS after database deletion. Explicit Retry then writes
exactly one draft containing the continued edit. Other browser scenarios and
existing recovery coverage remain intact; no new runner flag or CI job was added.
A unit connection fixture also verifies retained reads after closure, no automatic
reopen, reuse after late old events, normal versionchange and terminal store close.
The fixture alone is not native-storage evidence; the Chrome scenario supplies it.

Passed on Windows/Bun 1.4.3: SDK plus Studio workspace/draft session/store tests
(329 tests / 17,477 assertions across 47 files), typecheck, lint, format,
boundaries (zero size review candidates), docs (147 documents / 750 links),
production SDK/adapters/examples build and whitespace checks. Chrome 155 focused
--recovery-only smoke passed all existing IndexedDB, reload, two-tab, quota/cap,
backup, replacement/deletion and locale/mobile cases plus the new closure case.
Unrelated operations/release/CLI suites, packed consumers, adapter SSR, the complete
browser matrix, Firefox/WebKit and hosted CI were skipped for this Studio-only
connection fix. OS/disk failure durability remains unverified. Applied skills:
refactor, bugfix, sdk, test-hardening and Playwright. No push or deployment.

## Single-Priority Refactor: Reentrant Workspace Publication Ownership

Baseline 2f6b9c2 recursively published from observers and from a source's
immediate subscription callback before its unsubscribe handle was installed.
A nested tab switch delivered widths [19, 9, 19] although the active board was
9 lines. Another switch during attachment overwrote the new source's handle;
importing into that now-inactive source changed the active board's draft owner
and generation. Four regressions failed against the copied tracked baseline,
including both notification channels' 20-board chains at callback depth 19.

State publications now drain synchronously using two boolean flags and stop a
superseded batch before its next observer. Changes still precede state observers
for each current batch. Initial source subscription captures state without
publishing until the caller installs the unsubscribe handle. Nested publication
uses O(1) coordinator state without an event-history queue; fan-out remains O(L)
per batch for L observers, while observer call-stack depth no longer grows with
the number of nested switches. Failure redaction/isolation, initial subscription
cleanup, removal/disposal guards and fail-fast preparation hooks are preserved.

The same regressions now pass: the width trace ends [19, 9], inactive edits/imports
deliver no active notifications or owner/generation changes, and both 20-board
chains have maximum callback depth 1. This is deterministic state/ownership/stack
evidence, not a latency or heap-byte measurement. Existing outgoing autosave,
debounce, serial ownership and revision checks also pass. No SDK public API,
DB/schema, dependencies, hygiene or runner commands changed. The owning contract
is docs/product/02-spec.md; no automatic version bump/publication is configured.

Passed on Windows/Bun 1.4.3: SDK plus Studio workspace/draft session/store tests
(328 tests / 17,466 assertions across 47 files), typecheck, lint, format,
boundaries (zero size review candidates), docs (147 documents / 750 links),
production SDK/adapters/examples build and whitespace checks. Chrome 155 focused
--workspace-only and --recovery-only smokes passed, including independent tab
history/export guards, playback, locales/mobile layouts, real IndexedDB, reload,
two-tab ownership, quotas/cap, backups, deletion and replacement guards.
Unrelated operations/release/CLI suites, packed package consumers, adapter SSR,
the full browser matrix, Firefox/WebKit and hosted CI were skipped for this
Studio-only change. Native smoke covers existing end-to-end workflows; nested
callback injection is established by the deterministic unit regressions.
Applied skills: refactor, bugfix, sdk, test-hardening and Playwright.
All changes remain local; no push or deployment.

## Single-Priority Refactor: Fresh Source Capture Before Autosave Flush

Baseline 1bbec9e relied on the autosave observer having marked a source change
before an explicit flush/close. A preceding controller observer can switch tabs
or close the coordinator during the same committed-edit notification. The old
early return then skipped that outgoing checkpoint. Both deterministic regressions
failed with zero saves, despite a successful edit, before the runtime change.

The coordinator now shares one live source/owner synchronization helper between
its subscriber and explicit flush. Flush performs that O(1) snapshot identity
check before its unchanged-capture guard; queued immutable checkpoints, owner
revisions, serial writes and the normal 500ms debounce remain unchanged. Reading
the live facade also avoids adopting a stale notification after a nested switch.
An unchanged source still creates no checkpoint and performs no storage write.
No public signatures/exports, schema, DB, dependencies, repository hygiene or
runner commands changed. The owning contract is docs/sdk/recovery.md; SDK version
remains unchanged under the existing local-patch release policy.

After the fix both outgoing edits reach the injected save sink exactly once;
the switched-to record subsequently saves under a distinct ID without the other
record's comment. Closing cancels the timer and does not produce a duplicate
write. These regressions use the actual workspace/controller/autosave classes
with an injected scheduler and save sink; they do not establish native disk
durability, browser-process termination guarantees or a latency improvement.

Passed on Windows/Bun 1.4.3: SDK plus Studio workspace/draft session/store tests
(324 tests / 17,444 assertions across 47 files), root typecheck, lint, format,
boundaries (zero size review candidates), docs (147 documents / 750 links),
production SDK/adapters/examples build and diff whitespace. Chrome 155 focused
--recovery-only smoke passed with real IndexedDB, reload, two-tab ownership,
quotas/cap, backups, replacement guards, deletion and locale/mobile controls.
No push or deployment. Unrelated operations/release/CLI suites, packed package
consumers, adapter SSR, the complete browser matrix, Firefox/WebKit and hosted CI
were skipped for this Studio-only coordinator fix. Applied skills: refactor,
bugfix, sdk, test-hardening and Playwright. No automatic version bump/publication.

- Status: Active local validation; hosted Linux root/consumer CI passed at `380c7a7`,
  full affected production browser CI passed at `7ecddf1`; executed scope below

## Single-Priority Refactor: Workspace Notification Failure Isolation

The Studio workspace facade forwarded change/state observers without isolating
synchronous exceptions. An earlier failed view observer stopped all later observers, including
DraftAutosave, despite the SDK edit itself succeeding. Both immediate subscription
paths also retained registrations when the initial callback threw, unlike the
underlying SDK controller contract. Rename and close repeated the unsafe change
fan-out. One internal notifier now delivers to independent observers, skips those
removed during delivery and logs only a fixed change/state channel label. Initial
callback errors remove the failed registration and rethrow the original value.
Disposal during a change callback stops subsequent state access. Existing
change-before-state order and fail-fast outgoing-session hooks remain unchanged.
The owning contract is docs/product/02-spec.md. Public SDK signatures/exports, DB
schema, dependencies, repository hygiene, runners and CI are unchanged. Existing
tests gain eight regressions; no timer threshold or automatic retry was added.

Reproduced against 3e5623e on Windows/Bun 1.4.3 with real StudioWorkspace and
DraftAutosave instances, an injected deterministic scheduler and an in-memory save
sink. For each observer channel separately, an earlier observer throws after
registration, setComment succeeds, then the scheduler advances the existing 500 ms
debounce. Before: zero save calls and no checkpoint; both new assertions failed.
After: exactly one save call with the edited SGF, revisioned checkpoint and saved
status. This demonstrates delivery to the existing persistence boundary, not
native IndexedDB durability, power-loss recovery or a latency improvement. Fan-out
remains O(number of observers), with one listener-list snapshot and no retained
error, retry loop, timer or event-history queue.

Regressions cover both channels' autosave delivery and fixed-label logging,
failed-initial subscription cleanup/original thrown-value identity, observers
removed during delivery, rename/switch/close continuation, disposed tab controllers
and disposal during notification without a late read/error. Existing multi-board,
draft ownership, debounce, failure and revision tests remain intact.

Passed on Windows/Bun 1.4.3: SDK plus Studio workspace/draft session/store tests
(322 tests / 17,427 assertions across 47 files), root typecheck, lint, format,
boundaries (zero size review candidates), docs (147 documents / 750 links),
production SDK/adapters/examples build, diff whitespace and Chrome 155
--workspace-only smoke (independent tabs/history, close/export guards, playback,
locales and narrow layouts). Existing assertions checked both downloaded SGF
files retain their independent comments/content. No push or deployment.
Full unrelated operations/release/CLI suites, packed package consumers, adapter
SSR, the complete browser matrix, Firefox/WebKit and hosted CI were skipped for
this Studio-only notification fix; SDK source and package surfaces are unchanged.
Native storage failure/durability and asynchronous observer promise rejection are
not established by the injected failure regressions. Applied skills: refactor,
bugfix, sdk, test-hardening and Playwright. No automatic version bump/publication.

## Single-Priority Refactor: Stable Pinned Board Paint Retention

Pinned boards previously inspected and repainted their entire SVG on every
controller cursor notification, even when both comparison nodes were unchanged.
The board surface now skips that render only for an available, already-painted
record pin with the same immutable record identity, pinned ID and captured import
generation. Accessibility announcement still runs. Requiring the existing paint
layer prevents skipping the immediate subscription's first paint; starting a full
render clears that layer marker so failed paint is retried on a later notification.
All record edits,
missing pins, import generations and explicit presentation updates retain their
normal render path, as do focus/keyboard handlers and all unpinned/controlled
boards. No additional frame, record or position cache is introduced. The owning
contract is docs/sdk/public-api.md. No public signatures/exports, DB, dependencies
or repository hygiene changed. The existing focused/full browser runner includes
one new regression scenario; no new command flag, CI matrix or timing test was
added. SDK version stays unchanged under the existing local-patch release policy.

Measured on Windows Chrome 155/Bun 1.4.3 against ee676ce, with a mounted 19x19
comparison, two early pinned move nodes and 499 following annotation nodes.
One controller.next notification created 265 SVG elements before and zero after.
The createElementNS counter was restored before timing. Two untimed warmup batches
preceded five batches of ten synchronous next calls. Sorted batch samples were
39.3, 39.4, 43.0, 51.5, 63.4 ms before and 21.3, 22.1, 22.1, 24.0, 24.9 ms after;
the median fell from 43.0 to 22.1 ms (about 49%). This measures complete synchronous
command/render work, not browser frame paint, peak memory, cold import or every
device/record. Comparison row projection, summary and announcements still run.
For unchanged pins the SVG paint changes from O(rendered board elements) to zero
element creation/replacement; the complete command retains its other costs.
The profiling callback returned metrics instead of the normal scenario marker,
intentionally stopping the focused runner after capture. The committed scenario
uses the normal marker and has no timing loop/assertion.

The new browser scenario covers initial paint, stable SVG child identity and zero
allocations through forward/backward/root navigation, focus and keyboard cursor,
unchanged diagram export, transform/locale updates, fresh comments, ancestor setup
edits/Undo (including an injected SVG paint failure and subsequent retry), removed
pin/reference and Undo, unpinned selection/import behavior,
same-ID import invalidation and explicit generation rebind, plus disposal.

Passed on Windows/Bun 1.4.3: SDK suite (300 tests / 17,286 assertions across 44
files), root typecheck, lint, format, boundaries (zero size review candidates),
docs (147 documents / 750 links), production SDK/adapters/examples build, packed
public SDK/classic-global/ambient declaration consumers, diff whitespace and
Chrome 155 --comparison-only smoke (new paint-retention scenario plus existing
option-retention/comparison coverage). No push or deployment was performed.
Firefox/WebKit, unrelated operations/release/CLI suites, the complete browser
matrix, adapter SSR and hosted CI were skipped to keep this private rendering
change focused. Those platforms and actual frame-paint/peak-memory gains remain
unmeasured. Applied skills: refactor, sdk, test-hardening and Playwright.

## Single-Priority Refactor: Requested Replay Position Retention

The controller's single FIFO replay cache admitted every intermediate position.
Alternating two distant inspection endpoints therefore evicted each other's
completed positions, even without an edit or navigation. Its existing 128-entry
budget is now split into eight recently requested final positions (refreshed on
direct hits) and at most 120 intermediate positions. Ancestor lookup considers
both caches. Cold replay and all validation remain unchanged. Both caches clear
through the existing index/rule replacement and disposal paths; validated
comment-only edits may retain rule-relevant positions. The owning contract is
docs/sdk/public-api.md. Public signatures, exports, DB, dependencies, repository
hygiene, runners and CI are unchanged; this is a local improvement without an
automatic version bump or publication.

Measured on Windows/Bun 1.4.3 against baseline 87a62c4 using a synthetic 19x19
record with two 2,000-pass branches. Parsing and the first inspection of both
endpoints were excluded. One batch alternated endpoints four times (eight
inspectNode calls): applyRecordNode calls fell from 16,008 to zero. Counting was
removed before timing. After two excluded warmup batches, five sorted batch
samples were 36.8986, 39.0587, 42.4435, 52.4740, 56.8658 ms before and 6.6683,
6.7294, 7.1070, 7.1605, 7.6305 ms after. The median fell from 42.4435 to 7.1070 ms
(about 83%). These are complete SDK inspections in Bun, not browser paint, cold
import, peak memory or all-device results. The synthetic pass-heavy workload does
not establish latency for tournament records. Across K warm alternating lookups,
rule replay falls from O(K * depth) to zero while full path construction remains
O(K * depth). Cache retention remains bounded independently of record length;
evicted endpoints retain the original cold replay cost.

Four permanent regression tests cover differently occupied deep branches, zero
warm replay/no navigation or notification, the combined 128-entry limit throughout
400 moves and complete disposal, setup edits/Undo/Redo/same-ID import,
comment-only position reuse with fresh metadata, and checkpoint rule replacement.

Passed on Windows/Bun 1.4.3: SDK suite (300 tests / 17,286 assertions across 44
files), root typecheck, lint, format, boundaries (zero size review candidates),
docs (147 documents / 750 links), production SDK/adapters/examples build, packed
public SDK/classic-global/ambient declaration consumers and diff whitespace checks.
Existing Chrome 155 --comparison-only smoke passed, including the retained-option
regression. No browser runner or timing assertion was added. Firefox/WebKit, full
unrelated operations/release/CLI suites, the complete browser matrix, adapter SSR
and hosted CI were skipped because this change only affects private controller
position retention. Those platforms and cold/evicted real-record latency remain
unmeasured. Changes are committed locally on main; no push or deployment.

## Single-Priority Refactor: Retained Comparison Selector Options

Every comparison render previously created/replaced both bounded option lists even
when their visible rows were unchanged. The view now compares the complete ordered
ID/label presentation, including selected/unavailable fallback entries beyond the
500-node prefix, before replacing options. Selected values, notes, accessibility,
position differences and truncation text still refresh every render. Only the last
bounded row model (at most 502 string pairs) is retained and cleared at disposal;
no record/state/history cache is added. The Position Comparison public contract
records this ownership. No public signatures/exports, DB, dependencies or hygiene
changed. The existing focused/full browser runner adds one regression scenario;
no new CLI flag, CI matrix, dependency or timing assertion was introduced.

Measured on Windows Chrome 155/Bun 1.4.3, with a mounted 5x5 comparison of a 500-node
linear annotation record, two pinned early nodes and 500 options per pane. The
baseline runtime was df187ee. One controller.next notification created 1,000 option
elements before, zero after. createElement counting was removed before timing.
Two excluded warmup batches preceded five batches of ten synchronous next calls;
medians were 96.2 ms before and 27.5 ms after (about 71% lower). Sorted batch samples:
before 85.0, 94.2, 96.2, 105.6, 116.7 ms; after 21.8, 23.5, 27.5, 28.4, 29.4 ms.
These are complete synchronous command/render batches, not frame-paint latency,
large-board/all-device performance, peak memory or a hosted benchmark. The capture
fixture returned metrics instead of the expected completion marker, intentionally
stopping the focused runner after measurement; final regression execution below
uses the normal completion marker and contains no profiling loop or report.

Row projection/comparison remains O(P) for bounded prefix P. Unchanged presentations
now perform zero option creation/replacement rather than 2P DOM allocations; changed
lists preserve their O(P) rebuild. Permanent browser assertions verify node identity
and focus across navigation, repinning, comment-only record edits and board styling;
locale/message changes, selected values/comments, branch removal/Undo, same-ID
available/unavailable fallback labels, outside-prefix pins, and import reset/disposal.

Passed on Windows/Bun 1.4.3: SDK suite (296 tests / 16,444 assertions), root types,
lint, format, boundaries (no size review candidates), docs (147 documents / 750
links), production SDK/adapters/examples build, packed public SDK/classic-global/
ambient declaration consumers and diff whitespace checks. Focused --comparison-only
passed on Chrome 155, including the new retained-option scenario and the existing
comparison scenarios for pins, highlights, transforms, SVG/PNG, generation/deletion,
locale, lifecycle and framework consumers. Full operations/CLI/unrelated browser
suites, Firefox/WebKit, adapter SSR and hosted CI were skipped for this comparison
DOM-only optimization; no wider latency/browser/device coverage is inferred.
No push, release or deployment ran.

## Single-Priority Refactor: Bounded Indexed Board Snapshot Collections

createBoardSnapshot previously checked host array length and then copied using
Array.from, which follows a host iterator rather than that checked length. On the
b2ea847 runtime, two new finite regression fixtures reproduced accepted snapshots
with 10,000 cells from a six-cell 3x2 input and 10,000 overlays from a one-entry
array (exceeding the 8,192 overlay cap). An empty iterator could also hide sparse
or invalid indexed data. A nonterminating iterator would prevent synchronous
completion; no infinite fixture was executed.

The shared collection reader now captures length once, verifies a nonnegative safe
integer and the existing maximum/exact cell count, and copies only own indexed
entries into an SDK array. Both cells and all seven optional top-level collection
fields use it. Invalid holes fail before publication; color/geometry/uniqueness,
ink, text/color/opacity and aggregate ink checks remain. Host hooks are never used
to enumerate these top-level collections; nested item validation remains owned by
its existing domain validators. Host getters/proxies are not sandboxed. The
controlled-board contract records this boundary. No public signature/entrypoint,
DB, dependencies, hygiene or runner policy changed.

Copying now takes O(L) work/space for the captured length L within each existing
cap, rather than O(K) for arbitrary iterator output K. The two finite fixtures
copy 6/1 entries instead of 10,000 each and invoke no host iterator. No latency,
peak-memory or browser responsiveness measurement is claimed. Regression cases
cover every collection's max+1, negative/fractional/nonfinite proxy lengths before
indexed reads; hidden holes/undefined; changing source/length with each color read
once; exact maximum accepted sizes; and throwing iterator/map/species hooks.

Passed on Windows/Bun 1.4.3: snapshot tests (23 tests / 181 assertions), full SDK
suite (296 tests / 16,444 assertions), typecheck, lint, format, boundaries (no size
review candidates), docs (147 documents / 750 links), production SDK/adapters/
examples build, packed public SDK/classic-global/ambient declaration consumers
and whitespace checks. The existing focused --controlled-only production browser
suite passed on Chrome 155: common surface, disposal ownership, all four native
consumers (vanilla/React/Vue/Svelte), host accept/reject, lifecycle, SVG/PNG and touch
confirmation. No runner/CI configuration or timing thresholds were changed.
Full operations/CLI/unrelated browser suites, Firefox/WebKit and hosted CI were
skipped for this common snapshot boundary change; the native consumer scope does
not establish wider device/browser coverage. Existing SDK-side copying is bounded,
not arbitrary execution inside host getters/proxy traps. No push, release or
deployment ran.

## Single-Priority Refactor: KataGo Pending Request Ownership

KataGoProvider previously validated/encoded a request snapshot but retained the
host request wrapper in its pending lease. Changing its ID after send made take()
look under a different map key; final/error/cancellation/disconnect/disposal paths
could not release the lease, settle its promise or unsubscribe cancellation. A
maxPending=1 provider then had no usable capacity, even after explicit cancellation.
The provider now captures identity, exact SDK-issued immutable context and scalar
limits before host cancellation/transport callbacks. Encoding, routing, decoding,
cleanup and scoped termination share this frozen SDK-owned snapshot. The protocol
encoder/decoder reuse the same internal capture helper; caller objects are not
frozen. The KataGo integration contract records this lifetime ownership. No public
signature/entrypoint, DB, dependencies, hygiene or runner policy changed.

The new six independently reported regression cases were run against the actual
8162718 runtime: all six failed (final response rejected; the other five retained
one cancellation listener after their terminal event). Restoring the fix makes
all six pass, verifies promise settlement and zero retained cancellation listeners,
checks original-ID/turn termination, and reuses the sole pending slot and original
ID after each non-disposal terminal path. No elapsed-time assertion or timeout
increase was introduced. Separate subscription/transport reentrancy cases make
host accessors throw after the callback and verify all seven request/limit fields
are read exactly once. One constant-size wrapper and limits copy per submission
replace host-owned references; the immutable context graph is shared, not cloned.
This is resource/correctness evidence, not a latency or RSS benchmark.

Passed on Windows/Bun 1.4.3: all 23 KataGo tests (278 assertions), the full SDK
suite (276 tests / 16,291 assertions), typecheck, lint, format, boundaries (no size
review candidates), docs (147 documents / 750 links), production SDK/classic build,
packed public SDK/classic-global/ambient declaration consumers and diff whitespace
checks. The new eight cases use explicit callbacks/promises, not real timers or
an engine. Full operations/CLI/adapter/browser suites, actual KataGo execution and
hosted CI were skipped for this headless request-ownership change; wire fields,
transport ownership and host-owned deadline policy are unchanged. Existing live
engine evidence is historical, not a claim that this round executed it. Broader
physical-transport scheduling is not measured. No push, release or deployment ran.

## Single-Priority Refactor: Export-Local Texture Paint Lookup

Diagram serialization previously queried all defs > pattern descendants and
allocated/searched their array for every texture paint. It now creates one lazy,
invocation-local ID index, preserving the first document-order element for duplicate
IDs. Pattern ID/child structure and absolute/local external-reference validation
still run for every referenced paint; no index survives export. A plain-color
diagram never scans texture definitions. The Position Diagrams public contract
documents this policy; no public signature/options/schema, DB, dependencies,
repository hygiene or runner policy changed.

On Windows Chrome 155, a mounted 52x52 controlled board with 2,704 alternating
textured stones and 3,023 SVG descendants issues 2,704 definition queries at
baseline `9fbdff4`, versus one after the change. Counters are restored before
timing. With two excluded warmups and five full exportSvg samples, median execution
changes from 251.7 to 91.2 ms. Baseline samples are 210.9/240.1/251.7/262.0/265.3 ms;
changed samples are 86.7/89.2/91.2/99.5/109.6 ms. These are production-browser
measurements of complete SVG serialization, not PNG encoding, download/transport,
release guarantees or estimates for all board sizes.

For S paint references and P pattern definitions, the old code executes S DOM
queries plus O(S*P) array search/copy work. The new code executes one query plus
O(P+S) expected Map work and O(P) extra index storage. There is no persistent cache.
Computed-style inspection, SVG cloning/sanitization and raster validation remain.

The permanent 19x19 regression runs in focused texture and full browser smoke,
without repeated timing loops or timing assertions. It checks all 361 textured
stones, one scan per export, fresh lookup after a definition is replaced, first
match rejection for invalid duplicate IDs, external paint rejection without network
I/O, and zero scans after textures are disabled. Existing texture smoke checks real
PNG pixels, eight transforms, captured PNG state, cleanup and four consumers.

Passed locally: production SDK/adapters/examples builds, Chrome focused texture
smoke (new paint lookup regression and existing SDK/vanilla/React/Vue/Svelte cases),
SDK tests (268 / 16,227 assertions), packed public SDK/classic-global/declaration
consumers, typecheck, lint, format, module boundaries and docs. Firefox/WebKit,
the full browser/operations suites and hosted CI were skipped in favor of affected
export/texture paths. No equivalent timing claim is made for untextured/smaller
boards. The existing browser runner gains only the focused/full regression call;
no new scope, timing assertion, benchmark loop or runner dependency remains.
No push, release or deployment ran.

## Single-Priority Refactor: Allocation-Free SGF Dimension Validation

SGF size projection previously called createPosition solely to validate two
dimensions. Every header inspection allocated/froze a board, counters and rule
state. The core constructor and SGF projection now share a private pure integer
dimension check; existing defaults, validation order, RangeError/SGF diagnostics
and actual replay position creation stay unchanged. The Public API and ADR 0005
record this ownership split. No public signatures/exports, schema, DB, dependencies,
repository hygiene or runner policy changed.

The module-boundary registry classifies the new internal dimension policy as core;
existing core/headless/browser dependency restrictions remain enforced.

Windows/Bun 1.4.3 measurements use 10,000 valid 19x19 root-only games (90,000 input
characters). A C-only candidate replaces the first root and shares all other roots.
At baseline `01dcd9b`, parsing creates 10,000 throwaway Positions (3,610,000 board
cells), and exact dirty comparison creates 20,000 (7,220,000 cells); both counts
are zero after the change. Real initialRecordPosition still constructs one position.
Dimension validation after numeric decoding changes from O(B) work/temporary space
to O(1), for B board cells; header-string decoding, parser semantics and the rest
of dirty comparison remain necessary. Cell counts describe cumulative allocation,
not peak heap or retained/RSS memory.

With call spies removed, two excluded warmups and five timed samples per operation,
parse median changes from 995.9191 to 68.3491 ms; dirty comparison from 1769.1402 to
5.3295 ms. Baseline parse samples: 967.1681/983.7573/995.9191/998.5333/1075.7845 ms;
changed: 64.4603/67.1339/68.3491/71.9632/73.5783 ms. Baseline comparison samples:
1764.2281/1768.7634/1769.1402/1777.0316/1778.1577 ms; changed:
4.7487/4.8446/5.3295/5.5723/6.0852 ms. These are local headless source measurements,
not browser, CLI startup, transport or release latency guarantees.

Four regressions cover 64 square/rectangle boundary pairs, default/leading-zero
sizes, core invalid-number and validation-order checks, exact invalid SZ diagnostics,
the 2,704-point expansion limit, zero temporary construction during collection
parse/shared-root comparison, and preservation of real replay board construction.

Passed locally: SDK tests (268 tests / 16,227 assertions), production SDK/CLI builds,
installed packed CLI (298 checks), packed public SDK/classic-global/declaration
consumers, typecheck, lint, format, module boundaries and docs. Browser, adapter UI,
unrelated operational suites and hosted CI were skipped for this headless-only
change. Large multi-game collections are the measured workload; no comparable
speedup is claimed for ordinary single-game files. No push/release/deployment ran.

## Single-Priority Refactor: Controlled-Board Source and Disposal Ownership

Controlled-board configuration now keeps the checked snapshot instead of the raw
host input. Disposal replaces wrapper state/frame with a private 2x2 empty display
and drops configuration callbacks before surface cleanup. Existing operation guards,
idempotence, atomic update rollback and externally owned state/callbacks remain
unchanged. The Controlled Board API guide and ADR 0012 own this lifecycle policy.
No public API/schema, DB, dependency, hygiene or runner-policy change is introduced.

A Chrome 155 production-browser regression keeps eight view handles alive: four
live views with otherwise unreferenced source inputs and four disposed views with
host callbacks. Each source/callback owner carries a synthetic 4 MiB ArrayBuffer
(32 MiB total). Four CDP forced-GC turns separated by JS tasks leave eight live-input
weak targets and 20 closed-view weak targets reachable at baseline `12ea241`;
the corrected source leaves zero in both categories. The 28 targets count input
objects, buffers, callbacks, owners and normalized snapshots, not heap bytes.
The buffer objects become collectible; no process RSS/peak-memory claim is made.
Hosts deliberately retaining their own snapshots or callbacks keep them usable.

The regression checks continued live rendering/intention keys after input collection,
all post-disposal guards, duplicate disposal and disposal from within an intention.
It runs in Chromium focused controlled smoke and the existing memory scope; other
engines retain their functional coverage without requiring CDP. No new CLI option,
test runner, background process or dependency was added.

Passed locally: SDK tests (264 tests / 16,043 assertions), production SDK/adapters/
examples builds, Chrome focused controlled smoke (new GC regression plus common
surface and vanilla/React/Vue/Svelte consumers), packed SDK/classic-global/types,
packed React/Vue/Svelte types and SSR, typecheck, lint, format, boundaries and docs.
Firefox/WebKit, full memory/operations suites and hosted CI were skipped in favor
of the affected Chromium ownership/consumer paths. Remaining measurement limit:
GC reachability does not establish process RSS or total detached-DOM memory.
No push, release or deployment was performed.

## Single-Priority Refactor: Request-Local Legal-Point Reuse

Record automation now owns a single-entry legal-point memo for the duration of
one isolated request. Only the same immutable Position reuses core validation;
changed turn, ko/history or replayed position recomputes. Every query still charges
its full board-area budget before semantic work. Per-query arrays and point objects
remain separate and mutable; no cache, controller or Position escapes in results.
The Automation SDK guide and ADR 0013 document this execution policy. There is no
public signature/schema, DB, dependency, repository hygiene or runner-policy change.

On this Windows/Bun 1.4.3 machine, a 9x9 empty record with 100 consecutive queries
uses 81 core play calls, versus 8,100 at baseline `03bad13` (99% fewer). With spy
instrumentation removed, two excluded warmups and five sorted whole-API execution
samples, the median changes from 195.4357 ms to 3.8348 ms. Baseline samples were
194.3665/194.8243/195.4357/196.0766/196.2570 ms; changed samples were
3.6265/3.7917/3.8348/4.8205/8.9910 ms. These are developer-machine headless API
measurements, excluding CLI startup, transport/JSON serialization, browser and
release timing. They are not latency guarantees or timing assertions.

For q queries of one unchanged B-cell Position with L legal points and per-play
cost C, core validation falls from q*B calls to B calls; execution is O(B*C + q*L)
instead of O(q*B*C). The extra memo holds at most B points and one Position reference;
output copying remains O(q*L). Position changes intentionally invalidate reuse.

Five regression tests cover exact call counts, row order, independent output
mutation, separate requests, comment-only reuse, same-board pass/turn changes,
Undo, failed-request isolation and the unchanged 8,192-cell cutoff (102 queries
on 9x9 still fail at operation index 101 without partial SGF/results).

Passed locally: SDK tests (264 tests, 16,043 assertions), typecheck, lint, format,
repository boundaries, docs links, production SDK/CLI builds, installed packed CLI
(298 checks), and packed public SDK/classic-global/declaration consumers. Browser,
adapter UI and unrelated operations suites were skipped for this headless-only
change. Cache reuse is deliberately limited to exact identity, not every equivalent
position. No hosted CI, push or deployment was run.

## Single-Priority Refactor: Provider Result Array Validation

Analysis result normalization now decodes candidate/PV/ownership arrays with one
bounded indexed helper instead of provider-owned map/includes dispatch. It samples
length once, rejects missing/undefined own indices, invokes only SDK decoders and
publishes SDK-owned frozen values. Ownership envelope data and each point's x/y
scalars are sampled once. Candidate uniqueness/legality, finite metric ranges,
ranking/score-loss calculation, exact board-area ownership, per-PV bounds and the
8,192-move aggregate PV cap remain enforced. ADR 0009 and the Analysis API own this
clarified boundary; no provider/request/result signatures changed.

Paired source execution against `d8cb711` reproduced three malformed payloads:
an off-board candidate/negative rank whose map replaces validation; 25 NaN ownership
values whose map returns only one NaN; and a one-hole candidate array whose includes
returns false. Baseline accepted all three; the changed source rejects all three
as invalid-result. Valid indexed arrays with throwing map/includes/iterator/species
hooks are accepted without invoking those hooks. A 25-cell valid ownership vector
requires 25 indexed reads rather than the baseline's 50 (includes plus map).

Five new headless regression tests cover those bypasses, valid hostile-method arrays,
immutable output/input isolation, bounds before indexed reads, single-read envelope/
length/coordinates, and PV totals 8,191/8,192 accepted versus 8,193 rejected before
the excess PV is read. Existing plus new SDK tests passed: 259 tests / 15,916
assertions across 41 files. Production SDK/adapters/examples build and Chromium
analysis smoke passed (metrics/PVs/ownership, keyboard/touch, freshness, manual JSON,
source preservation and lifecycle). Typecheck, packed public/classic SDK consumer,
lint, format, repository boundaries and docs (147 documents / 750 relative links)
also passed. Other browser engines, full CLI/release and broad memory/performance suites
are skipped because this is one headless result-boundary fix. Remaining limit: this
does not establish transport/provider correctness or whole-browser latency.
No public API/DB, dependencies, version or hygiene changes. No runner flags, CI jobs,
timeouts or timing thresholds changed; no remote operations.

## Single-Priority Refactor: Studio Selected-Parent Lookup

Studio now resolves the promotion button's parent from the selected immutable
game/path instead of a full-tree DFS on every state notification. It does not
replay boards, mutate records or retain a second index/cache. SDK signatures and
rules are unchanged. The owning consumer boundary is clarified in ADR 0003;
fixture/method/limits are in `docs/engineering/17-browser-performance-evidence.md`.

Against `d888a81`, a valid 50,000-node fixture with a depth-3 selection and a large
unrelated branch required 49,999 DFS node visits versus 2 selected-ancestry ID
comparisons. Windows/Bun source lookup medians were 9.99969 ms versus 0.00012839 ms
(less than 0.001 ms). Seven batches followed 15 excluded warmups; old/new batches
contained 100/10,000 queries. This excludes controller construction/replay and UI
work; it is not an end-to-end browser latency claim or a timing assertion.

Parent/assessment/workspace unit tests passed: 13 tests / 77 assertions, covering
root/game/fork boundaries, no unrelated traversal or board replay, current record
after edits/undo/reorder, and 10,001-node iterative ancestry. Production SDK/adapters/
examples build and Chromium variation-tree smoke passed, including the new root,
primary/secondary branch and continuation promotion-button assertions. Typecheck,
lint, format and repository boundaries passed; documentation links were checked.
Other engines and the full release/CLI/memory/performance matrices are skipped:
this change only derives one Studio button state and narrow coverage exercises it.
Remaining risk: wide selected sibling lists still take linear comparisons, and
source microbenchmarks do not predict whole-browser latency. Public API, DB,
dependencies, version and repository hygiene are unchanged. An existing browser
scenario gains functional assertions; runner flags, CI jobs and timing gates do not
change. No remote operations.

## Single-Priority Refactor: Puzzle View Definition and State Ownership

Puzzle presentation now selects locale/messages, board options and the event
callback instead of retaining its original definition/SGF or a generic session
option. Disposal clears callback/options/messages, last state/failure, display SGF
and subscription closures. A reentrant event callback may dispose the view without
the subsequent feedback report reading cleared state. Owned sessions are disposed;
borrowed sessions and host-held immutable snapshots retain their ownership.

Against `c44ed53`, paired Headless Chrome 155 source modules retained four live and
four closed handles per version. Each definition held a 19-node, 1,080,098-byte ASCII
SGF and a two-node answer tree. After four forced-GC event-loop turns, live-view
definitions/answer arrays and closed-view definitions/answer arrays/states each
fell from four to zero. This is object reachability evidence, not total heap bytes
or production GC timing. Method and limits are recorded in
`docs/engineering/22-browser-memory-lifecycle-evidence.md`; lifecycle ownership is
clarified in `docs/adr/0008-curated-puzzle-authoring-and-session.md`.

SDK/adapters/examples build and Chromium puzzle smoke passed, including the new
GC regression and existing authored answers/responses, hints, keyboard/touch,
localized labels, diagrams and owned/borrowed lifecycle. The new probe also checks
post-GC live solving/export, host snapshots, reentrant disposal, repeated close and
rejected closed update/SVG/PNG calls. SDK and browser-option unit tests passed:
259 tests, 16,037 assertions. Typecheck, packed public/classic SDK consumer,
lint, format, repository boundaries and docs (147 documents / 750 relative links)
also passed. Other browser engines, full release/CLI and the older memory matrix
were skipped because this change is confined to common Puzzle view ownership.
No public API signatures/DB, dependencies, hygiene, version or CI jobs changed.
Existing Chromium puzzle and opt-in memory browser scopes include the regression;
no remote operations.

## Single-Priority Refactor: Candidate / First-PV Transition Reuse

Analysis result validation now reuses the legal candidate transition for an
identical first PV move and validates only continuations from that state. The
bounded PV is first copied by index into an SDK-owned dense array, without host
map/iterator/species dispatch. Empty-PV candidate legality, first-move matching,
metrics, identities, duplicate/size bounds, subsequent legality and frozen output
remain checked. No position cache, source mutation or public payload changes.

Against `8918430`, paired Bun 1.4.3 source measurements for 361 point candidates
with one-move PVs reduced median normalization from 87.81360 to 47.24820 ms (46.2%).
Core play calls/361-cell board allocations fall from 722 to 361, removing 130,321
board-element copies. Longer and empty PV measurements, exact methodology and
limits are in `docs/engineering/14-sdk-performance-evidence.md`. Empty PVs do not
save transitions and were slightly slower in the local timing; no universal or
browser/engine speedup is claimed. Ordinary-array before/after outputs matched.
The validation/ownership contract is recorded in `docs/sdk/analysis.md`.

The resource regression failed against baseline (722 instead of 361 plays).
The new cases independently check rank/score output, immutability, host-input
mutation, pass reuse, empty/multi-step/mismatched/occupied/ko PV boundaries, and
rejection of illegal indexed moves hidden by a host-defined array map.
SDK/adapters/examples build and Chromium Analysis smoke passed, preserving PV,
ownership, keyboard/touch, locale, manual/stale result, source and lifecycle checks.
SDK, browser-option and local KataGo process/shutdown tests passed: 277 tests,
16,192 assertions. Typecheck, packed SDK/Node consumer, lint, formatting, repository
boundaries and docs checks passed. Other engines,
live KataGo, full release/CLI and the large memory matrix were skipped because the
change is confined to the shared headless result-validation loop. No public API/DB,
dependencies, hygiene, version, CI jobs or runner scopes changed. No remote operations.

## Single-Priority Refactor: Detached KataGo Write Failure Ownership

KataGo transport write rejections now capture a detachable failure lease rather
than the provider/Pending request scope. The common request settlement path clears
delivery before host unsubscribe, releasing completed requests and analysis contexts
even when a host keeps write Promises unfinished indefinitely. Active failures,
redaction, cancellation/termination and borrowed transport ownership are preserved.

Paired baseline `86245d6` and working source in Headless Chrome 155 each completed
four requests by cancellation, disconnect, final response and disposal. With six
unfinished write Promises and the disposed provider handle still held, four forced
GC turns reduced live requests and contexts from four each to zero each. A direct
host-owned context remained live. This measures reachability rather than bytes or
production GC timing. Method and limits are in
`docs/engineering/22-browser-memory-lifecycle-evidence.md`; the lifecycle contract is
recorded in `docs/sdk/katago.md`.

SDK, browser-option and local KataGo process/shutdown tests passed: 274 tests,
15,416 assertions. The new deterministic regression covers late write failure after
all terminal paths, reused IDs, pending capacity and listener cleanup. Existing
sync/async active failure, redaction and reentrant lifecycle tests remain.
SDK/adapters/examples build and focused Chromium Analysis smoke passed, including
the new four-terminal-path GC probe and existing Analysis/View lifecycle, PV,
ownership, keyboard/touch, locale, stale/manual-result and source-preservation checks.
Typecheck, packed SDK/Node consumer, lint, formatting, repository boundaries and
docs checks passed. Other browser engines,
live KataGo, full release/CLI and the older 135-cycle memory matrix were skipped:
this changes SDK callback ownership only; engine/wire behavior is unchanged.
No public API signatures/DB, dependencies, hygiene, version or CI jobs changed.
Existing Chromium Analysis and opt-in memory scopes include the regression.
No remote operations.

## Single-Priority Refactor: KataGo Query History Proof Reuse

KataGo query construction now reuses the exact SDK-created immutable context's
completed legality proof rather than replaying its full epoch with core play/pass.
The engine-specific consecutive-pass scan and all setup-liberty, policy, engine
capability, effective komi and request-limit checks remain in order. Request fields
and limit scalars are read once before validation, so encoding and decoding consume
the same checked values even for changing host accessors. Copied contexts, including
frozen copies, remain untrusted. There is no new cache or record ownership.

Against `04addb1`, paired source measurements in isolated Windows x64 Bun 1.4.3
reduced median query-object construction at 3,000 moves from 315.761180 to
4.003860 ms (98.7%). Synthetic 19-by-19 simple-ko fixtures, timing boundaries,
60/600-move measurements and limits are recorded in
`docs/engineering/14-sdk-performance-evidence.md`. Serialized query outputs matched;
encoding removes 3,000 additional core transitions / 361-cell board allocations
for that fixture. Context construction, JSON serialization, I/O and engine analysis
are excluded. The SDK ownership/validation rule is recorded in `docs/sdk/katago.md`.

SDK and local KataGo process/shutdown tests passed: 268 tests, 15,235 assertions, covering
wire conversion, legality, phase/setup/MN boundaries, immutable context provenance,
changing accessors, bad limits, result/PV validation and cancellation/failure
isolation. The new repeated-encoding spy regression failed against baseline with
nine core play calls and passes with zero play/pass calls after the change.
SDK/adapters/examples build, typecheck, packed SDK/Node consumer, lint, formatting,
repository boundaries and docs checks passed. Browser, live engine,
full release/CLI and resource-loop suites were not rerun: this is a pure headless
wire conversion change, paired wire output is unchanged, and no process/DOM/lifecycle
policy changed. Live-engine inference and browser latency improvements are unclaimed.
No public API signatures/DB, dependencies, hygiene, version or CI runner changes;
no remote operations.

## Single-Priority Refactor: Closed Analysis View Ownership

Retained closed Analysis view handles now release their separate source-controller
owner, source/session unsubscribe closures, completed state/result/context, display
SGF and presentation callbacks. Live source access goes through the session. The
source controller remains borrowed, view-owned sessions are disposed, borrowed
sessions remain usable and host-held immutable snapshots are untouched.

Paired baseline `48f647d` / working-source modules in Headless Chrome 155 retained
four closed view handles per version. Each source had 19 nodes and 1,080,098-byte
ASCII SGF; each view completed a deterministic local-provider request and had a
callback capturing its controller. After four forced-GC event-loop turns, live
controllers, record roots, contexts and normalized results each fell from four to
zero. Borrowed-session/source controls remained live. This measures reachability,
not total heap or production GC timing. Method and limits are recorded in
`docs/engineering/22-browser-memory-lifecycle-evidence.md`; ownership is recorded
in `docs/sdk/analysis-view.md`.

Chromium `--analysis-only` passed the new closed-handle GC regression and existing
candidate/PV/ownership, keyboard/touch, freshness, manual JSON, locales, source
preservation, late-provider and session lifecycle coverage. SDK/browser-option
tests passed: 252 tests, 15,188 assertions. SDK/adapters/examples build, typecheck,
packed SDK consumer, lint, formatting, repository boundaries and docs checks passed.
Full release/CLI, other engines and the 135-cycle memory matrix were not
repeated because this change is isolated to common Analysis view ownership.
No public signature/DB, dependency, hygiene, version or CI job changes. Chromium
Analysis and memory browser routes include the new regression; no remote operations.

## Single-Priority Refactor: Bounded Variation Sibling Scheduling

The private variation iterator now schedules children lazily through sibling
cursors instead of allocating work entries for every child before continuing.
Exhausted cursors are removed before descent, keeping linear games at one pending
frame. Public row order/payload, depth/indent, MN, folding, selected-neighborhood
and truncation behavior remain unchanged. No new cache or input mutation.

Against `ae04dfc`, five alternating Bun 1.4.3 sample pairs (20 calls/sample) reduced
median helper cost at 49,999 root children / 500 rows from 3.830770 to 0.068050 ms.
Child reads fell from 49,999 to 500 and sibling scheduling entries from 49,999 to
one cursor. Parsing, controller construction and DOM are excluded; distant selected
rows can still require a linear scan. Method, four workloads and complexity limits
are in `docs/engineering/14-sdk-performance-evidence.md`.

Before/after metadata matched in 252 paired linear/wide/nested cases, including
window boundaries, setup/annotations/MN, folding and limits 1 through 50,000.
The committed maximum-size wide-tree regression checks child-read budgets and
independent expected row order/metadata. SDK/browser-option tests passed:
252 tests, 15,188 assertions. SDK/adapters/examples build and Chromium `--tree-only`
passed, including existing Viewer/Studio selection, branches, localized labels,
keyboard focus, comments, Undo/Redo and export/reopen coverage. Typecheck, packed
SDK consumer, lint, formatting, repository boundaries and docs checks passed.
Full release/CLI, unrelated browser
scopes and other engines were skipped because only the shared pure variation
projection changed. No public API/DB, dependencies, hygiene, version or CI/runner
changes; no remote operations.

## Single-Priority Refactor: Viewer Game Selector Navigation

Viewer navigation now reuses game options while immutable collection roots and
the game-label template are unchanged, and skips resetting an unchanged native
selection. Root/name changes, Undo/Redo, record replacement, locale/template
changes and clearing overrides still update labels and selection. The one-view
cache is explicitly released on disposal. Public signatures and ownership remain
unchanged; authored SGF is unaffected.

Against `4582976`, five alternating paired Headless Chrome 155 samples reduced
median synchronous cost for 16 next/previous actions in a 5,000-game collection
from 622.2 to 9.5 ms. New option nodes fell from 80,000 to zero. At 100/1,000 games,
medians were 22.9/115.6 ms before and 9.9/8.7 ms after. Parsing, mount, asynchronous
rendering and paint are excluded. Method/limits and the O(MG) to O(G + M) selector
construction bound are in `docs/engineering/14-sdk-performance-evidence.md`.

Chromium `--tree-only` passed the new 5,000-game selector regression and existing
Viewer/Studio tree, keyboard, branch, comments and export/reopen coverage.
`--viewer-disposal-only` passed, including collected closed-view roots and live
host-owned input/borrowed controller controls. SDK/browser-option tests passed:
251 tests, 15,138 assertions. SDK/adapters/examples build, typecheck, packed SDK
consumer, lint, formatting, repository boundaries and docs checks all passed.
Full release/CLI,
other browser engines and the 135-cycle memory matrix were not repeated because
this change affects the shared Viewer selector only. No public API/DB,
dependencies, hygiene, version or CI job changes; the existing tree browser scope
now also invokes the selector regression. No remote operations.

## Single-Priority Refactor: Retained Disposed Viewer Handles

Viewer presentation options no longer retain imported SGF input. Disposed board,
placement animation and playback handles release their last record-bearing frames
and selection state; aborted animation sync cannot acquire a new state. Borrowed
controllers and snapshots explicitly held by hosts keep their existing ownership.

Paired source modules against `daa6024`, measured on Windows x64 Headless Chrome
155.0.0.0, retained four closed view handles per version. Four 1,080,098-byte SGF
input arrays and four parsed roots remained live before; zero remained after four
forced-GC event-loop turns. Original input bytes fell from 4,320,392 to zero. A
host-retained positive control survived. This is reachability/input-byte evidence,
not a total heap or production GC timing claim. Reproduction and limits are in
`docs/engineering/22-browser-memory-lifecycle-evidence.md`.

Focused Chromium regression `--viewer-disposal-only` passed, including repeated
disposal, update rejection, host-owned input and a usable borrowed controller.
SDK/browser-option tests passed: 251 tests, 15,138 assertions, including aborted
animation late-sync and Chromium-only scope guards. Typecheck and SDK,
adapter/example builds, packed SDK consumer, focused animation browser smoke,
lint, formatting, repository boundaries and docs checks all passed. Full
release/CLI/deployment suites are outside this SDK lifecycle change;
the prior 135-cycle memory matrix was not repeated. No public API signatures, DB,
dependencies, hygiene or CI runner changes; the new opt-in browser scope is also
included in `--memory-only`. No remote operations or version change.

## Single-Priority Refactor: Studio Assessment Target Lookup

Studio Good/Bad/Erase tools now resolve their recorded-move target from one immutable
snapshot instead of inspecting ancestor positions. The pure helper preserves
immediate-child priority, latest selected-path match and the current visible stone's
color, including existing setup behavior. Empty/setup-only points without a matching
recorded move remain unavailable. No new cache, public API, SDK source changes, DB,
dependencies, repository hygiene or runner configuration changes.

Against `4fa2b20`, paired Bun 1.4.3 measurements (one warm-up, five alternating samples,
first stone after a long pass sequence) reduced median lookup from 168.978 to
0.168 ms at 1,000 moves and 5,572.191 to 0.908 ms at 5,000 moves. Ancestor inspection
calls fall from depth D to zero; linear-game metadata lookup is O(D), with O(1)
additional live storage. Node identity and unchanged public state matched in all
12 paired cases. Parsing, initial selection, edits and DOM are excluded. Method and
limits are in `docs/engineering/14-sdk-performance-evidence.md`; the Studio target
policy is recorded in `docs/product/02-spec.md`.

Four focused tests passed (25 assertions), covering child priority, occupied-point
alternatives, sibling exclusion, latest/color matching, setup-only/empty points,
root moves, multiple games, Undo, retained snapshots and a 1,001-move history with
inspection forbidden. Root typecheck and production SDK/declaration/adapter/example
builds passed. Chrome 155 playback smoke passed with actual Good/Bad/Erase actions,
cursor retention and Undo under an ancestor-inspection prohibition, plus existing
speed/pause/end, keyboard/import/SGF preservation and six consumer lifecycles.
Lint, formatting, module boundaries and documentation checks passed. Skills:
refactor, sdk, test-hardening. Unrelated SDK-wide/CLI/Git backup/release suites, packed consumers
and fresh browser latency/heap measurements are omitted because SDK/package behavior
is unchanged; local timings measure only target lookup. No push or deployment.

## Single-Priority Refactor: Bounded Comparison Selector

`mountComparison` now delegates its first-500 selector to a pure metadata projection
with an iterative ancestor cursor. It no longer inspects every collection root or
copies hidden sibling lists. Preorder, game/depth labels, authored names, rectangular
coordinates, legacy passes, locale messages and exact truncation notices are
preserved. Chosen nodes outside the prefix are still appended and inspected by the
existing path. SGF import limits, dimension validation and pinned board replay are
unchanged. No public API, DB, dependency or runner changes. The new private module
is registered as headless in the existing boundary map; boundary rules are unchanged.

Against `6f3d000`, paired Bun 1.4.3 measurements (two warm-ups, seven alternating
samples, first game containing 500 passes) reduced selector construction median
from 202.657 to 1.481 ms for 1,000 games and from 919.270 to 1.384 ms for 5,000 games.
Root inspection calls become zero for the projection; selected panes still inspect
their chosen positions. Timing excludes parse/setup/disposal, DOM and pane rendering.
Rows/truncation and unchanged controller identity matched in all 18 paired cases.
Method and limits are in `docs/engineering/14-sdk-performance-evidence.md`; the
selector contract is in `docs/sdk/public-api.md`.

SDK tests passed (245 tests / 14,986 assertions), including 499/500/501 boundaries,
twelve locales, a 49,999-child fork with exactly 499 child reads and a 5,000-game
collection with only its first root read. Root typecheck and production
SDK/declaration/adapter/example builds, packed SDK/classic-global consumers and
Chrome 155 focused comparison smoke passed. The browser regression forbids hidden
unchosen root inspection in a 1,000-game collection while preserving the appended
chosen node, localized limit notice and main cursor. Lint, formatting, module
boundaries and documentation checks passed. The first boundary check identified
the new module's missing classification; registering it resolved that check without
changing dependency rules. Skills: refactor, sdk, test-hardening.
Full unrelated CLI/Git backup/release suites and fresh browser latency/heap
measurements are outside this selector-only scope. No push or deployment.

## Single-Priority Refactor: Adjacent Controller Paths

`RecordController` now keeps one weak parent-index path checkpoint. Direct-child
and direct-parent navigation update only its private working array and publish a
separate frozen snapshot; repeated identical paths reuse that frozen snapshot.
Other branches and new indexes retain full reconstruction. Comment-only index
refresh is safe because topology is unchanged; disposal clears the checkpoint.
Public signatures, dirty/Undo semantics, SGF limits and the 128-position cache are
unchanged. No API, DB, dependencies, runner or repository hygiene changes.

Against `bcbc55a`, paired Bun 1.4.3 measurements (two warm-ups, seven alternating
samples, pass-heavy 19x19, synchronous forward calls only) reduced median 1,000-move
time from 182.206 to 168.116 ms and 5,000-move time from 6,351.971 to 5,681.584 ms.
Parent lookups for 5,000 steps fall from 12,507,500 to 5,000; total path-copy/freeze
work remains O(N²). Method, limits and local raw evidence are recorded in
`docs/engineering/14-sdk-performance-evidence.md`; snapshot/cache policy is in
`docs/sdk/public-api.md`.

Validation: SDK tests passed (241 tests / 14,907 assertions), including a
deterministic 1,000-parent-read bound and immutable path connectivity across
branches, inspection, comment edits, Undo/Redo, game switches, import and disposal.
Root typecheck, SDK/declaration/adapter/example production builds, packed SDK and
classic-global consumers, Chrome 155 playback (speed/pause/end, keyboard guards,
import/SGF preservation and six consumer lifecycles), lint, formatting, repository
boundaries and documentation checks passed. Skills: refactor, sdk, test-hardening.
Full unrelated CLI/Git backup/release suites and new browser latency/heap
measurements are outside this controller-only change; the benchmark is not a
browser performance claim. No push or deployment.

## Single-Priority Refactor: Incremental Move-Number Projection

Board numbering now reuses one weak record checkpoint only for the same game,
exact direct-child identity and one extra path node. It applies only the current
node's properties to a fresh map; cold reads, forks/backtracking, game changes,
edits and imports retain the selected-path fallback. The private checkpoint copy
is separate from returned maps, old frames stay independently memoized, and no
history cache or new strong record-retention root is introduced.

For linear traversal, selected-node processing drops from 12,507,501 to 5,001
applications across 5,000 moves. Including bounded A-point map copies, projection
work changes O(N^2) to O(N*A); controller path construction and SVG painting are
unchanged. Actual setup expansion and direct-child membership work remain.

Same-controller paired Bun 1.4.3 / Windows evidence against `baaefea` alternates
version order on every frame, with parsing/navigation/frame creation/assertions
outside the timer. Two warmups/nine samples give 194.102/3.597ms medians for 1,000
recorded placements and 5799.015/45.711ms for 5,000. The fuller 128-numbered-point
legal-opening/pass workload uses one warmup/five samples and gives
2872.521/53.348ms (98.1% lower). All 96,028 frame-map comparisons, including warmups,
matched exactly. The performance budget records methods and ignored raw artifacts.

Node 24.14.0 GC ownership evidence keeps the binding after controller disposal:
tracked record/leaf are both collected. Holding a public frame keeps both alive,
and dropping frame/binding handles permits both to collect. No production GC or
WeakRef operation and no default-CI timing/GC threshold is added.

Focused projection tests passed 4 tests / 241 assertions. They bound observed
property reads linearly, keep existing off-path isolation, and cover MN zero,
setup/pass/annotations, delayed frames, branches/backtracking, edits/Undo/Redo,
games/imports, 52-line tt semantics and mutation isolation for returned maps.
The complete SDK suite passed 239 tests / 10,807 assertions. Root types,
SDK/declaration/adapters/production-example builds and packed public SDK/classic
consumers passed. Chrome 155 focused comparison and playback scopes passed,
including pinned presentation and all six existing playback consumer lifecycles,
using the existing Playwright CLI harness. Unrelated full CLI/Git/release and
complete browser/device matrices were not repeated for this projection-only
refactor. Timings are Bun projection totals; browser paint latency/RSS are unmeasured.
Root lint, formatting, repository boundaries and docs checks passed
(147 documents, 750 relative links).
Refactor, SDK and test-hardening skills applied; API and performance source-of-truth
docs updated. No public signatures, DB, dependencies, versions, ignore policy,
hosted workflows or runner contracts changed. No push/publication.

## Single-Priority Refactor: Release Closed Controller Record Graphs

`RecordController.dispose()` now also replaces current/baseline records with a
frozen disposed-only sentinel, clears Undo/Redo and clears the node/parent/game
indexes. Existing cache/listener/ticket cleanup, idempotence, closed-command errors
and safe edit-group/unsubscribe cleanup remain. No externally held snapshot or
preview is mutated, and no production GC/WeakRef operation is added.

Exact before-source (`edaafb3`) and current controller share dependencies in a
Node 24.14.0 bundle. A 5,000-pass record with three edits and one Undo exercises
baseline/current/Undo/Redo/index ownership. While a global holder keeps the closed
controller alive, six separate forced-GC turns leave 4 record wrappers / 5,004
nodes alive before, and 0 / 0 after. Dropping all handles yields 0 / 0 in both.
The new-version host-held snapshot control preserves 1 record / 5,001 nodes and
its authored comment; dropping the snapshot and handle then yields 0 / 0.
Ignored `.tmp/dispose-evidence.ts`, before source, JSON and logs hold the method;
the performance budget records scope and remaining GC/RSS/browser limitations.

Initial controller/checkpoint validation passed 26 tests / 491 assertions.
New regressions exercise every existing live-only command guard, repeated disposal,
post-disposal cleanup callbacks, held snapshot/preview content and reentrant
disposal after a subscriber queues a second notification. No GC timing/survival
threshold is imposed on the default test suite.
The full SDK suite passed 237 tests / 10,579 assertions. Root types, SDK/declaration/
adapter/production-example builds and packed public SDK/classic consumers passed.
Chrome 155 focused playback passed speed/pause/end, keyboard guards, imports, SGF
preservation and all six existing consumer lifecycles through the Playwright CLI.
The unrelated full CLI/Git/release suite and complete cross-browser/device matrix
were not repeated for this controller-only lifetime fix. Object collection was
measured in Node; browser heap, RSS and immediate physical RAM return are unclaimed.
Root lint, formatting, repository boundaries and docs checks passed
(147 documents, 750 relative links).

Refactor, SDK, bugfix and test-hardening skills selected; API lifetime and performance
source-of-truth docs updated. No public signatures, DB, dependencies, versions,
ignore policy, hosted workflows or runner contracts change. No push/publication.

## Single-Priority Refactor: Ownership-Proven Core Board Sharing

Core snapshot sealing previously copied/froze every current and previous board,
including immutable SDK boards reused by passes and intermediate recorded-move
states. It now freezes private working arrays after their final mutation and
reuses only arrays branded by its private weak set. Foreign mutable/frozen arrays
still receive defensive copies; a frozen array with dynamic accessor values is
explicitly covered. Metadata remains independently frozen, public positions remain
new immutable snapshots and ownership does not strongly retain past boards.

For A intersections, owned-board sealing changes O(A) to O(1), eliminating the
board scan on simple/no-ko passes. Normal moves retain their working copy/group
work and superko retains board-key/history work. The public signatures, rejection
order, captures, pass prisoners, ko reset and recorded replacement semantics are
unchanged. No external trust option is introduced.

Alternating same-process Bun 1.4.3 / Windows comparison against `a6b9a9d` uses
three warmups and twenty samples each. A 19x19 series of 20,000 passes measured
2956.283/20.480ms medians before/after; 5,000 recorded placements measured
3833.016/1307.489ms (65.9% lower). Full method, fixtures and limitations are in
the performance budget; ignored `.tmp/board-paired.ts` and its before sources
produce `.tmp/board-paired.json`. Timings precede counter instrumentation.
The actual controller jump to the 20,000th pass measured 5058.583/60.815ms medians
(98.8% lower); 52x52 pass stress also improved. Separate 2,000-transition counters
found 2,001/1 frozen board arrays for passes and 12,000/4,001 for recorded placements,
including initial creation, not process RSS. A 2,560-transition differential oracle
matched every complete result across all ko/suicide/pass-prisoner combinations,
four board sizes, seeded mixed/rejected operations and periodic foreign inputs.

The first focused core/rules/superko/playback/controller/checkpoint run passed
55 tests / 752 assertions, including new owned-array identity, external mutation
isolation and frozen-accessor cases. No flaky timing assertion is added to CI.
The complete SDK suite then passed 235 tests / 10,530 assertions. Root typecheck,
SDK/declarations/adapters/production examples builds and packed public SDK/classic
consumers passed. Chrome 155 focused playback passed speed/pause/end, keyboard
guards, imports, SGF preservation and all six existing consumer lifecycles.
Root lint, formatting, repository boundaries and docs checks also passed
(147 documents, 750 relative links).
The unrelated full CLI/Git/release suite and full cross-browser/device matrix were
not repeated for this core-only refactor. Browser performance and process RSS are
unmeasured; local synthetic timings do not promise universal user latency.
SDK public API and performance source-of-truth docs changed with refactor, SDK,
test-hardening and Playwright CLI skills. No DB, dependencies, versions, ignore
policy, workflow or runner changes; no push/publication is included.

## Single-Priority Refactor: Reuse Validated SGF Byte Probes

The production byte-import path no longer builds the same entire record twice
when the validated immutable byte view is provably the final decoded text. ASCII
input for supported encodings and direct Latin-1 can reuse the probe after real
root/supported-codec checks. Conflicting BOMs, multibyte input and failed proofs
retain the original strict decode/recovery behavior. Decoded input bytes and the
normalized UTF-8 export must both fit the original budget. A private call-local
size collector reuses the first parser's normalized byte count; no public API,
global cache or relaxed validation is introduced.

Same-process alternating before/after measurements on 20,000 ASCII moves gave
median 317.072/157.114ms and p95 390.212/176.045ms (three warmups, twenty samples
each). Node finalizations on 20,001 nodes fell 40,002 to 20,001. Both algorithms
remain O(B + N + P), but eligible calls create one complete record instead of two.
Multibyte UTF-8 is outside the optimization (76.833/77.655ms control medians).
The performance budget records all four fixtures and the reproducible method;
ignored `.tmp/decode-paired.json` contains raw measurements. A separate 770-case
encoding/BOM/high-byte/limit comparison matched the before source exactly.

Forty-three SGF/controller/checkpoint tests with 673 assertions passed, including
new all-ASCII/all-supported-codec equivalence and normalized-export threshold
cases. Existing malformed/multibyte/fake-root/mixed-codec recovery and resource
limits remain covered. SDK/adapters/examples builds, root types and installed
public SDK/classic/declaration consumers passed. Production Chrome 155 file-drop
scope passed actual file import, failure guards and SGF export/reopen.
Root lint, formatting, repository boundaries and documentation checks also passed
(147 documents, 750 relative links).

Public API and performance docs updated using refactor/SDK/test-hardening skills
and the existing Playwright CLI harness. No DB, dependencies, versions, ignore
policy, hosted workflow or runner changes. No push/publication. Browser timing
was not measured, and unrelated full CLI/Git/release and full cross-browser/device
matrices were not repeated for this bounded decoder refactor. Studio metadata
editing and remaining original follow-up milestones remain separate pending work.

## Atomic Game Information Controller API

The controller now exposes additive `getGameInfo()` / `setGameInfo(GameInfoPatch)`
and readonly `GameInfo` / `GameInfoPatch` types through existing root/controller
exports. The getter returns frozen authored root fields without inserting defaults.
One patch edits only supplied player names, game name, date, komi and result as one
Undo unit; null/empty removes a property and undefined leaves it unchanged. It keeps
the selected node, immutable children, unknown/raw properties and other games.
Successful edits still pass full candidate SGF validation before commit and reuse
the exact checked serialization for export/checkpoint. Rejections/no-ops preserve
state/history and active comment grouping; successful patches are separate edits.

New values validate FF4 date precision/shortcuts with explicit Gregorian leap
arithmetic, supported result forms, bounded finite komi and existing value/byte
limits. Numeric komi expands exponent notation, including tiny finite numbers.
Unedited legacy information remains authored data. Closed data-only patches reject
unknown keys, accessors, malformed values and missing descriptors; plain cross-realm
objects and null-prototype dictionaries work. A reentrant host changing the record
or selection cannot apply an old-root edit to a replacement record. Existing
failure codes/localized explanations are reused; no failure-union expansion.

Thirty-one metadata/controller/checkpoint tests with 600 assertions passed. They
cover Gregorian century/leap/partial-date boundaries, invalid shortcut state,
numeric boundaries, raw escaping, normalization, mutation isolation, no-op identity,
current-game targeting, one-step Undo/Redo, unchanged positions, byte/value rejection,
comment grouping, exact validated export reuse, actual reopen/checkpoint restoration,
cross-realm data, reentrancy and disposed access. SDK/adapters/examples builds and
the installed public SDK/classic/declaration consumer passed; the installed
controller subpath type and actual metadata edit/Undo/Redo are explicitly checked.
Root types, lint/format, boundaries and 147 documents / 750 links passed.

Product spec, public API and follow-up plan updated with feature/SDK/test-hardening
skills. The new pure helper is registered as headless. No DB, dependencies,
versions, ignore policy or hosted workflow changes; the existing installed-consumer
fixture gains coverage, with no runner scheduling or browser harness change.
No push/publication. No browser UI was introduced in this increment, so browser,
physical-device and unrelated full CLI/Git/release matrices were not repeated.
Studio's form, explicit scoring-result confirmation, release readiness and content
tooling remain pending. This increment completes the controller API unit only.

## Selected Neighborhoods Beyond the Initial Outline Prefix

`getVariationRows` preserves its signature, 500-row default, 1..50,000 custom
limit checks and global depth/indent/MN/fold semantics. A selection outside the
initial prefix now receives a contiguous nearby window rather than a detached
tail row. A bounded ring retains preceding context; following rows share the
budget and preceding rows fill unused space near the end. Truncation includes
omitted leading context. Studio and Viewer invalidate the outline cache when the
selection leaves the window, then retain its DOM while navigating inside it.
The twelve existing limit messages now describe nearby rows. No record or
authored text is modified by windowing.

Twelve variation/locale tests with 2,523 assertions passed, including limit 1/2,
499/500/501 boundaries, distant MN/annotation rows, a 700-way fork, sibling folding,
exact global row metadata, invalid limits and unchanged export. Production Chrome
155 tree scope passed both Viewer and actual Studio navigation, direct distant
fork selection/continuation, nested indentation, focus retention, game/locale
changes, comment/assessment Undo, disposal and actual SGF export/reopen. Old tests
expecting a detached 501st row now require bounded neighborhoods. Studio keyboard
focus remains on a retained row, consistently with ordinary prefix navigation;
the selected-row marker advances independently. It is no longer expected to follow
a replacement tail element because that element is retained in the window.

The browser retained 500/500 Viewer rows with zero root child-list mutations
during 100 linear moves (73.3ms total). Nonblank comment editing retained all
500 Studio rows with zero removals (12.5/3.4ms samples). These are local observations,
not device-independent latency guarantees. A five-warmup/50-sample Bun projection
comparison on the same 5,000-pass record measured old/new median 0.847/1.385ms and
p95 1.907/2.381ms: both return 500 rows, but only the new result contains the selected
and preceding nodes. Recentring trades a visible-prefix scan for usable context;
it does not reduce every projection's CPU time or promise constant-time jumps.
Measurements are in ignored `output/playwright/tree-window-projection.json`,
`viewer-tree-samples.json` and `tree-comment-work.json`.

SDK/adapters/examples builds, root types, lint/format, boundaries, packed public
SDK/classic/declaration consumers and 147 documents / 750 links passed. Product
spec, public API and follow-up plan updated using feature/SDK/test-hardening skills.
No DB, dependencies, versions, ignore policy or hosted workflow changes; the
existing tree runner has stronger scenarios. No push or publication. Full browser
regression passed before this windowing change; the affected tree scope was rerun
after it. Unrelated full CLI/Git/release checks, Firefox/WebKit and physical devices
were not repeated. Game-information editing, release readiness and content tooling
remain pending. This round completed two units; the second began before ten minutes.

## Browser Scope Validation and Shared Board Regression Follow-up

The default production Chrome 155 browser smoke completed end to end, closing
the preceding round's incomplete full-run, hover and ink checks. It retained
framework/controlled lifecycle, editing/Undo, classic distribution, transforms,
SVG/PNG, actual touch, comparison, sharing, textures, animation, scoring, puzzle
and analysis checks, as well as Studio's workspace/recovery/locale/menu/playback
flows. No SDK source changed after the previously verified examples build.

Browser smoke options now reject unknown/positional arguments and repeated or
conflicting scopes before release input, artifact directories, server or browser
creation. All thirty existing scopes, four browser selections and default full
execution remain supported. Existing zoom/CDP requirements and all eleven actual
invalid-browser subprocess checks remain intact. Release bundle path values stay
opaque; duplicate/missing release values and content verification remain owned by
the existing release input boundary. The release operations guide documents this
contract. Scope/catalog coverage prevents a new runner branch being silently
omitted from argument validation.

Fifteen option/scenario/CI tests with 318 assertions, root types, lint, formatting,
boundaries and 147 documents / 750 relative links passed. An actual unsupported
`--ink-only` invocation exited with an error before browser startup. No public API,
database, dependencies, version, ignore policy or hosted workflow changes; this
unit changes only the local runner and its tests/docs using bugfix/test-hardening
skills and the Playwright CLI harness. No push or publication. Physical devices,
Firefox/WebKit and full CLI/Git/release checks were not repeated for this runner
change. Large-record navigation and later milestones remain pending.

## Localized Shared Board Interaction Notices

Shared record/controlled surfaces now localize touch aiming/confirmation/cancel,
viewport/capture failures, ink start/completion/cancel/point-limit feedback,
pending input, unavailable pins and comparison accessible descriptions in twelve
languages through optional `BoardLabels` fields. Existing label bags and
`UiMessages` inputs remain compatible. English fallbacks are separate from optional
locale catalogs; controller failures retain their original codes while labels use
the existing translated failure explanations. Stroke limits come from the actual
policy. Controlled labels retain their copy/freeze, 1,024-character and atomic
rejection contract for every new field.

The surface stores a formatter over small announcement values rather than an old
board/record snapshot, and refreshes owned text after label changes. Host-owned
`announce(text)` and authored overlay descriptions remain literal. Valid option
updates still cancel pending input, now announcing cancellation instead of stale
confirmation instructions. Invalid options retain pending input. Pin recovery
restores the current position announcement, and disposal clears the formatter.

Production Chrome 155 locale, touch and repetition-rule scopes passed. The locale scope retains
its prior checks and adds both native/controlled all-locale notices, command-code
preservation, cursor/ink feedback, language refresh, invalid updates, host/custom
text, controlled intent identity, comparison labels, overflow cancellation,
English fallback, pin recovery and disposal. The 513th sampled point cancels the
pending stroke without saving or emitting a stroke intent. Existing CDP touch
flows now also assert aiming, confirmation guidance and cancellation notices in
all twelve locales.

SDK/adapters/examples builds, root types, boundaries, lint/format, 18 related
board-state/locale/notice/CI tests with 3,521 assertions, packed public SDK/classic/
declaration consumers and 147 documents / 750 relative links passed. The installed
headless consumer explicitly checks new notice/failure labels. New pure modules
are registered in the boundary contract and the locale runner includes the new
scenario. Product spec, localization and follow-up docs updated using feature,
SDK and test-hardening skills, with the repository Playwright CLI harness.
No database, dependencies, versions, ignore policy, hosted workflow, push or public
publication changes. An unsupported ink-only flag started the full browser run,
which stopped at an assertion expecting the literal machine word superko. That
assertion now checks the exact translated explanation while retaining state/event/
rule checks; the focused repetition-rule scope passed. The next round completed
the full run, ink and hover checks as recorded above. Unrelated full
CLI/Git/release checks, Firefox/WebKit, physical devices and hosted CI remain
unverified. Large-record navigation and later follow-up milestones remain pending.
This round completed one unit and started no new unit after ten minutes.

## Localized Analysis Widget

The analysis view now accepts explicit `locale` and literal feature `messages`,
with DOM-free `createAnalysisMessages` / `AnalysisMessages` / `AnalysisLocaleOptions`
exports through analysis-view and root. All twelve catalogs cover controls,
accessible names, table headers, statuses, summary/ownership/PV guidance, pass
captions and SDK failure explanations. Exact numerical format, coordinates, B/W
notation, provider IDs and source content remain unchanged. Public provider
`AnalysisError` failures add optional `messageSource: 'provider'`; existing
reason/message values and arbitrary transport redaction remain unchanged. The
view preserves public diagnostics literally and selects other guidance by reason,
without matching English text or leaking arbitrary exception text.

Language updates preserve exact state/result identity, pending requests, PV step,
candidate focus, ownership inspection and source record/history. Invalid combined
locale/message/board/request updates retain the prior view/callbacks. Overrides
are copied/frozen and bounded by the existing 4,096-character string policy. This
policy now lives in one headless helper shared with the puzzle catalog. No new
required `UiMessages` or analysis input/result fields were introduced.

Production Chrome 155 analysis scope passed the unchanged original consumer flow
and new all-locale scenario: idle/loading/ready/error/cancelled states, metrics,
pass/candidate-only PVs, keyboard ownership inspection, focus and state retention,
pending-work preservation, literal/public/transport errors, empty results,
atomic invalid updates, custom/reset messages and owned/borrowed disposal.
The puzzle scope also passed its existing and all-locale scenarios after the
shared policy extraction. The initial analysis test used a nonexistent controller export method, then
selected the outer status-bearing section rather than the status paragraph; the
fixture now uses public SGF serialization and scopes its selectors inside the
section. The scenario passed with all checks retained.

SDK/adapters/examples builds, root types, lint/format/boundaries, 58 related tests
with 5,057 assertions, packed SDK/classic/declaration consumers and 147 documents /
750 relative links passed. Installed consumer checks explicitly import and use
the new selective message API/types. Shared-helper CI routing selects both puzzle
and analysis scopes; their prior scenarios remain included. Source spec, analysis
API/view, localization and follow-up documents were updated under feature, SDK and
test-hardening skills. No database, dependencies, versions, ignore policy, hosted
workflow, push or publication changes.

Unrelated full CLI/Git/release checks and other browser scopes were not repeated;
Firefox/WebKit, physical devices and hosted CI remain unverified. Board live-region
localization and the later follow-up milestones are still pending. This round
completed one cohesive unit and started no new unit after ten minutes.

## Localized Puzzle Widget

The browser puzzle view now accepts explicit `locale` and literal
`messages: Partial<PuzzleMessages>` with a complete twelve-language feature
catalog. DOM-free `createPuzzleMessages` is exported through puzzle-view and root;
new locale options do not change existing required inputs or headless puzzle
state/result strings. Controls, accessible names, board labels, progress, help,
default/unlisted feedback and rejected-action explanations are localized.
Authored title, prompt, hints and feedback remain literal. System unlisted
feedback is selected by outcome, rather than matching English strings.

Options validate before committing presentation; message overrides are copied,
frozen and bounded by the existing 4,096-character policy. Locale updates preserve
the exact immutable puzzle state, attempts, hints and event counts. Failed input
remains visible in the new language. The previous puzzle browser flow remains;
its occupied-input assertion now expects the human-readable explanation instead
of a machine code. A separate all-locale scenario verifies controls, accessible
groups/board, progress and correct/incorrect/unlisted states, authored text that
matches a system message, keyboard rejection, invalid-update atomicity, literal
overrides, explicit resets, rejected mounts and owned/borrowed disposal. It also
checks localized closed-session feedback without reading a disposed session.

Production Chrome 155 puzzle scope passed both scenarios, including the previous
actual mouse/keyboard/touch/diagram/lifecycle checks. SDK/adapters/examples build,
root types, lint, format, boundaries, 26 related puzzle/locale/CI tests with 3,150
assertions, installed SDK/classic/type consumer checks and 147 documents / 748
relative links passed. The consumer explicitly imports and executes the new
selective API and checks its public types. Browser routing adds the locale
scenario to the existing puzzle-only CI scope. Feature, SDK and test-hardening
skills applied; source spec, public API, localization and follow-up docs updated.
No dependency, version, database, hosted workflow, push or publication changes.

The unrelated full CLI/Git/release suite and browser scopes were not repeated;
the affected scope retained its previous checks. Firefox/WebKit, physical devices
and hosted CI remain unverified. Analysis and board live-region localization,
large-record navigation and later follow-up milestones remain pending. This round
completed one cohesive work unit; no additional unit began after ten minutes.

## Localized Touch Confirmation Text

Visible touch confirmation selection text and the confirmation group's accessible
name now use twelve-locale `pointSelected` / `placementAt` templates, exposed
through optional `BoardLabels.selected` / `placement`. The existing confirm/cancel
buttons already used locale labels. Both new templates support literal coordinate
substitution and custom overrides; clearing labels keeps English fallback. Native
and controlled boards share the templates, and controlled updates preserve the
existing 1,024-character bound, defensive snapshots and atomic rejection.

The new keys remain optional in public `UiMessages` so existing full message bags
remain source-compatible. `createUiMessages` returns `Required<UiMessages>` and
every built-in catalog is checked as complete. The locale test includes an old
message-bag type assignment and all-locale placeholder/literal/override checks.
Authored SGF is untouched. This is an initial localization increment; puzzle,
analysis and board live-region interaction notices remain pending.

The Chrome touch scope checks actual touch-start/release confirmation, both
buttons, prompt and group name in all twelve locales, then cancels and verifies
the unchanged record. A separate locale scenario checks controlled-board label
updates/snapshots, invalid-input atomicity, markup/literal text and clearing.
While adding it, Windows rejected a long inline CLI argument with ENAMETOOLONG;
the runner now supplies the identical callback expression through the installed
CLI's documented `--filename` option. This keeps the large locale scenario and
its existing checks intact regardless of LF/CRLF expansion; generated scripts
stay in ignored `output/playwright` under the isolated browser session name.

Final production Chrome locale and touch scopes passed with file-based callback
transport. Built SDK/adapters/examples, lint/format/boundaries, root types,
21 related locale/board-state/CI/callback tests / 2,567 assertions, 147 documents /
747 relative links and packed public SDK/classic/type consumer checks passed.
Only this paragraph changed afterward and received format/docs checks. The
unrelated full CLI/Git/release suite and full browser matrix were not repeated;
existing locale and touch flows were retained and both affected scopes rerun.
Firefox/WebKit, physical devices and hosted CI remain unverified for this change.
This was the second work unit; no further task started after the ten-minute
checkpoint. The first work unit was committed independently before starting it.

Source contracts changed: product specification, localization/public API docs
and follow-up progress; this record was updated. Skills: SDK, refactor,
test-hardening and Playwright. Additive optional labels/message fields and a
resolved helper return type are public; no required call argument, DB/storage,
dependency/version, hygiene policy or hosted workflow changed. The extra label
scenario reuses existing locale/full browser scopes and CI routing. No push,
registry publication or Pages deployment was performed.

## Common Viewer Outline Reuse

The common Viewer now reuses bounded outline elements during linear navigation,
updating the old/new selection and at most one selected tail row. A scalar row
model drives both rendering and exact comparison after immutable record edits;
changing nonblank comment text retains rows while caption/number/assessment/
comment-presence/disclosure changes update them. Generation, game and Viewer
option/language changes invalidate the cache. Disposal clears its record/map/
tail references and preserves host-owned borrowed controllers.

The new Viewer scenario failed against the original source: 100 public-controller
moves replaced the entire 500-row tree 100 times, retained zero initial rows and
replaced the tree again for a nonblank tail comment edit. After the change the
same fixture replaces it zero times, retains all 500 rows and preserves all
501 rows for that comment edit. One Chrome 155/Windows local sample changed
from 675.9ms to 119.9ms, including controller/board/other Viewer work; this is
not a paint-percentile, physical-input or cross-device speedup guarantee.

Focused `--tree-only` browser smoke passed the new Viewer scenario and existing
Studio tree checks. Coverage includes exactly one selection, bounded/replaced
tail rows, focus, authored annotation/MN labels, comment presence/Undo,
assessment/Undo, game and locale/message overrides, record replacement,
focused fork switching, all-mode restoration, disposal/borrowed ownership and
authored SGF preservation. Existing Studio checks retain keyboard navigation,
comment grouping, export/reopen and nested-fork indentation.

Additional focused locale, playback and framework browser scopes passed. Local
lint/format/boundaries, built SDK/adapters/examples, root types, 8 related tests /
163 assertions, 147 documents / 747 relative links and packed SDK/classic/types
consumer checks passed. Only this evidence paragraph changed afterward and
received format/docs checks. The unrelated full CLI/Git/release suite and the
full browser suite were not repeated: the previous increment ran them, and this
increment changes only Viewer projection and focused scenario routing. Firefox,
WebKit, physical devices and hosted CI remain unverified for this change.

Source contracts changed: product specification, performance budget and follow-up
progress; this evidence record was updated. Skills: refactor, SDK, test-hardening
and Playwright. Public API, DB/storage, dependencies/version, repository hygiene
and hosted workflows are unchanged. One browser scenario joins the existing
tree scope/full smoke, with focused CI routing and no extra job or remote run.
No push, registry publication or Pages deployment was performed. Large-record
windowing remains pending; this cache retains the existing 500-plus-tail bound.

## Isolated Mouse Hover Rendering

Ordinary mouse motion now updates one transient SVG hover layer, preserving
the board surface, grid, stones and annotations. Read-only/pinned views skip
ordinary hover entirely, including views with point callbacks. Full state/option
renders still apply clipping/transforms and reset inapplicable previews; ink,
touch and keyboard lifecycles retain their existing behavior. Layer references
are released when a pinned node becomes unavailable or the view is disposed.

The new `--hover-only` Chrome 155 scenario failed against the original source:
200 synthetic movements caused 200 root SVG child-list mutations in each mode,
replacing the board surface and stone elements. After the change both modes
produce zero root mutations and retain those elements. One local sample changed
from 580.8ms to 7.0ms read-only and 490.2ms to 15.1ms editable, including input
coordinate overhead. This is a structural regression and single-run local
measurement, not a cross-device paint/latency guarantee. The same scenario
checks occupied/outside/leave behavior, eight cropped transforms, read-only
point callbacks, unchanged controller state and actual SVG preview exclusion.
It runs in full browser smoke and routes to its focused scope for scenario-only
CI changes, without adding a workflow or automatic remote run.

Focused hover and full production Chrome browser smoke passed. The full run
retained Studio editing/export/reopen, external controlled boards/masks,
React/Vue/Svelte/classic consumers, keyboard, cropped transforms, diagrams,
ink, touch, comparison, sharing, textures, animation, scoring, puzzle and
analysis coverage. A repeated hover sample during full smoke again reported
zero root mutations and preserved surface/stone identity. Firefox, WebKit,
physical mobile devices and hosted CI were not rerun for this local increment.

Final `bun run check` passed 406 tests / 9,236 assertions across 69 files,
lint/format/boundaries, SDK/adapter/CLI builds, root/Svelte types, 147 documents /
746 relative links, packed SDK/classic declarations and 298 installed CLI checks
on Windows. Only this evidence paragraph changed afterward and received focused
format/document validation. No new task started after the ten-minute checkpoint.

Follow-up scope and pending work are tracked in the
[SDK follow-up](docs/engineering/35-sdk-follow-up.md). Source contracts changed:
product specification/roadmap and performance budget; this evidence record was
updated. Skills: bugfix, refactor, SDK, test-hardening and Playwright. No public
API, DB/storage, dependency/version, repository hygiene or hosted workflow change.
No push, npm publication or Pages deployment was performed.

## Demo Health Late Response Cleanup

Each live-file attempt now records its closed state and owns a received body
before validating redirects, HTTP status, expected absence or headers. A response
arriving after timeout is cancelled without acquiring a reader or continuing
byte/hash work. Deadline cleanup also cancels and unlocks an active reader; the
read continuation checks closure before consuming another chunk. Body/reader
references are cleared before cancellation, and cancellation rejections remain
private without waiting for an uncooperative transport. Existing validation/error
order, four-file batches, ten-second request budgets, two-minute overall deadline,
three read attempts, two-second waits and progress/receipt fields are retained.

Three new regression tests failed against the original source: late responses
were not cancelled, early response refusals left unread bodies uncancelled, and
timeout cleanup left an active reader locked. The final focused run passed all
nine demo-health cases / 95 assertions. Controlled late responses cover resolved,
rejected and pending cancellation, no reader acquisition/pulls after timeout and
unchanged settled progress. Additional cases cover auth/redirect/header refusal
codes and attempt counts, expected build-receipt absence, and active reads with
pending cancellation. Existing actual tar, origin/credentials, size/hash, retry,
deadline, receipt and artifact tests remain unchanged.

Final `bun run check` passed 406 tests / 9,235 assertions across 69 files,
lint/format/boundaries, SDK/adapter/CLI builds, root/Svelte types, 146 documents /
742 links, packed SDK/classic/declarations and 298 installed CLI checks on Windows.
Only this record changed afterward and received format/docs checks. Browser,
other operating systems, hosted CI and live Pages/deployment requests were skipped
for this local operational fix. Shutdown is requested, not confirmed for an
injected fetch implementation that ignores cancellation. A useful next inspection
is response interleaving between a timed-out attempt and its retry; no additional
defect in that path is claimed here. Source contracts changed: demo deployment
operations and this record. Skills: bugfix, ops-change and test-hardening. No
public SDK/receipt API, DB/storage, dependency/version, repository hygiene, CI or
runner policy changes.

## Registry Download Cleanup Ownership

The highest-priority findings in this pass were (1) awaiting stream cancellation
without a bound before closing the downloaded file, and (2) rejecting a response
or destination before owning its body for cleanup. Both are addressed in one
download-lifecycle increment. Each received body is owned before HTTP/header/file
checks, and cleanup aborts the request, requests cancellation, releases the reader
lock and closes the owned file independently of cancellation settlement. Cancel
rejections are observed privately; file/reader cleanup errors keep the fixed
`registry-download` boundary. Existing byte/URL/header/exclusive-file checks,
isolation and preflight/download/consumer/final-observation order remain.

Two new tests failed on the original source: a cancellation held pending still
blocked the refusal after a 250 ms watchdog, and an HTTP refusal never cancelled
its body. Both passed after the fix. The pending-cancel fixture settled in about
3 to 7 ms locally while cancellation was deliberately unresolved; this is a
synthetic cleanup observation, not a live-network latency benchmark. Regression
cases cover rejected status, mismatched length, occupied destination, a rejecting
cancel hook, unlocked bodies, fixed errors and preserved existing bytes. Focused
registry/publication/channel tests passed 38 cases / 381 assertions.

Final `bun run check` exited successfully with 403 tests / 9,191 assertions across
69 files, lint/format/boundaries, builds, root/Svelte types and 146 documents / 742
links. Packed SDK/classic/declaration and installed CLI probes were also run
explicitly to confirm their completion; CLI passed 298 checks on Windows. Only
this record changed afterward and received format/docs checks. Browser, other OS,
hosted CI and actual registry access/publication were skipped for this local
operations fix. Cancellation is requested, not confirmed for an uncooperative
injected transport, and filesystem close still depends on the OS. Next candidate:
late fetch completion after the demo-health deadline, whose cleanup currently
only sees an already acquired reader; investigate separately before changing it.
Source contracts changed: release operations and this record. Skills: bugfix,
ops-change and test-hardening. No public SDK/receipt API, DB/storage, dependency/
version, repository hygiene, CI or runner policy changes.

## Release Test Responsibility Boundaries

The former release test module is split into artifact/source checks
(`scripts/release.test.ts`, six cases), publication execution
(`scripts/publication.test.ts`, nine), offline planning
(`scripts/publication-plan.test.ts`, three), registry health/downloads
(`scripts/registry-health.test.ts`, five), and npm transport/configuration
(`scripts/registry-transport.test.ts`, three). Test-only factories live in
`scripts/release-test-fixtures.ts`; each invocation still creates its own mkdtemp
root, manifest, mutable collections and IO closures. Importing the helper starts
no fixture work and shares no mutable test state. Original timeout budgets and
isolated configuration, subprocess and artifact checks remain.

A source comparison against the pre-split commit confirmed all 26 test bodies and
three factory bodies are byte-identical after newline normalization, with no lost
or duplicated case. The focused before/after runs both passed 26 cases / 291
assertions. The largest extracted file is 12,572 bytes; release.test.ts is 6,486
bytes and repository boundaries now report zero size-review candidates.

Final `bun run check` passed 401 tests / 9,173 assertions across 69 files, including
six added CI-routing assertions for the five suites and shared helper. Root test
discovery still includes every suite, and each path selects existing check and
security gates. Lint/format/boundaries, SDK/adapter/CLI builds, root/Svelte types,
146 documents / 742 links, packed SDK/classic/declarations and 298 installed CLI
checks passed. Only this validation record changed afterward and received
format/docs checks. Browser, other operating systems, hosted CI and actual
registry access/publication were skipped for this test-organization change;
platform coverage remains limited to the local Windows run. No runtime behavior,
public SDK/receipt API, DB/storage, dependency/version or hygiene policy changed.
CI path classification was extended without adding jobs or runner authority.
Source-of-truth document changed: this record. Skills: refactor, test-hardening
and ops-change.

## Bounded Asynchronous Registry Reads

Default npm metadata reads now use asynchronous child processes with a shared
per-process limit of two active and 32 queued reads. Each read retains a 30-second
deadline and 1 MiB stdout limit, adds a 1 MiB stderr limit and one-second exit
confirmation, and never returns raw stderr. An unconfirmed stop closes admission.
Only `npm view` is accepted by the read adapter. Uploads remain sequential and
single-attempt, with the existing isolated npm configuration and credentials policy.

Two-read waves yield metadata for validation in original package order. A failed
validation aborts and drains the current wave before returning; no later wave or
observation begins. Both channel observations remain separate, all preflight
checks precede uploads/downloads, and each upload's metadata/version, integrity
and channel checks finish before the next upload. Registry health still performs
its final observation after all sequential consumer checks. Legacy run-only
injections remain serial; optional async readers must settle on cancellation.

Focused tests passed 55 cases / 508 assertions before the final offline npm-version
assertions. Final `bun run check` passed 401 tests / 9,167 assertions across 65 files,
lint/format/boundaries, SDK/adapter/CLI builds, root/Svelte types, 146 documents /
742 links, packed SDK/classic/declarations and 298 installed CLI checks. Deferred
fixtures confirmed overlapping reads with peak concurrency two, ordered failures,
observation/upload barriers, queue saturation/cancellation and closed admission
after an unconfirmed stop. Real local children verified timeout, cancellation,
output boundaries, spawn errors and offline npm resolution. This establishes
bounded overlap and cleanup, not live registry latency improvement.

Only this validation record changed after the full check and received format/docs
checks. Browser, other operating systems, hosted CI and actual registry access or
publication were skipped for this local operational change. Injected readers that
ignore cancellation are outside the adapter contract; independent OS processes do
not share the limiter. Boundaries reported `scripts/release.test.ts` as a size-review
candidate. Skills: ops-change, bugfix and test-hardening. Source contracts changed:
release operations and this record. The internal operations IO gains an optional
read dependency; no public SDK/receipt schema, DB/storage, dependency/version or
hygiene changes. CI routing includes the new operational modules in existing
checks/security coverage, without additional jobs or runner authority.

## Release File Metadata Reuse and Combined Verification

Release file validation returns its checked stat result for the byte-size guard,
instead of issuing another lstat for every payload and manifest. Type/link/path,
file/total/manifest limits, sorted inventory and streamed hashes remain. No remote
observation, pre-upload verification or initial/final source/destination check is
cached or removed, and hashing remains sequential.

A source-derived old/new inventory comparison over 256 actual fixture files
reduced lstat calls from 513 to 257 with identical paths, sizes, hashes and order.
One warmup/five samples measured median 111.31 to 100.09 ms; this small local fixture
does not establish large-bundle or end-to-end release latency. Fixtures were
removed after measurement. Final focused release tests passed 23 cases / 244
assertions, including a 64 MiB + 1 payload, valid JSON at 2 MiB + 1 rejected before
content verification, restored valid bytes and existing integrity/link checks.

Combined final `bun run check` passed 389 tests / 9,074 assertions across 64 files,
lint/format/boundaries, SDK/adapter/CLI builds, root/Svelte types, 146 documents /
742 links, packed SDK/classic/declarations and 298 installed CLI checks. Only this
documentation record changed afterward and passed format/docs checks. Browser,
other operating systems, hosted CI, remote publication and production-scale load
were skipped for this local operational change. Full hashing and registry/process
latency remain future bottlenecks; no concurrent-write isolation guarantee was
added. Skills: bugfix, ops-change and test-hardening. Source contracts changed:
release operations and this record. No public SDK/receipt schema, DB/storage,
dependency/version, hygiene or CI/runner policy changes.

## Indexed Common Rollback Versions

Channel preflight builds per-package membership sets only after both observations
and final byte verification. Filtering the first semantically sorted array keeps
the original exact-string intersection and order. Duplicate/oversized metadata
still fails, including the first observation; no registry read is skipped/cached.

Focused channel tests passed 20 cases / 173 assertions, including mixed/shuffled
inventories, semantic prerelease ordering, unchanged input, exactly 10,000 versions,
10,001 refusal, duplicates and all existing drift/integrity/target/health checks.
Root types and lint passed. An isolated source-expression comparison against
`2d199fb`, two warmups/five timed runs, measured median 1,315.77 to 23.31 ms for
five identical 10,000-version lists, including set construction; all outputs match.
This removes quadratic membership work, not sorting/I/O, and does not establish
an end-to-end release speedup. Browser/remote publication/hosted CI were skipped
for this local operational change. Skills: bugfix, ops-change and test-hardening.
Source contracts changed: release operations and this record. No SDK/receipt
schema, DB/storage, dependency/version, hygiene or CI/runner policy changes.

## Single-Attempt Publication Transport

Publication handoff argv and the npm adapter explicitly disable npm HTTP retries
for uploads, in addition to the existing single command attempt. The adapter's
last CLI value overrides earlier retry arguments; isolated upload configuration
also sets zero retries. Read-only metadata commands retain their existing timeout
and propagation-poll policy. Uncertain uploads still stop subsequent packages and
require registry identity/integrity/channel reconciliation before approved resume.

Focused final release/check tests passed 28 cases / 264 assertions. A mocked npm
transport verifies the forced argv/environment and one failed upload call; actual
local `npm config get` verifies last-value precedence without network access.
Existing uncertain-upload, fixed receipt, metadata polling, authority and integrity
tests remain. Root types, lint, format, boundaries and docs passed. Full `check`
for the preceding shutdown increment is recorded below; it was not repeated for
this narrow transport-policy increment. Browser, hosted CI, other operating
systems and actual registry publication were skipped; no live upload behavior is
claimed. Skills: bugfix, ops-change and test-hardening. Source contracts changed:
release operations and this record. No public SDK/receipt schema, DB/storage,
dependency/version, hygiene or CI/runner policy changes.

## Release Check Stop Confirmation

Release checks have an independent one-second exit-confirmation budget after a
timeout, cancellation or process/pipe error. A missing close event or failed kill
cannot leave the runner waiting indefinitely. Owned pipes and listeners are
released; an unconfirmed process is unreferenced, without claiming it stopped.
Optional caller cancellation uses the same path and pre-abort starts no process.
Original causes remain private/non-enumerable and the public fixed error is kept.
Browser-session cleanup cannot replace the primary failure.

Focused release/check tests passed 27 cases / 247 assertions, including failed
termination, inherited pipes, exit without close, cancellation, spawn/pipe errors,
late events, cleanup failure and a real successful process. Full `bun run check`
passed 384 tests / 9,043 assertions in 64 files, quality/boundaries, builds,
root/Svelte types, 146 documents / 742 links, packed SDK/classic/declarations and
298 installed CLI checks. Browser UI, other operating systems, hosted CI and actual
publication were skipped for this local operational change. OS refusal can still
leave an unconfirmed descendant alive; failure is reported instead of hidden.
Skills: bugfix, ops-change and test-hardening. Source contracts changed: release
operations and this record. No public SDK/JSON schema, DB/storage, dependency,
version, hygiene or CI/runner policy changes.

## KataGo Host Cancellation and Failure Ownership

The example host replaces its unbounded promise write chain with a FIFO limited
to 64 entries and 8 MiB of UTF-8 data including LF and in-flight work. Scoped
termination removes queued unsent queries, while an active query still receives
its termination and other callers retain FIFO order. Cancellation of 100 queries
behind a blocked writer now transmits two lines after resumption instead of the
previously reproduced 200. Entry/byte capacity is released on removal/completion;
closure settles remaining writers and idle waiters with fixed errors.

EOF, spawn/write/pipe errors and framing overflow enter one shared shutdown
promise. Failure closes admission, clears framing/writes, fails provider requests
and reuses graceful EOF plus the existing forced-stop/exit-confirmation deadline.
Explicit stop blocks new provider work synchronously; stream errors and other
stop callers cannot start duplicate shutdowns. If a necessary termination cannot
fit in the full queue, the host fails closed and shuts down the process. A fixed failure
log excludes engine details; explicit `stop()` still exposes failed confirmation.
Optional host spawn/deadline dependencies permit isolated failure tests without
global module mocks or public SDK changes.

Focused host/process and existing shutdown tests passed 18 cases / 155 assertions:
100 cancellations, another caller's FIFO progress, exact UTF-8/entry capacity,
termination admission failure, write errors, EOF/pipe/spawn failure, one shutdown
lease, immediate stop rejection and the original forced-stop failure boundaries.
Actual CPU KataGo smoke on Bun passed all 35 existing context/perspective and
cancel/stale/dispose/stop/spawn/model checks using the retained local engine/model.
The final host implementation also passed the same 35 actual engine checks on
Node. Local evidence is in `.tmp/live-katago-D0Xe7x` (Bun) and
`.tmp/live-katago-zo05hf` (Node); these ignored reports are execution evidence only.

The final runtime `bun run check` passed: 378 tests / 9,019 assertions across 63
files, lint/format/boundaries, SDK/adapter/CLI builds, root/Svelte types, 146
documents / 742 links, packed SDK/classic/declarations and 298 installed CLI
checks. The final documentation-only record update was checked with `format`
and `docs`. Browser checks, other operating systems, hosted CI and publication
were skipped because this increment changes the local host process bridge;
no arbitrary remote transport, engine build/model or GPU support is claimed.
Skills: bugfix, SDK, test-hardening and ops-change. Source contracts changed:
KataGo host README, SDK KataGo guide and this validation record. No published API,
DB/storage format, dependency/version, hygiene rule or CI/runner policy changes.

## Automation Execution Ownership and Flow

The automation coordinator delegates bounded search, comment batching, scoring
and legal-point scans to private command handlers and projects its final record
response separately. Its body decreased from 307 to 122 lines. Budgets are
readonly values replaced by the coordinator; local result/point buffers retain
linear push-based accumulation. A private policy groups only automation request
limits (256 operations, eight record tools, 8,192 scanned cells); diagnostic
retention and record-tool result limits remain separate policies. New modules are
classified as headless in the existing boundary manifest.

Focused automation/diagnostic tests passed 22 cases / 162 assertions. Added cases
cover full schema validation before editing, tool-limit precedence over stale or
missing targets, expected-SGF precedence, first-failure short circuit, checkpoint
exceptions without a stale operation index, privacy and disposal. An independent
local comparison against `d486ff7` matched the complete schema and responses plus
diagnostics for 59 fixtures, including commands, branches, checkpoint output and
budget boundaries. Temporary comparison modules were removed after the run.

Combined `bun run check` passed without retries: 365 tests / 8,871 assertions
across 62 files, lint/format/boundaries, SDK/adapter/CLI builds, root/Svelte types,
146 documents / 741 links, packed SDK/classic/declarations and 298 installed CLI
checks. The final documentation-only update was checked with `format` and `docs`.
Browser checks, other operating systems, hosted CI and publication were skipped:
this increment changes headless automation and does not establish new browser or
cross-platform coverage. No performance speedup is claimed from this refactoring.

Skills: bugfix, refactor and SDK. Source contracts changed: automation and this
validation record. No public API signature/JSON schema, DB/storage schema,
dependency/version, repository hygiene rule or CI/runner changes.

## Automation Comment Location Ownership

Comment preview/apply responses copy the portable target and its path before
returning. Response fields, mutability, validation order and errors are unchanged;
responses no longer expose aliases into caller request data. Focused tests cover
both preview/apply, mutation in both directions, unchanged input and frozen input
with independently mutable returned paths. Skills: bugfix and SDK. Source contracts
changed: automation and this validation record. No public signature, storage
schema, version/dependency, repository hygiene or CI/runner changes.

## CLI Temporary File Ownership

Combined `bun run check` passed without retries: 360 tests / 8,834 assertions
across 62 files, lint/format/boundaries, SDK/adapter/CLI builds, root/Svelte types,
146 documents / 741 links, packed SDK/classic/declarations and 298 installed CLI
checks. The prepared production example build and Chrome 155 `--playback-only`
and `--recovery-only` smoke checks passed on the final runtime code. Playback
covered six consumer lifecycles with real timers; recovery covered real IndexedDB,
reload/two tabs, capacity/quota, backups, approval guards and deletion. Other browser
engines, physical devices, hosted CI and publication were not run. Skills also
include Playwright. Only documentation evidence changed after these checks.

CLI output now exclusively opens a temporary file and records ownership before
writing, closes it before publication and only cleans up an owned path. A refused
creation no longer deletes a colliding existing file. Required save arguments,
fixed output errors, input-alias protection and exclusive/force publication remain.
Private optional filesystem/ID dependencies allow isolated failure injection.

Six focused tests / 28 assertions passed using fresh real temporary directories:
collision with and without force, partial write, close failure, exclusive-output
refusal, normal/forced publication, cleanup and input preservation. Failed write
and close cases still perform real file creation/write/close before injecting the
error. Skills: bugfix, test-hardening, ops-change. Source contracts changed:
automation and this validation record. No CLI flags/response schema, DB/storage
schema, dependency/version, CI jobs or runner policy changes.

## Deterministic Playback and Autosave Failure Isolation

Playback options add an optional asynchronous scheduler and AbortSignal without
changing required arguments or returned state. Initial subscription failures
remove the listener and rethrow; later observer failures cannot prevent scheduling
or remaining notifications. Abort pauses and prevents restart without disposing
the borrowed controller. Studio autosave accepts optional clock/ID/scheduler
dependencies; status-rendering failures cannot suppress debounce or relabel a
successful write. Its close-flush and serial revision/owner semantics remain.

Focused playback/autosave tests passed 13 cases / 99 assertions, including exact
499/500ms debounce, interval reset at 4999/5000ms, pre-abort and running abort,
observer exceptions, private-error exclusion, leaf termination, reentrant host
navigation, revision ownership and final close flush. Playback unit tests now use
an explicit scheduler instead of three real 600/650ms sleeps. Existing production
browser checks retain real timer integration. Skills: bugfix, SDK, test-hardening.
Source contracts changed: playback, recovery and this validation record. Storage
schemas, versions, dependencies, CI jobs and runner policy are unchanged.

## Measured Browser Review Results

The full Chrome 155 comparison completed on 2026-10-22 with two warmups/eight
samples per timing condition and three independent memory contexts per version.
All 6 memory lifecycles, 128 navigation samples and 48 restore samples passed
correctness checks. Source/harness/fixture provenance and complete raw samples
are in `output/playwright/review-browser-comparison.json`.

- After first-tab close and forced GC, median extra JS heap fell from 6.439 MiB
  to 0.179 MiB. The closed first controller/record stayed alive in all three old
  runs and were collected in all three fixed runs. Later-tab controls were
  collected in both versions. This is not natural-GC scheduling/total-process RAM.
- For the 5,000-move, 5,080,904-byte backup, clean-start restore through two browser
  frames fell from median 412.05 to 310.20 ms (24.7%). Guarded restore excluding
  approval wait fell from 452.25 to 355.75 ms (21.3%). Final SDK validation remains.
- Move-number large/end handler burst averages were essentially unchanged:
  11.820 to 11.743 ms/action. Early/collection changes overlap noise/control gains;
  single-click two-frame timing also changes in both directions. This run does
  not demonstrate improved user-visible move-number navigation latency.

The [complete comparison](docs/engineering/34-browser-review-comparison.md)
records inputs, all conditions, ranges, counter-results, method and limits.
Harness lint/types/format, actual pilot/full browser runs and docs checks passed.
The product's 351-test/full package suite was not repeated for measurement-only
scripts/docs. Product APIs, persistence schemas, dependencies/version and CI jobs
are unchanged; no push or release was performed. Skills: refactor, ops-change and
Playwright.

## Browser Review Comparison Runner

`bun scripts/review-browser-benchmark.ts` compares committed `6ecd86c` and
`165ce03` Studio/SDK source snapshots without changing main or creating Git
worktrees. Both use the same production Vite configuration, installed dependencies
and isolated SDK-source aliases. `--quick` runs a reduced pilot. The local runner
is deliberately not added to CI; device budgets remain UNDECIDED.

The pilot passed on Chrome 155: actual first/later-tab close with GC/WeakRefs,
eight move-number conditions (including numbers off), and three backup conditions.
It checks rendered numbers, selected move, baseline/dirty, comments, reset history,
no page errors and no external requests. Timing and GC diagnostics use separate
browser contexts; the memory-only weak close probe is absent from timing contexts.
Root/Svelte runtime code and public APIs are unchanged. Harness lint and root
types passed. Full repeat counts, source/fixture hashes and results are recorded
by the runner in `output/playwright/review-browser-comparison.json`; the pilot
uses a separate output. Skills: refactor, ops-change and Playwright.

## Review Fixes: Restore Handoff and Combined Verification

Studio's restore input boundary validates before approval and passes the owned
immutable checkpoint to the typed replacement callback. The approval handler no
longer discards/repeats that result. The SDK still independently validates its own
limits: two checkpoint validations per restore instead of three (four SGF parses
instead of six when working/baseline SGFs differ). No trusted public bypass or
checkpoint schema change was added. Focused restore-input/draft-session/checkpoint
tests passed 17 cases / 384 assertions, including one preparation parse, one final
SDK validation, input ownership, strict limits, dirty guards and Undo.

The combined `bun run check` passed: 351 tests / 8,769 assertions across 61 files;
lint/format/boundaries; SDK, adapter and CLI builds; root/Svelte types; 145 documents
/ 739 links; packed SDK/classic/declarations and 298 installed CLI checks.
The existing build artifacts were reused for `build:examples:prepared`. Chrome 155
focused `--recovery-only`, `--workspace-only` and `--framework-only` scenarios all
passed on the final source. Recovery coverage includes real IndexedDB/reload/two
tabs, cancel/export approval, malformed input, a valid JSON draft with invalid SGF
rejected before dirty approval, stale/late operations and revision-checked deletion.
Workspace coverage includes initial-tab close and independent histories. Framework
coverage includes variation updates, remount and controller replacement.

Full cross-browser smoke and browser heap/latency profiling were not rerun. The
reference-release diagnostic and indexing counts above/below do not claim browser
memory amounts or latency percentages. Public API, storage schema, dependencies,
versions and CI workflow/job topology are unchanged. A local `--framework-only` runner flag
was added for the existing framework scenario. Skills: bugfix, SDK, refactor and
Playwright. Source contracts changed: public API explanation, encoding compatibility,
recovery and product specification.

## Move-Number Selected-Path Projection

Board frames calculate numbers by walking the selected game/path instead of
building a temporary whole-collection node map. Per-frame lazy reuse remains;
no persistent index/cache was added. Focused board-record/replay/variation suites
passed 8 tests / 168 assertions, covering root/intermediate setup, annotations,
passes, MN overrides, branches, multiple games, pinned inspection, edit/Undo/Redo,
held frames and no reads of unrelated subtree children.
An old/new operation-count diagnostic over five fresh navigation states matched
number results: string-keyed index insertions fell from 1,505 to zero at 301 nodes
and from 25,005 to zero at 5,001 nodes. This verifies removed indexing work, not a
browser latency percentage. Skills: SDK and refactor. Public API is unchanged.

## Successful Legacy Byte-Probe Recovery

The bounded strict-decoder recovery also handles a syntactically successful byte
probe that mistakes Shift_JIS/GB18030 comment trail bytes for delimiters and root
CA declarations. Recovery still requires every real root to agree with the fatal
decoder and preserves configured limits. SGF/import/comment-validation suites
passed 29 tests / 606 assertions. New cases cover the two reported byte fixtures,
comment preservation, UTF-8 reopening, exact value limits, byte limits, actual
mixed collections and failed controller imports retaining snapshots/export tickets.
Existing fake-CA, malformed bytes and escape-trail cases remain covered. No API,
dependency or encoding-support expansion was introduced. Skills: bugfix and SDK.

## Framework Variation Option Forwarding

React, Vue and Svelte forward `Board.variationHints` and `Viewer.variationMode`
on mount and reactive updates. Vue's nested viewer-board watch also includes
`variationHints`. All three examples expose the focused-mode toggle. The existing
framework scenario now verifies hints and collapsed continuations after option
updates, remount and controller replacement, plus restored all-variation rows and
unchanged clean state. `bun scripts/browser-smoke.ts --framework-only` passed on
Chrome 155, retaining the prior lifecycle, editing/Undo and callback checks.
`build:examples`, root/Svelte type checks and focused lint passed. The new narrow
runner flag reuses the existing scenario and cleanup; full smoke still runs it.
Public options are unchanged; this fixes their adapter behavior. Skills: bugfix,
SDK and Playwright. Combined full local checks are recorded above.

## Closed Initial Studio Tab Ownership

The workspace facade now targets a state-free object with the SDK prototype,
rather than its initial tab controller. Captured methods, `instanceof` dispatch,
generation changes, independent histories and detached snapshots remain intact.
The focused workspace suite passed 5 tests / 36 assertions. An isolated Node GC
comparison against the prior implementation retained the old first controller
and record, while collecting the old second tab and both fixed closed tabs.
This confirms reference release in that diagnostic, not a browser heap-size or
latency measurement. No SDK disposal semantics or public API changed.
Skills: bugfix and SDK. Combined browser workspace checks are recorded above.

## Parser Subphase Profile and Plain Value Boundaries

A private instrumented parser copy separated value decoding, semantic validation,
normalized UTF-8 export, freezing and the remaining syntax/input work. It used a
4,032,050-character ASCII / 8,001-node record, two warmups and twelve samples.
Normalization includes its raw-value decoding so it is not counted twice.

| Instrumented phase median | Milliseconds |
| ------------------------- | ------------ |
| Value decoding            | 6.153        |
| Semantic validation       | 26.438       |
| Normalized UTF-8 export   | 11.877       |
| Freezing                  | 31.207       |
| Remaining syntax/input    | 82.668       |
| Total                     | 160.320      |

The requested three phases did not cover the dominant remaining work, so syntax/
input and freezing are reported separately. Per-value timers and copied code affect
JIT/GC behavior; these are diagnostic-copy timings, not production latency. Phase
medians are not additive. The largest remaining syntax/input category motivated
removing the per-character boundary loop for plain values. A combined global
backslash/closing-bracket search resets for every value; escaped or unterminated
values retain the existing scanner. Plain over-limit input reports the same first
excess UTF-16 offset. All existing decoding, semantic, normalized-export and
byte/node/depth/value/expanded-area checks still run.

A separate comparison with no internal timers alternated old/new parsers in one
process, two warmups and twelve measured parses each per fixture (8,001 nodes).
Local Bun 1.4.3 medians in the completed run were:

| Fixture      | ASCII bytes | Before ms | After ms |
| ------------ | ----------- | --------- | -------- |
| Long plain   | 4,032,020   | 151.137   | 90.695   |
| Short plain  | 40,020      | 63.673    | 62.225   |
| Escaped text | 3,232,020   | 340.065   | 317.285  |

Runtime/load variance was substantial; these local measurements do not establish
browser/device latency or a fixed improvement for every input. Private diagnostics
do not add production timers, exported API or retained global caches.

Focused SGF/comment-limit/checkpoint tests passed 33 cases / 865 assertions. New
checks cover boundary-search reset across values/games and exact Unicode UTF-16
limit offsets; existing escaped/truncated diagnostics and all limit guards remain.
An isolated differential check against the unchanged `fe92996` parser matched
complete results/diagnostics for 18,724 generated escape/delimiter/newline/Unicode/
value-limit combinations.

The complete local `bun run check` passed: 344 tests / 8,691 assertions across
59 files, lint/format/boundaries, SDK/adapter/CLI builds, root/Svelte types,
145 documents / 739 links, packed SDK/classic/declarations and 298 installed CLI
checks. No public API, storage schema, dependency/version, runner or repository
hygiene change was needed. Browser scenarios were not rerun for this parser
boundary-search change; browser/device performance remains unverified.
Skills: SDK and refactor.

## Large-Record Edit Phase Profile and Raw Value Slices

A local Bun 1.4.3 phase diagnostic used the same 4,032,020-character ASCII /
8,001-node record, fourteen changing root-label edits, two warmup cycles and twelve
timed edit/checkpoint cycles. Parser timing includes normalized export validation;
the separate serialization timing excludes serializer calls nested inside parsing,
so phases do not double count. Instrumentation is private diagnostic code, not a
new public profiling API or production timer.

| Median milliseconds | Before  | After  |
| ------------------- | ------- | ------ |
| Parsing             | 194.263 | 71.619 |
| Index rebuild       | 7.670   | 4.001  |
| Dirty comparison    | 0.409   | 0.364  |
| Outer serialization | 7.319   | 5.651  |
| Other work          | 1.876   | 1.725  |
| Whole workflow      | 211.271 | 85.133 |

Parsing was the dominant measured phase. The parser now scans exactly as before
but retains the raw input slice instead of concatenating one character at a time.
Value length is still checked after consuming the same code units/escape pairs;
all syntax, decoding, semantics, byte/node/depth/expanded-area limits, freezing and
normalized-export checks remain. No index or dirty-comparison implementation was
changed; their timing differences include ordinary runtime/GC variation. Per-phase
medians need not sum to the total median. These synchronous local measurements do
not establish browser/device latency or performance for all record/edit shapes.

Focused SGF/comment-limit/checkpoint tests passed 32 cases / 861 assertions. The
new regression checks long Unicode raw values, repeated values, escaped closing
delimiters/backslashes, exact limit boundaries and exact truncated/over-limit error
offsets. An isolated differential diagnostic compared the committed previous parser
with this parser for 18,724 generated combinations of escape/delimiter/newline/
Unicode text and value limits; all complete results and diagnostics matched.

The complete local `bun run check` passed: 343 tests / 8,687 assertions across
59 files, lint/format/boundaries, SDK/adapter/CLI builds, root/Svelte types,
145 documents / 739 links, packed SDK/classic/declarations and 298 installed CLI
checks. No public API, storage schema, dependency/version, runner or repository
hygiene change was needed. Browser scenarios were not rerun for this parser
allocation change; browser/device timing remains unverified. Skills: SDK and refactor.

## Reusing Fully Validated Edit SGF

Full edit validation previously serialized a candidate and discarded that text
after parsing it. Successful validation now places that exact string in the
existing two-entry serialization cache for checkpoint/export reuse. Parsing and
UTF-8 accounting remain before insertion; failed candidates cannot evict either
active checkpoint entry. Comment delta validation still serializes lazily because
its probes are not whole-record exports. Import/recovery/disposal clearing and
checkpoint schema/restore validation are unchanged.

Focused checkpoint/comment-limit/controller tests passed 32 cases / 819 assertions.
New regressions require one full candidate serialization per edit, a fresh full
parser call per marker edit, exact validated/export/checkpoint text equality across
Unicode/escaped labels and collections, unchanged dirty/state snapshots and no
cache eviction after expanded-point-limit refusals. Existing canonical-header,
UTF-8/value/node/depth, raw-escape, Undo/Redo and recovery checks remain.

A local Bun 1.4.3 before/after diagnostic used the same 4,032,020-character ASCII /
8,001-node record, fourteen changing label edits, two warmup cycles and twelve
timed edit/checkpoint cycles. Working-record serializations fell from 28 to 14.
Checkpoint median fell from 7.120ms to 0.0685ms (sample totals 92.634ms to 0.882ms).
Full edit-plus-checkpoint median was 202.530ms before and 189.692ms after; the
edit path remains the dominant cost. These synchronous local timings do not
establish browser/device latency, every edit path's cost or storage/exit durability.

The complete local `bun run check` passed: 342 tests / 8,677 assertions across
59 files, lint/format/boundaries, SDK/adapter/CLI builds, root/Svelte types,
145 documents / 739 links, packed SDK/classic/declarations and 298 installed CLI
checks. No public API, storage schema, dependency/version, runner or repository
hygiene change was needed. Browser scenarios were not rerun for this private
cache change; browser/device latency and abrupt-exit durability remain outside
this run's evidence. Skills: SDK and refactor.

## Large-Record Checkpoint Serialization

Checkpoint creation already reused serialized SGF without reparsing. The two-entry
cache previously evicted by insertion order, however, so repeated edit/checkpoint
cycles serialized the unchanged export baseline again on alternate edits. Reads
now refresh recency while retaining the same two-record/string bound. Import,
checkpoint replacement and disposal still clear the cache; schema and restore
validation are unchanged.

A new regression first failed with four baseline serializations instead of one.
After the fix, focused checkpoint/controller/import tests passed 25 cases / 421
assertions, including navigation reuse, acknowledged older export baselines,
Undo/Redo, import, checkpoint replacement, disposal and the oversized-envelope guard.

A local Bun 1.4.3 diagnostic used the same 4,032,020-character ASCII / 8,001-node
record before and after: initial checkpoint, two edit/checkpoint warmups and twelve
timed checkpoints, excluding edit time. Baseline serializations across initialization
and all fourteen edits fell from eight to one. Checkpoint median was 10.726ms before
and 7.156ms after; the twelve samples totaled 132.240ms and 88.726ms respectively.
These synchronous local measurements do not establish browser/device end-to-end
latency or storage/exit durability.

The complete local `bun run check` passed: 340 tests / 8,626 assertions across
59 files, lint/format/boundaries, SDK/adapter/CLI builds, root/Svelte types,
145 documents / 739 links, packed SDK/classic/declarations and 298 installed CLI
checks. No public API, storage schema, dependency/version, runner or repository
hygiene change was needed. Browser scenarios were not rerun for this private
serialization-cache change; browser/device latency and abrupt-exit durability remain
outside this run's evidence. Skills: SDK and refactor.

## Autosave Completion Handoff

Two deterministic regressions reproduced a queued checkpoint being stranded between
the write loop's completion and its promise cleanup: saving new work while closing,
and explicitly retrying a quota failure. The drain now continues queued checkpoints
and keeps existing flush/close promises pending until those writes finish. Revisions,
separate session owners, serial writes and explicit-only retries are unchanged.

Focused draft session/storage tests passed 8 cases / 58 assertions. The regressions
hold the second write open to verify completion waiters, checkpoint contents and
the correct successful/failed predecessor revision. The complete local `bun run check`
also passed: 339 tests / 8,583 assertions across 59 files, lint/format/boundaries,
SDK/adapter/CLI builds, root/Svelte types, 145 documents / 739 links, installed
SDK/classic/declarations and 298 installed CLI checks. No version, dependency,
public API, storage schema, runner or repository hygiene change was needed.
Browser tests were not rerun for this promise-queue-only change; actual IndexedDB
and abrupt process-exit durability are not established by the storage doubles.

## SGF Expanded Point Budget

Compressed point lists now validate with row bitsets, retaining duplicate/setup
conflict detection across both 32-bit words of a 52-line board. The optional
`maxExpandedPoints` limit defaults to 1,000,000 points, shared across all nodes,
properties and games; permitted empty lists cost zero. Text/byte imports and
controller full validation use the same guard. C-only validation retains its
existing proof because comments do not change point-list area.

Focused SGF/controller/comment-limit tests passed 37 cases, and strict typecheck
passed. Tests cover exact budget boundaries, collections, compressed overlap,
setup conflicts and default refusal. A local Bun 1.4.3 diagnostic compared the
previous parser with this parser on the same accepted 200-node 52-line compressed
marker record: one warmup/five samples, median 267.953ms versus 8.702ms. This is
synchronous local parsing evidence, not a browser/device latency guarantee.
Complete repository/browser/consumer validation passed in the combined run below.

## Analysis Session Replay Proofs

Session-local SDK-controller proofs avoid replay for comment/export-only state
notifications, and extend already verified paths by one recorded/legal transition.
Cold/public extraction still validates the full history. Proofs retain at most 128
entries and 100,000 combined path/move steps and clear on record/game/generation/
settings changes. Setup resets legal epochs; disposal drops the reader and cache.

Focused analysis/KataGo/rules tests passed 32 cases / 406 assertions, and strict
typecheck passed. A 100-move session regression observes zero recorded replay calls
for comment/export updates, then two for each next step (controller plus context),
and compares the resulting context with independent full extraction. Additional
checks compare setup/MN, markers, Undo/Redo, illegal archived history, recovery by
setup and imports against full extraction. Existing cancellation/reentrancy/late
result checks remain. The combined production browser and actual local engine
checks below also passed.

## Prepared Studio Imports

Studio now prepares an immutable controller-owned import before host approval
and applies that exact parsed record without decoding the original input again.
The public prepare/apply methods retain fixed custom limits, locator validation,
dirty guards, generation/owner identity and atomic replacement semantics. Unused
previews are weakly retained; imports/checkpoint replacement invalidate older ones.

Focused import/controller/checkpoint tests passed 24 cases / 378 assertions; SDK
build and strict root typecheck passed. New regressions check one byte-decoder
invocation, exact parsed-record identity after application, independently owned
input bytes, dirty/foreign/forged/reused/superseded refusal, locator and custom
point/node limits, checkpoint invalidation and disposed access. Existing tests
retain baseline, Undo and export-ticket behavior. The combined production browser
run passed actual import/edit/export/reopen and Export/Discard/Cancel guards.

## Bounded Local Engine Shutdown

The example host retains graceful EOF after queued writes and a five-second
grace deadline, then sends SIGKILL, destroys inherited output pipes and bounds exit
confirmation to one additional second. Missing confirmation and kill failure
reject with a fixed diagnostic and release the child reference; stop remains
idempotent in the host. A late write completion cannot reopen a completed stop.

Five focused shutdown tests passed, covering normal exit, queued-write EOF,
blocked writes, forced exit, inherited pipe cleanup, missing confirmation and
redacted kill failure. Strict root typecheck passed. The tests use short internal
helper deadlines and deterministic process doubles. The actual retained local
KataGo binary/model passed all 35 Node 24 host integration cases: three reporting
perspectives, contexts, cancellation/stale/dispose/host stop and process failures.
No new model/binary download or external provider was used. Unix signal-resistant
process behavior is covered by the helper doubles, not claimed as a real Unix run.

## Single-Build CI and Combined Improvement Validation

The complete code plan now builds SDK/adapter/CLI artifacts once in `check`, then
reuses them for installed adapters, production examples/browser and the standalone
installed starter. Ordinary standalone commands still rebuild prerequisites. The
CI regression expands command composition, counts exactly one SDK build and
retains every installed/browser/security gate. No cross-job artifact cache, fewer
scenarios, retries or higher workflow timeout were introduced.

The actual local complete plan passed without retries:
`bun run ci:run --base 0000000000000000000000000000000000000000 --head HEAD`.
Its log contains one SDK build pipeline, 337 tests / 8,567 assertions across 59
files, root/Svelte types, lint/format/boundaries, docs (145 documents / 739 links),
packed SDK/classic/declarations, 298 installed CLI checks, React/Vue/Svelte installed
types/SSR consumers, complete Chrome 155 production browser scenarios and the
independently installed starter production browser workflow. File/permission
signals passed and the live dependency audit reported no vulnerabilities among
174 packages. No dependency declaration/lockfile change was needed.

The separate retained KataGo/Node host run passed all 35 real integration cases.
This validates the local Windows tools/artifacts and selected engine/model only;
hosted Linux CI, other browsers/physical devices and a real Unix signal-resistant
process were not executed. No hosted CI, publication, push or deployment occurred.
Source-of-truth changes are the product spec, SDK/API/compatibility/analysis docs,
example engine lifecycle docs, CI operations doc and this validation record.
Public additions are the optional expanded-area limit and controller import
preparation types/methods. DB/storage schemas, dependencies, selected release
version and repository hygiene rules are unchanged. Skills: SDK, bugfix, refactor,
ops-change and Playwright. The package-specific release contract retains explicit
version selection without automatic bumps.

## Validation Source of Truth

This document owns stable validation names for this scaffold.

Feature evidence sections retain earlier scoped implementation results and counts.
Their prior command availability or remaining-work notes are historical; current
commands and coverage limits belong to Runner Policy and the active readiness review.
In particular, migration-check is now configured as documented below.

## Source Failure Diagnostic Preparation Budget Evidence

The three recovery-failure diagnostics prepared a fresh real backup inside the
same default five-second body as the failure execution and preservation checks.
A local Windows Bun 1.4.3 profile measured clone/object/checkout preparation at
990.02/1048.17/1035.50ms, operation execution at 313.93/541.89/980.40ms and assertions
at 116.02/98.69/90.78ms. The backup-failure case required no prepared backup;
its operation/assertions measured 616.78/92.47ms. All four passed 23 assertions
in 9.71s. Earlier complete runs reported checkout-failure totals near the default
budget; no external OS/process-startup cause is claimed as captured.

Each table row now registers its own scope and `beforeEach`. Recovery rows create
a fresh backup and retain reviewed request/original bytes there; the backup row
still prepares no backup. Fixture, preparation and diagnostic retain their separate
default five-second deadlines. The same three successful backups and four fresh
repositories remain, with no added Git calls, shared backup, `beforeAll`, caching,
retry, concurrency or increased timeout. Aggregate work is unchanged; this isolates
preparation cost rather than promising faster Git execution.

All four tuples, the entire actual-Git/failure/assertion body and unrelated tests
are byte-identical to the previous revision. The intercept still executes the real
command before injecting failed status/stdout/stderr/error; real preceding recovery
work is retained. Fixed code/stage/reason, raw-message/path/cause exclusion, source
cleanliness and original bundle preservation checks remain. Spies are installed
after preparation and restored in `finally`; no production test hook is introduced.

Ignored original/new diagnostic copies inserted the same 3300ms delay before
recovery backup preparation. The original checkout-failure case exceeded its body
deadline (5883.19ms reported, five assertions completed, a pending child killed).
The scoped version passed all six assertions (7396.36ms reported). Totals include
hooks; each individual deadline is unchanged. No delay or timing assertion is
committed. This controlled budget test does not identify a historical external
stall; any individual hook or operation can still exceed its deadline.

Strict root typecheck passed. The normal focused file passed the same 24 tests /
142 assertions in 40.52s. All four diagnostic cases retain their 23 assertions.

The full `bun run check` passed without retries: unchanged 324 tests / 8,465
assertions across 57 files (52.20s tests), lint/format/boundaries, SDK/adapter builds,
root/Svelte types, docs (145 documents / 739 links), packed SDK/classic/declarations
and installed CLI 298 checks. No test/source changed after that pass; only final
documentation evidence received format/docs/whitespace checks afterward.

Only `scripts/source-backup.test.ts` and this validation source of truth change.
Applied skills: `test-hardening` and `ops-change`. Production backup/recovery guards,
command counts, process limits and isolation remain unchanged, as does the contract
in `docs/ops/maintainer-recovery.md`. No API, DB/storage schema, dependency/version,
repository hygiene or CI/runner policy changes. Browser/device/provider/account
and remote publication checks are outside this test-only change.

## Source Backup Refusal Test Budget Evidence

One refusal test accumulated two successful backups, three input rejections,
a corrupt-bundle rejection/preservation check, a dirty-source rejection/content
check and invalid-workspace rejection under one default five-second body. A local
Bun 1.4.3 Windows profile measured backups at 805.84/787.07ms, reviewed-input checks
at 4.94ms, corruption checks at 3.45ms, dirty-source work at 105.44ms and workspace
work at 1.32ms (2431.05ms reported including fixture setup). Earlier runs reported
3192.52 and 4759.84ms; no external OS/startup stall is claimed as captured.

Three scoped tests now cover reviewed-input/workspace precedence, corrupt-bundle
preservation and dirty-source preservation. All eight original assertions retain
their tokens and string contents, ignoring whitespace and optional trailing commas.
Workspace refusal still sees the extra input file and dirty README, preserving its
precedence over invalid reviewed input. Other tests are byte-identical. The same
two successful backups and one refused backup attempt remain: body Git-call counts
change from 15 together to 7/7/1. Metadata-only checks stay grouped to avoid extra
backups. Each case gets a fresh repository from the existing `beforeEach`; this
adds two repository fixtures (12 fixture Git calls), trading some aggregate setup
cost for independent deadlines and isolation. It does not claim faster Git or
lower total runtime. No shared fixture, retry, concurrency or timeout increase.

Ignored original/new diagnostic copies inserted identical 2000ms delays before
each backup attempt. The original exceeded five seconds during its second backup,
killed its pending Git child and emitted follow-on `check` at `backup-source`
(5801.14ms reported). All three split cases passed the same delays and all eight
assertions (3556.47/3594.11/2978.59ms reported). Reported times include hooks. No delay
or timing threshold is committed. This proves resilience to cumulative work,
not the source of an actual external stall; any individual case can still time out.

Strict root typecheck passed. The normal focused file passed 24 tests / 142
assertions in 40.06s (previously 22 tests / 142 assertions); the three refusal cases
reported 1454.53/1601.57/826.86ms. These local samples are not a cross-machine
latency guarantee or a controlled aggregate-runtime comparison.

The full `bun run check` passed without retries: 324 tests / unchanged 8,465
assertions across 57 files (69.79s tests), lint/format/boundaries, SDK/adapter builds,
root/Svelte types, docs (145 documents / 739 links), packed SDK/classic/declarations
and installed CLI 298 checks. No test/source changed after that pass; final
documentation evidence received format/docs/whitespace checks.

Changed files are `scripts/source-backup.test.ts` and this validation source of
truth, using `test-hardening` and `ops-change`. Production backup/recovery validation,
seven/eight success-call budgets and isolation remain unchanged. No API, DB/storage
schema, dependency/version, repository hygiene or CI/runner policy changes.
The contract in `docs/ops/maintainer-recovery.md` remains in force; browser/device,
provider/account and remote publication checks are outside this test-only change.

## Source Recovery Success Test Budget Evidence

The fixture already had a separate default deadline, but the success test still
charged two remote/config Git calls, seven backup calls, eight recovery calls and
final preservation assertions to one default five-second body. A local Windows
Bun 1.4.3 profile measured remote/config preparation at 335.30ms, backup at
1207.10ms, input preparation at 0.54ms, actual recovery at 2090.59ms and assertions
at 170.15ms. The complete reported test took 5003.99ms, including its fixture hook.
Previous uninstrumented runs both exceeded the body deadline and passed; no exact
external OS/process-startup cause for that intermittent variation is established.

The success case now has a nested scoped `beforeEach` that configures its fresh
source and creates the reviewed backup before the actual recovery test starts.
The outer repository fixture, inner backup preparation and test body retain their
separate default five-second deadlines. Preparation remains real, local and fresh;
there is no `beforeAll`, shared backup across tests, retry, concurrency, increased
timeout or mocked successful recovery. Other tests' preparation is unchanged.

Every recovery statement and all 17 original assertions are retained verbatim
apart from indentation. The test still observes exactly eight actual Git calls,
full strict object checking, bundle verification, refs/tree/content restoration,
clean source/checkout, original config/bundle bytes, environment/config/hooks and
file-only isolation, output/deadline bounds, and all six receipt completion stages.
Spies still start after backup preparation and restore in `finally`. All other
backup mutation, recovery rejection, diagnostic and argument cases remain intact.
Production operations, their seven/eight command budgets and validation are unchanged.

Ignored diagnostic copies inserted identical preparation delays before remote
configuration. At 2500ms the original passed; at 3300ms it exceeded the body budget,
killed a pending Git child and emitted a follow-on `check` at `recovery-identity`
(5767.13ms reported). With the same 3300ms delay, the scoped-hook version passed
all 17 assertions (6500.25ms reported). Reported total elapsed time includes hooks;
passing above five seconds does not increase any individual deadline. This
controlled reproduction demonstrates budget coupling, not the external source
of the historical stall or faster Git execution. No delay or timing assertion
is committed. An initial diagnostic path needed explicit `./.tmp/` for Bun to
select the ignored copy; it did not run a test until corrected.

The normal focused file passed all 22 tests / 142 assertions in 39.54s; the
success case reported 3274.99ms. Strict root typecheck passed after matching the
prepared filesystem buffers to their non-shared `Buffer<ArrayBuffer>` type.

The complete `bun run check` passed without retries: unchanged 322 tests / 8,465
assertions across 57 files (58.63s for tests), lint/format/boundaries, SDK/adapter
builds, root/Svelte types, docs (145 documents / 739 links), packed SDK/classic/
declarations and installed CLI 298 checks. The target source/test changes were
final before that pass. Only documentation evidence was updated afterward and
received final format/docs/whitespace checks. A source comparison also confirmed
all tests outside this scoped success case were byte-identical to the previous
revision. The adjacent combined rejection case has previously approached the
same budget; it remains a separate assessment rather than expanding this change.

Changed files are `scripts/source-backup.test.ts` and this validation source of
truth. Applied skills are `test-hardening` and `ops-change`. No public/private
API, DB/storage schema, production code, dependency/version, repository hygiene or
CI/runner policy change is introduced. The operational recovery contract in
`docs/ops/maintainer-recovery.md` remains unchanged. Browser/device/provider-account
and remote publication checks are outside this test-only change. A single recovery
operation or hook can still time out under a sufficiently long external stall.

## Source Git Failure Reason Evidence

Source operation failures previously identified the active phase but reported all
Git launch errors, timeouts and nonzero exits as `check`. The private release CLI
now optionally adds a fixed `reason` alongside that unchanged code and stage.
`ENOENT` maps to `unavailable`, `ETIMEDOUT` to `timeout`, positive exit status without
a spawn error to `exit`, and other errors/signals/missing status to `failed`.
Error classification uses only exact allowlisted codes and process status; no raw
message, path, arguments, stdout/stderr, signal name or exit number is retained.
Unknown errno text is never reflected. Non-Git errors omit `reason`.

A local Bun subprocess probe observed `ENOENT` with missing Git in PATH,
`ETIMEDOUT` with a bounded authored child process, and status 3 without a spawn
error for an explicit child exit. These are observed categories, not guaranteed
root causes; `ENOENT` can also indicate a missing working directory.
Six focused result cases cover these categories, output-buffer failure, an unknown
private errno and signal termination. Each asserts exact safe error fields, no
cause, unchanged source and no backup publication. Existing real-Git recovery
failure/preservation tests remain. An actual private release CLI subprocess checks
unavailable Git JSON, empty stderr and absence of supplied paths; missing-input and
argument errors still omit the reason. No 60-second timeout is added to tests.

Success validation and isolation are unchanged: seven backup and eight recovery
Git calls, independent final source/input checks, strict object/bundle/ref/tree and
clean-checkout validation, file-only protocols, isolated config/hooks, disabled
lazy fetch/replacements, shell avoidance, 60-second deadline and 8MiB output bound.
SDK/public CLI, DB/storage schema, dependencies, versions, hygiene and CI/runner
policy are unchanged. Source-of-truth documents are this file and the maintainer
recovery guide. Browser/device/provider and remote publication checks are outside
this local private-process diagnostic change.

Validation: `bun run typecheck` passed after narrowing the runtime error's
optional `code` field. The first focused run passed 21 cases but the existing
combined backup/recovery success case exceeded its unchanged five-second budget
(6010ms; the runner killed its pending child). Its isolated rerun passed in 3346ms.
The final complete `bun run check` passed without retries: 322 tests / 8,465
assertions across 57 files, installed CLI 298 checks, lint/format/boundaries,
SDK/adapter builds, root/Svelte types, docs (145 documents / 739 links) and packed
SDK/classic/declarations. Existing test deadlines and CI policy were not changed;
the intermittent success-test budget remains a follow-up. Both operation bodies
before their catch clauses were byte-identical to the previous revision, confirming
that success work and validation statements were retained. No source changed after
that full pass; final documentation evidence received format/docs/whitespace checks.

## Source Backup and Recovery Failure Diagnostics

All source Git subprocess failures previously became the same `check` error;
private release CLI JSON contained no operation phase. A source-operation error
now extends the existing release error with a fixed stage label. Workspace,
setup, initial/final source checks, bundle/manifest work and each recovery phase
are labeled as documented in
[maintainer recovery](docs/ops/maintainer-recovery.md#privacy-safe-failure-stages).
The private `banora.release-command/v1` error object adds optional `stage` only
for failures caught after source operations start. Existing error codes, exit
status 1 and stage-free argument rejection remain; unknown runtime/filesystem
exceptions still map to `io`. SDK and installed public CLI APIs are unchanged.

Stage values are implementation literals, never interpolated input. Wrappers
discard underlying exceptions rather than retaining messages, causes, paths,
command arguments or Git stdout/stderr. The CLI serializes code and stage, plus
the optional fixed Git reason documented above.
No partial-success claim or new failure receipt/log is introduced; abrupt process
termination cannot guarantee a JSON response. Success manifests/receipts and all
validation, byte-preservation, Git-call budgets and isolation settings are unchanged.
A lexical comparison of both operation bodies retained the original operation
tokens and string contents, excluding stage assignments, catch wrappers, whitespace
and optional trailing commas introduced by formatting.

Four regressions run real fixture Git work and inject failed results carrying an
authored private detail in stdout, stderr and an underlying error with a path.
Bundle, clone, object-check and checkout failures retain `check`, expose the correct
fixed stage, omit raw details/causes and preserve the clean source and original
bundle. Existing shallow, final-source-race and changed-checkout cases additionally
assert their distinct stages. Actual release CLI subprocesses with Git unavailable
or a missing reviewed input return exact safe JSON, exit 1 and empty stderr, with
no supplied path reflected. Invalid-argument JSON remains exactly stage-free.
Focused coverage passed 16 tests / 106 assertions, previously 11 / 73.
The full `bun run check` passed on its first attempt: 316 tests / 8,429 assertions,
installed CLI 298 checks, lint/format/boundaries, SDK/adapter builds, root/Svelte
types, docs and packed SDK/classic/declarations. Final documentation-only evidence
updates were checked separately with formatting, documentation and whitespace checks.

Changed source-of-truth documents are this validation contract and
`docs/ops/maintainer-recovery.md`; implementation changes are confined to private
source operations and release-command serialization plus their tests. No SDK/storage
schema, dependency, repository hygiene or runner/CI policy changes are introduced.
Browser/device, provider/account and remote publication checks are outside this
local diagnostic change. No actual credentials or private provider data are used.

## Source Recovery Checkout Query Evidence

A real-Git stage profile found nine recovery commands, with separate checkout
`rev-parse HEAD` and `status --porcelain` calls taking 253.85 and 204.43ms in one
1878.01ms recovery. The checkout check now uses one
[`status --porcelain=v2 --branch`](https://git-scm.com/docs/git-status#_porcelain_format_version_2)
observation. Exactly one `branch.oid` header must match the independently reviewed
commit, and any non-header line rejects the checkout as dirty. Other headers are
ignored as specified by Git; LF and CRLF are accepted. This preserves current
checkout identity and staged/worktree/untracked-change checks without deriving
checkout state from earlier mirror metadata. Recovery now uses eight Git commands.

Strict full object checking, bundle verification, exact mirror refs/tree, detached
checkout creation, tracked-file counting and final original-byte/schema verification
remain separate and unchanged. Config/hook isolation, file-only protocols, disabled
lazy-fetch/replacements, bounded output, subprocess deadlines and shell avoidance
are unchanged. No cache, retry, parallel Git work or test injection API is added.

Four alternating before/after pairs recovered the same authored two-commit/tag
bundle using real Git 2.55.0.windows.5 and Bun 1.4.3. Complete recovery medians were
1388.94 -> 1242.15ms (about 11% lower); raw before samples were
[1196.82, 1731.02, 1456.00, 1321.88] and after
[1246.79, 1341.07, 1237.51, 1168.89]ms. Checkout-query medians were
229.49 -> 110.19ms. All eight receipts agreed on source/tree, refs, bundle identity,
manifest hash, tracked count and all six completed stages; recovered README bytes
and original bundle bytes also matched. One complete pair was slower after the
change. These instrumented local fixture samples exclude runner startup and do
not establish large-history, other-OS or CI timing guarantees. No timing threshold
or instrumentation is committed.

Regressions mutate the actual recovered checkout immediately after real worktree
creation: tracked content, an untracked file, or a different commit with the same
tree. Every case rejects with `integrity`, preserves the change and original bundle,
and writes no success receipt. The existing successful restore additionally observes
eight actual commands, strict object/bundle checks and all calls' environment,
protocol, shell, time and output bounds. Spies are restored in `finally`; original
restore/config/content/corruption/argument checks remain. Focused coverage passed
11 tests / 73 assertions, previously 8 / 53.
The full `bun run check` passed on its first attempt: 311 tests / 8,396 assertions,
installed CLI 298 checks, lint/format/boundaries, SDK/adapter builds, root/Svelte
types, docs (145 documents / 738 links) and packed SDK/classic/declarations.

Changed files are the private recovery implementation, its tests and this validation
source of truth. The operational contract in `docs/ops/maintainer-recovery.md`
remains in force. Public API/CLI/schema, DB, dependencies, repository hygiene and
runner/CI policy are unchanged. Browser/device/provider-account and off-device
recovery checks are outside this local Git optimization.

## Source Backup Metadata Query Evidence

The initial source observation formerly launched three separate Git processes for
shallow status, HEAD and its tree. It now uses one `rev-parse` call for those three
values, rejects any unexpected field count, shallow result or invalid 40/64-digit
object IDs, and preserves the initial dirty-worktree and exact ref checks.
Successful capture launches seven Git processes instead of nine. The final dirty
worktree, HEAD and exact refs observations remain separate fresh commands after
bundle creation; no initial result is cached across that boundary. Bundle hashing,
exclusive manifest creation, isolated config/hooks, file-only protocols, process
bounds and all recovery checks are unchanged.

Four alternating before/after pairs on the same authored two-commit/tag repository
used real Git with Bun 1.4.3 on Windows. Instrumented complete-backup medians were
1268.62 -> 902.55ms (about 29% lower); raw before samples were
[1375.72, 1372.41, 1064.97, 1164.83] and after
[1001.39, 970.36, 785.88, 834.75]ms. Combined revision-query medians, including the
unchanged final HEAD query, were 507.84 -> 230.10ms. All eight captures retained
identical source/tree, refs and bundle byte hashes. These local fixture samples
exclude runner startup and do not establish large-history or CI latency guarantees;
no timing threshold, benchmark instrumentation or retry is committed.

Regressions observe actual Git calls and independently resolve the expected source,
verify shallow rejection before output creation, and mutate each of worktree, HEAD
and refs immediately after successful real bundle creation. A same-tree commit
isolates the HEAD check from dirty-worktree rejection. Every mutation is rejected
without reverting the concurrent change or writing a success manifest. Spies are
restored in `finally`; production code receives no test callback or injection API.
The original restore and corruption/argument tests remain intact. Focused coverage
is now 8 tests / 53 assertions, previously 3 / 34.
The full `bun run check` passed on its first attempt: 308 tests / 8,376 assertions,
installed CLI 298 checks, lint/format/boundaries, SDK/adapter builds, root/Svelte
types, docs (145 documents / 738 links) and packed SDK/classic/declarations.

Only the private operations implementation, its tests and this validation source
of truth change. Public API/CLI/schema, database, dependencies, repository hygiene
and runner/CI policy are unchanged. The operational recovery contract in
`docs/ops/maintainer-recovery.md` remains in force. Browser/device/provider-account
and off-device durability checks are outside this local Git optimization.

## Git Source Recovery Test Budget Evidence

The real-Git backup/recovery test previously charged six fixture Git processes,
remote/config setup, nine backup commands, nine recovery commands and final
assertions against one default 5-second deadline. A local instrumented Windows
Bun 1.4.3 sample measured fixture preparation at 795.84ms, backup at 972.26ms and
recovery at 1275.62ms (3343.54ms for the complete test). Individual Git commands
in that successful restore took about 90-299ms. The original intermittent OS or
process-startup stall was not captured; no specific external cause is asserted.

The two real-Git tests now prepare fresh authored repositories in a scoped
`beforeEach`. Setup and each test retain their separate default 5-second deadlines;
no repository is shared between tests, and the argument/CLI test remains outside
the hook. All original 3 tests / 34 assertions remain. Production backup/recovery,
strict object/bundle checks, exact refs/tree/history, clean checkout, remote/config
isolation, original-byte preservation and every rejection case are unchanged.
This isolates the preparation budget; it does not claim faster Git execution.

Ignored diagnostic copies added only a 2500ms preparation delay. The original
restore test timed out at 5002.87ms, killed a dangling Git process and emitted a
follow-on `Release: check` rejection at the recovery worktree command, matching
the previously observed failure shape. With identical delay, the scoped-hook
version passed all 12 restore assertions (6156.70ms including preparation). This
reproduces cumulative deadline exhaustion without proving the historical external
stall. No delay, retry, concurrent execution or timeout increase is committed.
The normal focused file passed all 3 tests / 34 assertions in 6.05s.
The full `bun run check` passed 303 tests / 8,357 assertions, installed CLI 298
checks, lint/format/boundaries, SDK/adapter builds, root/Svelte types, docs (145
documents / 738 links) and packed SDK/classic/declarations. No retry was needed.

Only `scripts/source-backup.test.ts` and this validation source of truth change.
Public API, database/schema, production Git commands, dependencies, repository
hygiene and runner/CI policy remain unchanged. Browser/device and provider/account
recovery checks are outside this test-only change; all Git fixtures are authored,
local and isolated, with no actual remote access.

## Channel Plan Test Budget Evidence

The previously timed-out rejection test put 12 independent filesystem fixtures and
plan validations under one default 5-second test deadline. That loop performs no
provider subprocesses or cleanup: registry reads are injected callbacks and fixture
directories are retained under ignored `.tmp`. Stage profiling identified repeated
fixture preflight, in addition to the actual plan's validation. The exact external
stall during the historical timeout was not captured and remains unproven.

Each rejection is now a separately named, sequential test with a fresh bundle and
the unchanged default timeout. Fixture registry SHA512 values are calculated from
actual authored archive bytes, independently of the function under test, instead
of calling `publishRelease` merely to obtain expected metadata. Production planning
is unchanged: two complete registry observations and final local-byte verification
remain required. Every former rejection case remains, with added exact diagnostic
and read-count assertions so fixture failures cannot masquerade as registry checks.

Four alternating local before/after profiles of all 12 cases measured aggregate
fixture medians of 563.67 -> 314.68ms (about 44% lower); fixture plus rejection work
medians were 829.39 -> 571.17ms (about 31% lower). Raw combined samples were
before [1026.11, 652.94, 843.09, 815.69] and after [588.48, 538.08, 642.77, 553.85]ms.
These instrumented Bun 1.4.3 Windows samples exclude runner startup and are not
production registry/network latency or a CI timing guarantee.

A separate ignored diagnostic copy injected 450ms preparation delay per fixture:
the original aggregate timed out at 5001ms, whereas all 12 separated cases passed
with the same delay and default limits (6.09s total, 36 assertions). This reproduces
the cumulative-budget problem without asserting an OS/provider cause. No artificial
delay, timing threshold, retry loop or timeout increase was committed. The normal
focused file passed 17 tests / 163 assertions; former coverage was 6 / 151.

The final full `bun run check` passed 303 tests / 8,357 assertions, installed CLI
298 checks, lint/format/boundaries, SDK/adapter builds, root/Svelte types, docs and
packed SDK/classic/declarations. Its first run passed all channel-plan cases but
hit a separate default-timeout failure in the unchanged real-Git source-backup
recovery test, including a killed child and follow-on rejection. That file passed
in isolation (3 tests / 34 assertions), and the full retry passed. Its timing cause
is a separate follow-up; no backup test or global timeout was modified. Final
formatting, docs (145 documents / 738 links) and whitespace checks passed.

Only the test and this validation contract change; public API, database/schema,
production release logic, dependencies, repository hygiene and runner/CI policy are
unchanged. Browser/device and remote publication checks are outside this local test
change; no npm reads/writes or CI dispatch are used by these authored fixtures.

## Draft Refresh Confirmation Evidence

The production recovery fixture reproduced a selected-entry/confirmation mismatch:
while a refresh waited behind another IndexedDB writer, the user armed deletion
again for A. That writer removed A; the refreshed list then selected B but kept the
confirmation pinned to A. The original build failed with B selected and "Confirm
delete" still displayed. A later click could report deletion of already-missing A
while leaving the visibly selected B intact.

Recovery now resets the pending deletion and its prompt when selection changes,
when refresh starts and when the latest accepted listing is applied. Controls update
immediately at refresh start. A newly selected entry/revision requires confirmation
again; actions need not wait for a new loading mode. Existing latest-list sequencing,
revision checks and atomic metadata/payload removal are retained.

The isolated Chrome 155 regression writes A/B to real IndexedDB, holds a bounded
write transaction that removes A, starts refresh, arms confirmation during the wait
and releases storage. The corrected build clears the confirmation/prompt, preserves
B after the first click, and removes B only after its new confirmation. It also
checks immediate prompt/button reset on refresh start and explicit selection change.
The full focused recovery scenario passed its earlier lifecycle, backup cancellation,
quota/cap, revision conflict, file downloads, locale/mobile and restore checks.

The initial `bun run check` hit a 5-second timeout in the unrelated mixed-channel
release-plan test (291 passed). Its unchanged file then passed in isolation (6 tests /
151 assertions), and the full check retry passed 292 tests / 8,345 assertions,
installed CLI 298 checks, quality/boundary gates, builds/types, packed consumers and
docs. No timeout setting or release code was changed; the transient cause remains
unproven. `bun run build:examples`, focused production Chrome recovery smoke, final
docs (145 documents / 738 links), formatting and whitespace checks passed. Other
browser scenarios/engines, physical devices and hosted CI were skipped for this
bounded Studio-only fix. No public API, DB/schema, dependency, repository hygiene
or runner policy changed; no cross-browser or abrupt-exit durability claim is made.

## Pending Draft Deletion Cancellation Evidence

A production-browser regression reproduced a confirmed current-draft deletion
continuing after Local drafts closed: an in-flight autosave failed with quota,
leaving the stored revision unchanged, and the waiting operation then removed the
previously saved checkpoint. Recovery now checks its operation sequence/disposal
again after awaiting autosave and before submitting removal. Turning autosave off
is retained; users explicitly re-enable it. Closing does not roll back an already-
submitted storage transaction.

The isolated Chrome 155 fixture holds a real IndexedDB read/write transaction with
bounded keepalive requests, queues autosave, injects a quota failure on payload put,
confirms deletion and closes recovery before releasing storage. The original code
failed because the saved entry/payload disappeared. The corrected build retained
both exact saved SGF and current dirty edits, kept a reopened dialog's feedback
clear, and still completed a subsequent active confirmed deletion. The same fixture
also queues stored-draft restoration before closing recovery and changing the
working state; its late result cannot replace the newer edits. Context teardown
owns fixture cleanup; no existing browser profile or remote storage is touched.

`bun run check` passed 292 tests / 8,345 assertions, installed CLI 298 checks,
quality/boundary gates, SDK/adapter builds, root/Svelte types and packed SDK/classic
consumers. `bun run build:examples` and the focused production recovery smoke passed,
including earlier backup cancellation, real IndexedDB, reload/two tabs, quota/cap,
backup/SGF downloads, dirty guards, revision conflicts and locale/mobile controls.
Final docs (145 documents / 738 relative links), formatting and whitespace checks
passed. Other browser scenarios/engines, physical devices and hosted CI were not
rerun for this bounded Studio recovery fix. No public API, database/schema,
dependency, repository hygiene or runner policy changed; no abrupt-exit durability
or rollback of submitted transactions is claimed.

## Recovery Cancellation Evidence

A delayed backup file read reproduced an old operation publishing "Record changed.
Try again." after closing/reopening Local drafts. Recovery now rejects cancelled
operation sequences before publishing restore feedback and before parsing a late
backup JSON payload. Active operations still validate their wrapper/checkpoint,
working-state freshness and replacement approval; input bounds are unchanged.
Underlying File reads are not aborted by the browser API.

The production recovery scenario delays real File reads, closes/reopens the dialog,
and checks late success and rejection. An exact-payload JSON parser probe records
zero parses for cancelled input. The checks retain newer invalid-backup feedback,
editable comment content and enabled controls without opening replacement approval.
The original build failed the new scenario with the stale message; the corrected
build passed the focused Chrome 155 recovery suite, including actual IndexedDB,
reload/two tabs, quota/cap rollback/retry, backup downloads/reopen, dirty guards,
revision-checked deletion and locale/mobile controls.

`bun run check` passed 292 tests / 8,345 assertions, installed CLI 298 checks,
quality/boundary gates, SDK/adapter builds, root/Svelte types, packed SDK/classic
consumers and docs (145 documents / 738 relative links). `bun run build:examples`,
`bun scripts/browser-smoke.ts --recovery-only`, final docs and whitespace checks
passed. Only Studio recovery code, its existing browser scenario and owning docs
changed; no public API, database/schema, dependencies or runner policy changed.
Other browser scenarios/engines, physical-device and hosted CI runs were skipped
because this bounded fix affects only recovery cancellation and feedback. No
browser file-I/O cancellation, frame-time or abrupt-exit durability claim is made.

## Repeated Batch Comment Probe Evidence

Within one C-only validation call, the controller now retains only the previous
serialized one-node probe, its parser result and UTF-8 byte count. Consecutive
exactly identical exports reuse that result. The key includes original raw
escaping, not only decoded text. This temporary entry never survives the call.
Old-value byte deltas, final aggregate size checks, diagnostic precedence and
successful-candidate proof issuance remain unchanged. Initial/unproven sources
and non-comment candidates still receive full validation.

The added regression in `packages/sdk/test/comment-validation.test.ts` compares
repeated comments with whole-candidate parsing at exact byte/value boundaries,
including adjacent identical probes and the same decoded text with different
raw exports. It checks invalid escaped values, Unicode byte overflow, exact raw
restoration, clean/dirty transitions and one-step Undo/Redo after rejected probes.

Local Node 24 profiling separated multi-target candidate construction from whole
preview cost at 2/25/256 targets. Ten 5,000-move 256-target previews measured
118.66 ms versus 37.02 ms for candidate construction in separate diagnostic runs,
identifying repeated value parsing as a larger target than traversal in this case.
A final same-process alternating HEAD/current comparison used one warm-up and
five samples of ten previews on an already export-validated source. At 5,000 moves,
25-target medians were 38.82 -> 32.62 ms and 256-target medians 127.74 -> 64.40 ms
(about 50% lower). At 300 moves, 256-target medians were 98.99 -> 35.89 ms.
The 5,000-move two-target case was 29.56 -> 29.91 ms, with no established gain.
A distinct-text 256-target control measured 124.76 -> 128.29 ms; no speedup is
claimed for that workload, which cannot reuse identical probes.
Each preview session retained the exact live snapshot. These authored Node stress
measurements exclude initial validation and do not establish browser frame-time
or peak memory. No public API, DB/schema, dependency, repository hygiene or runner
changes are introduced.

The final public built-artifact performance runner passed all 27 correctness-checked
cases. Final `check` passed 292 tests / 8,345 assertions, quality/boundary gates,
builds, root/Svelte types, documentation, packed SDK consumers and 298 installed
CLI checks. After rebuilding examples from the final source, the full production
Chrome 155 suite passed, including search/comment preview/apply, actual SGF
download/reopen, branches/history, dirty guards, playback/recovery and framework
lifecycles. Other engines, physical devices and hosted CI were not executed in
this bounded local run.

## Indexed Single Comment Preview Evidence

Empty/single-target previews can now use the controller-private exact-source
index to preserve a no-op record or rebuild only the changed node's parent path.
The shortcut requires at most 50,000 indexed nodes. Oversized records and
multi-target batches retain the original bounded full traversal and refusal
ordering. All change-input limits, fixed SGF validation, raw escaping, immutable
snapshot/preview ownership, history and export behavior remain unchanged.

`packages/sdk/test/comment-preview.test.ts` compares indexed and complete traversal
results for every root/branch in a multi-game fixture: normalization, deletion,
no-ops, expected text, missing/stale targets, exact exports and shared references.
A controller imported with a larger custom node allowance still refuses empty,
single and missing-target previews over the 50,000-node work limit, while retaining
early stale-target precedence and the original clean snapshot/history.

Local Node 24 diagnostics alternated initial HEAD/current controllers with one
warm-up and five samples of ten single-target previews after establishing canonical
source validation. At 5,000 moves, root medians were 12.76 -> 0.60 ms and tail
medians 30.42 -> 23.47 ms (about 23% lower). At 300 moves the tail medians were
2.15 -> 1.79 ms. Previewing retained the exact live snapshot. These authored local
stress measurements exclude first-export validation and do not establish browser
frame latency, general multi-target speedups or peak memory. No public API,
DB/schema, dependency, repository hygiene or runner changes are introduced.

The public built-artifact performance runner passed all 27 correctness-checked
cases. Final `check` passed 291 tests / 8,315 assertions, quality/boundary gates,
builds, root/Svelte types, documentation, packed SDK consumers and 298 installed
CLI checks. After `build:examples`, the full production Chrome 155 suite passed,
including search/comment previews and application, actual SGF download/reopen,
branches/history, dirty guards, playback/recovery and framework lifecycles. Other
engines, physical devices and hosted CI were not executed in this bounded run.

## Comment Index Refresh Evidence

Validated internal C-only commits now update changed node/ancestor references in
the controller-private index, skip identical immutable subtrees and retain the
unchanged parent/game maps. They preserve immutable published snapshots and the
existing position cache. Other edits, Undo/Redo and record/checkpoint replacement
retain complete indexing and position invalidation. Candidate validation, byte
and value limits, preview authority and notification/history behavior are unchanged.

`packages/sdk/test/comment-index.test.ts` compares every indexed node reference,
parent and game with complete indexing after repeated cross-game/nested-branch
comment changes. Controller coverage checks unchanged selected nodes, updated
ancestors/siblings, immutable previews/snapshots, previous/variation navigation,
game membership, single comments, Undo/Redo and subsequent structural edits.

Local Node 24 diagnostics measured ten complete 5,000-move index rebuilds at a
16.43 ms median. Alternating initial HEAD/current controllers in one process, with
one warm-up and five samples of ten grouped tail-comment edits, measured medians
72.85 -> 61.18 ms at 5,000 moves (about 16% lower). The 300-move medians were
5.17 -> 5.21 ms, with no established small-record gain. Dirty checkpoint restoration
followed by the same session measured 150.13 -> 135.75 ms at 5,000 moves.
Undo/initial dirty state was checked. These are authored local stress measurements,
not browser frame latency
or peak-memory claims. No public API, DB/schema, dependency, repository hygiene
or runner changes are introduced.

The public built-artifact performance runner passed all 27 correctness-checked
cases. Final `check` passed 289 tests / 8,060 assertions, quality/boundary gates,
builds, root/Svelte types, documentation, packed SDK consumers and 298 installed
CLI checks. After `build:examples`, the full production Chrome 155 suite passed,
including SGF download/reopen, single/batch comment editing, branches/history,
dirty guards, playback/recovery and framework lifecycles. Other engines, physical
devices and hosted CI were not executed in this bounded local run.

## Incremental Comment Export Byte Evidence

Controller-owned C-only validation now keeps the exact canonical UTF-8 byte count
in a weak record proof. Old/new one-node C exports have identical canonical root
headers, so their exact byte deltas account for the whole candidate without full
record serialization. Original raw escapes and missing/empty C values are retained.
Every changed value still passes the existing parser with fixed limits; final
batch bytes are checked before returning value diagnostics. Unproven sources and
all other edits retain full export validation. Only successful candidates receive
proofs, and preview freshness/ownership and edit/history authority are unchanged.

`packages/sdk/test/comment-validation.test.ts` compares these decisions with full
candidate serialization/parsing. Added coverage repeatedly adds/removes comments
across games and branches, restores original continued-line escaping, exercises
Unicode/combining characters/unpaired surrogates, and checks Undo/Redo and refusal
atomicity. It specifically verifies an addition that exceeds the byte limit on
its own succeeds when combined with a deletion elsewhere.

Local Node 24 diagnostics alternated the HEAD and changed controllers in one
process, with one warm-up and five samples of ten tail-comment edits. Medians:
300 moves 7.73 -> 5.94 ms; pass-heavy 5,000 moves 101.37 -> 82.41 ms (about 19%
lower). Dirty checkpoint restoration followed by the same session measured
179.80 -> 140.75 ms at 5,000 moves. Grouped Undo and the initial dirty state were
checked. Samples vary with local load; these are authored stress results, not
browser frame latency or peak-memory measurements. No public API, DB/schema,
dependency, repository hygiene or runner changes are introduced.

The public built-artifact performance runner completed all 27 correctness-checked
cases. Final `check` passed 287 tests / 7,964 assertions, quality/boundary gates,
builds, root/Svelte types, documentation, packed SDK consumers and 298 installed
CLI checks. After `build:examples`, the full production Chrome 155 suite passed,
including comment/search batch editing, SGF download/reopen, dirty guards,
playback, recovery and framework lifecycles. Other engines, physical devices and
hosted CI were not executed in this bounded local run.

## Immutable Dirty-State Comparison Evidence

`packages/sdk/test/record-content.test.ts` compares the new exact tree comparison
with normalized full-record signatures across collections/branches, changed IDs,
compressed point lists, reversed lines/directed arrows, label ordering, unknown
value ordering, root headers, empty values and rectangular sizes. It covers ink
normalization/content changes, 5,000-move copied paths returning clean, recreated
branches and export acknowledgment/Undo/Redo/checkpoint baselines. The controller
skips shared immutable subtrees/property maps, normalizes changed properties with
the existing rules and no longer retains duplicate full signature strings for its
baseline and export tickets. A weak baseline-only token cache, cleared on baseline
replacement/disposal, avoids doubling normalization work for dirty restored records.
SGF validation/serialization is unchanged.

Local Node 24 diagnostics alternated old/new controllers and their respective
record runtimes, with one warm-up and five samples of ten tail-comment edits.
Final median 300-move time was 24.52 -> 13.72 ms; pass-heavy 5,000-move time was
241.50 -> 102.75 ms (about 57% lower), with grouped Undo/clean-state checks.
A first tree-only prototype regressed editing after dirty checkpoint restoration;
the baseline-side cache corrected this. The final dirty-restored 5,000-move case
was 220.80 -> 171.91 ms (about 22% lower), with Undo retaining the initial dirty
state. Samples vary with local load; these are authored Node stress results,
not browser frame latency or peak-memory claims.

Public built-artifact performance completed all 27 correctness-checked cases
before/after the initial tree-comparison implementation, before the baseline-cache
refinement; its 5,000-move comment-session medians were 284.45 -> 113.58 ms.
Final `check` passed 286 tests / 7,865 assertions, quality/boundary gates, builds,
root/Svelte types, documentation, packed SDK consumers and 298 installed CLI
checks. No public API, DB/schema, dependency, hygiene or runner changes are added.
After `build:examples`, the full production Chrome 155 suite passed, including
SGF editing/export/reopen, dirty guards, playback, recovery, search batches and
framework lifecycle flows. Other engines, physical devices and hosted CI were
not executed in this bounded local run.

## Comment-Only Validation Reuse Evidence

`packages/sdk/test/comment-validation.test.ts` compares single/cross-game batch
comment decisions and resulting semantics with full serialize/parse validation
under tight UTF-8 byte, node, depth and escaped-value limits. It covers canonical
headers exceeding raw-input value limits, exact multibyte byte boundaries, retained
raw C escaping, immutable previews, grouped Undo/Redo, export-ticket retention,
failed-edit notifications, structural edits and import/checkpoint replacement.
The first unproven candidate export still fully parses. Only controller-owned
C-only builders can inherit unchanged constraints from an exact immutable source;
every changed C value still uses the existing serializer/parser with fixed limits.

An alternating same-process Node 24 diagnostic used one warm-up and five samples
of ten tail-comment edits, including first-edit full validation and grouped Undo
correctness checks. Median 300-move time was 45.06 -> 13.63 ms; pass-heavy 5,000-move
time was 551.46 -> 275.80 ms (about 50% lower). Public built-artifact performance
runs also completed 27 correctness-checked cases before/after; their 5,000-move
comment-session medians were 648.66 -> 220.47 ms. Timing is local authored stress
work, not browser frame latency or peak memory. No isolated first-batch speedup
is claimed because an unproven source still needs full validation.
No public API, DB/schema, dependency, hygiene or runner change is introduced.

`check` passed 282 tests / 6,514 assertions, quality/boundary gates, builds,
root/Svelte types, documentation, packed SDK consumers and 298 installed CLI
checks. After `build:examples`, the full production Chrome 155 suite passed,
including comment/search batch edits, playback, SGF export/reopen, dirty guards,
structural Undo and framework lifecycles. Other engines, physical devices and
hosted CI were not executed in this bounded local run.

## SGF Parser Allocation Evidence

`packages/sdk/test/sgf.test.ts` checks parser-owned maps, value arrays, children
and multi-game branches remain deeply frozen, while `createSgfNode` still copies
unfrozen caller input. Plain Unicode, empty values, text/simple-text whitespace,
escaped delimiters and continued lines retain decoded semantics and raw unknown
values through export/reopen. Existing malformed-input, encoding and byte/node/
depth/value-limit checks remain active. At that parser-only stage, controller edits
still fully reparsed their serialized candidate before committing it.

Local Node 24 diagnostics alternated old/new parsers in the same process, with
one warm-up and five samples of ten parses per authored workload. Median 300-move
parse time was 31.06 -> 27.69 ms; pass-heavy 5,000-move time was 361.85 -> 313.18 ms
(about 13% lower). The public artifact performance runner also completed all 27
correctness-checked cases before/after. Separate whole-edit measurements were
variable and do not establish a corresponding user-visible latency reduction.
These are local synthetic stress results, not browser/device or peak-memory claims.
No public API, DB/schema, dependency, hygiene or runner change is introduced.

`check` passed 276 tests / 6,266 assertions, quality/boundary gates, builds,
root/Svelte types, documentation, packed SDK consumers and 298 installed CLI
checks. After `build:examples`, the full production Chrome 155 suite passed,
including SGF editing/export/reopen, branches/Undo, search, playback, dirty guards,
encoding failures and framework lifecycles. Other engines, physical devices and
hosted CI were not executed in this bounded local run.

## Standard Validation Names

After `bun run build:examples`, `bun scripts/browser-smoke.ts --tree-only` checks
the bounded Studio outline and selected tail, keyboard focus, nested fork alignment,
comment indicators and grouped Undo, game/record/language changes and actual SGF
download/reopen. The comment-edit regression observes 501 displayed rows while
editing an existing nonblank tail comment twice: row removals fall from 1,002 in
the original implementation to zero, with all 501 elements retained. Raw input-handler
timings are diagnostic only; no cross-device latency target is asserted.

The [consolidated menu deployment](docs/engineering/33-studio-menu-deployment.md)
records local root checks (272 tests), final focused Chrome menu/preferences/share
checks, the corrected sharing-fixture assumption, successful affected hosted CI,
457-file public byte health and actual public menu/mobile/SGF round-trip checks.
The final hosted rerun selected sharing only; completion of the full browser
matrix and other-engine/device execution is not claimed for this increment.

After `bun run build:examples`, `bun scripts/browser-smoke.ts --locale-only`
checks all twelve Studio language selections, header controls at desktop/mobile
widths, localized search dialogs, saved selection on reload, Hindi/Thai browser
detection and Viewer/comparison locale updates without changing authored state.
The twelve-language modal checks begin with a Korean browser locale and assert
exact search/help/draft headings and close labels after each switch, covering
the moved-modal binding regression rather than only rejecting English text.
They also check three-second transient feedback, replacement of the previous
timer and language changes without reviving expired notices. The persistent
unsaved-record indicator is separate from these notices.
The same focused scenario now exercises occupied intersections and invalid SGF
imports in all twelve languages, preserving stones and dirty state. Live texture,
sharing and scoring failures follow each language switch without reverting to raw
codes or English exception text. Unit coverage exhausts controller/SGF/score/share
failure unions in every locale, including unknown-code fallback and invalid locales.
For this notice/failure follow-up, `build:examples` and `check` passed (271 tests,
53 test files, packed SDK/classic/CLI consumers), along with Chrome `--locale-only`,
`--scoring-only`, `--share-only`, `--texture-only` and `--drop-only` browser checks.
The static Studio/menu/dialog catalog audit found no missing owned labels outside
intentional language names, format identifiers, brands and authored/default record
content. The full browser matrix and other engines were not rerun; focused scenarios
cover the changed feedback and file/control paths. Native-speaker proofreading is
not part of these automated checks.
The locale, Studio catalog and preference tests enforce full key/placeholder
coverage, literal authored substitutions and all supported browser language tags.
Focused Chrome font inspection verified locally served custom font glyphs for all
twelve languages: Noto Sans for English/Spanish/French/Indonesian/Malay,
Be Vietnam Pro for Vietnamese, PT Sans for Russian, and the matching Noto families
for Korean/Chinese/Japanese/Hindi/Thai. This includes Latin text in localized
controls and Russian's real bold face. Header controls remain unclipped at 320px,
fonts load from the page origin, and Russian/Vietnamese desktop screenshots were
inspected after changing the font stacks. Hindi/Thai screenshots were inspected
during the preceding language expansion. Build, lint, format, typecheck and docs
passed for the font change; the full test suite and other browser engines were
not rerun because this increment changes Studio CSS and font assets only.

After `bun run build:examples`, `bun scripts/browser-smoke.ts --fullscreen-only`
checks native whole-page fullscreen entry/button exit/external exit, keyboard button activation,
four-language labels, retained custom size/record selection, exact exported SGF
and narrow-layout discovery in Chrome. Other engines, physical devices and browser
F11/Escape UI keys themselves are outside this focused consumer check. Synthetic
renderer key injection does not reproduce the browser's native Escape action.

`bun scripts/browser-smoke.ts --sizing-only` checks the right-side vertical rail,
visible size dropdown/custom selection, invisible edge/corner resize targets,
keyboard/cancellation, menu heading
and always-visible grouped SVG/PNG exports with actual downloads, responsive widths
and exact exported SGF preservation.
This is consumer display behavior; it does not alter SDK geometry or rule contracts.

After `bun run build:examples`, `bun scripts/browser-smoke.ts --workspace-only`
checks the default 19-line Studio board, 9/13/19 creation, internal tabs, independent
comments/Undo/selection/export, dirty close and inactive-exit guards, playback
cancellation, localized authored titles and narrow layouts. It also verifies the
actual downloaded SGFs. The focused browser scenario also imports an empty `GN[]`
title and checks its filename fallback, and verifies tab-element retention through
comment edits and move navigation. These checks establish avoided tab replacement,
not measured end-to-end latency gains. `scripts/studio-workspace.test.ts` and the
draft-session tests cover controller ownership, monotonic freshness, bounded sessions and
serialized draft revisions across rapid switches. This scope changes the Studio
consumer, not the SDK session API or portable checkpoint schema.

The workspace scenario also defers real SGF and backup file reads while switching
or closing the initiating tab. It checks both records, tab titles and dirty state,
and switches after native approval closes but before its queued export handler
runs. No late file, recovery result or export may affect another tab. The workspace
unit cases include switching away and back, changed approved records, failed
replacement and a reentrant tab switch during the first replacement notification.

`bun scripts/browser-smoke.ts --sound-only` checks actual nonzero native Web Audio
buffers starting in a running context after a gesture, manual/recorded placements,
muting without stopping playback, silent history/passes/imports/tabs, localized
toggle names, saved preferences and reset. It does not certify physical speaker
output or subjective audio quality. `scripts/placement-sound.test.ts` checks
placement classification against actual SDK controllers and workspace generations,
plus finite, unclipped impact samples and rapid decay at 44.1/48 kHz.

- format
- lint
- typecheck
- test
- contract
- migration-check
- smoke
- docs
- check

Private `release source-backup` and `release source-recovery-check` preserve tracked
Git history/refs and restore reviewed source in an exclusive local mirror/checkout.
Positive tests use real authored Git repositories. Source/ref/tree equality,
independent hash/schema review, original/config preservation and negative dirty/
tampered/ambiguous-command cases run in existing `test`/`check`. Actual repository
capture/recovery is opt-in and must execute before claiming source restoration.
It installs/builds nothing and changes no provider account, package channel or
active checkout. Its private-tool CI route adds no browser or privileged job.
See [maintainer recovery](docs/ops/maintainer-recovery.md).

After `bun run build:examples`, `bun scripts/browser-smoke.ts --zoom-only`
executes native desktop Chrome page zoom at 100%, 200% and 400% in exclusively
owned temporary profiles. It preserves the outer window and checks the actual
CSS viewport/pixel ratio with `viewport:null`; it does not emulate a smaller
viewport or use CSS/pinch zoom. Studio covers four-language menus and replacement
guards, keyboard editing/Undo/focus, and actual SGF download/reopen preservation;
React/Vue/Svelte cover their English viewer comment editing and page reflow.
Source and served-build fingerprints must stay unchanged. Complete execution
writes `output/playwright/browser-zoom.json`; screenshots capture the native
compositor viewport without Playwright's CSS-sized clipping. Invalid non-Chrome
selections fail before starting a server/browser. Isolated zoom-tool changes select
this focused scope within the existing CI job; mixed runtime changes retain the
existing functional browser route. Native zoom is opt-in, not an additional
default browser matrix. Physical devices and screen readers remain owner-waived;
other zoom levels, engines, real assistive speech and exhaustive feature coverage
are unclaimed.

Initial `0.1.0` candidate preparation changes the five package versions, installed
onboarding instructions and SDK peer ceiling intentionally; runtime/data schemas
stay unchanged. `scripts/package-compatibility.test.ts` checks family version and
lockfile workspace metadata agreement, acceptance of the tested 0.1 prerelease/
patch line and rejection of stage/future incompatible minors. A package/lockfile
change selects existing full affected CI; isolated policy tests select root check
and file signals. The actual nine-gate candidate and fresh registry consumers,
not source selection alone, establish release evidence. See
[ADR 0025](docs/adr/0025-initial-default-channel-release.md).
The [actual 0.1 release](docs/engineering/27-initial-default-channel-release-evidence.md)
passed all nine hosted preparation gates, protected five-package publication and
fresh registry SDK/CLI/framework health. Separate unqualified npm installation and
default README checks passed; the actual public release assets were downloaded,
hash checked and their complete extracted inventory verified. These checks do not
upgrade the live demo or certify a host/channel rollback or broader environment.

The opt-in `release consumer-recovery-check` binds two reviewed prepared manifests
and independently installed SDK/CLI tarballs, then executes current → previous →
current portable-checkpoint/SGF recovery in actual Node processes on authored data.
Its default tests cover strict argument discovery, source/hash mismatches, changed
archives and equal/forward targets before installation. Successful cross-version
behavior requires executing the opt-in drill with actual reviewed packages; authored
nonexecutable archive fixtures prove only rejection paths. Its private tooling/CI
route adds no privileged job, browser run, SDK export or package-version change.
See the [recovery procedure](docs/ops/rollback.md#rehearse-portable-data-across-an-installed-downgrade).
The [actual installed recovery](docs/engineering/26-installed-consumer-recovery-evidence.md)
passed dev.1 → dev.0 → dev.1 with exact authored checkpoint/SGF preservation,
unchanged originals and future-schema rejection. It did not replace host storage
or mutate an npm tag.

`scripts/channel-plan.test.ts` checks complete-family target/current observations,
reviewed local/registry integrity, read-only/no-change arguments, mixed or changed
channels, changed target inventory, tampered bundles, provider failures and early
rejection of forward/stage/invalid/execute requests. The private
`release channel-plan` command performs public metadata reads only; no tag mutation
or prior-version rollback follows from a successful plan. Release and CI tests
cover its existing command/error envelope and narrow tooling route. No additional
browser job or privileged workflow is selected for isolated plan changes.
The [actual channel observation](docs/engineering/23-channel-preflight-execution-evidence.md)
confirmed five unchanged development tags, reviewed integrity and no older common
version beyond excluded placeholders. It did not mutate a tag or rehearse rollback.

`registry-target-check` combines channel preflight with fresh previous-version
registry downloads and independent installed SDK/CLI/framework checks while
keeping the current family selected. Channel tests cover exact reviewed bytes,
unchanged tags, exclusive copies, pre-download/final drift or deprecation, execute
rejection and preservation of ordinary post-publication health's tag requirement.
Authored hash fixtures and mock check callbacks prove control flow, not a live
consumer result. The [target-health record](docs/engineering/25-registry-target-health-evidence.md)
keeps actual execution separate. Its private tooling route adds no browser job.
The original five `dev.0` packages have now passed fresh registry SDK/CLI/framework
health while `dev` stayed `dev.1`; this did not switch a tag or roll back host data.

Publication propagation tests cover metadata missing beyond the old five-read
limit, eventual success without repeated uploads, the eighteen-read cap and the
three-minute elapsed budget through an injected private clock. Failed uploads,
provider errors, integrity/channel conflicts and unconfirmed resumes still stop.
The [actual documentation prerelease](docs/engineering/24-package-readme-correction.md)
passed nine preparation gates and independent fresh-registry installed-consumer
health. Physical-device and screen-reader execution remains waived/unperformed.

Terminal diagnostic coverage uses `packages/sdk/test/automation-diagnostics.test.ts`
for actual completed-step/failure traces, one execution, environment prevalidation,
private text/error-accessor exclusion, scoring/restore/checkpoint/snapshot and
request/retention bounds. `scripts/packed-consumer.ts` checks root/subpath/no-DOM/
classic public artifacts. `scripts/packed-cli.ts` exercises installed Node discovery,
file/stdin requests, fixed transport envelopes, safe environment/timing, actual
successful/failed report publication, existing-output/force and input protection.
Normal automation/checkpoint fixtures continue to verify authored result compatibility.

The installed Node CLI check discovers and executes every embedded `recipe`, checks
read-only branch/search and agreed scoring outcomes, resumes an actual returned
checkpoint across processes, and explicitly applies/Undo/rejects stale preview
requests. Discovery misuse/traversal/repeated flags return fixed usage errors;
no source checkout, browser or extra template interpreter is required.

`scripts/performance.test.ts` checks legal authored workloads and fresh warm/sample
measurement/verification/disposal behavior without time thresholds. The opt-in `perf`
runner rebuilds public Node SDK artifacts and records 27 original/authored workload
cases, including ten grouped comment edits at the final node. `packages/sdk/test/controller-replay.test.ts` compares warm/evicted states
with fresh replay across captures/passes/setup/MN/collections/branches and guards
cache invalidation through edits/Undo/import/checkpoint rules. Shared controller
changes also run the production browser suite; desktop SDK timing does not prove paint latency.
The comment-cache regression retains warm positions across single/grouped and
cross-game batch edits, compares their rule histories with cold replay and checks
Undo/Redo plus setup/import/checkpoint invalidation. Local Node 24 samples (one
warmup, five measured sessions) reduced median ten-edit session time from 66.03
to 42.71 ms for 300 moves and from 870.15 to 721.21 ms for the authored 5,000-move
stress fixture. These are local SDK samples, without a timing threshold or device/
browser latency claim; full-record validation and dirty comparison still run.
A separate path-sharing regression checks single and batch edits, frozen ancestor
property/raw-value reuse, unchanged branches, held snapshot serialization, cold
replay and Undo restoration. Before/after Node samples (one warmup/five sessions)
reduced ten tail-comment edits from 40.19 to 34.14 ms at 300 moves and 633.83 to
524.64 ms at 5,000 moves. Ancestor construction shares immutable property objects
instead of cloning them; full candidate validation and semantic dirty comparison
remain. These local measurements do not establish browser or device latency.

## Required Final Report

The opt-in `bun run perf:browser` rebuilds production examples and measures real
Studio imports/navigation in fresh Chromium contexts. It records one warmup and
five samples for 300/5,000-move authored workloads at native/4x-emulated CPU rates,
two-animation-frame latency and JS heap/DOM snapshots. The fixed ignored report
is replaced on each successful run at `output/playwright/browser-performance.json`.
No physical paint/device, memory peak/leak or timing threshold claim follows.
Full functional smoke does not automatically run this measurement; changing its
scenario selects the focused measurement route in the existing single CI job.

After `bun run build:examples`, opt-in
`bun scripts/browser-smoke.ts --memory-only` measures nine production lifecycle
cases: native React/Vue/Svelte mount/unmount, owned/borrowed classic Viewer disposal
and Studio import/reset at 300 and 5,000 moves. Each fresh case context has three
warmups and fifteen measured cycles. Active/released checkpoints collect garbage
explicitly and record JS heap bytes plus DOM document/node/listener counters.
Actual state, bounded rows, fresh owned records, callback cleanup and borrowed
controller survival must pass. Source and built-artifact fingerprints must remain
unchanged. Classic Viewer measurements query public controller instance counts
and release debugger references; disposed owned controllers must be collected,
while the host's borrowed controller remains. Complete ordered metrics are required
before replacing `output/playwright/browser-memory.json`. Chromium is required; no threshold runs
in default functional smoke. This is retained-heap evidence under forced GC, not
peak allocation, RSS/GPU usage, physical-device or universal leak-free support.
Memory-tool changes select this focused route in the existing CI job; mixed SDK
changes continue to select the full functional browser route.
The [executed lifecycle record](docs/engineering/22-browser-memory-lifecycle-evidence.md)
reports actual retained-resource and controller-count results with their limits.

`scripts/accessibility-scenario.js` runs against actual built production pages.
It checks Studio replacement/removal dialog names in four languages, keyboard
activation plus native modal focus/Escape, preserved authored state and selection, and three framework
sharing guards at desktop/320px widths. `--accessibility-only` selects this focused
browser route; full browser and sharing routes include it. This does not prove
physical screen-reader or untested engine support.

The production `tree-navigation` scenario covers Studio keyboard focus across
navigation and bounded tail-row replacement, exact selection/MN/annotation labels,
collection/language/import changes, comment indicator Undo and actual SGF export/
reopen. It also checks actual horizontal positions across nested sibling forks
and their linear continuations in Studio and the common focused Viewer, including
row reuse, folding, assessment/comment icons and unchanged exported content.
`--tree-only` selects it; full functional browser smoke includes it. The
browser benchmark additionally verifies move/clean/row/stone state and rejects
controller/Studio source changes during its measurement window.

`scripts/setup-editing.test.ts` checks Studio point-tool no-ops without Undo
entries, reuse of identical plain setup children without merging authored
alternatives, consecutive changes on one setup node, SGF round-trip and per-edit
Undo. Focused manual Chrome checks additionally covered targeted right-click
subtree deletion/cancellation, sibling/cursor preservation, Undo/Redo, keyboard
menu activation/Escape, root protection, four-language captions and 320px menu
placement. A stale confirmation was rejected after importing a record with
colliding node IDs. These checks do not claim other-engine or physical-device
coverage.

`packages/sdk/test/variations.test.ts` checks focused/nested outlines, pass and
annotation reachability, bounded rows and distinct candidate coordinates without
record edits. `packages/sdk/test/move-assessment.test.ts` checks targeted assessment
edits, selection/property preservation, invalid/non-move targets, Undo/Redo and
schema-validated automation. Focused local Chrome inspection additionally checked
desktop/320px candidate activation, selective expansion, four-language assessment
icons/accessible descriptions, erase/Undo and actual SGF export/reopen. This does
not establish other browser-engine or physical-device coverage.

Production file-import scenarios must await an observable newly loaded record,
not merely `setInputFiles`: Studio reads file bytes asynchronously. Search uses
distinct authored titles, then exercises detached navigation/selection controls
to verify imports reject old results and clear selections without changing the
new record. No fixed sleep or relaxed stale-result assertion substitutes for
import completion.

The browser smoke runner accepts one optional
`--browser=chrome|msedge|firefox|webkit` and verifies the launched engine before
running a scenario; Chrome remains the default. Install the selected browser
explicitly with `bun run browser:install firefox`, for example.
After `bun run build:examples`, focused routes can run as
`bun scripts/browser-smoke.ts --search-only --browser=firefox` (also `--tree-only`
and `--accessibility-only`). Invalid/duplicate options fail before server/browser
startup. CDP performance measurements reject Firefox/WebKit; selecting a browser
does not assert that every scenario or device-emulation feature supports it.
Current executed engine/scenario coverage belongs to
[compatibility](docs/sdk/compatibility.md#executed-browser-scope).

After building examples, `bun scripts/browser-smoke.ts --desktop-only --browser=webkit`
runs 22 public-page scopes serially: accessibility, variation tree, support,
search, preferences, recovery, locale, playback, common controlled board, file drop,
rules, frameworks, editing, classic script, presentation, diagrams, scoring, puzzle,
analysis, sharing, texture consumers and animation consumers. Each scope retains its completion and downloaded
artifact assertions and begins on the English Studio page. Texture preparation
status can precede a framework's committed board update; its fixture waits for the
actual main/viewer/owned surfaces before checking forwarding and record preservation.
The scoring/puzzle/analysis scopes retain their real browser touchscreen taps in
390 by 844 emulated contexts. The profile excludes Chromium CDP touch/zoom and
performance and native controlled-consumer input. It does not replace full Chrome smoke
or certify physical devices; browser selection remains explicit and CI is unchanged.

All 22 desktop scopes passed at clean source `ee57052` on Windows Firefox 156
and Playwright WebKit 26.6. Analysis now activates its focused candidate button
with Enter before asserting focus retention; pointer-triggered focus varies by
engine/OS. The corrected focused route passed on Chrome 154 as well. Original
source, SGF and touch assertions remain intact. See the
[current execution record](docs/engineering/21-expanded-browser-execution-evidence.md)
and [earlier Chrome/history](docs/engineering/16-product-flow-audit.md). This profile
is not the complete Chrome suite or a physical-device/assistive certification.

On October 12, 2026, the owner declined physical-device and screen-reader
validation. These checks are outside the required completion scope; their omission
does not establish device or assistive-technology support.

`scripts/release.test.ts` covers manifest bounds/state, traversal/duplicates,
modified/extra files, directory links, source-preserving isolated restaging, actual
Git source guards and failed/timed-out check processes. `bun run release prepare`
requires committed clean source and runs all nine gates against retained artifacts;
see [release](docs/ops/release.md). Prepared reuse verifies integrity without rerunning
gates. `verify` and `restore --bundle DIR` do not prove publication or live rollback.

`publication-plan --bundle DIR --workflow FILE` verifies prepared current-family
bytes and emits an offline SDK-first registry/OIDC handoff. Release regressions
exercise the actual command with an empty executable search path, preserve bundle
bytes and reject unprepared/legacy/damaged artifacts, unsafe options and prerelease
promotion to `latest`. A workflow file's presence is not publication authority.

`publish --bundle DIR --manifest-sha256 HASH --source-commit SHA --tag TAG` is
offline preview unless explicitly passed `--execute` in the guarded public
GitHub OIDC context. Release tests execute the actual preview process and exercise
simulated registry preflight, matching-version resume, isolated byte preservation,
late-package conflicts, registry failure and uncertain partial-upload stop/receipts.
Simulation does not establish live npm publication or permission. The separate
actual SDK tarball npm `--dry-run` checked its name/version/SHA-512 without upload.

`registry-check --bundle DIR --manifest-sha256 HASH --source-commit SHA --tag TAG`
queries only public npm metadata, fetches fresh bounded canonical HTTPS tarballs,
verifies the exact reviewed bytes and executes existing independent SDK/CLI/native
framework consumers against downloaded files. It never rebuilds or publishes.
Release regressions distinguish metadata/channel/byte/transport/consumer failures,
preserve originals, stop before executing corrupt bytes and recheck final channels.
Stream fixtures cover bounds, headers, redirect/foreign-host refusal and exclusive
destinations. Simulated metadata/transport cannot prove live npm publication;
actual public-package transport and retained-byte consumer integration are separate
evidence, with their precise scope recorded in readiness.

The manual `.github/workflows/publish.yml` defaults to read-only preview of a
successful matching preparation run's immutable artifact ID. Candidate regressions
reject stale/foreign/failed runs, expired/wrong/extra artifacts and missing real
reviewer protection for explicit execution. Workflow mutations reject altered
inputs, conditions, environment, checkout, steps or authority under the exact
reviewed parsed-workflow policy binding. Only the named publishing job's OIDC
permission is exempted; other write permissions and secret injection remain denied.
Static/local evidence does not prove hosted download, environment approval or npm
authority. Executed hosted results belong to the release preparation evidence.
The subsequent `health` job is read-only and selected only after a successful
explicit publish; it executes fresh registry-download/installed-consumer checks
without rebuilding and retains a bounded success/failure receipt. Workflow
regressions guard its dependencies/conditions and refusal of OIDC permission.
No live publication/registry health is inferred from static or simulated checks.

The manual-only `.github/workflows/prepare-release.yml` runs the full nine-gate
preparation on the dispatched main commit and retains its verified directory for
14 days. CI planner regressions preserve read-only authority and narrow ordinary
verification for release-only orchestration while retaining all mixed SDK gates.
Actual hosted artifact retention and downloaded-byte verification require separate
execution evidence; workflow/static checks alone do not prove those outcomes.

The latest executed preparation is hosted clean source `41e0e89`: all nine named
gates passed against its retained 149-file bundle. Actual publication/health run
`38212158941` verified all five public `0.1.0-dev.0` versions and their `dev` tags,
downloaded fresh tarballs matching reviewed SHA256/SHA512, and passed independent
installed SDK/CLI/React/Vue/Svelte consumers. Its final verification reused already
confirmed versions without reupload. Earlier bundles remain preserved; stable
support, physical devices and previous-version live rollback remain separate.
See [release evidence](docs/engineering/18-release-tooling-execution-evidence.md) for the
source/tree, manifest hash, tools and exact preservation/publication boundary.

Final responses must list executed validations, passed validations, skipped validations, skip reasons, and remaining risk.

## Runner Policy

`scripts/demo-health.test.ts` uses an actual system tar and checks exact file
hashes, unsupported/link/path/checksum/truncation refusal, credential-free fixed-
origin HTTP, bounded propagation retries, progress, real request deadlines and
exclusive receipts. Current live artifact bytes passed the read-only tool.
The separate read-only Pages health job passed actual normal deployment (47 files)
and recovery (46 files plus absent build receipt), with downloaded success records.
An intentionally mismatched read-only live check retained a fixed failure code
and completed-file progress; see [demo evidence](docs/engineering/19-demo-recovery-execution-evidence.md).
File-byte checks do not certify browser/device workflows.

The manually dispatched Pages workflow branches between a fresh static build and
an exact retained-tar recovery. Workflow regressions bind all inputs/conditions/
downloads and retain deployment-only write authority. Fresh builds retain public
source receipts and original artifacts for 14 days. Actual recovered deployment,
46 matching live files and a Studio import/edit/export/reopen passed in the
[demo recovery evidence](docs/engineering/19-demo-recovery-execution-evidence.md).
These checks do not certify npm-channel or consuming-host/data rollback.

`scripts/demo-recovery.test.ts` checks original public main Pages run/artifact/
digest/retention bindings, successful build/deploy jobs, malformed input and Actions
output authority, and corrupt/extra/linked archive refusal without extraction.
The private read-only candidate/archive commands are documented in
[rollback](docs/ops/rollback.md). Local fixtures and metadata inspection alone do
not prove live deployment recovery.

Use the root Bun package scripts. Run state-changing build/check commands serially.

Operations require setup and `bun run build` first because they import public built
SDK artifacts. `scripts/operations.test.ts` verifies actual controller restoration
and command processes, preserving sources and excluding authored data. Direct
`bun scripts/operations.ts` emits one JSON result; package-runner banners are not
response content. Existing downloaded Studio backup fixtures are separately checked
by the operations command, without substituting a schema-only result for restoration.

| Name                  | Command                                      | Evidence                                                                                                                                                                               |
| --------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| lint                  | `bun run lint`                               | Oxlint correctness rules, React hooks/compiler and Vue rules; warnings and unused suppressions fail                                                                                    |
| doctor                | `bun run doctor`                             | Read-only stable Bun/Node major, lockfile and installed-tool diagnostics                                                                                                               |
| operations (recovery) | `bun run ops recovery-check --input FILE`    | Bounded UTF-8 checkpoint/Studio backup restored and compared in an isolated controller; source bytes/content are not emitted or changed                                                |
| operations (drill)    | `bun run ops drill-recovery`                 | Authored study checkpoint round-trip, corrupt/future preservation, dirty guard, explicit replacement and post-restore Undo; no physical/browser/remote durability claim                |
| performance (SDK)     | `bun run perf --output FILE`                 | Rebuild/public Node artifacts; original/authored workloads, raw warm/sample timings and correctness checks; no default CI timing threshold or browser/device claim                     |
| boundaries            | `bun run boundaries`                         | Classified SDK runtime imports, public consumer imports, framework isolation and file-size review candidates                                                                           |
| format                | `bun run format`                             | Read-only Oxfmt check for supported source, styles, components and documentation                                                                                                       |
| security (files)      | `bun run security:files`                     | Signal-only private-file/credential and workflow permission/trigger checks; no credential content in output                                                                            |
| security (deps)       | `bun run security:deps`                      | Registry high/critical dependency audit; requires network and fails on audit-service errors                                                                                            |
| typecheck             | `bun run typecheck`                          | Strict TypeScript checks for implementation, tests and scripts                                                                                                                         |
| typecheck (Svelte)    | `bun run typecheck:svelte`                   | Native components and example checked with Svelte's supported isolated TypeScript toolchain                                                                                            |
| test                  | `bun run test`                               | Focused SDK behavior and CLI completion-result tests using Bun's test runner                                                                                                           |
| docs                  | `bun run docs`                               | English documentation, LF endings and relative links                                                                                                                                   |
| smoke                 | `bun run smoke`                              | SDK build, isolated tarball install, strict ESM/headless/global declarations and Node public-export/classic VM execution                                                               |
| smoke (adapters)      | `bun run smoke:adapters`                     | Separate npm tarball installs, framework dependency isolation, strict declarations and real React/Vue/Svelte SSR                                                                       |
| smoke (starter)       | `bun run smoke:starter`                      | Copyable standalone app, isolated npm SDK/tools installation, independent strict types/build, actual browser editing/download/reopen, guards and keyboard/emulated touch               |
| smoke (KataGo)        | `bun run smoke:katago <binary> <model>`      | 35 actual local-engine/process checks across all reporting perspectives; explicitly supplied assets required                                                                           |
| smoke (KataGo, Node)  | `bun run smoke:katago:node <binary> <model>` | Same checks on the actual Node runtime with external public SDK imports                                                                                                                |
| smoke (browser)       | `bun run smoke:browser`                      | Studio/viewer and framework consumers; editing/ink round-trips, touch, comparisons, embedded sharing/guards/clipboard, transforms/input, diagrams, encoding/cancellation and lifecycle |
| check                 | `bun run check`                              | Lint, format, SDK/adapter builds, root/Svelte typechecks, tests, docs and SDK packed-consumer smoke                                                                                    |

`bun run build` builds the common SDK; `bun run build:adapters` also builds the
three adapters. SDK build emits selective ESM/declarations plus a standalone IIFE
and its global declaration; example build copies that exact script into its output.
`bun run example:katago <binary> <model>` builds the SDK and runs a bounded local
CPU analysis example, requiring explicitly supplied engine/model files. It owns
stdin/stdout/stderr, cancellation/deadline and process shutdown; it is not part of
the default `check` or a hosted-service/browser check.
The two optional KataGo smoke routes record version/hashes, protocol transcripts
and case results under `.tmp`; they assert actual metrics/coordinates/PVs/ownership,
source preservation and termination/failure/exit behavior. They neither download
assets nor substitute protocol fixtures for engine output. See the
[live evidence](docs/engineering/11-live-katago-evidence.md) for the exact tested matrix.
`bun run migration-check` rebuilds public SDK artifacts and runs checkpoint,
preference, draft metadata and isolated operations regressions. It checks supported
legacy-field migration, interrupted write/cleanup reopening, idempotence, future-data
preservation and actual serialized restoration. It does not modify a user profile,
upgrade a future browser database or claim power-loss durability; see the
[migration procedure](docs/ops/data-migrations.md).
Standalone `contract` is not configured; interface gates run inside `check`. Manual
`git diff --check` is whitespace evidence, not an invented lint result.

## Code Quality Tooling

`bun run build:cli` builds the SDK and optional Node executable; `bun run cli`
runs its local artifact. `bun run smoke:cli` builds and independently installs
SDK/CLI tarballs with npm, then checks the actual installed bin and Node JSON,
stdin/files, editing/reopen, snapshots, schema/errors/limits and output protection.
Long-record checks resume an actual returned location beyond move 128 through
the installed Node CLI and save its edited SGF; SDK tests also cover a late
variation, portable reopen and the total-node locator bound.
Installed CLI checks also inspect Shift_JIS multibyte comments/player names/labels,
edit the record and reopen its UTF-8 output. SGF tests cover escaped-looking trail
bytes, decoded character limits and rejection of fake/mixed encoding declarations.
The default `check` also builds the CLI and runs that installed consumer after SDK
smoke. Runtime CLI operations require no browser, framework or remote service.
Each request is isolated; live app/engine bridges and headless diagram rendering
are not implied. `llms.txt` points agents to discovery and owning contracts.

Oxlint 1.x and Oxfmt 0.x are root development dependencies, with resolved versions
in `bun.lock`. Use `bun install --frozen-lockfile` to reproduce a reviewed graph.
Review formatter changes when updating its lock entry: a pre-1.0 minor release
can change formatting or configuration behavior.

Oxlint enables correctness rules from the ESLint, TypeScript, Oxc, React and Vue
plugins. Vue/Svelte script linting does not establish full template or framework
compatibility; root/Svelte typechecks and framework browser/packed consumers remain
required for relevant changes. Type-aware linting is not enabled in this baseline.
Intentional Playwright callback expressions, control-character sanitizers and
`createElement` object-ref false positives have narrow, explained suppressions.
Unused suppression comments fail the lint check.

Oxfmt uses two spaces, LF, semicolons, single quotes and a 100-column print width.
Playwright runners remove only the callback file's final statement semicolon before
passing it to the CLI's parenthesized expression boundary. A regression test checks
real expression evaluation, comments, internal semicolons and rejection of extra
statements; the callback files follow the same formatting rules as other scripts.
It preserves import/package-key order, Svelte section order, significant HTML
whitespace, Markdown prose wrapping and fenced examples. Build output, dependency
trees, caches, local evidence, scaffold state and generated lockfiles are excluded.
`bun run lint:fix` and `bun run format:write` explicitly modify source files; review
their diff before committing. Validation commands never apply automatic fixes.
The formatting baseline is committed separately from the tooling/lint changes.
Both read-only checks run first in `bun run check`.
The runtime dependency boundary gate follows them before building. Environment
setup uses `bun run setup` with a frozen lockfile; `commands` reads actual scripts,
while `clean` previews artifacts and requires explicit `--apply` to remove them.
Cleanup tests verify previews, preserved source/dependencies and refusal of linked
targets before any deletion. Module tests reject static/dynamic/CommonJS renderer
imports and private/unrelated-framework consumer imports; type-only/computed
imports remain covered only to the extent of strict declarations/packed checks.

`bun run ci:plan --base <commit> --head <commit>` reports changed files and actual
check commands. `bun run ci:run` executes them serially; `--dry-run` prints only.
Missing/empty/invalid diffs select full evidence, never success without checks.
Documentation-only changes run format/docs/security signals; known optional SDK
changes select focused browser scenarios. Unknown shared changes select the full
browser suite. Lockfile/manifests also require installed adapters/starter and the
dependency audit. See [CI policy](docs/ops/ci.md) for routing, cache and permissions.
Planner tests verify fallback, multi-feature routing, root command existence and
permission/credential signals. These do not establish an actual GitHub run.

The manual Pages workflow has a separate reviewed Pages/OIDC permission binding;
planner regressions reject authority drift and preserve broad checks for mixed SDK changes.
Its successful deployment and live nested consumer verification are separate evidence.

Browser and packed-adapter smoke are explicit oneshot checks separate from `check`.
Framework lifecycle and transform checks count SVG board applications, excluding
comment indicator icons from renderer counts.
Standalone smoke is also separate: it copies `examples/standalone`, installs the
SDK tarball and independent tools with npm lifecycle scripts disabled, then serves
that consumer's production build through its own temporary localhost server.
It requires `banora-standalone-complete` in the actual CLI Result, downloaded SGF
preservation and outgoing Save & open content. For a focused rerun of an already
built copy, `bun scripts/starter-browser-smoke.ts .tmp/standalone-consumer-<id>`
uses the same server/session cleanup; it accepts only consumers under `.tmp`.
After building examples, `bun scripts/browser-smoke.ts --controlled-only` checks
plain host snapshots, immutable intentions, eight rectangular transforms,
nonrectangular masks/keyboard input, data overlays, combined-update rollback,
read-only/ink/navigation/context menus, actual SVG/PNG and view-owned cleanup.
It also runs the four production controlled consumers (Vanilla/React/Vue/Svelte),
host approval/rejection/stale keys, latest callbacks, read-only updates, remount,
actual diagram downloads and mobile touch confirmation/replacement/cleanup.
Both fixtures require their exact completion value in the CLI Result; consumer
downloads additionally require PNG signatures and standalone noninteractive SVG
with the host-approved stones. It is also part of the complete browser suite.

`bun scripts/browser-smoke.ts --playback-only` checks recorded playback in Studio,
common Viewer, React/Vue/Svelte and classic script: 0.5–5 second speed selection,
pause/end, scoped arrows/board Alt arrows, editable/select/dialog guards,
keyboard-opened modal pauses and host modals outside the Viewer scope, long SGF
preservation, record replacement, public updates and disposal/remount. The
scenario also checks Studio/Viewer variation numbers across branches, passes,
annotation/setup nodes, SGF `MN`, accessible labels and a selected node beyond the
500-node tree display limit. A native dialog-close race focuses/selects the next
comment editor before delivery of the queued close event, then uses Backspace to
clear the comment and verifies clean state. It reproduced focus returning to the
menu with 21 comment characters retained before the fix. Named playback waits
report bounded UI state (move/dirty codes, focus/modal IDs, comment length and
visibility), without comment text or longer timeouts. The original historical
30-second timeout had no predicate/state evidence, so its exact cause remains
unconfirmed; the matching focus/deletion failure is independently reproduced.
The exact
completion Result and downloaded 162-move SGF are required. This fixture is also
part of the complete production-browser suite. Browser scenarios restore the
expected Studio route before the legacy editor scenario; native wrapper coverage
does not accidentally run editor checks on another consumer page.

After building, `bun scripts/browser-smoke.ts --rules-only` selects the mounted
simple/none/positional/situational repetition fixture, actual keyboard play,
rejection announcements, immutable state/events, setup epochs, recorded navigation
and borrowed-controller disposal. It also runs in the complete browser suite.
Every browser scenario must return its exact completion string in the CLI's actual
JSON `Result` section. Echoed code, console messages, missing/partial output and a
successful command exit alone cannot establish completion. Both full and focused
routes enforce this; result-parser regressions run with the behavior tests.
After building examples/SDK, `bun scripts/browser-smoke.ts --touch-only` runs the
focused real-touch scenario using the same oneshot server/session cleanup.
`--scoring-only` selects Studio's manual group controls, all four counting presets,
seki, negative komi/adjustments, AGA pass/handicap components and final-pass warning,
invalid-input recovery, keyboard focus, navigation/setup/import reset, preservation
across comment/annotation edits and their Undo, and auxiliary
view disposal. Emulated mobile touch/layout and identical before/after downloaded
SGF are required. It runs in the full suite with the same strict completion Result.
`--puzzle-only` selects the production curated puzzle consumer and public puzzle-view
fixture. It checks authored capture/response/correct/incorrect/pass, illegal and
unlisted retention, hints/restart, keyboard focus, safe author text, presentation/
callback updates, downloaded SVG, failed mounting and owned/borrowed disposal/remount.
Emulated mobile touch/layout also complete the same authored solution. Its explicit
Result and actual diagram are required; it is included in the complete suite.
`--analysis-only` selects the production analysis consumer and public analysis-view
fixture. It verifies candidate/root Black metrics and current-player loss, pass/
capture PV steps, ownership/point values, rectangular transforms/crop, callback/
presentation updates, explicit manual JSON submission, errors/cancel/stale/destroyed
replies and owned/borrowed lifetime.
Unavailable-context fixtures also verify source navigation/edit/Undo/import drawing,
crop reset on smaller boards, recovery and disposal without automatic submission.
Keyboard/emulated touch/layout, identical source SGF downloads and an actual
six-stone PV SVG excluding predictions/cursor are
required with the exact completion Result. It is included in the complete suite;
illustrative protocol data does not establish actual engine/model compatibility.
`--drop-only` exercises Studio's production DOM file drag/drop boundary, metadata,
Shift_JIS comments/names/labels and their edited UTF-8 export/reopen,
deferred read completion/error races against newer valid/invalid selections and
new/example record replacement,
handicap/setup and branch rendering, Cancel/Export & continue, actual export/reopen
and retention after malformed bytes. It requires a completed Result and downloaded
SGF content. This uses browser-created File/DataTransfer/DragEvent objects; it does
not claim native operating-system file-drag automation.
The comparison scenario also checks Korean/Chinese/Japanese pane labels and
summaries, preserved pins/controller state/authored comments, literal defensively
copied message overrides and atomic rejection of invalid locale/message updates.

`--comparison-only` similarly selects the comparison scenario without rerunning
unrelated browser flows during implementation.
`--share-only` selects production link opening/creation, clipboard fallback,
deferred copy completion/failure races against newer links, copies and import errors,
position privacy, Export/Discard/Cancel and framework cleanup. Clipboard writes
are stubbed in this check to avoid modifying the machine's clipboard.
`--texture-only` selects public SDK texture preparation/rendering/diagram pixels,
bounded inputs, object-URL cleanup and presentation isolation, then Studio and
React/Vue/Svelte file selection/reset, native props, diagrams and cancelled late
preparation. It verifies explicit completion markers and actual download assets
instead of assuming a returned CLI command finished the complete scenarios.
All texture fixtures are locally authored raster data.
`--animation-only` checks public SDK placement eligibility, real Web Animations,
redraw continuation, cancellation, live reduced-motion changes and final SVG/PNG
geometry. Its explicit completion marker is required before reporting success.
It then exercises Studio and all three native consumers' opt-in/duration controls,
Board/Viewer/owned propagation, pinned/static behavior, diagrams and lifecycle;
completion markers and actual download assets are checked for these consumers too.
Use them for adapter/common-renderer changes; documentation-only edits need docs
and whitespace review. Adapter packed checks require npm (supplied by Node 24),
install with lifecycle scripts disabled and do not use workspace source aliases.
`check` builds packages first because consumers resolve public built declarations;
it works from a fresh checkout after installing dependencies. Headless packed subpaths
are checked without DOM type libraries; the root/renderer/viewer exports are also
verified to import without runtime browser globals.
It uses a temporary localhost server and its own Playwright CLI session, both closed
on completion/failure. Screenshots/downloads are ignored under `output/playwright/`;
packed-consumer installations are ignored under `.tmp/`. Install Chrome or use
Playwright CLI's browser installation command when no compatible browser is available.

## Record Editing Evidence

`bun run test` verifies that rejected moves, node/value-limit failures and empty
Undo/Redo requests preserve comment-group cleanup and one-step Undo/Redo. No-op
annotations retain the session; committed non-comment edits remain separate Undo
units. Snapshot identity and dirty-state recovery are checked through public APIs.

## Hygiene Validation

After building examples, `bun scripts/browser-smoke.ts --recovery-only` verifies
real IndexedDB saves, page close/reopen and selected dirty branch recovery,
session-local Undo, independent two-tab edits, injected quota denial with atomic
metadata rollback, cap/retry, stale deletion, corrupt/future records, confirm/cancel,
guarded backup restore, actual portable backup/SGF files and disabled-storage export.
English/Korean/Chinese/Japanese controls and 320px/1440px screenshots are checked.
The full browser suite includes this scenario. The board-menu scope additionally
opens/closes the recovery modal from borrowed controls and restores their handlers.
These checks do not establish abrupt process-kill or physical-device durability.

Checkpoint tests cover collection/branch selection, long paths, annotations and
unknown values, semantic export baselines, rules/superko replay, clean/dirty recovery,
future/malformed/oversized input, lower host limits, retained groups/history/tickets
after refusal and terminal conflicts. Packed SDK consumers check the headless
subpath/declarations; installed Node CLI checks resume a persisted JSON request and
save/reopen its SGF. Studio storage has the separate browser evidence above.

Repository hygiene file changes must check line-ending churn, binary diff pollution,
tracked secret files, ignored build/cache artifacts, and generated-output drift.

## Scope

general validation routes must stay stack-neutral unless a runner file explicitly defines a command.

## Repository Shape

sdk validation must stay repository-shape focused and must not imply generated application source code.

## Board Menu Evidence

After building examples, `bun scripts/browser-smoke.ts --menu-only` verifies Studio
menu bounds at 320px/1440px, direct search/draft/help dialogs from both launchers,
dialog Escape/close/focus, immediate comparison/scoring controls, control restoration,
shared editing/Undo and retained scoring sessions. An emulated mobile Chromium context also verifies
that 2x pinch zoom keeps the menu inside the visual viewport and leaves it operable.
This scenario runs in the full browser suite; physical keyboard/zoom behavior on
devices and other browsers remains unverified.

## UI Localization Evidence

After building examples, `bun scripts/browser-smoke.ts --locale-only` checks
English/Korean/Chinese/Japanese Viewer updates, custom literal messages, rejection rollback,
crop retention/reset across differently sized games and imports, later partial
Viewer updates and explicit invalid-crop rollback,
localized board accessibility, authored content/selection/dirty-state preservation,
Studio labels, sharing, manual scoring, SGF export, saved language preference,
Chinese/Japanese browser-language detection and saved-selection precedence, and
comment indicators (blank/whitespace, add/clear, Undo/Redo and localized accessible descriptions), plus
390px/1440px layouts. Language changes inside the board menu also preserve both
texture file inputs, their actual PNG upload handlers and clean record history.
It runs in the full browser suite. Existing role-based
fixtures explicitly select English; they do not rely on the runner machine's
browser language. Headless locale helpers are tested through an isolated packed
SDK install without DOM types. Physical devices are not implied by viewport checks.

## Studio Preferences Evidence

After building examples, `bun scripts/browser-smoke.ts --preferences-only` checks
actual localStorage legacy migration, new-format precedence, twelve restored
settings, applied board theme/transform/numbers/size, independent simultaneous tabs, explicit
reset and retained dirty selection/Undo/Redo/drafts. The runner compares downloaded
before/after checkpoint payloads, including SGF, baseline, selection and rules.
Future/corrupt preferences survive ordinary edits until reset; unreadable autosave
starts off, and denied storage leaves editing/session controls usable. All four
reset translations fit the 320px board menu; its screenshot was inspected.
The scenario also runs in the full production browser suite. Headless model tests
cover failed migration writes and bounded per-field reset. Other browser engines,
physical devices and hosted CI are unverified. No SDK API or draft database schema
changes are required; affected CI routing includes `--preferences-only`.

## Record Tools SDK Evidence

`packages/sdk/test/record-tools.test.ts` covers whole-collection/branch search,
literal/case/field filtering, metadata/labels, passes/`MN`, pagination, work/output
bounds and deep 4,000-move traversal without replay. Comment batch checks cover
immutable previews, shared unchanged subtrees, cross-game targets, one notification/
Undo unit, selection/export/rule preservation, malformed/missing/duplicate/over-limit
refusal, no-op/group/Redo/ticket retention and stale/foreign/forged ownership.
`check` executes these tests and packed root/controller/selective-search consumers
under Node with strict declarations, including an ES2022-only no-DOM consumer.
SDK integration passed 167 tests / 2,296 assertions and existing 103 installed CLI
checks. New terminal/Studio interaction follows separately; no new UI evidence is
claimed from these headless checks. Independent contract/migration-check intents
remain unconfigured; public API and ADR 0019 own the additive contract.

## Record Tools Terminal Evidence

Automation schema discovery includes `search` and `comment-batch`; installed
`banora search` checks file/stdin, literal/explicit-empty/case queries, field/game
filters, pagination and structured argument/limit errors. Packed Node CLI checks
portable multi-node preview/apply, unchanged source, exact `expectedSgf` and
per-comment guards, one-step Undo/selected location, saved SGF reopen and rejected
output publication. A returned search path past move 360 resumes and edits through
an actual subsequent installed request. Repeated whole-record operations share
eight calls per request; malformed/stale requests expose no partial record.

Terminal integration passed `check` (170 tests / 2,322 assertions, root/Svelte types,
builds, quality/boundaries/docs and packed SDK/CLI). Final installed CLI smoke passed
169 checks after adding explicit-empty query handling. The full production browser
suite passed on Chrome 154 after the shared controller/schema changes, covering
existing SDK/Studio/framework workflows. Studio search/select/batch UI remains a
subsequent integration, not evidence inferred from terminal or existing UI checks.
Other browser engines, physical devices and hosted CI were not executed. Separate
`contract`/`migration-check` intents are unconfigured; no DB migration is added.

## Record Tools Studio Evidence

After `build:examples`, `bun scripts/browser-smoke.ts --search-only` uses the same
production Playwright CLI consumer as the full browser suite. Both routes inspect
the actual downloaded SGF for four edited comments, unknown-property preservation
and `MN[700]`. The scenario searches multiple games/branches, navigates a late
position, selects across pages, previews/cancels/applies/clears comments, and checks
one-step Undo/Redo and export-baseline retention. It verifies source-change preview
invalidation, retained typed input, import selection reset, inert retained old result
buttons, empty-result page ranges, the 256-selection cap and aggregate-input refusal.

English/Korean/Chinese/Japanese labels retain literal authored before/after text.
The dialog is checked at 1440px and 320px, with keyboard focus/Escape, quick-menu
borrowing/restoration and separate result/diff scrolling. `search-controls.ts`
imports only public SDK exports. Focused CI routing covers that consumer and its
scenario; shared Studio/language/menu changes retain broader routing. No SDK public
API, DB, storage schema, dependency or hygiene change is introduced by this UI.
Independent `contract`/`migration-check` runners remain unconfigured; physical
devices, other browser engines and hosted CI execution remain unverified.

Studio integration passed `check`: 170 tests / 2,323 assertions, lint/format,
boundaries, builds, root/Svelte types, 108 documents / 340 links, packed SDK and
169 installed CLI checks. The full production browser suite passed on Windows
Headless Chrome 154, including this search scenario and existing consumer flows.
The final focused route also passed after giving search selection its own translated
caption and revoking preview approval synchronously on Close/navigation/Escape.
An earlier focused run caught delayed native-close cleanup retaining Apply briefly;
the cancellation fix preserves typed input and passes the same regression scenario.

## Explicit Diagnostic Journal Evidence

`packages/sdk/test/diagnostics.test.ts` projects actual controller and SGF failures
without changing controller state, maps unsupported game input to correction rather
than an assumed upgrade, and tests unknown/prototype-like codes without coercion.
It covers bounded eviction/retained summaries, immutable historical snapshots,
clear/nonreused IDs, cross-realm plain data, capacity shadowing, forged advice,
malformed-input atomicity, raw-text/fingerprint exclusion and accessor/proxy failures.

`check` passed 174 tests / 2,432 assertions, quality/boundaries/builds/root/Svelte
types, 110 documents / 351 links, packed SDK and 169 installed CLI checks. After
the unsupported-input recovery refinement, focused tests passed 4 cases / 110
assertions and final typecheck/lint/build/packed SDK smoke passed. Independent
Node consumers execute root/selective/no-DOM declarations and classic VM reports.
`@0disoft/banora/diagnostics` is additive; no controller/automation return contract,
DB, storage schema, dependency or hygiene change. Packed consumer runner and source
boundary classification include the new headless entrypoint.

Browser suites were not repeated for this isolated headless module; Studio does
not import it yet and the prior production suite covers the existing UI. No Studio
opt-in/download/help or CLI diagnostic-command evidence is inferred. Physical
devices, other engines and hosted CI/monitoring remain unverified. Separate
`contract`/`migration-check` intents are unconfigured. The operational guide now
uses real local commands and identifies the missing private security-report channel
instead of inventing a contact or a hosted collector.

## Studio Support and Diagnostic Evidence

`scripts/studio-diagnostics.test.ts` verifies default-off, no off-start timing,
one completion per attempt, epoch invalidation after clear/disable/re-enable/dispose,
optional clock failure, listener isolation and raw-text exclusion. The Studio model
is session-only and uses public SDK exports; no localStorage/IndexedDB consent or
diagnostic record is created.

After `build:examples`, `bun scripts/browser-smoke.ts --support-only` checks the
production consumer through Playwright CLI. The full suite calls the same scenario
and inspects the actual downloaded `banora.diagnostics/v1` JSON for a real SGF
failure and absence of authored/query/file content. The scenario checks navigation/
edit/search/batch evidence, report inspection/download/failure, unchanged record
dirty state, 64-event eviction, clear/disable/reload and consent changes during
delayed public File reads. Delaying File/URL APIs is fixture environment control;
no private SDK/controller or production test hooks are used.

Help discovery launches record dialogs, opens all indexed board-menu sections and
focuses theme/display size settings. Four locales, 320px layout, Escape/focus,
menu restoration and no remote requests are checked. The GitHub feedback link has
no prefill/referrer; read-only API inspection found Issues enabled on a private
repository, so public feedback access is not claimed. Current local template changes
have not been pushed. Separate `contract`/`migration-check` runners are unconfigured;
physical devices, other browser engines, hosted CI/telemetry and public release
remain unverified. No SDK API, DB/storage schema, dependency or hygiene changes;
browser/CI runners add a support-focused route and actual artifact inspection.

Studio integration passed `check`: 176 tests / 2,448 assertions, root/Svelte types,
builds, quality/boundaries, packed SDK and 169 installed CLI checks. The full
production suite passed shared consumer flows on Windows Headless Chrome 154.
Final focused support and locale routes passed the expanded menu/settings registry,
gutter refinement and authored `GN[Success]` preservation across all four languages.
Game headings/options remain authored text even when their value is a UI key.
Final root typecheck/lint, docs (111 documents / 353 links), file/permission signals
and whitespace checks passed. No broader engine/device or hosted execution is inferred.

## Studio review layout

- Run the menu and review browser smoke scopes. Check that the budget conditions
  are readable without a click and Enter on Personal training moves focus to
  the open section.
- At 320, 390, 768 and 1360 CSS pixels, open a game and its matching review.
  Select a scored mistake and compare the board, both moves, loss, win rate and
  lead. Seek to the final position and back. Confirm the graphs remain usable
  and the panel has no horizontal overflow.
- Approve a candidate with a tag in a temporary browser profile. Verify that
  the saved exercise, approval controls and daily practice are reachable and
  that storage warnings are visible above both groups.
