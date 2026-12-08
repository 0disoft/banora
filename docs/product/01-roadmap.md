# Roadmap

- Status: M1-M4 implementation/local exit evidence complete in the declared matrix;
  see the [delivery audit](../engineering/10-delivery-audit.md) and the
  [0.1.3 maintenance release record](../engineering/36-maintenance-release.md).
- Source of truth for capabilities: [Product specification](02-spec.md)

Milestones establish delivery order, not release dates or completed functionality.
Each implementation task should produce a small usable increment and a focused
commit. The initial `0.1.0` family was published on the default channel under
[ADR 0025](../adr/0025-initial-default-channel-release.md). The current published
family is `0.1.3`, with compatible variation/assessment APIs, twelve-language
localization, transient notices and localized failure feedback in the refreshed Studio; see the
[release guide](../ops/release.md).
Development packages retain `0.1.0-dev.1` on `dev`. Local
implementation evidence alone does not establish publication or broader runtime support.

## 0.2.0 Local Candidate

| Priority | Work                       | Local evidence                                                                                                                                                                                   |
| -------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P0       | Upgrade from 0.1.3         | SDK, CLI, and adapters advance together. See the [upgrade contract](../sdk/compatibility.md#upgrade-from-013-to-020) and the [SDK quick start](../../packages/sdk/README.md#upgrading-from-013). |
| P0       | Studio tab ownership       | SGF open and recovery bind to the initiating tab. Switch and close regressions cover delayed completion and earlier approvals.                                                                   |
| P1       | Game information edit cost | All six fields use a root-only check when canonical validation is available. SGF, Undo, scoring, and live KataGo checks cover the new path.                                                      |

## 0.3.0 Local Candidate

| Priority | Work                         | Local evidence                                                                                                                                                                                      |
| -------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0       | Cancellable large SGF import | Studio offloads decoding and validation to an SDK worker and keeps replacement approval with the initiating tab. Browser checks exercise cancellation, supersession, tab switching and tab closure. |
| P1       | Search page reuse            | Studio reuses one bounded traversal for the same immutable record and query, with locators materialized on demand. The SDK one-shot and terminal contracts remain available.                        |

Performance results and the measured import latency trade-off are in [Validation](../../VALIDATION.md#030-large-sgf-import-and-search-pages).
The 0.3.0 SDK, CLI and adapters used the same-minor peer policy.
See the [0.2.0 upgrade contract](../sdk/compatibility.md#upgrade-from-020-to-030).

## 0.4.0 Local Candidate

| Priority | Work                    | Delivered behavior                                                                                                                                                                        |
| -------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1       | Teaching diagram books  | Studio search selections produce ordered A4 SVG pages, captions, move-number ranges, a manifest and optional authored puzzle JSON. The SDK and CLI can generate the same book headlessly. |
| P1       | Multi-position analysis | Studio compares selected rows using a bounded queue and the host-owned KataGo transport. The SDK accepts the existing provider contract and invalidates answers on record changes.        |

The five packages advance together under the existing same-minor peer policy.
See the [upgrade contract](../sdk/compatibility.md#upgrade-from-030-to-040).

The local Studio launcher runs batch analysis against a selected KataGo executable
and model. The retained Chromium candidate check covers both teaching export and
the automatic connection using a deterministic engine process. The Windows
real-engine check is separate. See the [release gate and evidence](../ops/release.md#040-local-candidate).

## 0.6.0 Local Development

| Priority | Work                                      | Delivered behavior                                                                                                                                                                                                                                                                         |
| -------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P0       | Shared analysis work and portable results | Single, batch and review requests use the same detachable delivery and normalization. Review files bind verified engine provenance and request budgets to the exact analysis positions.                                                                                                    |
| P1       | Complete a branch review                  | Studio reviews up to 512 positions in two bounded lanes, shows progress and Black win/lead graphs, and opens saved candidates and variations without querying the engine again. Completed positions survive explicit cancellation in a review file. Retry runs queued or failed positions. |

The Studio review uses the 0.5.0 tab ownership boundary and the existing local
launcher command. Its first valid analysis reply establishes that the engine
can analyze the selected record. The remaining 0.5.0 large-SGF optimization and
launcher setup conveniences are separate work. Multi-turn KataGo requests
remain a throughput experiment. Review uses the existing single-turn queries.
See the [review contract](../sdk/analysis.md#game-review) and
[upgrade contract](../sdk/compatibility.md#upgrade-from-040-to-060).

## 0.7.0 Local Development

| Priority | Work                        | Delivered behavior                                                                                                                                                                                                                                     |
| -------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P0       | Portable local studies      | Studio combines the active record checkpoint, ordered study positions, authored puzzle files and an optional verified review in a versioned project. Opening a project validates all attachments and uses the existing tab-owned replacement approval. |
| P1       | Reusable teaching materials | Study positions can open the existing puzzle author. The same headless exporter supplies Studio and CLI with ordered A4 diagrams and read-only Viewer and Puzzle View data.                                                                            |

The study workflow builds on checkpoint v1, the 0.4 diagram book and the 0.6 review archive.
See the [study contract](../sdk/study-project.md) and [upgrade contract](../sdk/compatibility.md#upgrade-from-060-to-070).

## 0.8.0 Local Development

| Priority | Work                          | Delivered behavior                                                                                                                                                                                                                |
| -------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0       | Shared checkpoint preparation | Project open validates the current and saved editions once. The validated graph supplies both attachment validation and the tab-owned replacement preview.                                                                        |
| P0       | Recoverable study drafts      | Local drafts save the study title, selected positions, puzzles and review alongside the board checkpoint. Text and position edits reuse the attachment revision.                                                                  |
| P1       | Release verification          | A reproducible 32 MiB paired browser run checks the adopted board, responsiveness, elapsed time, sampled heap and exact material bytes. Isolated packaged consumers exercise older records, checkpoints, reviews and study files. |

The [study contract](../sdk/study-project.md), [upgrade contract](../sdk/compatibility.md#upgrade-from-070-to-080)
and [release evidence](../../VALIDATION.md#080-study-preparation-and-recovery) cover the project and recovery paths.

## 0.9.0 Local Development

| Priority | Work                     | Delivered behavior                                                                                                                     |
| -------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| P0       | Resume local reviews     | With autosave enabled, Studio keeps one browser-local review with its source checkpoint, analysis limits, engine identity and results. |
| P1       | Review recorded mistakes | Filter scored moves by player and point loss, jump to the previous position and use the suggested line to start an ungraded puzzle.    |
| P1       | Verify the local engine  | Test the current position with a bounded query and distinguish file, launcher, engine and unsupported-position failures.               |

Restore opens completed positions while paused. Engine work resumes explicitly and
uses the saved request limits after checking the engine identity. The local launcher
keeps a stable default origin across restarts. See the [review contract](../sdk/analysis.md#game-review)
and [upgrade contract](../sdk/compatibility.md#upgrade-from-080-to-090).

## 0.10.0 Local Development

| Priority | Work                       | Delivered behavior                                                                                                          |
| -------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| P0       | Course bundles             | Order chapters from multiple validated study projects. Bind selections to each source and extract each original study file. |
| P1       | Standalone offline lessons | Export selected diagrams and playable puzzles from Studio or CLI. Store results by lesson version, chapter and puzzle.      |

See [course lessons](../sdk/course.md) and the [upgrade contract](../sdk/compatibility.md#upgrade-from-090-to-0100).

## 0.11.0 Local Development

| Priority | Work                            | Delivered behavior                                                                                                                                        |
| -------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0       | Recover Studio course drafts    | Restore the course title, chapter order, selections and original study files after reload. Protect the saved revision when two windows edit concurrently. |
| P1       | Reuse validated lesson material | Publish from original file Blobs in Studio's course worker. Reuse selected material when the source digest and choices match.                             |

See the [course contract](../sdk/course.md) and the [upgrade contract](../sdk/compatibility.md#upgrade-from-0100-to-0110).

## 0.12.0 Local Development

| Priority | Work                                                | Delivered behavior                                                                                                                |
| -------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| P0       | Local KataGo profiles and diagnostics               | Reuse launcher profiles by name, run a four-visit preflight and get shared connection guidance in batch analysis and game review. |
| P1       | Multiple local review jobs and incremental progress | Restore up to four jobs with their source checkpoints and write only newly terminal rows under each job's revision.               |

See the [launcher workflow](../../examples/katago-cli/README.md#run-studio-with-local-katago),
[review contract](../sdk/analysis.md#game-review) and
[upgrade contract](../sdk/compatibility.md#upgrade-from-0110-to-0120).

## 0.13.0 Local Development

| Priority | Work                            | Delivered behavior                                                                                                                            |
| -------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| P0       | Progress across course editions | Studio retains the course identity. The offline player carries forward progress for matching playable puzzles and can merge portable backups. |
| P1       | Offline puzzle review           | The player prioritizes mistakes and hints, schedules completed puzzles locally and opens selected problems with keyboard-accessible controls. |

See the [lesson workflow](../sdk/course.md),
[upgrade contract](../sdk/compatibility.md#upgrade-from-0120-to-0130) and
[validation](../../VALIDATION.md#0130-course-revisions-and-offline-puzzle-review).

## 0.14.0 Local Development

| Priority | Work                   | Delivered behavior                                                                                                                                 |
| -------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0       | Puzzle-scoped progress | An attempt reads and updates one puzzle. The new player merges v0.13 records and exports all-edition archives independently of v1 transfer limits. |
| P1       | Course edition preview | Compare a prior teacher bundle with the current draft and reselect unchanged puzzles after a source replacement.                                   |

See the [lesson workflow](../sdk/course.md),
[upgrade contract](../sdk/compatibility.md#upgrade-from-0130-to-0140) and
[validation](../../VALIDATION.md#0140-puzzle-scoped-progress-and-edition-preview).

## 0.15.0 Local Development

| Priority | Work                       | Delivered behavior                                                                                                                                            |
| -------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0       | Practice from game reviews | Select multiple mistakes, approve each solution in the existing author, and add the approved puzzles together to the current study.                           |
| P1       | Bounded move remeasurement | Explain missing losses and let users compare an absent recorded move with a reference move using two restricted KataGo searches. Export estimates separately. |

See the [review workflow](../sdk/analysis.md#practice-drafts-and-remeasurement) and
[upgrade contract](../sdk/compatibility.md#upgrade-from-0140-to-0150).

## 0.16.0 Local Development

| Priority | Work                    | Delivered behavior                                                                                     |
| -------- | ----------------------- | ------------------------------------------------------------------------------------------------------ |
| P0       | Reuse course validation | Studio shares verified study sources across open, edition comparison, and publishing after edits.      |
| P1       | Batch course publishing | Check publication readiness and publish explicit manifest entries with an independent result per file. |

See the [course workflow](../sdk/course.md) and
[upgrade contract](../sdk/compatibility.md#upgrade-from-0150-to-0160).

## 0.17.0 Local Development

| Priority | Work                               | Delivered behavior                                                                                                 |
| -------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| P0       | Recoverable course validation      | Studio identifies course input issues and retains verified sources when an author corrects them.                   |
| P1       | Separate source and diagram caches | A bounded diagram cache keeps selected material ready and can rebuild an evicted diagram from the verified source. |

See the [course workflow](../sdk/course.md) and
[upgrade contract](../sdk/compatibility.md#upgrade-from-0160-to-0170).

## 0.18.0 Local Development

| Priority | Work                     | Delivered behavior                                                                                                                |
| -------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| P0       | Shared KataGo host       | Studio and the installed CLI share local file identity, readiness checks and process shutdown.                                    |
| P1       | Resumable review batches | The CLI processes ordered SGFs with two analysis lanes, resumes verified positions and publishes Studio-readable review archives. |

See [resumable terminal batches](../sdk/analysis.md#resumable-terminal-batches) and
[the upgrade contract](../sdk/compatibility.md#upgrade-from-0170-to-0180).

## 0.19.0 Local Development

| Priority | Work                        | Delivered behavior                                                                                  |
| -------- | --------------------------- | --------------------------------------------------------------------------------------------------- |
| P0       | Studio course draft library | Choose a named draft, protect its revision, share study sources by digest and migrate the old slot. |
| P1       | Learner preview             | Inspect and play the same lesson Studio downloads, with temporary progress scoped to the preview.   |

See [Course Lessons](../sdk/course.md) and the
[upgrade contract](../sdk/compatibility.md#upgrade-from-0180-to-0190).

## 0.20.0 Local Development

| Priority | Work                        | Delivered behavior                                                                       |
| -------- | --------------------------- | ---------------------------------------------------------------------------------------- |
| P0       | Collect learner submissions | Studio, SDK and CLI compare teacher-grouped v1/v2 backups with the selected course.      |
| P1       | Verify installed upgrades   | Preparation and selected CI runs install earlier and candidate packages in one consumer. |

See [learner submissions](../sdk/course.md#collect-learner-submissions) and the
[upgrade contract](../sdk/compatibility.md#upgrade-from-0190-to-0200).

## M1: Banora Studio and Read-Only Embedding

The active post-release usability work is tracked separately in the
[SDK follow-up](../engineering/35-sdk-follow-up.md). Its pending items are not
part of the historical milestone completion claim below.

- Headless TypeScript board and rules engine: captures, suicide policy, simple ko,
  pass, setup positions and rule-relevant history.
- SVG board with standard sizes, coordinates, themes, labels, shape markers,
  partial-board views, placement preview, and keyboard/pointer input.
- SGF FF4 Go parsing and UTF-8 serialization, metadata, comments, variations and
  history navigation; preserve unrecognized properties semantically.
- Banora Studio in `examples/studio`: responsive board, move controls, variation
  tree, comments panel, SGF drag-and-drop/example loading, and SGF download.
- Basic editing: play a continuation to create a variation, edit comments, and
  add/remove existing label and shape marker types on the selected node.
- Edit Undo/Redo separate from navigation, grouped comment edit sessions and
  semantic dirty/export baselines with Export / Discard / Cancel in Studio.
- A small read-only embedding example using the same public SDK exports.
- Framework-independent integration and one common ESM/type SDK package. Studio and examples
  consume built public exports with no imports from SDK internals.

**Exit evidence:** a user opens an SGF, navigates a variation, creates a continuation,
edits comments/markers, downloads the record, and reopens it with supported edits,
properties and branches preserved. Capture, illegal-move rejection and undo/redo
remain consistent. Studio supports mobile and keyboard operation in the declared
test matrix; navigation does not enter edit history or change dirty state, and
Undo-to-baseline and cancelled/failed export preserve the expected record state.
Read-only embedding and headless imports exercise the public package.
Establish the MIT license and bundled asset provenance. No account, cloud storage
or AI integration is needed to complete this flow.

## M2: Editing, Teaching, and Sharing

- Extended variation editing (removal/reorganization), free stone setup, lines,
  arrows, and freehand annotations beyond M1's continuation/comments/markers.
- Official optional React, Vue, and Svelte adapters/examples and browser script
  distribution after the framework-independent Studio and read-only workflows are usable.
  Each adapter is a separate package in this repository, targeting React 19,
  Vue 3 and Svelte 5, with support claims contingent on consumer evidence.
- Board rotation/reflection, animation, custom stone textures, and magnified
  touch placement with optional confirmation.
- Side-by-side variation comparison with changed intersections highlighted.
- PNG/SVG export, static diagrams, and links to a position or record node.

**Exit evidence:** editing preserves the original record's supported metadata and
unknown properties; visual transforms never change logical move coordinates.
Each framework adapter consumes public SDK exports with the same board/record
behavior, handles updates and mount/dispose correctly, and is verified in a real
consumer build with its documented peer/compiler versions and SSR boundary.

## M3: Scoring and Curated Puzzles

- Explicit superko policies and named rule profiles with documented coverage.
- Manual dead-stone marking and rules-based score calculation, separate from
  uncertain position evaluation and external ownership estimation.
- Puzzle authoring/playback, accepted and rejected branches, scripted responses,
  hints, restart, and answer events.

**Exit evidence:** targeted fixtures cover the claimed scoring/repetition policies;
puzzle responses follow the authored tree and users can correct dead-stone choices.

## M4: External AI Analysis

- Provider-neutral analysis results and a host-owned KataGo JSON analysis adapter.
- Suggested moves, win probability, score estimates, move loss, principal
  variations, and ownership/heatmap overlays.
- Request cancellation, position-based result matching, and explicit remote
  submission controlled by the host application.

**Exit evidence:** a delayed response cannot annotate a different position or a
destroyed view; provider errors leave local play and record editing usable.

## Evidence-Driven Extensions

Add Canvas rendering, workers, and Rust/WASM only after measurements show a
specific limitation in rendering or computation. Managed storage, AI, or collaborative
services are candidates after the basic SDK is useful. React, Vue, and Svelte adapters
are committed M2 design targets, not speculative extensions; support is claimed only
after their consumer validation is complete.

## Delivery Constraints

Do not turn M1 into a full game platform or a separately maintained editor product.
Studio is a consumer example and public demo of the SDK, with no private API shortcuts.
Run checks that cover the changed risk,
batch validated pushes and release work, and expand verification only when a new
change or unresolved failure warrants it. Broad compatibility claims require
consumer evidence rather than successful internal compilation alone.
