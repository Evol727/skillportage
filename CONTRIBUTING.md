# Contributing

Use Node.js 22 or later. Run `npm ci --ignore-scripts`, `npm test` and `npm run demo`.
Tests must only write to their own temporary trees. The demo should never read personal skills.

For a new agent, include a link to its discovery documentation, personal and project paths, and a synthetic test.
For a policy adapter, test the round trip, an unsupported target and conflicting metadata.
Keep scripts inert. Preserve unknown fields unless an explicit mapping says otherwise.

Before opening a pull request, review the diff for generated reports, credentials and personal paths.
For a compatibility issue, use a minimal fictional skill and the command that reproduced the issue.
