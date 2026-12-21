# Source map

Source commit `f884ef7f4b3ba095b725dfd76e4b98c5b314a27b` in [OpenAI Codex](https://github.com/openai/codex/tree/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b). The snapshot preserves upstream bytes. Git blob IDs and SHA-256 values were checked at download. All files use Apache-2.0. See the license and upstream notice in `LICENSES/`.

## Files

| Upstream file | Git blob SHA | Local SHA-256 | Reason |
| --- | --- | --- | --- |
| [LICENSE](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/LICENSE) | `4606e72e042564097e8780d66c1d4dcb611869bd` | `d17f227e4df5da1600391338865ce0f3055211760a36688f816941d58232d8dc` | License terms |
| [NOTICE](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/NOTICE) | `2805899d56d0332d175cfc613c67d45d6f006db7` | `9d71575ecfd9a843fc1677b0efb08053c6ba9fd686a0de1a6f5382fd3c220915` | Attribution notice |
| [codex-rs/ext/goal/src/accounting.rs](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/ext/goal/src/accounting.rs) | `e338a563faffe50b0d90d127456ecca31709c337` | `eb1dda7a6fa71fc9461181ae31b2a3d4f9fbc46c18a9a6d8c44afd45eabfea82` | Usage deltas, interruption and progress guards |
| [codex-rs/ext/goal/src/analytics.rs](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/ext/goal/src/analytics.rs) | `82d34962d1999dbd9fd600a90ad759d6a4f26899` | `e4671395469426f26f0b8629bcfacf53ad2a0e679c14e8ee8429b44d7ff22bce` | Reference for event attribution |
| [codex-rs/ext/goal/src/api.rs](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/ext/goal/src/api.rs) | `ea44bb41aaeee6e5b12d809e5a4e4db6e6adbe20` | `0af6a5bc8b9aac0bfd5f6446ad266aaca9e37db1b04963f9c02364033f01a02f` | Goal service interface |
| [codex-rs/ext/goal/src/events.rs](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/ext/goal/src/events.rs) | `ab9eda40563523195c79fb5cecf126751e9c53b9` | `f0fca7b052934aea92a3853f2cb63c63b1b03587f9943275ccbbf92d757c5d9e` | Goal event emission |
| [codex-rs/ext/goal/src/extension.rs](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/ext/goal/src/extension.rs) | `888cea2d9e11df45039c48a37a442c8376dfb65c` | `212742de99c00122fc9e60ad0607d6187e6e4ec5f0f015ad1761368253ea1fa9` | Thread and turn event integration |
| [codex-rs/ext/goal/src/lib.rs](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/ext/goal/src/lib.rs) | `a7f96edd98400db4503b981b8378c3c29ae3cbf5` | `4aad146845d5bee2426cf7f1c8fbac4fcbea2a542c6d8c007cf04fb9fe9ce81c` | Module entry and wiring |
| [codex-rs/ext/goal/src/metrics.rs](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/ext/goal/src/metrics.rs) | `1002466057ca0914336718af6604bcffec9855d6` | `b7e8594c65f8acb89fd37f9581f1b751bfaaec3b33ec9af1da3aed0455488edc` | Time and usage metrics |
| [codex-rs/ext/goal/src/runtime.rs](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/ext/goal/src/runtime.rs) | `193bded1c461d3e97454e0aa6c2ac86c9836bf81` | `227c5c24fa4a07dc1f8fa0f27826209e6cf40982187e71869439647d7fade903` | Idle continuation and resume |
| [codex-rs/ext/goal/src/steering.rs](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/ext/goal/src/steering.rs) | `616c2ed26412ace94e0660b9a4edf18de782bc89` | `57bf49eb4c57d66a5e9e9789fbe5000bab649f505b433f0c77a8f7948aa61f4a` | Prompt rendering and untrusted objective handling |
| [codex-rs/ext/goal/src/tool.rs](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/ext/goal/src/tool.rs) | `273d234baf360cbcd7ca6131869cf762c86a5cd3` | `f496631b38c5a51f8d353640591f58f4ba341b1343f82ba10346041f670edfa6` | Model-facing goal operations |
| [codex-rs/ext/goal/templates/goals/budget_limit.md](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/ext/goal/templates/goals/budget_limit.md) | `6d26dbd4a10633bb1446b8087ef8bda017f5fc65` | `ebac90ff1fc825baf3003875ea8a1e3de495f4a93bbf8fdd066b594595d358aa` | Prompt reference for a budget stop |
| [codex-rs/ext/goal/templates/goals/continuation.md](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/ext/goal/templates/goals/continuation.md) | `d8ebe687ad1611a43f3277753f7832b93b2b8324` | `b7bffaa7c13d8b6a8cfdb8a0fb5a3ca1ed8e2bec23d1d35da44a9ae921b2f68d` | Prompt reference for continuation and evidence checks |
| [codex-rs/ext/goal/templates/goals/objective_updated.md](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/ext/goal/templates/goals/objective_updated.md) | `a6baed6de59ec32df679473333d127f840310553` | `a9752da8f38e7a8f11f3cda0d8751894bd0c837cca61d697cdf46b55333b77d6` | Prompt reference for an edited objective |
| [codex-rs/state/src/model/thread_goal.rs](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/state/src/model/thread_goal.rs) | `12d2a78dac8990be14e2718d4427726c783916bc` | `f94048f33d94e8489fe28bf81a81d98a71327ce8bfe5178e0c539d6bcaf67a9e` | Durable fields and statuses |
| [codex-rs/state/src/runtime/goals.rs](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/state/src/runtime/goals.rs) | `9f5855431444216525c145f6c889e740ecbf56f0` | `03ecc9fb926ba081e520c7781b02676a0b82ec1fe5356f99261863fee1817b61` | Persistent state transitions |
| [codex-rs/tui/src/app/thread_goal_actions.rs](https://raw.githubusercontent.com/openai/codex/f884ef7f4b3ba095b725dfd76e4b98c5b314a27b/codex-rs/tui/src/app/thread_goal_actions.rs) | `b40a9591b82dcc99ab3938b09c5d4970f69407f2` | `11b231b38f251e0da1d75a3e20f20d9912909ae6ab0077ec29348e46aafc5299` | User controls and replacement confirmation |

## Port decisions

All Rust files are reference only. The package adapts the three templates to the public request commands and keeps the objective separate as untrusted data. Mark changes in the distributed text and retain attribution.

| Rule | Source | Node or host decision |
| --- | --- | --- |
| Create, get, update, clear | api.rs, tool.rs, goals.rs | Store a session record and expose explicit operations. |
| Active, paused, blocked, complete, budget_limited, usage_limited | thread_goal.rs, goals.rs | Continue only active records. Record the reason for each stop. |
| Replacement confirmation | thread_goal_actions.rs | Require confirmation before replacing any goal except a complete goal. |
| Session resume | runtime.rs, extension.rs | Load by session ID on resume. Do not start work solely on session start. |
| Idle continuation | runtime.rs, steering.rs | Request a turn through Stop only when the goal remains active. Host scheduling is authoritative. |
| Empty progress | accounting.rs, runtime.rs | Block after three automatic passes without new evidence or a verified wait. The plugin also guards against repeated status text. The model checks the evidence. |
| Blocked audit | continuation.md, tool.rs | Record one observation per pass. Use the same key across three consecutive passes. Stop events separate passes even with a shared turn ID. |
| Interruption | accounting.rs, extension.rs | Pause on Interrupt when available. Stop if the host cannot establish interruption state. |
| Objective trust | steering.rs, objective_updated.md | Treat objective as user data. Escape delimiters and keep policy separate. |
| Token accounting | accounting.rs, runtime.rs, budget_limit.md | Deduplicate reported attempts and stop at the bound. Stop a budgeted goal on missing usage. Public hooks may lack usage and descendant totals. |

## Host and storage ownership

The public Stop hook can request a turn with a block response. PostModelRequest can supply usage and attempt IDs. Interrupt can signal a pause on hosts that support it. These APIs carry host events. The Node package owns goal policy and durable state. The old internal scheduler and state service require Codex internals and are outside the plugin contract. Use Node storage APIs for local state. The core must protect concurrent updates and must not infer missing usage. The host controls the order of queued user input and Stop events.
