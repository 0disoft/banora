# Analysis API

This document owns the implemented headless analysis contract. The
[KataGo adapter](katago.md) owns wire conversion; the separate
[analysis view](analysis-view.md) owns display/PV interaction.

## Shared validation

The analysis entry point and root expose three helpers. Use
`isAnalysisProviderId(value)` for ASCII letters, digits, hyphens and
underscores (1–64 characters). `isAnalysisRequestLimits(value)` checks all
three required fields without supplying defaults. Visits must be an integer
from 1 to 1,000,000, PV length an integer from 0 to 256, and includeOwnership
a boolean. Validate file-specific keys separately.
`analysisVariationLimit(maxPvLength)` returns the candidate-inclusive bound
(maxPvLength + 1) and throws an invalid-request error outside that range.
Personal approvals still require a nonempty legal line of at most 31 moves.

## Provider-Neutral Analysis Sessions

`@0disoft/banora/analysis` and root exports provide `AnalysisSession`,
`createAnalysisContext`, `sameAnalysisContext`, `normalizeAnalysisResult`,
`AnalysisError` and their `Analysis*` input/context/request/result/state/provider
types. The selective module imports without DOM types/globals or an engine dependency.
It coordinates external prediction; it does not compute strong moves itself.

```ts
import {AnalysisSession} from '@0disoft/banora/analysis';
// The host owns controller and configuredProvider, including any transport consent.
const analysis = new AnalysisSession(controller, configuredProvider, {
  profile:'japanese-territory'
});
const completion = await analysis.request({maxVisits:1000, includeOwnership:true});
if (completion.ok) console.log(completion.result.root.scoreLeadBlack);
analysis.dispose(); // The borrowed record remains live.
```

Settings require exactly one `profile` or custom `scoring:ScoringPolicy`. A named
profile must match the controller's actual ko/suicide/pass policy; custom scoring
uses its existing play rules. Do not infer `RU`. `komi`/`handicap` explicitly
override recorded `KM`/`HA`; otherwise parse those values, default zero. Komi is
finite with magnitude at most 1,000,000,000; handicap is an integer within board area.
Changing analysis settings never rewrites the source SGF or its legal-move policy.

`createAnalysisContext(state,settings)` returns `{ok:true,value}` or a structured
failure. The immutable context contains source game/node/import generation,
current `position`, setup-epoch `initial` position with baseline capture/pass ledgers,
actual colored `moves` (point or null pass), explicit profile/scoring and komi/handicap.
Setup/PL resets the epoch, retaining baseline counts. Subsequent recorded moves
must be representable through legal core transitions; illegal/out-of-turn recorded
epochs fail with `unsupported-history`, leaving archived records locally browsable.
Context extraction does not edit, navigate, acknowledge export or send data.
Contexts carry no comments/player names/full SGF. A host transport still controls
what it actually transmits and must not assume generic JSON submission is authorized.

`sameAnalysisContext(a,b)` compares exact SDK-created semantic identities, including
source generation, board/turn, policies, history/initial counts and settings. It
does not match by board-only hashes. Comment/presentation edits alone preserve a
matching result; navigation/import/policy/komi/history changes invalidate it.
Context `key` is an opaque local identity, not a portable serialization/auth token.
Recreating a context from JSON is not the supported matching path.

Providers implement `{id, analyze(request,cancellation):Promise<unknown>}`. ID uses
1 to 64 ASCII identifier characters. Each frozen request contains a unique `id`,
provider ID, context and limits. Portable `AnalysisCancellation` exposes `cancelled`
and `onCancel(listener)` with unsubscribe; hosts bridge it to engine termination or
AbortController. Completed requests release cancellation listeners; subscribing to
an already cancelled token invokes the callback immediately. No DOM-only AbortSignal
is required by headless consumers.

`request({maxVisits,maxPvLength,includeOwnership})` is the sole submission trigger.
Defaults are 1,000 visits, 16 PV continuation moves and no requested ownership.
Visits range 1 to 1,000,000; PV continuation length ranges 0 to 256. Invalid options
retain current/pending state. A new request replaces old pending work. It returns
a promise of `{ok:true,result}` or `{ok:false,reason,message}`. Cancellation, stale
invalidation and disposal settle that promise immediately even for an uncooperative
provider; late success/rejection cannot revive its result or retain the session's
source lease. The host owns transport deadlines/retries; the SDK creates no timer.

Providers return `AnalysisResultInput`: matching `requestId`/`contextKey`, root
metrics, candidates and optional ownership. All metrics use Black's perspective:
`winProbabilityBlack` in [0,1], `scoreLeadBlack` finite within +/-1,000,000,000 and
integer visits in [0,1,000,000,000]. Each candidate contains a logical `move`/pass,
unique integer rank, those metrics and `principalVariation` including the candidate
first when nonempty. Candidates are unique/legal, bounded by board area plus pass.
PVs are legal under the captured context and bounded by requested continuation
length plus the first move; all PVs together contain at most 8,192 moves. Ownership
is a dense row-major array exactly matching board area with values in [-1,1], positive
for Black. No numeric coercion, silent truncation or automatic dead-stone confirmation.

`normalizeAnalysisResult(request,unknown)` validates these boundaries and returns an
immutable result or `invalid-result`. Candidates are sorted by provider rank and get
`scoreLoss`: nonnegative lead loss versus the highest estimated candidate lead for
the current player. White reverses the Black-lead comparison. Ranking may reflect
provider utility rather than score alone. The output adds provider identity and
uses null for absent ownership. Unknown extra fields are not retained.

Candidate, PV and ownership arrays are decoded by index into dense SDK-owned
arrays. Their lengths are sampled once and checked before indexed reads, without
invoking host map/includes methods, iterators or species constructors. Every index
must be present and its value must pass the same bounds/legality checks; overridden
array methods cannot replace or skip validation. Ownership is sampled once from
the envelope, and each decoded point's x/y scalars are sampled once before checking
and freezing that exact copy. Input arrays/points remain host-owned and unmodified.
Each nonempty PV starts with its candidate. Its already-validated candidate
transition is reused and only subsequent PV moves are replayed. Empty PVs still
require a legal candidate; mismatched first moves, illegal continuations, ko and
all existing size/metric/identity bounds remain checked. The copy and published
results remain immutable; no cross-request position cache is introduced.

For an exact SDK-owned input returned by the KataGo decoder, the normalizer may
reuse that decoder's already-validated prepared result. Request validity is still
checked first, followed by exact context/input identity, request/provider IDs and
all three limits. A private pair of weak keys authorizes this reuse; freezing,
copying or matching data alone does not. Foreign provider data takes the complete
normalization path. Mismatched limits take that same path and may reject, while
stale IDs/contexts retain their existing failures. Neither key, a request wrapper
nor a Position is strongly retained by this proof.

`getState()` exposes immutable status (`idle`, `loading`, `ready`, `error`, `cancelled`
or `unavailable`), provider ID, context, request ID, result and structured error.
`subscribe(listener)` immediately supplies state and returns unsubscribe. Public
commands during notification/cancellation return `busy`; source edits remain usable
and can invalidate a loading request before provider submission. Listener exceptions
are isolated. The session rechecks its live source before publishing any result.
SDK-controller sessions reuse proven contexts for comment/export-only notifications
and validate only the added node when extending a proven path in the same immutable
record. Extended contexts share immutable move segments and build the frozen public
move array on first access. Equality compares the move history only when the other
context fields match. The session retains at most 128 proofs and 100,000 combined
path/move steps.
Record generations, game/settings changes and structural edits invalidate proofs;
setup epochs reset incremental legal history. Unknown controller implementations
and the public `createAnalysisContext` builder retain full validation. Disposal
releases the session cache. Context signatures and stale-result checks remain exact.
`setSettings` rejects invalid changes atomically and preserves semantically identical
results. `setProvider` invalidates old work even for a reused provider ID. `cancel`
clears pending/display state; `dispose` releases subscriptions, pending leases and
owned analysis state without disposing the host record/provider. Later request/
commands return `disposed`; state/subscription access throws.
The live `controller` getter exposes its borrowed record for host/view composition;
access throws after session disposal and grants no separate ownership.

Arbitrary transport exceptions produce the public diagnostic `Analysis provider
failed.` rather than leaking exception text. Providers can deliberately throw
`AnalysisError(reason,message)` for a public message bounded to 4,096 characters.
Such provider failures carry optional `messageSource: 'provider'` provenance.
Their existing `reason` and `message` are unchanged. Other failures omit the field;
legacy `AnalysisFailure` values remain valid. The browser view uses provenance to
preserve public provider diagnostics while translating SDK-owned failure guidance
by reason, without matching English text.
Errors remain confined to analysis; they do not disable play/edit/Undo/export.
See [ADR 0009](../adr/0009-analysis-context-and-external-provider-contract.md). The
KataGo and the isolated display have separate contracts/evidence. Their compatibility
is not established by the headless coordinator alone; see implementation status.

## Selected-position analysis

```ts
import { AnalysisBatchSession } from '@0disoft/banora/analysis';

const batch = new AnalysisBatchSession(controller, provider, settings, [
  { gameIndex: 0, path: [0, 0] },
  { gameIndex: 0, path: [0, 1] },
], { concurrency: 2, request: { maxVisits: 256 } });
const unsubscribe = batch.subscribe(renderComparison);
await batch.start();
unsubscribe();
batch.dispose();
```

A batch accepts up to 32 distinct positions and 100,000 total path steps.
It starts one existing provider request per selected position and runs at most
two requests by default. The caller can choose a limit from one through four.
The caller still owns the controller, provider and transport.

Rows stay in input order while responses arrive independently. Each row is
queued, running, ready, cancelled or failed. The coordinator checks the result
against the recorded position, request identity and analysis context. It uses the
selected game's recorded komi when settings request record komi. A cursor move
within an unchanged record leaves the batch valid. Record edits, replacements,
and Undo clear any results and mark the batch stale. Explicit cancellation
keeps completed rows for the current record and stops pending and queued work.
Create a new session to run a different selection or settings.

## Game review

`AnalysisReview` is additive in the root and `@0disoft/banora/analysis` exports.
It borrows the controller and uses the existing `AnalysisProvider`:

```ts
import { AnalysisReview } from '@0disoft/banora/analysis';

const review = new AnalysisReview(controller, settings);
await review.run(provider, engineIdentity, () => render(review.rows));
const text = await review.save(); // Export the text separately from SGF.
const loaded = await AnalysisReview.open(controller, settings, text);
await loaded.run(provider, engineIdentity); // Only unfinished and failed rows.
```

### Plan a reanalysis from revision history

Open Local drafts → Revision history. Choose A and B and load the review
for A, or choose a two-parent B and supply both parent files in order.
The existing combined download is available when at least one row is
reusable. The list includes conflicts first, then missing work and other
rows. Each position shows its original one-based number, move number,
source revision prefixes and matching evidence. See the
[diagnostic contract](public-api.md). Only pending positions can be
selected. Selections survive paging and clear when the revision pair,
source files or preview changes.

Choose Plan reanalysis. If B is inactive, confirm its restoration and
approve any unsaved changes first. Opening the plan uses the existing
progress reader, including when no results transferred. It checks the
branch and contexts again against the active board. Check the position
list and visit cap before running. Check engine requests forecasts against
the connected engine and selected cache policy. No analysis request is
issued by planning or forecasting. Analyze / retry unfinished submits
the current plan. Changing the list changes that scope, and an empty list
means all eligible rows. Switching boards clears the handoff. The local
engine and provider must match the archived identity and Studio's visit
limit still applies. If the archived request exceeds 256 visits, Studio
shows the limit before restoration and leaves the current record in place.

### Select positions and reuse analysis

`plan(selection)` returns ordered unfinished position indices in `positions`,
their maximum requested `visits`, and the count `deferred` by the budget.
Pass the same options as argument four of `run`. The inclusive `from` and
`to` indices start at zero. They intersect with `color` (side to play) and
the unique, priority-ordered `indices` array. The optional `budget` is a
nonnegative integer per invocation. Each scheduled position reserves its
full request limit even on a cache hit. A smaller remainder schedules no
partial request. Ready rows never consume a second allocation. Selection
and budget are caller state, so reapply them after opening progress.

```ts
import { AnalysisReview, AnalysisReviewCache } from '@0disoft/banora/analysis';

const cache = new AnalysisReviewCache();
const quick = new AnalysisReview(controller, settings, { maxVisits: 32 });
await quick.run(provider, engineIdentity, undefined, { cache });
const deep = new AnalysisReview(controller, settings, { maxVisits: 256 }, quick.branch);
const selection = { indices: quick.mistakes(1), budget: 512, cache };
const estimate = deep.plan(selection);
if (estimate.positions.length) await deep.run(provider, engineIdentity, undefined, selection);
```

`mistakes(minimum = 1)` returns pre-move indices by descending positive
score loss at or above the threshold, breaking ties by position index.
Missing candidates and unsupported moves are omitted. Save the two passes
independently. A low visit count can miss important candidates.

Share a cache only between trusted providers with stable IDs and the
same interpretation of inputs. The host supplies verified engine, binary,
model and config identity. Lookup also requires the same provider ID,
rules and SGF rule text, scoring, komi, handicap, setup, ordered move
history, position and request limits. Only successful live answers enter
the cache. A hit is validated again with the new request ID and context.
`row.origin` distinguishes `live`, `cache` and reopened `file` results.
`row.result.root.visits` reports actual engine visits for that answer.
The LRU cache holds at most 512 answers and charges two bytes per code
unit of serialized keys and payloads against 16 MiB. This budget excludes
object overhead. `size` counts entries. `clear()` also invalidates pending
writes. Without a proven identity the review bypasses the cache.

### Personal practice evidence

`await review.practiceSource(index, measurement?)` requires an identified
engine, an available result and a positive loss. For an absent candidate
pass the corresponding restricted measurement. The method verifies its
fingerprint and recomputes the loss. A changed controller source rejects
the operation, including during asynchronous hashing.

The returned ID is based on the position context, ordered move history
and recorded move. File names, collection order, labels and engine choice
do not distinguish duplicate mistakes. Keep the returned locator and
rules with the source SGF. The result also exposes the played move, loss,
move number, candidates, provider and engine identity, request limits,
visits, origin and whether the loss came from a separate measurement.
The caller chooses the answer lines to approve. See
[practice puzzles](public-api.md#curated-puzzle-sessions).

### Branch and archive limits

The selected game and path to the cursor are followed by the first-child
continuation. Rows cover the root, moves and setup nodes. `nodeId` identifies
the exact Studio navigation target even when displayed SGF move numbers repeat.
Setup boundaries set `breakBefore`. Unsupported contexts produce gaps.
At most two requests run concurrently, and a single review is bounded to
512 positions and 2,048 SGF nodes on the branch. The default budget is 256
visits per position. Two simultaneous requests use the existing single-position
provider protocol. The caller owns the provider, controller and transport.
Cancel detaches in-flight requests and keeps validated completed rows. Cursor
navigation leaves the review valid. Record changes revoke running work.

`save()` emits UTF-8 JSON with schema `banora.analysis-review/v1`, bounded to
16 MiB. The file carries the game and child path, declared SGF rules, provider
identity, three request limits and executable/model/configuration hashes. Each
supported position stores a SHA-256 fingerprint of the initial setup, rule and
scoring policies, komi, handicap, colored move history, ending position and
request provenance. Completed positions carry normalized Black metrics,
candidates, PVs and any ownership. Runtime request IDs and source node IDs are
reconstructed on open. Both operations require Web Crypto in their runtime.
The host supplies engine hashes from the files it actually runs. The format
checks matching contexts and provenance. A local JSON file is editable and
the hashes do not authenticate the author of the evaluation numbers.

`open()` verifies all row fingerprints and revalidates saved results against
the current controller before returning a review. A compatible controller can
reopen a review after annotation edits or an SGF round trip. A different
branch, move sequence, rule policy, komi or analysis provenance cannot silently
resume the review. `providerFor(index)` exposes one verified result through the
existing analysis view and checks context and budget again. Unproven providers
can retry and replay within the same review session. Portable export requires
verified host identity and at least one completed result.

### Practice drafts and remeasurement

Filter by color and minimum loss, then choose **Practice mistakes**. Play
one move or pass on the separate board. Retry or select **Show recommendation**
to compare with the first move of the saved variation. Revealing it marks
that position complete for **Unfinished only** until the review is replaced
or its tab loses ownership. The trial does not change the SGF, request a new
analysis or assign a score to your move. **Queue draft** sends the original
recommended line for manual review.

In Studio, check the mistakes you want to turn into puzzles. Open **Review
draft** and confirm the answer and any scripted reply, then choose **Approve
draft**. **Add approved drafts to study** validates and adds the selected
approved puzzles together. The queue marks puzzles already present in the
study. It belongs to the current review, tab and record revision. Switch to
**Course lessons** and choose **Add current study** to publish these puzzles
without transferring a file between panels. **Create practice draft** still
opens a single ungraded exercise.

`AnalysisReview.moves` exposes an optional `unavailable` reason for a loss
that could not be computed. For a missing candidate with a usable reference,
**Remeasure selected move** submits two sequential KataGo queries at the
position before the played move. Each query allows one root move and uses
at most 64 visits. The comparison uses the recorded move and the best
score-lead candidate from the existing review. Both searches use its rules,
komi, history and engine/configuration identity. The result is an estimate
for that particular reference. [KataGo analysis protocol](https://github.com/lightvector/KataGo/blob/master/docs/Analysis_Engine.md)

`AnalysisReview.measureMove(index, provider, identity, signal)` accepts
a provider with the optional workflow's `analyzeMove` capability.
`KataGoProvider` implements it. The index refers to the position preceding
the recorded move. Studio cancels pending estimates on tab change, closing
or explicit cancellation. It checks the engine identity before accepting the result.

Use **Download estimates** to keep up to 32 estimates in a separate
`banora.analysis-review-measurements/v1` file (16 KiB max). Open the matching
review before **Open estimates**. The file binds the evaluation to the
positions, reference move, provider and engine hashes. As with a review file,
this binding verifies compatibility. The person transferring the file
controls its score values.

`saveProgress()` captures the proven job and any completed results in
`banora.analysis-review-progress/v1`. It can capture a job while every request
is still unfinished. `openProgress(controller, settings, text)` verifies the
same branch, contexts, limits and completed results and returns a paused review.
Call `run` with the matching provider and engine identity to request unfinished
rows. The caller owns storage and the source checkpoint. Portable review files
continue to use `save()` and `open()`.

Hosts persisting a review incrementally can call `review.progressUpdate()` for
the progress v1 base JSON and terminal rows. Commit those rows by their index
and pass the committed set to later calls. Each later update supplies only new
ready or skipped rows. Replacing the corresponding rows in the base JSON
reconstructs the standard v1 input for `openProgress()`. The host owns the
transaction and aggregate byte budget.

`review.moves` returns a move's color, display number, preceding row index
(null for a move on the root node) and score loss from the moving player's
perspective. The actual recorded move
must be among that row's candidates. A missing result, unavailable context or
missing candidate gives `scoreLoss: null`. An available recommendation uses
the best-scoring candidate's PV. Studio uses it to seed a puzzle draft that
still requires author grading.

With autosave enabled, Studio keeps up to four proven reviews per browser
origin and runs one review at a time. A review keeps its original checkpoint,
branch and engine settings. Progress appends each newly terminal row in an
atomic transaction guarded by the job's revision. Restore defaults to the
latest entry and can open any listed entry paused. The previous single slot
appears in the list and converts when its next progress write succeeds.
Choose and delete an existing recovery copy to free space. A browser or OS
exit may discard writes that were still in progress. Studio reports that
progress was saved after the latest queued results for a review have committed.

### Resumable terminal batches

Run `banora review-batch --manifest reviews.json` for 1–32 SGFs. The CLI uses
the Studio launcher's shared Node KataGo host for executable/model/config
verification, a bounded readiness query and confirmed shutdown. Each job
uses the SDK's two analysis lanes, and jobs run in manifest order. Completed
archives open through `AnalysisReview.open` and Studio's **Open review** action.

The CLI atomically writes a `banora.review-batch-checkpoint/v1` JSON object
with a `key` and an ordinary `banora.analysis-review-progress/v1` object in
`progress`. The key covers exact SGF bytes, resolved branch, analysis settings,
limits and local engine identity/options. A rerun validates this key, the
embedded progress and each context before reusing completed positions.
`--force` controls final archives. Checkpoints have dedicated paths. See the
[CLI manifest example](../../packages/cli/README.md#batch-game-reviews-with-local-katago).
