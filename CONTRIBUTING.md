# Contributing to deadass

Use Node.js 24 or later and npm. The plugin uses the SQLite module in Node.js. The tests need no extra packages.

## Run the checks

From the source directory, run the tests and inspect the package contents.

```sh
npm test
npm pack --dry-run
```

The [goal tests](test/goal/core.test.mjs) cover session state, continuation, evidence and usage. The [plugin tests](test/plugin/host.test.mjs) cover hook responses and requests from the working directory. A test event can check a decision. A live Codex session is necessary to check scheduling.

## Follow a goal

The [skill](skills/deadass/SKILL.md) submits requests with the [CLI](bin/deadass.mjs). The [hook adapter](src/plugin/host.mjs) collects them through the [request handler](src/plugin/requests.mjs). Direct CLI commands use the same [goal core](src/goal/index.mjs). See the [event reference](docs/core-api.md) for the return values, state changes and limits.

Keep the [portable manifest](plugin.json) and the [Codex compatibility manifest](.codex-plugin/plugin.json) in sync. The example [marketplace](examples/marketplace/.agents/plugins/marketplace.json) expects a folder named `deadass` at the marketplace root. Follow the [local installation steps](README.md#install-locally) with a disposable Codex home for installation checks. Review the hook commands before you trust them.

## Check the consumer experience

Install a newly packed archive in an empty directory. Run the [CLI example](README.md#check-the-evidence-from-the-cli). Check the empty audit failure and read the complete record. To check the animation, compare the status fields and file bytes with the terminal output. The package includes the [skill illustrations and recording](skills/deadass/assets/). The [original illustrations and link preview](docs/artwork/) stay in the source tree.

Keep the [source map](docs/source-map.md), [license](LICENSE) and [notices](NOTICE) with the adapted code. Keep private objectives, audit files and session data out of reports.
