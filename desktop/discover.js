import fs from 'node:fs'
import path from 'node:path'
import { homedir } from 'node:os'
import { parseDocument } from 'yaml'
import { agents } from '../src/agents.js'
import { guard, inventory, stat } from '../src/files.js'

// Configuration directories and PATH entries are evidence, not proof of an active process.
// Never start an agent or parse credentials to detect it.
export const catalog = {
  codex: ['Codex', '.codex', 'codex', 'Codex'],
  claude: ['Claude Code', '.claude', 'claude', 'Claude'],
  cursor: ['Cursor', '.cursor', 'cursor', 'Cursor'],
  gemini: ['Gemini CLI', '.gemini', 'gemini'],
  copilot: ['Copilot', '.copilot', 'copilot'],
  opencode: ['OpenCode', '.config/opencode', 'opencode', 'OpenCode'],
  hermes: ['Hermes', '.hermes', 'hermes', 'cn.org.hermesagent.desktop'],
  antigravity: ['Antigravity', '.gemini/antigravity', 'antigravity', 'Antigravity'],
  openclaw: ['OpenClaw', '.openclaw', 'openclaw', 'OpenClawTray'],
  deepseek: ['DeepSeek', '.dsh', 'dsh', '@deepseek-ai/dsh-desktop'],
  grok: ['Grok', '.grok', 'grok', 'Grok Bot'],
  windsurf: ['Windsurf', '.codeium/windsurf', 'windsurf', 'Windsurf'],
  codebuddy: ['CodeBuddy', '.codebuddy', 'codebuddy', 'CodeBuddy'],
  kiro: ['Kiro', '.kiro', 'kiro-cli', 'Kiro'],
  qwen: ['Qwen Code', '.qwen', 'qwen'],
  trae: ['Trae', '.trae', 'trae', 'Trae'],
  qoder: ['Qoder', '.qoder', 'qoder', 'Qoder'],
  roo: ['Roo Code', '.roo', 'roo'],
  cline: ['Cline', '.cline', 'cline'],
  continue: ['Continue', '.continue', 'cn'],
  kilo: ['Kilo', '.kilo', 'kilo'],
}
const overrides = {
  codex: 'CODEX_HOME',
  claude: 'CLAUDE_CONFIG_DIR',
  hermes: 'HERMES_HOME',
  deepseek: 'DSH_HOME',
}
const exists = (dir) => !!dir && fs.existsSync(dir)
const local = (dir) => dir && path.isAbsolute(dir) && !/^[/\\]{2}/.test(dir)
const same = (a, b) => path.relative(a, b) === ''

function subdirs(dir) {
  if (!guard(dir)) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.isSymbolicLink() && !d.name.startsWith('.'))
    .map((d) => path.join(dir, d.name))
}

function metadata(dir) {
  const file = path.join(dir, 'SKILL.md')
  const info = stat(file)
  if (!info?.isFile() || info.nlink !== 1 || info.size > 256 * 1024) return ''
  const md = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  const m = /^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(md)
  if (!m || m.index !== 0) return ''
  const description = parseDocument(m[1], { prettyErrors: false }).get('description')
  return typeof description === 'string'
    ? description.replace(/\s+/g, ' ').trim().slice(0, 280)
    : ''
}

export function discover(settings = {}, options = {}) {
  const home = options.home ?? homedir(),
    env = options.env ?? process.env
  const bins = (env.PATH || '').split(path.delimiter).filter(local)
  const appRoots = [
    env.APPDATA,
    env.LOCALAPPDATA,
    env.ProgramFiles,
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs'),
  ].filter(local)
  const result = [],
    available = [],
    skills = [],
    warnings = []
  const custom = settings.paths || {}
  const keys = [...new Set([...Object.keys(catalog), ...Object.keys(custom)])]
  const seenRoots = new Set()
  for (const id of keys) {
    const [label, dot, command, app] = catalog[id] || [id]
    const override = env[overrides[id]]
    let config = local(override) ? override : dot && path.join(home, dot)
    if (id === 'hermes' && !local(override) && local(env.LOCALAPPDATA)) {
      const alt = path.join(env.LOCALAPPDATA, 'hermes')
      if (!exists(path.join(config, 'skills')) && exists(alt)) config = alt
    }
    let original = agents[id] ? path.join(home, agents[id][0]) : custom[id]
    if (['claude', 'hermes', 'deepseek'].includes(id)) original = path.join(config, 'skills')
    if (id === 'opencode' && local(env.XDG_CONFIG_HOME))
      original = path.join(env.XDG_CONFIG_HOME, 'opencode/skills')
    if (id === 'antigravity' && !exists(original) && exists(path.join(config, 'skills')))
      original = path.join(config, 'skills')
    const dir = custom[id] || original
    const signals = []
    if (custom[id]) signals.push('manual')
    if (exists(config)) signals.push('config')
    if (app && appRoots.some((r) => exists(path.join(r, app)))) signals.push('app')
    if (
      command &&
      bins.some((bin) =>
        ['', '.cmd', '.exe', '.ps1'].some((ext) => exists(path.join(bin, command + ext))),
      )
    )
      signals.push('cli')
    if (id !== 'cline' && exists(dir)) signals.push('folder')
    const entry = {
      id,
      label,
      dir,
      original,
      signals,
      custom: !!custom[id],
      preset: !!catalog[id],
      status: 'missing',
      count: 0,
      extra: 0,
      locations: [],
    }
    if (!signals.length) {
      available.push(entry)
      continue
    }
    result.push(entry)

    function collect(root, kind) {
      try {
        if (!guard(root)) return
        const found = inventory(root)
        if (kind === 'personal') entry.status = 'ready'
        entry.locations.push({ kind, root, count: found.length })
        const key = process.platform === 'win32' ? root.toLowerCase() : root
        // Shared personal roots still need a column for each client.
        if (kind !== 'personal' && seenRoots.has(key)) return
        seenRoots.add(key)
        const counts = new Map()
        for (const skill of found) counts.set(skill.name, (counts.get(skill.name) || 0) + 1)
        for (const item of found) {
          let description = ''
          try {
            if (!item.error) description = metadata(item.dir)
          } catch {
            /* plan validates the full file */
          }
          const error =
            item.error || (counts.get(item.name) > 1 ? 'Duplicate skill name in this root' : '')
          skills.push({
            key: String(skills.length),
            agent: id,
            kind,
            name: item.name,
            dir: item.dir,
            root,
            description,
            error,
          })
          if (kind === 'personal') entry.count++
          else entry.extra++
        }
      } catch (error) {
        if (kind === 'personal') entry.status = 'error'
        warnings.push({ id, root, message: error.message })
      }
    }
    collect(dir, 'personal')
    if (id === 'codex') {
      const old = path.join(config, 'skills')
      if (!same(old, dir)) collect(old, 'legacy')
      collect(path.join(old, '.system'), 'builtin')
    }
    if (id === 'cursor') collect(path.join(config, 'skills-cursor'), 'builtin')
    if (id === 'antigravity' && !same(dir, path.join(config, 'skills')))
      collect(path.join(config, 'skills'), 'legacy')
    if (['codex', 'claude', 'cursor'].includes(id)) {
      const cache = path.join(config, 'plugins/cache')
      try {
        for (const market of subdirs(cache))
          for (const plugin of subdirs(market)) {
            const versions = subdirs(plugin)
              .filter((v) => exists(path.join(v, 'skills')))
              .sort((a, b) => stat(b).mtimeMs - stat(a).mtimeMs)
            if (versions.length) collect(path.join(versions[0], 'skills'), 'plugin')
            else collect(path.join(plugin, 'skills'), 'plugin')
          }
      } catch (error) {
        warnings.push({ id, root: cache, message: error.message })
      }
    }
  }
  for (const a of result) {
    if (a.status === 'missing' && a.custom) a.status = 'planned'
    a.shared = result.filter((b) => b !== a && same(b.dir, a.dir)).map((b) => b.label)
  }
  return { agents: result, available, skills, warnings }
}
