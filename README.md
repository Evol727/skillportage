# SkillPortage

**Check skills and attachments across agents, preview adaptations, sync and undo.** [Project checks and GitHub Actions](#check-project-skills)

[中文说明](README.zh-CN.md) · [Download interactive demo](https://github.com/Evol727/skillportage/releases/download/v0.4.0/SkillPortage-Demo.html) · [Releases](https://github.com/Evol727/skillportage/releases) · [Report an adapter issue](https://github.com/Evol727/skillportage/issues/new?template=compatibility.md)

**[Download Windows x64 portable](https://github.com/Evol727/skillportage/releases/download/v0.4.0/SkillPortage-Windows-x64.zip)** · [CLI](#try-it-in-a-minute) · [Checksums](https://github.com/Evol727/skillportage/releases/download/v0.4.0/SHA256SUMS.txt)

![Check adapted skills across agents in a demo profile](docs/audit-en.png)

Open **Consistency** on Windows and choose a personal source, or use **Open project** to load the routes in `skillportage.yml`. Click a status to inspect paths, adaptation notes and file changes. Select missing or outdated copies and choose **Preview fixes**. Confirm only after reviewing the files. Resolve conflicts individually.

## Project sync and conflict review

- Choose **Open project** in the desktop app. Select a folder with `skillportage.yml` or confirm creation of a default configuration. Switch back to personal folders at any time.
- Open an eligible conflict in **Consistency** to compare files side by side. Keep the current copy or confirm **Back up & replace**. This replaces the entire skill folder, including removal of files unique to the destination. Duplicate locations and unsupported conversions stay blocked.
- The history dialog and `skillportage history` show up to 30 recent local batches that have not been undone. Undo works newest first and restores the prior project lock. Changes to the destination or lock invalidate pending writes.

![Review a conflict before allowing the destination to be replaced](docs/conflict-en.png)

### Set up a baseline for existing project copies

After [installing the CLI](#check-project-skills), run these commands in a trusted project with an existing `skillportage.yml`. Review the results before applying. Skip the last two commands if a lock already exists.

```sh
skillportage check
skillportage doctor --strict --json
skillportage lock
skillportage lock --apply
```

`lock` previews initialization. `lock --apply` requires matching adapted copies, honors configured `only` and `allow-extra`, and refuses to overwrite a lock. New projects can start with `plan` followed by `sync --apply`, which records only the copies it writes. Explicit routes using `--from`, `--to` or `--path` bypass project configuration and locking.

Review and commit `skillportage.lock` with the configuration, sources and destinations. It contains a version, agent IDs, relative paths and hashes. A fresh clone can update matching copies. Backups stay local. Changes to line endings or executable bits may trigger conflicts.

### Compatibility diagnostics

**Diagnostics** and `doctor` check common local Markdown links, script runtimes, tool permissions and adaptation limits. These static checks never run skills and cannot confirm activation or working dependencies. Blocking findings return 2. Warnings return 2 only with `--strict`. Invalid input or execution errors return 1. Diagnostics run independently of consistency checks and sync.

![Sample diagnostics for missing files and incompatible policies](docs/doctor-en.png)

## Check project skills

With Node.js 22+ and npm, run these commands in the repository you want to check.

```sh
npm install -g https://github.com/Evol727/skillportage/releases/download/v0.4.0/skillportage-0.4.0.tgz
skillportage init --from codex --to claude,cursor
skillportage check
```

This compares the expected adaptations of `.agents/skills/` with `.claude/skills/` and `.cursor/skills/`. A correctly translated manual invocation policy passes. Editing only `assets/template.md` fails. Checks include scripts, references, binary assets, empty directories and POSIX executable bits. They read no sync history, write no files and run no skill code. Verify actual activation in each client.

- Exit `0` means all selected copies match. Exit `2` covers missing, changed, extra, conflicting or blocked skills. Exit `1` indicates a usage or runtime error, including an empty source.
- By default both inventories must match. Use `--allow-extra` for destination-specific skills or `--only brief,triage` to check a subset. Both still flag unexpected files inside selected skills.
- `--json` includes per-target status and file differences without file bodies. The actions `add`, `edit` and `remove` describe how the destination would need to change. Review with `plan` using the same paths before running `sync --apply`. Sync copies real directories without symlinks and leaves destination-only skills in place.

### Share one project configuration

`init` creates a new `skillportage.yml` and refuses to overwrite it. This example checks two skills and allows agent-specific additions.

```yaml
from: codex
to: [claude, cursor]
only: [brief, triage]
allow-extra: true
paths:
  codex: .agents/skills
```

Only `from` and `to` are required. The optional `paths` mapping overrides presets or adds IDs using folders inside the project. Commit the file so everyone can run `skillportage check`, `skillportage plan` and `skillportage sync --apply`. Review the configuration and source before applying, especially in a third-party checkout. Different unmanaged copies stay protected, including files checked out from Git.

The CLI looks in the current directory or in `--project DIR`. Pass `--only` to narrow a configured selection. Supplying `--from`, `--to` or `--path` bypasses the file and requires a complete route, e.g. `skillportage check --project . --from codex --to claude,cursor`.

### GitHub Actions

Commit this workflow as `.github/workflows/skills.yml` alongside `skillportage.yml`. Differences fail the check.

```yaml
name: Check agent skills
on: [push, pull_request]
permissions:
  contents: read
jobs:
  skills:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
        with:
          persist-credentials: false
      - uses: Evol727/skillportage@v0.4.0
```

The action defaults to the checkout root. Optional inputs include `project`, `only` and `allow-extra`. To bypass the file, set `from`, `to` and optionally `paths` (one `ID=directory` per line, relative to the checkout). All paths must stay inside the checkout. The action installs its locked dependencies in a temporary directory and reports differences in error annotations. See the [test workflow](.github/workflows/test.yml) for local usage.

## Windows desktop

![SkillPortage desktop with five changes queued in a sample profile](docs/desktop-en.png)

Extract the **entire ZIP**, open the **SkillPortage** folder and double-click **SkillPortage.exe**. Keep its runtime files alongside it. This build is unsigned. Check the release source and SHA-256 before running. The example above uses synthetic data.

1. **Find your agents.** On launch, the app checks common folders, app data and commands on PATH without running them. **Planned** folders will be created only when you confirm an installation. Uncertain or unreadable paths appear together. Choose **Set folder** to browse, or **Add agent** for an undetected app or custom skill library.
2. **Read and select.** Click the skill name or **About** to see what it does. Choose individual targets or click a column header to select the filtered rows in bulk.
3. **Review and install.** Preview the whole batch, including different sources, and expand file changes. **Adaptation** compares the source with the proposed output. **Destination** shows what would change on disk. Blocked rows can be removed before confirming.
4. **Undo.** Revert the latest shared batch after checking the affected paths. Local edits are protected. Turning off a pending switch just removes the selection.

### What does this skill do?

![Compare local copies of a skill and see when to use it in a demo profile](docs/intro-en.png)

Search by purpose and click **About** to read the matching overview. With multiple copies, click **View overview** to compare them. Only **Use as source** changes which copy you sync in this dialog.

The app reads the original text locally. It prefers `description`, then a short description, then a labeled excerpt from the opening paragraph. Skills with `whenToUse` or `when_to_use` also show usage guidance. Each field is limited to 4,096 characters. Documents over 256 KiB are skipped for overviews. Reading an overview runs no scripts and uploads no content.

### Discovery scope

The desktop app scans personal folders by default. Open a project to use its configured folders. Detection is heuristic. Residual data can come from uninstalled clients, and some clients read other agents' roots. A checkmark records a copy in the selected folder. Check the destination app for runtime activation. Supported built-ins and the most recently modified cached plugin versions are labeled separately. Source-only copies can depend on tools unavailable elsewhere.

Manual paths stay in `~/.skillportage/desktop.json` alongside history (or in `SKILLPORTAGE_STATE_DIR`). UI preferences use Electron's per-user profile. Portable means no installer. The app still stores local preferences. Run `SkillPortage.exe --demo` to explore a separate sample profile.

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

Download the [HTML demo](https://github.com/Evol727/skillportage/releases/download/v0.4.0/SkillPortage-Demo.html) and open it locally. No installation required. Filter **Conflict** to see an edit that would be lost, then **Blocked** to see why a conversion stops.

For the CLI, use Node.js 22+ and npm. The release tarball includes both runtime dependencies.

```sh
npm install -g https://github.com/Evol727/skillportage/releases/download/v0.4.0/skillportage-0.4.0.tgz
skillportage demo
```

Open `skillportage-demo.html`. This command uses synthetic data in a temporary folder. To work offline, download the tarball once and run `npm install -g --offline ./skillportage-0.4.0.tgz`.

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

**22 CLI path presets** for 21 agent families. Run `skillportage agents` and `skillportage agents --project .` for the exact resolved paths. Desktop discovery also checks Windows Hermes data, agent-specific environment paths and select bundled skill folders.

| Level | IDs |
| --- | --- |
| Explicit invocation mapping | `claude`, `codex`, `cursor`, `codex-legacy`, `deepseek` |
| Portable skill folders and validation | `gemini`, `copilot`, `opencode`, `hermes`, `antigravity`, `windsurf`, `openclaw`, `kiro`, `qwen`, `trae`, `qoder`, `roo`, `cline`, `continue`, `kilo`, `codebuddy`, `grok`, custom IDs |

- [Codex](https://developers.openai.com/codex/skills/) uses `~/.agents/skills` by default. When absent, SkillPortage picks an existing `$CODEX_HOME/skills` (normally `~/.codex/skills`). Use `codex-legacy` to address the latter explicitly. The desktop lists system and plugin sources separately.
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/skill/skill-filesystem/README.md) uses `$DSH_HOME/skills` (normally `~/.dsh/skills`). The desktop also lists shared skills under `$DSH_AGENTS_HOME/skills` (normally `~/.agents/skills`). For that location in the CLI, specify `--path deepseek=~/.agents/skills`. Harness discovery reads one level of `name/SKILL.md` and `name.md`. A single file becomes a standalone skill folder on export. Existing same-name Markdown files block installation.
- On Windows the desktop checks the Harness installer record and standard install folders. Known embedded skills show names, locations and readable overviews. They remain view-only.
- Other presets check direct skill folders and up to two category levels. Output is flat. Duplicate names block the batch. Personal scans skip hidden directories.
- Each skill needs a UTF-8 `SKILL.md` with YAML frontmatter and a nonempty description. A missing name is inferred from the folder. Names must match the directory and use lowercase ASCII letters, digits and single hyphens.
- Scripts, references, binary assets and empty directories travel together. The CLI never runs skill scripts. Only the executable bit is preserved on POSIX. Rewritten YAML can lose comments and formatting.
- A Claude source loses agent-specific hints such as `argument-hint`, `model` and `context` on export. Review notes for omissions. Hooks, recognized dynamic commands, unsupported invocation restrictions and Claude substitutions can stop conversion. Unknown fields can survive without working on the target.
- This is a **one-way local copy**. There is no background watcher, network service or telemetry. Review tool permissions, MCP dependencies, paths and runtime behavior in each agent. Tests exercise simulated filesystem layouts, not every installed client.

Paths and policies are informed by the [Agent Skills specification](https://agentskills.io/specification), [Claude Code](https://code.claude.com/docs/en/skills), [Codex](https://developers.openai.com/codex/skills/), [Cursor](https://cursor.com/docs/context/skills), [Gemini CLI](https://geminicli.com/docs/cli/using-agent-skills/), [Copilot](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/add-skills), [OpenCode](https://opencode.ai/docs/skills/) and [community path conventions](https://github.com/vercel-labs/skills/blob/main/docs/agents.md). Override paths for customized installations.

## What can change on disk?

- In the CLI, only `sync --apply` and `undo --apply` modify skill folders. Ordinary sync leaves unmanaged copies alone. Review conflicts individually before authorizing a backup and replacement in the desktop app.
- Updates replace a managed skill directory, including removal of files the source no longer contains. Deleting a whole source skill does **not** prune its destinations. SHA-256 checks stop updates and undo after local edits. There is no force flag.
- Backups live in `~/.skillportage` or `SKILLPORTAGE_STATE_DIR`. Keep this directory private, trusted and outside skill trees. Undo follows the latest batch across projects sharing that state. Backups remain on disk after undo.
- Each replacement uses a staging folder. Ordinary failures trigger rollback. Power loss or simultaneous external edits can require manual repair. If a lock remains, stop other runs, preserve history and any hidden staging directories, inspect the last snapshot and compare destinations before clearing the stale lock.
- Links, junctions, hard-linked files, several common secret filenames, skills above 32 MiB or 1,000 entries and nesting deeper than 16 are rejected. This is not a secret scanner. Only use trusted local skills. Reports can include absolute paths, instructions and source text. Keep them private.
- Exit codes are `0` for success, `1` for usage or runtime errors, and `2` for a conflicting or blocked batch or differences detected by `check`. The synthetic demo succeeds with intentional conflicts.

## Contribute

Found a policy that changes meaning in another agent? [Share a minimal example](https://github.com/Evol727/skillportage/issues/new?template=compatibility.md) with both agent versions. Remove real prompts, paths and credentials first. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [MIT license](LICENSE).
