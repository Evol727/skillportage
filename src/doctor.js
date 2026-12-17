import path from 'node:path'
import { stat } from './files.js'
import { compare } from './plan.js'

const runtimes = {
  py: ['python3', 'python'],
  sh: ['sh', 'bash'],
  js: ['node'],
  mjs: ['node'],
  cjs: ['node'],
  ps1: ['pwsh', 'powershell'],
  rb: ['ruby'],
}

// Check file names only. Never run interpreters or resolve a skill's links on disk.
function installed(names, env) {
  const extensions = process.platform === 'win32' ? ['.exe'] : ['']
  for (const dir of (env.PATH || env.Path || '').split(path.delimiter)) {
    if (!path.isAbsolute(dir) || /^[/\\]{2}/.test(dir)) continue
    for (const name of names)
      for (const ext of extensions) {
        try {
          const info = stat(path.join(dir, name + ext))
          if (info?.isFile() || info?.isSymbolicLink()) return true
        } catch {
          /* An inaccessible PATH entry cannot confirm a runtime. */
        }
      }
  }
  return false
}

export function diagnose(row, env = process.env, cache = new Map()) {
  const findings = []
  const issue = (level, code, detail) => findings.push({ level, code, detail })
  if (row.status === 'blocked') issue('error', 'compatibility', row.notes[0])
  if (row.collision) issue('error', 'duplicate', row.notes[0])
  const files = row.after || row.original
  if (files?.has('SKILL.md')) {
    const doc = files.get('SKILL.md').data.toString('utf8')
    const body = doc
      .replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?^---[ \t]*(?:\r?\n|$)/m, '')
      .replace(/^`{3}[^\n]*\n[\s\S]*?^`{3}[^\n]*/gm, '')
      .replace(/`[^`\n]+`/g, '')
    const links = new Set()
    for (const match of body.matchAll(/\]\(\s*(?:<([^>\n]+)>|([^\s)]+))/g)) {
      const raw = (match[1] || match[2]).split(/[?#]/)[0]
      if (!raw || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(raw)) continue
      let key
      try {
        key = path.posix.normalize(decodeURIComponent(raw).replaceAll('\\', '/'))
      } catch {
        issue('warning', 'invalid-link', raw)
        continue
      }
      if (links.has(key)) continue
      links.add(key)
      if (key === '..' || key.startsWith('../') || key.startsWith('/'))
        issue('warning', 'external-path', key)
      else if (
        key !== '.' &&
        key !== './' &&
        !files.has(key) &&
        ![...files.keys()].some((p) => p.startsWith(key.replace(/\/$/, '') + '/'))
      )
        issue('error', 'missing-file', key)
    }
    const seen = new Set()
    for (const file of files.keys()) {
      if (!file.startsWith('scripts/')) continue
      const ext = path.posix.extname(file).slice(1).toLowerCase()
      if (!Object.hasOwn(runtimes, ext)) continue
      const names = runtimes[ext],
        key = names.join(' / ')
      if (seen.has(key)) continue
      seen.add(key)
      if (!cache.has(key)) cache.set(key, installed(names, env))
      if (!cache.get(key)) issue('warning', 'runtime-unverified', key)
    }
    if (/^allowed-tools\s*:/m.test(doc.split(/\n---/)[0]))
      issue('warning', 'tool-permissions', 'allowed-tools')
    if (
      /^dependencies\s*:/m.test(files.get('agents/openai.yaml')?.data.toString() || '') ||
      /\bmcp__/i.test(body)
    )
      issue('warning', 'dependencies', 'MCP / tools')
    for (const note of row.notes)
      if (note.startsWith('Omitted Claude field · '))
        issue('warning', 'omitted-field', note.split(' · ')[1])
  }
  return {
    name: row.name,
    from: row.from,
    target: row.target,
    status: findings.some((f) => f.level === 'error')
      ? 'blocked'
      : findings.length
        ? 'review'
        : 'pass',
    findings,
  }
}

export function doctor({ dirs, from, to, only }, env = process.env) {
  const rows = [],
    cache = new Map()
  for (const row of compare(dirs, from, to, only, {})) rows.push(diagnose(row, env, cache))
  return {
    command: 'doctor',
    applied: false,
    rows,
    blocked: rows.filter((r) => r.status === 'blocked').length,
    review: rows.filter((r) => r.status === 'review').length,
  }
}
