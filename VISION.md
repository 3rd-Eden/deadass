# deadass

## Vision

A Codex user can set a goal and keep work active on the selected model until evidence shows that the goal is complete or a stop condition applies.

## Problem

The available Goal entry path can depend on the host model and its settings. A user needs a durable goal on local Codex without a model change.

## Principles

- deadass owns goal state, evidence checks, and continuation decisions.
- Codex owns model selection, reasoning effort, permissions, and thread execution.
- Work must serve an established responsibility and respect explicit exclusions. Do only what the current task requests. Resolve a new responsibility or a conflict with the user before proceeding.
- Report missing usage and host signals honestly.

## Scope

### In scope

Provide the `$deadass` skill, local hooks, and the `deadass` Node CLI. Publish the CLI to npm from the same release as the plugin. Keep goal state per Codex session and support user controls, evidence checks, and bounded continuation.

### Out of scope

Codex owns native slash commands and execution. This release excludes a Codex Rust fork, cloud-only hosts without local hooks, and public plugin submission.

## Success criteria

A clean local install can continue an evidence-checked goal on the selected model and effort. The agent can use `npx deadass` or the bundled CLI when npm is unavailable. Both use the same local hooks and session state. User input and stop conditions take priority. The packaged CLI, lifecycle, and usage limits have observable checks.
