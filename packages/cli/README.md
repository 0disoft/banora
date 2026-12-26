# Banora CLI

## Upgrade documents and linked courses

Use `document-migrate --input old.json --output copy.json` for a v1 board or
v2 document. Use document-study-migrate for an embedded study. Keep the
originals. document-export and document-study-export discard document
history and stable references. The document commands use the v3 CLI
envelope. document-schema returns the automation schema itself.

Use `document-course-refresh --input published.banora-course --source merged.json --delta --output update.banora-delta`
to check the linked source and replay the change before writing it. Omit
--delta and choose a fresh .banora-course path to save the whole edition.

## Combine two parent reviews (3.3)

```sh
banora document-review-merge --input merged.json --left first.json --right second.json --output combined.json
```

Use document-history to check parent order. The head must be a two-parent
merge, or select one with --to ID. Use Studio scoring and the first parent's
engine and limits. Omit --output to inspect zero-based left, right, shared,
conflicts and pending indices. Conflicts also appear in pending. If nothing
can be reused, no file is written. Open the result on the merged record and
run the remaining analysis. The command does not launch KataGo.

## Send only new revisions (3.2)

On the receiver, replace A and B with existing revision IDs. Send known.json
to the author. On the sender, replace ROOT with a shared earlier ancestor.

```sh
banora document-bases --input receiver.json --revisions A,B --output known.json
banora document-delta --input sender.json --base ROOT --offer known.json --output compact.json
banora document-merge-preview --input receiver.json --delta compact.json
```

Run the last command back on the receiver. If error.reason is
`request-full-delta`, ask the sender to repeat document-delta with the same
base and a fresh output path, omitting --offer. Fingerprints expose document
and revision identifiers. Share them only with intended reviewers.

## Repeated document merges

Use `document-merge-preview --input local.json --delta changes.json` first.
When several common revisions are possible, the command exits with status 2
and supplies `error.reason` (`ambiguous-base`) and `error.candidates`.
Inspect the IDs with `document-history` or `document-compare` and pass
`--common ID` to both preview and merge after choosing a revision.
Keep `--base LOCAL_HEAD` on `document-merge` to protect the current local revision.
The merge stores both parents and the chosen common revision in the v3 checkpoint.
For `incomplete-history`, share a new common backup once before further edits.

`banora study-export --input lesson.banora-study.json --output lesson.materials.json`
publishes a Studio study as printable diagram pages and read-only Viewer and
Puzzle View data. The output file uses the same bundle schema as Studio. Omit
`--output` to receive the bundle in the CLI JSON response's `materials` field.
Use `--input -` to read the project from stdin.

Use `banora course-export --input class.banora-course --output class.html`
to publish one standalone offline lesson. Add `--assignment UUID` to issue
the lesson under a specific assignment ID. Use
`banora course-chapter --input class.banora-course --chapter opening --output opening.banora-study.json`
to extract an original study project by chapter ID.

Use `banora course-check --input class.banora-course` for publication
readiness and chapter-specific failures. To publish multiple standalone HTML
files, use `banora course-publish-batch --manifest publish.json` with a
`banora.course-publish/v2` manifest. Each entry specifies `input`, `output`,
and optional `assignmentId` and `locale` (`en` or `ko`). The JSON response reports every entry.
Exit 3 means at least one entry failed. Successful entries keep their outputs.

Use `banora course-migrate --input old.json --output class.banora-course` to
save a separate portable copy. Use `course-downgrade` to export v0.20 authoring
JSON when the sources fit its inline size limit. Keep the original file and
HTML for rollback. `course-results` accepts `banora.course-submissions/v2`
manifests with a course and an optional `assignmentId` to collect exact-scope
v3 submissions. Legacy progress is shown separately.

Use `banora course-publication --input class.banora-course --output history.json`
to record an edition's source references. Add `--assignment UUID` when the
published assignment overrode the package's ID. Compare a new draft with
`banora course-impact --previous class.banora-course --input revised.banora-course --history history.json`.
The optional history identifies recorded assignments that used changed
sources. Use `--output FILE` to write the impact report atomically.

Create an exact-base update with
`banora course-diff --base old.banora-course --input revised.banora-course --output course.banora-delta`.
Apply it to a separate portable course with
`banora course-apply --base old.banora-course --input course.banora-delta --output updated.banora-course`.
Keep the old course and HTML for rollback.

`banora assignment-results --manifest submissions.json --output comparison.json`
uses `banora.assignment-submissions/v1` with `assignments` entries
(`course`, optional `assignmentId`) and `learners` entries (`id`, `files`).
File paths are relative to the manifest. Exit 3 accompanies a report containing
one or more unreadable, oversized, or unmatched publications.

Use `assignment-results --growth` with the same manifest ordered oldest
first for a `banora.class-growth/v1` report. It compares cumulative results
per learner and starts a new series when grading changes. Event summaries
are optional in Studio and are not read by this command. Choose one of
`--growth` and `--class-summary`.

Add `--class-summary` to either `course-results` or `assignment-results` to
obtain `banora.course-class/v1` in the report field or output file. It includes
learner labels, per-puzzle counts, attempt rate and correct-answer rate for
each assignment. Missing denominators produce null. Submission exit codes
remain unchanged. Omit the flag for detailed file rejection reasons.

## Batch game reviews with local KataGo

Add `--reuse-analysis` to share verified live answers between jobs in one
invocation. The default remains independent execution. With reuse enabled,
`reusedPositions` counts completed rows from progress and in-memory hits.
The cache is dropped on exit. Only identical analysis contexts, request
limits and engine identities qualify. The manifest and progress formats
are unchanged.

Run `banora review-batch --manifest reviews.json` with a local KataGo
executable, model and analysis configuration. The declared perspective
matches the configuration's reporting perspective (`black`, `white` or
`to-play`). Paths are absolute or relative to the manifest's directory.

```json
{
  "schemaVersion": "banora.review-batch/v1",
  "engine": {
    "binary": "katago/katago.exe",
    "model": "katago/model.bin.gz",
    "config": "katago/analysis.cfg",
    "perspective": "black"
  },
  "jobs": [
    {
      "id": "opening",
      "input": "opening.sgf",
      "branch": { "gameIndex": 0, "path": [0, 1] },
      "limits": { "maxVisits": 128, "maxPvLength": 16, "includeOwnership": false },
      "output": "opening.review.json",
      "progress": "opening.progress.json"
    }
  ]
}
```

Use 1–32 jobs with distinct IDs, output files and progress files. The engine
runs with the manifest directory as its working directory unless `engine.cwd`
selects another directory. Branch indices are zero-based. The default is
game 0's main line. A path can select a variation, which then continues down
its first children. The default budget is 256 visits and 16 PV moves with
ownership off. Supported budgets are 1–256 visits and 1–256 PV moves. Each
record uses the SDK's regular SGF and game-review limits.

The command checks engine readiness and processes one record at a time with
up to two active positions. It saves progress periodically and flushes it
on a handled interruption. After an abrupt stop, the last completed write
is available. Run the same manifest again to resume. The checkpoint binds
the exact input bytes, branch, settings, engine files and launch options.
Use a new progress path to start a changed job. `--force` permits replacement
of archive outputs and leaves checkpoint matching in effect.

Completed jobs publish ordinary `banora.analysis-review/v1` archives. Open
the source SGF and use **Review game → Open review** in Studio. The response
lists each job in manifest order, including the number of reused results on
success. An already published matching archive reports `reused`. Job failures
or interruption give exit 3 and preserve successful archives. Manifest errors
give exit 2. Both results use `banora.cli/v1` on stdout.

An optional Node 24.x terminal consumer of the Banora SDK. Agents operate on
logical board state and SGF with JSON requests/responses, without vision, a
browser, an LLM service or a framework. Initial 0.1 release.

## Local Use and Installation

Install the SDK and CLI, then discover their contract:

```sh
npm install @0disoft/banora @0disoft/banora-cli
npx --no-install banora schema
```

In the repository, run `bun install`, then `bun run build:cli`. Run commands as
`bun run cli --help`, `bun run cli schema` or directly as
`node packages/cli/dist/main.js schema`. The direct Node form produces only JSON
on stdout; package-manager command banners are not CLI response content.

To install built artifacts in another project, create SDK/CLI tarballs with
`bun pm pack --ignore-scripts` from their respective package directories, then
install both with `npm install /absolute/path/sdk.tgz /absolute/path/cli.tgz`
(use their actual filenames). Invoke the installed executable with
`npx --no-install banora --help`. SDK peer resolution is verified with npm.
The tarball route uses exactly the artifacts you provide.

## SVG diagrams without a DOM

```sh
banora diagram --input game.sgf --output final.svg
banora diagram --input game.sgf --path 0,1 --options diagram-options.json --output branch.svg
banora diagram --state board-snapshot.json --output position.svg
```

Use exactly one SGF `--input` or BoardSnapshot JSON `--state`; `-` reads stdin.
SGF defaults to game 0's mainline end. `--game` is zero-based; `--path root` or
comma-separated child indices select an exact node. `--options` reads
DiagramSvgOptions JSON, such as `{"width":640,"moveNumbers":true,"theme":"flat"}`.
Options include dimensions, title, coordinates, crop and rotation/reflection.
Only one input can consume stdin. Snapshot input rejects SGF selection flags.
The controller's historical replay semantics, including recorded self-capture
and occupied-point replacement, remain unchanged.

Stdout stays one JSON response: without `--output`, it contains `svg`; with
`--output`, it contains the absolute saved path instead. Publication is atomic,
existing outputs require `--force`, and source/options files are never overwritten.
Malformed inputs/options and missing targets exit 2; output failures exit 4.
SVG is limited to 8 MiB and contains escaped text and no external assets or active
content. One selected position is exported; page splitting and replay footnotes
are outside this command. It requires a matching SDK build with the `diagram`
entrypoint. Existing commands remain usable with older SDK peers.

## Discover First

`banora --help` returns command/flag discovery and exit codes as JSON.
`banora schema` returns the immutable JSON Schema for every request/operation.
`banora --version` returns package version JSON. No command prompts interactively.
Requests use `schemaVersion:"banora.automation/v1"`; results contain `ok` and either
data or structured `error:{code,message,operationIndex?,reason?}`. Schema discovery
itself returns a JSON Schema rather than a result envelope.

| Command                                              | Input                                              | Result                                                    |
| ---------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------- |
| `banora run --request request.json`                  | Full automation request; defaults to stdin         | Record operations/queries or snapshot validation          |
| `banora diagnose --request request.json`             | Same full request; defaults to stdin               | Safe bounded operation/failure report, no authored output |
| `banora create --size 9`                             | New square board; defaults to 19                   | Initial record/snapshot                                   |
| `banora inspect --input game.sgf --tree`             | SGF file or `-`; optional full tree                | Root state, children, SGF and optional game trees         |
| `banora search --input game.sgf --query text`        | SGF file or `-`; optional literal/property filters | Whole-record counts, paginated hits and portable targets  |
| `banora edit --input game.sgf --operations ops.json` | SGF plus JSON operation array                      | Edited SGF and selected state                             |
| `banora snapshot --input state.json`                 | Plain `BoardSnapshot` JSON                         | Normalized external display state                         |

`create` also accepts `--operations`; `create`/`inspect`/`edit` accept `--profile`
with `japanese-territory`, `aga-territory`, `aga-area` or `tromp-taylor`. For initial
selection and all other options, use the full JSON `run` request. Default rules
remain the SDK's simple-ko/suicide-forbidden policy. Choose a scoring profile
explicitly when requesting a score.

Tree responses retain the original nested `games` shape through the SGF node
limit, including long linear records. CLI response serialization uses explicit
frames rather than the JavaScript call stack. Compact JSON key order, escaping,
omitted values and one-response-per-line stdout remain unchanged.

For `--output`, the CLI prepares the complete final JSON response before
publishing or force-replacing a file. Serialization failure therefore cannot
save an SGF while returning an input failure. Existing atomic-file publication,
input/alias protection, exit codes and diagnostic-report behavior remain intact.
This does not make filesystem publication and delivery through a closed stdout
pipe a single transaction.

Example `request.json`:

```json
{
  "schemaVersion": "banora.automation/v1",
  "kind": "record",
  "size": 9,
  "operations": [
    { "op": "play", "point": { "x": 4, "y": 4 } },
    { "op": "comment", "text": "Reviewed by an agent" },
    { "op": "legal-points" }
  ]
}
```

Run `banora run --request request.json --output reviewed.sgf`, or pipe that JSON
to `banora run`. Using files/stdin avoids shell-dependent escaping. Coordinates
are zero-based from the top left; null play points mean pass. Record locators use
`{gameIndex,path:[childIndex,...]}` against the current tree. Results expose the
portable selected locator, properties/children, row-major stones, rules/captures,
logical annotations, history flags, query results and SGF.

### Search and Review Multiple Comments

Run `banora position-search --input game.sgf --pattern "XO/.?" --region --rotate --reflect`
to search each game and variation for a board shape. Separate rows with a
slash. X means black, O white, dot empty and ? unconstrained. Quote the pattern
to avoid shell expansion. Omit `--region` for a full board. Rotation and
reflection are optional. Use `--game`, `--offset` and `--limit` for a zero-based
game and pagination. The response contains total, hits, offset, limit and
hasMore. Each hit has a portable target. No SGF is written.

Run `banora search --input game.sgf --query text --properties C,N,LB --limit 20`.
`--properties` is a comma-separated list of uppercase SGF identifiers. Omit
`--query` (or pass an empty query) to list nonblank values. Optional `--game` uses a zero-based game index;
`--offset` paginates matches and `--case-sensitive` requests exact case. Queries
cover every game/variation, including moves beyond the visible Studio tree limit.
They change no selection/history or files. Follow `results[0].value.hits[].target`
through JSON `goto` or use it as a batch target. Exact bounds are in the schema
and [automation contract](https://github.com/0disoft/banora/blob/main/docs/sdk/automation.md).

An operations file can preview changes:

```json
[
  {
    "op": "comment-batch",
    "previewOnly": true,
    "changes": [
      {"target": {"gameIndex": 0, "path": [0]}, "text": "Reviewed", "expectedText": "Original note"},
      {"target": {"gameIndex": 0, "path": [0, 0]}, "text": "", "expectedText": "Obsolete note"}
    ]
  }
]
```

Run `banora edit --input game.sgf --operations preview.json` to inspect
`results[0].value.edits`. To apply, omit `previewOnly` (or use false), add the
preview response's canonical `sgf` as operation `expectedSgf`, and use an explicit
new output file. That guard rejects any intervening content change. `expectedText`
alone guards only each targeted comment. Apply is one request-local Undo unit;
append an `undo` operation in that same request to reverse the entire batch.
Wrong targets/conditions or exceeded limits publish no output file. Files/stdin
are bounded to 8 MiB, including duplicated expected SGF in a guarded request.

### Reusable Requests

`banora recipe` lists original named workflows and expected success/failure.
`banora recipe --name create-study` returns a complete `banora.automation/v1`
request; save it as UTF-8 JSON or pipe it into `banora run`. Discovery executes
nothing and never interprets a name as a file. Included names are `create-study`,
`inspect-branches`, `review-preview`, `score-agreed` and the intentional failure
fixture `occupied-point` (exit 3 when executed). Review/replace authored SGF,
coordinates, changes and scoring agreement before adapting to real work.

The requests are embedded in the built CLI, so they also work in an independently
installed tarball. Save response checkpoints separately from SGF output. Preview
responses require an explicit approved request with unchanged `expectedSgf` to
apply; scheduling, concurrent-file authority and live-app permissions stay host-owned.
See [the workflow guide](https://github.com/0disoft/banora/blob/main/examples/automation/README.md)
for checkpoint resume, preview/apply/Undo and bounded retry examples.

### Diagnostic Reports

Run `banora diagnose --request request.json --output diagnostics.json` to reproduce
one isolated request without returning edited SGF, snapshots, comments, queries,
paths or raw errors. The JSON envelope is `banora.cli-diagnostics/v1`, with `ok`,
`diagnostics`, optional zero-based failed `operationIndex`, rounded SDK execution
`durationMs` and transport `error.code`. Environment contains Node major/platform
family only. SDK operation events are untimed and summaries cover retained events,
up to 256; check `dropped` for eviction.

Unlike ordinary authored-output commands, `--output` saves a diagnostic report
even when the SDK request fails (exit 3). Success exits 0. Usage/read/JSON failures
exit 2 and do not publish a file. Output failure exits 4 with SDK evidence retained;
transport errors include no message/path. Existing outputs require `--force`;
inputs/aliases remain protected. File/stdout report contents match. No authored
file is changed or data uploaded. Invocation opts in for that run; inspect before
sharing and delete downloaded reports separately. Full stage/recovery definitions
are in the [diagnostic contract](https://github.com/0disoft/banora/blob/main/docs/sdk/diagnostics.md#terminal-and-automation-consumer).

Operation names: `play`, `previous`, `next`, `goto`, `comment`, `marker`, `setup`,
`connection`, `stroke`, `remove-stroke`, `clear-strokes`, `remove-branch`,
`reorder-branch`, `undo`, `redo`, `legal-points`, `score`, `search`, `comment-batch`. Exact fields are in
`banora schema`; unknown/repeated CLI flags and unknown request/operation fields
are errors. Score output depends on manually agreed dead/seki status, not automatic
life-and-death detection.

## Output, Errors and Ownership

The executable writes exactly one JSON document plus newline to stdout, including
errors; callers check the exit status and `ok`. Exit statuses: 0 success, 2 usage/
read/JSON/size limit failure, 3 SDK validation/command failure, 4 output-save failure.
Input reads are bounded to 8 MiB; SGF retains its own 5 MiB/parser limits and JSON
batches have at most 256 operations. All batches run on a disposable private
controller. Legal-point scans share an 8,192-candidate-cell per-request budget.
Whole-record searches and comment batches share eight calls per request.
A failed batch exposes no partly edited record and writes no output.

Without `--output`, nothing is saved. Successful `--output PATH` saves SGF for a
record or normalized snapshot JSON for external state. Publication uses a complete
temporary file beside the output, exclusive by default. Existing outputs require
`--force`; input paths/realpath aliases remain protected. Filesystem failures have
an output error; stdout alone does not imply the file was saved.
Inputs remain unchanged, including SGF unknown-property semantic preservation.
SGF byte input follows the SDK's declared-encoding decoder; JSON is UTF-8.

Each invocation is independent. Undo/Redo and IDs are request-local; persist SGF
and portable locations for later invocations. The default snapshot key
`local-record` is not a host revision: provide `stateKey` when integrating a host.
External snapshots are inspected only; the CLI never approves intentions or
automatically controls a mounted application. Hosts own live-state permissions,
revisions, transport and engine integration. SVG/PNG browser view exports remain
DOM APIs; the CLI's headless output formats are structured state and SGF.

See [the full automation contract](https://github.com/0disoft/banora/blob/main/docs/sdk/automation.md).
`bun run smoke:cli` checks isolated npm tarball installation, the installed bin and
actual Node process/stdin/error/output behavior; it does not require a browser.
