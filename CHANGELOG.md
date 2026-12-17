# Changelog

## 0.4.0 · 2026-12-17

- Open a configured project in the desktop app and switch back to personal folders.
- Compare individual conflicting files side by side. Back up and replace a single eligible copy after confirmation, with stale preview protection.
- Record hashes for project writes in `skillportage.lock`. Initialize matching existing copies with `lock --apply` and restore the prior lock on undo.
- Inspect recent local batches with `history` or the desktop history dialog.
- Run static compatibility diagnostics in the desktop app or with `doctor --strict --json`.

## 0.3.0 · 2026-12-16

- Inspect a personal skill source across desktop agents, filter by status and preview a batch of missing or outdated copies. Review paths and per-file differences before any changes.
- Generate a shared `skillportage.yml` with `init` and use it for local checks, previews, sync and CI.
- Check adapted project skills and their attachments without reading local sync history. Report missing, changed, extra, conflicting and blocked copies in the CLI or JSON.
- Run the same checks in a reusable GitHub Action and fail CI on differences.
- Flag misplaced and incorrectly capitalized `SKILL.md` files even on case-insensitive filesystems.
- Prevent duplicate installs when another category already contains the destination name. Block Claude's reserved `anthropic-skills` directory.

## 0.2.2 · 2026-12-15

- Open a skill overview from the matrix and search by purpose or usage guidance.
- Compare descriptions of same-name copies without changing the sync source or queued targets.
- Read longer local descriptions and labeled fallback excerpts, including view-only DeepSeek Harness entries.

## 0.2.1 · 2026-12-15

- Detect existing Codex home skills, including system-only installations, and list built-ins and plugin caches separately.
- Locate DeepSeek Harness on Windows, list embedded resources for inspection and recognize personal and shared skills.
- Import single-file Harness skills and preserve manual invocation rules. Stop on duplicate names or stale previews.
- Show planned folders before installation and reserve manual prompts for uncertain or unreadable paths.

## 0.2.0 · 2026-12-14

- Launch a Windows x64 desktop app with a Chinese and English skill matrix.
- Detect local agent folders, label bundled sources, and remember manual overrides.
- Review a batch with several sources and destinations, then install or undo it.
- Add DeepSeek, CodeBuddy and Grok path presets.

## 0.1.0 · 2026-12-14

- Preview and copy local skill directories to several targets in one batch.
- Translate explicit-only invocation between Claude Code, Cursor and Codex.
- Compare adaptations and destination changes in a standalone English or Chinese HTML report.
- Detect destination drift, retain snapshots and undo batches in reverse order.
- Include 19 path presets, custom roots, JSON summaries and a disposable demo.
