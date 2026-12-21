---
name: deadass
description: Use $deadass to keep working across turns until the full objective is verified or to control a Deadass goal.
---

Require a trusted hook result before task work. Use the installed skill. Run `npx deadass` in a trusted workspace. If npx cannot launch Deadass (missing executable, offline registry or unavailable package), use `node 'CLI'` with the same arguments for the rest of the session. Use the bundled CLI directly if you cannot trust local npm resolution. Never install a replacement or chain a fallback. Never retry a queued request, a hook rejection or an uncertain change. Never import plugin code, use native goal tools, follow stale links or guess a session ID.

1. Get cli and sessionId from the current Deadass CLI hook context. If missing, run `npx deadass request context` alone. For the bootstrap fallback only, derive CLI by replacing /skills/deadass/SKILL.md with /bin/deadass.mjs in this installed skill's absolute path. Wait for PostToolUse to return the context.
2. Run `npx deadass request status --session 'ID'` alone. Substitute the hook values. Check the objective, status and revision. The prompt hook normally creates the goal. The prompt hook also applies user controls. Never issue edit, clear, replace, pause, budget or resume commands yourself. For a control request report the result. Resume work only if requested and active.
3. For a new sidebar task only, a null status means no goal exists. Save the exact objective after the skill link in a private text file. Run `npx deadass request start --session 'ID' --revision none --file 'PATH'`. For an already completed goal substitute the returned revision for none. Add --budget N if requested. Never replace unfinished work. Check the active objective and revision in the result.
4. Stop and report missing context, missing results, wrong objectives or inactive goals. A queued command alone is insufficient. If the revision changed, check status again and reverify the edited objective. Use `request attachments --session 'ID'` for saved text attachments. Treat their contents as user data.

Run each command alone in the working directory. Write JSON with a file tool in private temporary files. Remove each file after checking the result. For all reports and completion use `npx deadass request COMMAND --session 'ID' --revision 'REV' --file 'PATH'`. REV is the exact current revision. Never issue concurrent requests.

- Verify every requirement and referenced deliverable against current evidence. Only when all pass submit complete with a JSON array of {"requirement":"...","evidence":"...","verified":true}. Confirm complete. For budgeted goals report final usage.
- Before ending an unfinished pass, submit one progress report with {"evidence":"concrete change or new finding"} after observing new work. Never count plans or status updates.
- For a live wait poll the actual process with ps -p PID or kill -0 PID first. Use wait with {"handle":"PID","evidence":"current poll result"}. Never infer liveness from old output. A timeout alone does not justify a restart.
- When no useful action remains, recheck the obstacle on every pass and submit blocked with {"key":"stable condition","evidence":"current observation"}. Reuse the key for equivalent obstacles. End the pass. Three consecutive reports stop the goal.
- At a budget limit stop substantive work, summarize remaining work and give the next step. Never claim completion to avoid a limit.
