# Contributing

Use Node.js 22 or later. Run `npm ci --ignore-scripts`, `npm test` and `npm run demo`.
Tests must only write to their own temporary trees. The demo should never read personal skills.

For the Windows app, run `node scripts/build-windows.mjs` after installing dependencies.
The build downloads a pinned official Electron ZIP and checks its SHA-256.
Use an empty output directory. To reuse a downloaded archive, pass the output directory
and archive path as positional arguments. Run `dist/SkillPortage/SkillPortage.exe --demo`
for an isolated profile or `--smoke-test` to exercise project switching, conflict review,
backup, undo and diagnostics with synthetic skills.

For a new agent, include a link to its discovery documentation, personal and project paths, and a synthetic test.
For a policy adapter, test the round trip, an unsupported target and conflicting metadata.
Keep scripts inert. Preserve unknown fields unless an explicit mapping says otherwise.

Before opening a pull request, review the diff for generated reports, credentials and personal paths.
For a compatibility issue, use a minimal fictional skill and the command that reproduced the issue.

## Release

Update both package versions, the changelog, release links and bilingual notes in `releases/vX.Y.Z.md`.
Run the full tests and the isolated desktop smoke test. On a push to `main` with the exact
single-line commit message `Release SkillPortage vX.Y.Z` matching package.json, the Test workflow
calls Publish release after the OS and Node matrix and the example Action pass. The publishing
job checks the tag against the message again. Use the manual Publish release workflow on
`main` for a reviewed build without a release commit. Published tags must be new.
