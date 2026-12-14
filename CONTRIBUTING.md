# Contributing

Use Node.js 22 or later. Run `npm ci --ignore-scripts`, `npm test` and `npm run demo`.
Tests must only write to their own temporary trees. The demo should never read personal skills.

For the Windows app, run `node scripts/build-windows.mjs` after installing dependencies.
The build downloads a pinned official Electron ZIP and checks its SHA-256.
Use an empty output directory. To reuse a downloaded archive, pass the output directory
and archive path as positional arguments. Run `dist/SkillPortage/SkillPortage.exe --demo`
for an isolated profile or `--smoke-test` for an automatic startup check.

For a new agent, include a link to its discovery documentation, personal and project paths, and a synthetic test.
For a policy adapter, test the round trip, an unsupported target and conflicting metadata.
Keep scripts inert. Preserve unknown fields unless an explicit mapping says otherwise.

Before opening a pull request, review the diff for generated reports, credentials and personal paths.
For a compatibility issue, use a minimal fictional skill and the command that reproduced the issue.
