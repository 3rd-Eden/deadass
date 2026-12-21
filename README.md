# ![deadass Codex plugin](skills/deadass/assets/header.webp)

**Keep a Codex goal going across turns on the model you chose.** If Codex edits the code and stops before it runs the tests, you can skip the next “keep going.”

With a plan in the conversation, send `$deadass complete my plan`. The plugin saves the full goal for this session. Its Stop hook can request another turn while the goal is active. Codex controls the model, reasoning effort, permissions and scheduling.

**“Done” leaves the ticket on the rail.** To close it, the agent must submit an audit with evidence for each requirement. The plugin checks the format. The agent checks the work.

## Try the CLI from npm

Use Node.js 24 or later with npm. In a trusted directory, run the [Deadass CLI](https://www.npmjs.com/package/deadass) without a global install.

```sh
npx deadass --help
npx deadass start --help
```

You can [check an order and save the evidence](#check-the-evidence-from-the-cli) without a model call. To keep Codex working across turns, install the plugin.

## Install the Codex plugin from GitHub

Use Node.js 24 or later on your `PATH` and a local Codex build that supports plugins and hooks. Add the [Deadass repository](https://github.com/3rd-Eden/deadass) as a marketplace, then install the plugin.

```sh
codex plugin marketplace add 3rd-Eden/deadass
codex plugin add deadass@deadass
```

Start your message with `$deadass` or select the Deadass skill in Desktop. The prompt hook saves the objective before work begins. It uses the running plugin even if Desktop includes an older link. The agent must confirm the active objective through `npx deadass request status --session ID`. If startup fails, check hook trust and the installed version before retrying.

Use `$deadass --budget 50000 verify the release` to set a token limit. Use `$deadass status`, `$deadass pause`, `$deadass resume`, `$deadass edit goal: revised objective` or `$deadass clear` for controls. Use `$deadass replace: new objective` only to explicitly replace unfinished work. Use `$deadass budget 75000` to change the limit. The prompt hook handles these controls. Model requests cannot apply them. Use `$deadass history` for the latest 64 lifecycle records. Treat the local operator CLI and access to plugin data as trusted. A plugin cannot isolate its files from an unrestricted shell.

Open `/hooks` in Codex CLI. Review the [eleven hook commands](hooks/hooks.json) and the [script they run](hooks/handle.mjs) before you trust them. Review changed commands again after updates. Desktop offers **Review hooks** or **Settings → Hooks**. See [Codex plugin setup](https://developers.openai.com/plugins/build/plugins) for the trust steps.

To refresh the marketplace after a release, run the following command and reinstall the plugin if needed.

```sh
codex plugin marketplace upgrade deadass
codex plugin add deadass@deadass
```

## Install locally

The plugin includes a copy of the CLI for offline use. You can also build a local marketplace from the npm package.

<details>
<summary>Create a local marketplace</summary>

Run these commands in a shell with npm and Codex on your `PATH`. Keep the marketplace directory while you use the plugin.

```sh
market="$(mktemp -d "$HOME/deadass-local.XXXXXX")"
archive="$(npm pack deadass@latest --silent --pack-destination "$market")"
mkdir -p "$market/deadass" "$market/.agents/plugins"
tar -xzf "$market/$archive" -C "$market/deadass" --strip-components=1
cp "$market/deadass/examples/marketplace/.agents/plugins/marketplace.json" "$market/.agents/plugins/"
codex plugin marketplace add "$market"
codex plugin add deadass@deadass-local
```

</details>

## Quick start

In an empty directory, make a bagel order with two sesame bagels.

```sh
printf 'sesame=2\n' > order.txt
```

Open Codex in that directory. Pick your model and send this as a message.

> `$deadass Set order.txt to sesame=8 with one final LF. Check the bytes.`

The whole message after `$deadass` becomes the goal. The skill asks Codex to change the file, check it and record the evidence. Run this in the same directory to check the result yourself.

```sh
od -An -tx1 order.txt
```

```text
73 65 73 61 6d 65 3d 38 0a
```

The `38` is the character `8`. The final `0a` is one line feed. A file can look right in your editor and still be one byte short.

![The installed CLI starts the sesame order, rejects an empty audit, then records completion after the byte check.](skills/deadass/assets/order.gif)

The [CLI example](#check-the-evidence-from-the-cli) repeats this order by hand. The recording uses the installed `deadass` executable. The commands below run the same CLI with `npx deadass`. The recording shows selected JSON fields and omits the Node.js SQLite warning.

## Pause or change the order

![A new message pauses the order. An explicit resume returns it to active with the same ticket.](skills/deadass/assets/pause-resume.webp)

A new message or an interrupt pauses an active goal when Codex reports the event. **Asking for status in chat is a new message too.** To inspect progress without pausing, open a separate terminal on the same machine and run the following command.

```sh
npx deadass sessions
```

Each row shows the session ID, data directory, status and last update time. Keep these details private. The list omits objectives and evidence. It checks the current Codex profile under `CODEX_HOME` (default `~/.codex`), the standalone store and `PLUGIN_DATA`. For a custom location, run `npx deadass sessions --data-dir PATH`.

Copy `sessionId` and `dataDir` from the same row. Replace ID and PATH below. A result of `null` means that directory has no goal for that ID. Check both values before starting a replacement.

```sh
npx deadass status --session 'ID' --data-dir 'PATH'
```

Compare `objective` with the latest request. For a completed goal, match each requirement in `audit` to the actual output of the latest checks. For example, a test result from before the last edit cannot verify that edit.

Ask Codex to edit the goal if the order changes. Ask it to resume the goal when you are ready. Reopening the session loads the record and leaves a paused goal paused. Codex decides when to run a turn. If a prompt arrives during a Stop event, the plugin cannot guarantee which runs first.

<details>
<summary>Where the goal lives and how to recover a missing hook result</summary>

A Desktop sidebar delegation can skip the prompt hook. In that case the skill runs `npx deadass request context` to obtain the current session from the installed hook. It checks status and starts a missing goal through the hook before task work. Missing confirmation stops the workflow.

The skill runs `npx deadass request COMMAND --session ID` from the working directory. Read the current revision with `npx deadass request status --session ID`. Include `--revision REV` on each mutation. Use `--revision none` for a new session. Editing, replacing, pausing and resuming invalidate old revisions. The skill uses a private temporary file for an objective, report or audit and passes its path with `--file`. The CLI queues a one-use `.deadass-request-*.json` file. The trusted `PostToolUse` hook reads the request, applies it and returns the result to Codex.

A queued request still needs the hook. If a request file remains, check the hook review and the working directory. Inspect the file privately before removing it. Check the current goal before you retry.

Run each request alone with the session ID from the hook. [npx](https://docs.npmjs.com/cli/v11/commands/npm-exec/) can run a local executable or download a package. If you do not trust the workspace or npm configuration, use the bundled CLI directly. If npx cannot launch Deadass, replace `npx deadass` with `node 'CLI'` for the session. Use the absolute CLI path from the hook. Never repeat a queued request or a rejected change through the fallback. Do setup, verification and cleanup in separate shell calls. The hook ignores shell examples and chained commands. Use request status to read the objective, status, usage, budget, reason, audit and blocker information. Other commands return only the fields needed for that operation.

Keep these files and the plugin's `PLUGIN_DATA` directory private. The SQLite database `goals.sqlite` stores objectives and audit evidence. The CLI needs access to the same directory to see the plugin's goals.

</details>

## Report an unfinished pass

Use one report before ending an unfinished pass. Substitute the hook values for ID and REV and provide a private JSON file at PATH.

| Command | File contents |
|---|---|
| `npx deadass request progress --session 'ID' --revision 'REV' --file 'PATH'` | `{"evidence":"Verified the migration against all 12 fixtures"}` |
| `npx deadass request wait --session 'ID' --revision 'REV' --file 'PATH'` | `{"handle":"42","evidence":"ps -p 42 returned PID 42"}` |
| `npx deadass request blocked --session 'ID' --revision 'REV' --file 'PATH'` | `{"key":"missing input","evidence":"The required input file is absent"}` |

Recheck a blocker each pass. Use the same key for the same condition. Three consecutive passes with that blocker stop the goal. Duplicate reports in one pass count once. Resume starts a fresh count. Three automatic passes without new progress or a verified wait block the goal. A status message or a tool call alone cannot reset the count. The model must verify progress and poll a live handle before reporting a wait. A progress report needs a new tool observation. For waits, use `ps -p PID` or `kill -0 PID` in the same pass. The hook checks the reported PID and result. Unsupported polls cannot establish a wait. The plugin cannot prove the meaning of arbitrary evidence.

## Check the evidence from the CLI

The CLI manages goal records. It cannot run a Codex turn. In this example you fill the order yourself, in a separate session without a model call. The commands print the full JSON record. In scripts, check the CLI exit code before processing JSON. A pipeline can hide an error if its last command succeeds.

Open a fresh shell. The commands use a temporary directory for the order and the goal database. The session name is `deli`. You can close the shell when you finish.

```sh
demo="$(mktemp -d)"
cd "$demo"
export PLUGIN_DATA="$PWD/data"
printf 'sesame=2\n' > order.txt
printf '%s' 'Set order.txt to sesame=8 with one final LF. Check the bytes.' > goal.txt
npx deadass start --session deli --file goal.txt
```

Check that `status` is `active`. Try to close the order with an empty audit.

```sh
printf '[]' | npx deadass complete --session deli --file -
npx deadass status --session deli
```

```text
deadass: A nonempty evidence audit is required. Include requirement, evidence and verified for each entry. See npx deadass complete --help.
```

The failed command returns exit code 1. The next command shows that the goal is still `active`. Change the count and check the bytes against the quick start.

```sh
printf 'sesame=8\n' > order.txt
od -An -tx1 order.txt
```

If the bytes match, record both checks. The final comparison stops the completion command if the file has changed.

```sh
cat > audit.json <<'JSON'
[
  {
    "requirement": "Set the sesame count to 8.",
    "evidence": "order.txt reads sesame=8.",
    "verified": true
  },
  {
    "requirement": "Verify the bytes and one final LF.",
    "evidence": "od -An -tx1 order.txt printed 73 65 73 61 6d 65 3d 38 0a.",
    "verified": true
  }
]
JSON
printf 'sesame=8\n' | cmp - order.txt &&
  npx deadass complete --session deli --file audit.json
```

Check that `status` is `complete`. Run `npx deadass status --session deli` to read the saved evidence.

| Audit | What happens |
| --- | --- |
| <img src="skills/deadass/assets/empty.png" width="92" alt="Blank receipt"> | **Empty array** · The command fails. The order stays `active`. |
| <img src="skills/deadass/assets/complete.png" width="92" alt="Both checks on the order ticket"> | **Both checks recorded** · The goal is `complete`. The Stop hook lets the turn end. |

Each entry needs nonempty `requirement` and `evidence` strings and `verified: true`. The CLI checks the format. It cannot tell if you skipped a requirement or invented a result. Compare the audit with the full objective.

## Controls and limits

The examples below use the `deli` session and the data directory from the CLI example. For a real session, replace `--session deli` with `--session ID` and supply `--data-dir PATH`. They override `CODEX_THREAD_ID` and `PLUGIN_DATA`. If you omit the data directory and the environment variable, the CLI uses `~/.local/share/deadass`. Use `npx deadass sessions` to find both values.

**Use chat for Codex controls.** When the session matches `CODEX_THREAD_ID`, the CLI reserves pause, resume, edit, clear and replacement for the user in Codex. An explicit matching `--session` still has this restriction. Send `$deadass pause` or `$deadass resume` in Codex. For a standalone demo, open a separate shell without `CODEX_THREAD_ID` and pass the same `--session` and `--data-dir`.

<details>
<summary>Start, inspect, edit, pause, resume or clear a goal</summary>

Use `--file -` to read the objective or audit from standard input. Commands print the resulting goal as JSON. Errors go to standard error and return a nonzero exit code.

| Command | Effect |
| --- | --- |
| `npx deadass start --session deli --file goal.txt` | Save up to 4,000 Unicode code points. Use `--replace` only after you confirm replacement of an unfinished goal. |
| `npx deadass status --session deli` | Read the record or print `null` if no goal exists. |
| `npx deadass edit --session deli --file goal.txt` | Replace the objective and discard the old audit. Editing a completed or blocked objective pauses it. |
| `npx deadass pause --session deli` | Stop automatic continuation and keep the goal. |
| `npx deadass resume --session deli` | Reactivate a stopped goal. A completed goal cannot resume. |
| `npx deadass complete --session deli --file audit.json` | Save the verified entries and mark the goal complete. |
| `npx deadass clear --session deli` | Delete the goal and its evidence for this session. The CLI prints `null`. |

</details>

Use `--budget N` on `start`, `edit` or `resume` for a positive whole number of tokens. For example, `npx deadass resume --session deli --budget 8000` resumes a paused demo with a total ceiling of 8,000 tokens. Tokens already used still count. An invalid limit leaves the goal unchanged. Plain `resume` keeps the previous ceiling. The default has no budget. Set `DEADASS_MAX_TOKENS` in the environment that starts Codex to supply a default and upper limit. It must be a positive safe integer. The plugin counts uncached input plus output once per reported request attempt. It checks usage **after** the request, so the total can exceed the limit.

- At the limit the goal becomes `budget_limited`. Raise the budget before you resume.
- If Codex reports unknown usage for a budgeted goal, the goal becomes `usage_limited`. Without a budget, unknown usage alone lets it continue.
- A failed attempt can recover on retry. An unresolved failure blocks the goal at Stop or session end. A reported usage limit stops the goal immediately.
- During the limited turn the next covered task tool receives a denial with wrap-up instructions. An already prepared audit can still complete a budget-limited goal. Requests already running can add cost.
- Status shows observed active seconds, child tokens and missing usage counts. The plugin attributes descendants when the host supplies agent relationships and attempt IDs. It cannot count unreported usage or guarantee that Codex starts a new turn when idle.
- To save UTF-8 text with a goal, use `--attach PATH` on CLI start or objective edit. The total limit is 64 KiB. Read the snapshots with `npx deadass attachments --session deli` or `npx deadass request attachments --session ID`. Edit the objective to replace old attachments. Desktop files are not copied automatically.

Check that your build reports `PostModelRequest` before relying on a budget. A missing event gives the plugin no usage signal to check.

## Status and help

Run `npm view deadass version` to check the latest release on npm. The project verified automatic continuation in Codex CLI `0.179.0-alpha.5.1`. Node.js 24.9.0 can print an experimental SQLite warning. If the goal does not start, check `node` on `PATH`, write access and hook trust first.

[Report an issue](https://github.com/3rd-Eden/deadass/issues) without private goal data. For tests and development, see the contributor guide, `CONTRIBUTING.md`, in the [source repository](https://github.com/3rd-Eden/deadass).

## License

[Apache-2.0](LICENSE). See [NOTICE](NOTICE), [upstream notices](LICENSES/upstream-NOTICE.txt) and the [source map](docs/source-map.md) for the Codex sources and adaptations.
