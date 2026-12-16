import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

export function stat(file) {
  return fs.lstatSync(file, { throwIfNoEntry: false })
}

export function guard(dir) {
  const parent = path.dirname(dir)
  if (dir !== parent) guard(parent)
  const info = stat(dir)
  if (info && (!info.isDirectory() || info.isSymbolicLink()))
    throw Error('Expected a real directory, no symlinks or junctions: ' + dir)
  return !!info
}

export function contains(root, dir) {
  const rel = path.relative(root, dir)
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)
}

export function checkTarget(root) {
  if (/(?:^|[\\/])(?:\.system|plugins[\\/]cache|[^\\/]+\.asar)(?:[\\/]|$)/i.test(root))
    throw Error('Built-in and plugin folders are read-only')
}

export function checkName(name) {
  if (
    name.length > 64 ||
    !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) ||
    /^(con|prn|aux|nul|com\d|lpt\d)$/.test(name)
  )
    throw Error('Use a portable lower-case skill name, up to 64 characters')
}

export function inventory(root, agent) {
  if (!guard(root)) return []
  const harness = agent === 'deepseek'
  const names = []
  function walk(dir, depth) {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
    // Inspect the recorded spelling even on case-insensitive filesystems.
    const marker = entries.find((e) => e.name.toLowerCase() === 'skill.md')
    if (marker && depth) {
      const skill = { name: path.basename(dir), dir }
      if (marker.name !== 'SKILL.md') skill.error = 'Rename ' + marker.name + ' to SKILL.md'
      else if (!marker.isFile()) skill.error = 'Expected a regular SKILL.md file'
      names.push(skill)
      return
    }
    if (marker && !harness)
      names.push({
        name: marker.name,
        dir: path.join(dir, marker.name),
        error: 'Misplaced ' + marker.name + ' at skills root. Use <skill-name>/SKILL.md',
      })
    if (depth === (harness ? 1 : 3)) return
    for (const entry of entries) {
      if (entry === marker && !harness) continue
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
      const sub = path.join(dir, entry.name)
      if (entry.isSymbolicLink()) {
        names.push({
          name: entry.name,
          dir: sub,
          error: 'Linked skill or category. Use its real directory as --path',
        })
      } else if (entry.isDirectory()) {
        walk(sub, depth + 1)
      } else if (harness && entry.isFile() && entry.name.endsWith('.md')) {
        const info = stat(sub)
        names.push({
          name: entry.name.slice(0, -3),
          dir: sub,
          flat: true,
          error: info?.nlink === 1 ? '' : 'Non-regular or hard-linked file: ' + entry.name,
        })
      }
    }
  }
  walk(root, 0)
  return names.sort((a, b) => a.name.localeCompare(b.name))
}

export function readSource(source, flat) {
  if (!flat) return readTree(source)
  guard(path.dirname(source))
  const info = stat(source)
  if (!info?.isFile() || info.nlink !== 1) throw Error('Source changed: ' + source)
  if (info.size > 32 * 1024 ** 2) throw Error('Skill exceeds 32 MiB')
  return new Map([['SKILL.md', { data: fs.readFileSync(source), exec: false }]])
}

export function readTree(dir) {
  if (!guard(dir)) return null
  const files = new Map()
  const seen = new Set()
  let total = 0
  function walk(base, prefix, depth) {
    if (depth > 16) throw Error('More than 16 nested directories')
    const entries = fs.readdirSync(base, { withFileTypes: true })
    if (!entries.length && depth) files.set(prefix, { data: Buffer.alloc(0), exec: false })
    for (const entry of entries) {
      const key = prefix + entry.name
      if (seen.has(key.toLowerCase())) throw Error('Case collision: ' + key)
      seen.add(key.toLowerCase())
      if (seen.size > 1000) throw Error('Skill exceeds 1,000 entries')
      if (
        /^(\.git|\.env(?:\..*)?|\.npmrc|\.ssh|node_modules|\.skillportage|id_rsa|id_ed25519|.*\.(key|pem|p12))$/i.test(
          entry.name,
        )
      )
        throw Error('Excluded sensitive or generated path: ' + key)
      if (/[\\:*?"<>|\x00-\x1f]|[. ]$/.test(entry.name)) throw Error('Non-portable path: ' + key)
      const file = path.join(base, entry.name)
      const info = stat(file)
      if (info.isSymbolicLink()) throw Error('Linked path: ' + key)
      if (info.isDirectory()) walk(file, key + '/', depth + 1)
      else {
        if (!info.isFile() || info.nlink > 1) throw Error('Non-regular or hard-linked file: ' + key)
        total += info.size
        if (total > 32 * 1024 ** 2) throw Error('Skill exceeds 32 MiB')
        files.set(key, { data: fs.readFileSync(file), exec: Boolean(info.mode & 0o111) })
      }
    }
  }
  walk(dir, '', 0)
  return files
}

export function hash(files) {
  if (!files) return null
  const h = createHash('sha256')
  for (const key of [...files.keys()].sort()) {
    const { data, exec } = files.get(key)
    h.update(JSON.stringify([key, exec, data.length])).update(data)
  }
  return h.digest('hex')
}

export function writeTree(root, files) {
  for (const [key, { data, exec }] of files) {
    const file = path.resolve(root, key)
    if (
      !contains(root, file) ||
      key
        .replace(/\/$/, '')
        .split(/[\\/]/)
        .some((s) => !s || ['.', '..'].includes(s))
    )
      throw Error('Unsafe file path')
    if (key.endsWith('/')) {
      fs.mkdirSync(file, { recursive: true, mode: 0o700 })
      continue
    }
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
    fs.writeFileSync(file, data, { flag: 'wx', mode: exec ? 0o700 : 0o600 })
  }
}
