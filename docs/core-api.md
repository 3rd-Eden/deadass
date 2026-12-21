# Goal core API

Use Node 24 or later. The core uses the built-in SQLite module. Node 24.9.0 reports an experimental warning for this module. No package dependency is required.

```js
import { applyGoalEvent, readGoal } from '../src/goal/index.mjs';

const args = { dataDir: '/private/path/to/plugin-data', sessionId: 'session-id' };
const { goal, directive } = await applyGoalEvent({
  ...args, event: { type: 'start', objective: 'Write and verify the report' }
});
const current = await readGoal(args);
```

Both operations return promises. `readGoal` returns the record or `null`. `applyGoalEvent` returns `{ goal, directive }`. A directive is `null`, `{ kind: 'continue', prompt }`, or `{ kind: 'stop', reason }`. Only `turn_stop` can return a continuation. The caller owns host responses and execution. A stop directive on another event records a stop and must never start a turn.

Use a private, persistent data directory. The core creates `goals.sqlite` there and stores one record per session ID. Transactions serialize changes across processes. The directory and database contain user objectives and audit evidence. Keep them private. The core does not select a model or read a transcript.

## Events

Each event has a `type` field. Fields below are in addition to `type`.

| Type | Fields and effect |
| --- | --- |
| `start` | `objective` is nonempty text of at most 4000 Unicode code points. `tokenBudget` is an optional positive safe integer or null. Set `replace: true` to replace an unfinished goal. A complete goal needs no confirmation. |
| `edit` | Supply `objective`, `tokenBudget`, or both. An edited complete or blocked goal becomes paused. The record's `objectiveUpdate` contains the adapted objective-change message. Resume explicitly if needed. |
| `pause` | Pause active work. |
| `resume` | Resume a stopped goal and reset blocker and empty-turn counts. A complete goal cannot resume. Optional `tokenBudget` sets a positive total ceiling before work resumes. A budget at its limit stops again. |
| `clear` | Remove the session goal. |
| `complete` | Supply `audit`, a nonempty array of `{ requirement, evidence, verified: true }`. Each requirement and its current evidence must be nonempty text. Include every requirement of the full objective. The caller must establish that the evidence proves each requirement. |
| `blocked` | Supply `report: { key, evidence }` once on each affected pass, including the first. Each unique Stop separates passes. Use the same key for the same real impasse. Three consecutive goal turns with that blocker stop the goal. Resume starts a new audit. |
| `progress` | Supply `report: { evidence }` with a new result. Repeated evidence does not reset the guard. |
| `wait` | Supply `report: { handle, evidence }` after a tool polls a live job. |
| `turn_start` | Supply `turn_id` and optionally `automatic: true` when the caller can establish that this is a continuation. |
| `tool_finish` | Supply `turn_id` and, when available, `tool_use_id`. A tool finish in the current turn records observable activity. |
| `model_request_finish` | Supply the host's `request_id`, `attempt_number`, `status`, and `token_usage`. Usage is null or an object with `input_tokens`, `cached_input_tokens`, and `output_tokens`. Cached input defaults to zero. |
| `turn_stop` | Supply `turn_id` and optionally `last_assistant_message` and `stop_hook_active`. A final message cannot complete a goal. A repeated stop with the same turn ID, hook flag, and activity returns no directive. New model or tool events allow a later Stop in the same turn. |
| `interrupt` | Pause active work. An explicit resume is required. |
| `user_prompt` | Pause active work and invalidate future continuation. Send this on UserPromptSubmit for new user input. |
| `session_resume` | Load the record without starting work. |

Events other than start do nothing when there is no goal. Invalid event types, invalid values, an unconfirmed replacement, and an incomplete audit reject the promise. Storage errors also reject it. Do not treat an error as permission to continue.

## Limits

The statuses are `active`, `paused`, `blocked`, `complete`, `budget_limited`, and `usage_limited`. Counted tokens equal uncached input plus output. The core counts each request and attempt pair once. An active budgeted goal stops on unknown usage or at the budget. A failed attempt remains pending until a successful retry, Stop or session end. A goal without a budget can continue without usage data.

Three automatic passes without new progress or a verified wait block the goal. A tool call or assistant message alone cannot reset the guard. The core also uses the host stop hook flag to identify continuation. The host may not expose all activity or identify an automatic turn. The caller must supply only established signals. The core cannot determine whether evidence is true or whether a user prompt arrives after a Stop decision has been returned. Host scheduling remains authoritative.

The continuation, objective-change and budget messages derive from the [pinned Codex templates](../upstream/codex-goal/codex-rs/ext/goal/templates/goals/). They are adapted for the public API under Apache-2.0. Objectives are escaped and marked as untrusted data.

The plugin also supplies `model_request_start`, `child_start`, `child_stop`, `session_end` and `status`. A status confirmation permits work on the matching turn. Model mutations carry `expectedRevision`. The store compares it under the same write lock as the update. The runtime keeps a bounded diagnostic history, fingerprints tool outcomes and limits retained attempt ownership to one day of new request activity. It cannot verify the truth of arbitrary prose.

Run the suite with `npm test`. Point `DEADASS_PLUGIN_ROOT` at an installed plugin to run the public tests against its manifest, hook processes and CLI.
