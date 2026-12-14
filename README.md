# SkillPortage

**Move a skill between coding agents and see exactly what changes.**

[中文说明](README.zh-CN.md) · [Download interactive demo](https://github.com/Evol727/skillportage/releases/download/v0.1.0/SkillPortage-Demo.html) · [Releases](https://github.com/Evol727/skillportage/releases) · [Report an adapter issue](https://github.com/Evol727/skillportage/issues/new?template=compatibility.md)

A local CLI and offline diff viewer for `SKILL.md` folders. Start from a skill you already use, choose destinations and review two separate diffs. **Adaptation** compares the source with the proposed output. **Destination** shows exactly which files would change on disk.

### What happens to a manual-only skill?

Say your Claude Code skill should only run when you ask for it. Copying its frontmatter into Codex can lose that intent. SkillPortage translates the policy for Codex, keeps the slash-command setting for Cursor, and stops on targets without a verified mapping.

```diff
# SKILL.md → Codex
- disable-model-invocation: true
- argument-hint: "[topic]"

# agents/openai.yaml → Codex
+ policy:
+   allow_implicit_invocation: false
```

| Destination | Preview | Reason |
| --- | --- | --- |
| Codex | Create | Add invocation policy, keep existing interface settings |
| Cursor | Create | Keep manual invocation, drop the Claude argument hint |
| Gemini CLI | Blocked | No verified equivalent for this policy |

A blocked row pauses the **whole batch**. Select only the reviewed targets to continue. Other agents can discover the same directory and interpret these settings differently. Check shared paths before installing sensitive workflows.

## Try it in a minute

Download the [HTML demo](https://github.com/Evol727/skillportage/releases/download/v0.1.0/SkillPortage-Demo.html) and open it locally. No installation required. Filter **Conflict** to see an edit that would be lost, then **Blocked** to see why a conversion stops.

For the CLI, use Node.js 22+ and npm. The release tarball includes both runtime dependencies.

```sh
npm install -g https://github.com/Evol727/skillportage/releases/download/v0.1.0/skillportage-0.1.0.tgz
skillportage demo
```

Open `skillportage-demo.html`. This command uses synthetic data in a temporary folder. To work offline, download the tarball once and run `npm install -g --offline ./skillportage-0.1.0.tgz`.

<details>
<summary>Run from a source checkout without global installation</summary>

```sh
git clone https://github.com/Evol727/skillportage.git
cd skillportage
npm ci --ignore-scripts
npm test
node bin/skillportage.js plan --path claude=examples/skills --from claude --to codex,cursor --project ./sandbox --html review.html
```

The included example is a manual-only writing skill. Replace `plan` with `sync`, remove `--html review.html` and add `--apply` to try it inside the sandbox.

</details>

## Bring your own skill

```sh
skillportage scan
skillportage agents
skillportage plan --from claude --to codex,cursor --only brief --html review.html
skillportage sync --from claude --to codex,cursor --only brief --apply
skillportage undo
skillportage undo --apply
```

Replace `brief` with a name from `scan`. Omitting `--only` selects all discovered source skills. The CLI recalculates the plan on every run. Check it again if files change after preview. HTML reports require a **new** filename.

| Need | Command or flag |
| --- | --- |
| Inspect this project | `skillportage scan --project .` |
| Preview a project sync | `skillportage plan --project . --from cursor --to claude,copilot` |
| Override a preset | `--path codex=./staging/codex` |
| Register a custom agent | `skillportage plan --path local=./my-skills --from local --to gemini` |
| Pick multiple skills | `--only brief,triage` |
| Parse output in automation | `--json` returns a summary, without file bodies |
| Preview an undo | `skillportage undo --html undo.html` |

Paths supplied through `--path` point to **the parent of skill folders**. Repeat the flag for multiple agents. Relative overrides resolve from the current working directory even with `--project`. Without `--project`, presets use your home directory.

## Compatibility

**19 path presets** for 18 agent families. Run `skillportage agents` and `skillportage agents --project .` for the exact resolved paths.

| Level | IDs |
| --- | --- |
| Explicit invocation mapping | `claude`, `codex`, `cursor`, `codex-legacy` |
| Portable skill folders and validation | `gemini`, `copilot`, `opencode`, `hermes`, `antigravity`, `windsurf`, `openclaw`, `kiro`, `qwen`, `trae`, `qoder`, `roo`, `cline`, `continue`, `kilo`, custom IDs |

- Codex uses `.agents/skills`. Use `codex-legacy` to read older `.codex/skills` collections. Some agents search several directories. Choose one destination for shared paths.
- Discovery checks direct skill folders and up to two category levels. Output is flat. Duplicate names block the batch. Hidden and system directories are skipped during discovery.
- Each skill needs a UTF-8 `SKILL.md` with YAML frontmatter and a nonempty description. A missing name is inferred from the folder. Names must match the directory and use lowercase ASCII letters, digits and single hyphens.
- Scripts, references, binary assets and empty directories travel together. The CLI never runs skill scripts. Only the executable bit is preserved on POSIX. Rewritten YAML can lose comments and formatting.
- A Claude source loses agent-specific hints such as `argument-hint`, `model` and `context` on export. Review notes for omissions. Hooks, recognized dynamic commands, unsupported invocation restrictions and Claude substitutions can stop conversion. Unknown fields can survive without working on the target.
- This is a **one-way local copy**. There is no background watcher, network service or telemetry. Review tool permissions, MCP dependencies, paths and runtime behavior in each agent. Tests exercise simulated filesystem layouts, not every installed client.

Paths and policies are informed by the [Agent Skills specification](https://agentskills.io/specification), [Claude Code](https://code.claude.com/docs/en/skills), [Codex](https://developers.openai.com/codex/skills/), [Cursor](https://cursor.com/docs/context/skills), [Gemini CLI](https://geminicli.com/docs/cli/using-agent-skills/), [Copilot](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/add-skills), [OpenCode](https://opencode.ai/docs/skills/) and [community path conventions](https://github.com/vercel-labs/skills/blob/main/docs/agents.md). Override paths for customized installations.

## What can change on disk?

- Only `sync --apply` and `undo --apply` modify skill folders. An unmanaged, different destination is never overwritten. Identical unmanaged copies stay unmanaged. Move an existing copy aside after reviewing it if you want SkillPortage to take over.
- Updates replace a managed skill directory, including removal of files the source no longer contains. Deleting a whole source skill does **not** prune its destinations. SHA-256 checks stop updates and undo after local edits. There is no force flag.
- Backups live in `~/.skillportage` or `SKILLPORTAGE_STATE_DIR`. Keep this directory private, trusted and outside skill trees. Undo follows the latest batch across projects sharing that state. Backups remain on disk after undo.
- Each replacement uses a staging folder. Ordinary failures trigger rollback. Power loss or simultaneous external edits can require manual repair. If a lock remains, stop other runs, preserve history and any hidden staging directories, inspect the last snapshot and compare destinations before clearing the stale lock.
- Links, junctions, hard-linked files, several common secret filenames, skills above 32 MiB or 1,000 entries and nesting deeper than 16 are rejected. This is not a secret scanner. Only use trusted local skills. Reports can include absolute paths, instructions and source text. Keep them private.
- Exit codes are `0` for success, `1` for usage or runtime errors, and `2` for a conflicting or blocked batch. The synthetic demo succeeds with intentional conflicts.

## Contribute

Found a policy that changes meaning in another agent? [Share a minimal example](https://github.com/Evol727/skillportage/issues/new?template=compatibility.md) with both agent versions. Remove real prompts, paths and credentials first. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [MIT license](LICENSE).
