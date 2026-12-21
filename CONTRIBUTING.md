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

## Release the plugin and CLI

For a change that affects users, run `npm ci` and `npm run changeset`. Select a patch for a fix, a minor version for a new feature or a major version for a breaking change. Describe the effect on users. Include the new Markdown file in `.changeset/` with your change. Run `npm run changeset -- status` to check the pending release.

On each push to `main` with pending changesets, [GitHub Actions](.github/workflows/changesets.yml) opens a release pull request ready for review or updates the existing one. The workflow runs `npm run version-packages` to consume the changesets, generate `CHANGELOG.md` and update `package.json`, both plugin manifests and the npm lockfile. Leave the version edits to this workflow.

In the repository settings under **Actions → General → Workflow permissions**, enable **Allow GitHub Actions to create and approve pull requests**. The workflow only creates and updates the pull request.

Before the first release, configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) for the reserved `deadass` package. In the package settings on npm, select GitHub Actions and enter these exact values.

| Field | Value |
|---|---|
| Organization or user | `3rd-Eden` |
| Repository | `deadass` |
| Workflow filename | `publish.yml` |
| Environment | `npm` |
| Allowed operation | `npm publish` |

Use the `npm` environment in GitHub to control release approvals. The GitHub-hosted runner uses OIDC. No npm token is necessary.

1. Review the changelog and versions in the release pull request. Run `npm test` and `npm pack --dry-run`. Merge the release pull request when ready. The plugin marketplace reads the repository.
2. Check [the npm workflow](.github/workflows/publish.yml). Merging the Changesets pull request starts it. The workflow verifies the merge and manifest versions, tests the source and installed archive, creates a tag and GitHub Release at the merge commit, then publishes the tested archive to npm with provenance.
3. Check `npm view deadass version` and run `npx deadass --help` in an empty directory.

If publication fails, check whether npm already has the version. If it is absent, correct the failure and rerun the job. To use an updated workflow, run **Publish deadass to npm** on `main` and supply the merged Changesets pull request number. The workflow reuses a tag only if it points to the same merge commit.
