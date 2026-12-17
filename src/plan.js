import path from 'node:path'
import { diffLines } from 'diff'
import { adapt } from './adapt.js'
import { baseline } from './lock.js'
import {
  hash,
  inventory,
  readSource,
  readTree,
  checkName,
  checkTarget,
  contains,
  stat,
} from './files.js'

export function select(dirs, from, to) {
  const ids = [from, ...new Set(to)]
  if (!from || !to.length)
    throw Error('Specify --from and --to, for example --from claude --to codex,cursor')
  ids.forEach((id, i) => {
    if (!dirs.has(id))
      throw Error('Unknown agent ' + id + '. Run agents or add --path ' + id + '=directory')
    for (const other of ids.slice(0, i)) {
      const a = dirs.get(id),
        b = dirs.get(other)
      if (contains(a, b) || contains(b, a))
        throw Error('Overlapping directories: ' + other + ', ' + id)
    }
  })
  return ids.slice(1)
}

export function plan(dirs, from, to, only, managed = {}, lock) {
  return [...compare(dirs, from, to, only, managed, false, lock)]
}

// Checks consume one pair at a time so CI doesn't retain every binary attachment.
export function* compare(dirs, from, to, only, managed, includeExtras = false, lock) {
  const targets = select(dirs, from, to)
  const all = inventory(dirs.get(from), from)
  const selected = only.length ? all.filter((s) => only.includes(s.name)) : all
  const sources = Map.groupBy(selected, (s) => s.name)
  for (const name of only) if (!sources.has(name)) throw Error('Skill not found: ' + name)
  if (!selected.length) throw Error('No skills in ' + dirs.get(from) + '. Try scan or --path')
  const destinations = new Map()
  for (const target of targets) {
    try {
      checkTarget(dirs.get(target))
      const entries = inventory(dirs.get(target), target)
      destinations.set(target, { skills: Map.groupBy(entries, (s) => s.name) })
    } catch (error) {
      destinations.set(target, { error })
    }
  }
  for (const skill of selected) {
    const { name, dir } = skill
    let original
    for (const target of targets) {
      const dest = path.join(dirs.get(target), name)
      const row = { name, from, target, dest, source: dir, notes: [], status: 'blocked' }
      try {
        if (skill.error) throw Error(skill.error)
        checkName(name)
        const { error, skills } = destinations.get(target)
        if (error) throw error
        if (sources.get(name).length > 1) throw Error('Duplicate name in source categories')
        row.flat = skill.flat
        original ??= readSource(dir, skill.flat)
        row.original = original
        if (skill.flat) row.notes.push('Single Markdown file → SKILL.md')
        row.after = adapt(row.original, name, from, target, row.notes)
        if (
          [...dirs].some(
            ([id, root]) =>
              id !== target &&
              ![target, id].every((k) => ['codex', 'codex-legacy'].includes(k)) &&
              path.relative(root, dirs.get(target)) === '',
          )
        )
          row.notes.push('Shared path · check activation in other agents')
        row.before = readTree(dest)
        const current = hash(row.before)
        const local = Object.hasOwn(managed, dest) && managed[dest]
        const portable = baseline(lock, row)
        const previous = local || portable
        const other = skills.get(name)?.find((s) => s.dir !== dest)
        if (other || (target === 'deepseek' && stat(dest + '.md'))) {
          row.status = 'conflict'
          row.collision = true
          row.notes.unshift(
            other && !other.flat
              ? 'Same name in another skill location: ' + other.dir
              : 'Same name in a DeepSeek Markdown file',
          )
        } else if (current === hash(row.after)) row.status = 'same'
        else if (!row.before && !previous) row.status = 'create'
        else if (previous && current === previous.hash && dir === previous.source) {
          row.status = 'update'
          if (!local) row.notes.push('Verified against skillportage.lock')
        } else {
          row.status = 'conflict'
          row.notes.push(
            previous ? 'Destination changed or source switched' : 'Existing unmanaged skill',
          )
        }
      } catch (e) {
        row.notes.unshift(e.message)
      }
      yield row
    }
  }
  if (includeExtras && !only.length) {
    for (const [target, { skills }] of destinations) {
      if (!skills) continue
      for (const [name, entries] of skills) {
        if (sources.has(name)) continue
        for (const entry of entries)
          yield {
            name,
            from,
            target,
            dest: entry.dir,
            status: entry.error ? 'blocked' : 'extra',
            notes: [entry.error || 'Only in destination'],
          }
      }
    }
  }
}

export function check(dirs, from, to, only = [], allowExtra = false) {
  const rows = []
  for (const row of compare(dirs, from, to, only, {}, !allowExtra)) {
    const { name, target, dest, status, before, after } = row
    const result = { name, from, target, dest, status, diff: [] }
    if (status === 'blocked' || status === 'extra' || row.collision) {
      result.notes = [row.notes[0]]
    } else if (status !== 'same') {
      result.status = before ? 'changed' : 'missing'
      result.diff = fileChanges(row)
    }
    rows.push(result)
  }
  const issues = rows.filter((r) => r.status !== 'same').length
  return { command: 'check', applied: false, issues, rows }
}

export function fileChanges({ before, after, status }) {
  if (['blocked', 'same'].includes(status)) return []
  return changes(before, after, false).filter((f) => f.kind !== 'same')
}

function changes(first, second, withLines = true) {
  const keys = [...new Set([...(first?.keys() || []), ...(second?.keys() || [])])].sort()
  return keys.map((file) => {
    const a = first?.get(file),
      b = second?.get(file)
    const kind = !a
      ? 'add'
      : !b
        ? 'remove'
        : a.data.equals(b.data) && a.exec === b.exec
          ? 'same'
          : 'edit'
    const item = { file, kind, size: b?.data.length ?? a.data.length }
    if (kind === 'same') return item
    if (b && a && a.exec !== b.exec) item.mode = b.exec ? '+x' : '-x'
    if (!withLines) return item
    if (a && b) item.beforeSize = a.data.length
    if (
      !/\.(md|yaml|yml|txt|json|js|sh|py|ts|toml)$/i.test(file) ||
      [a, b].some((f) => f && (f.data.length > 32768 || f.data.includes(0)))
    )
      return item
    const parts = diffLines(a?.data.toString() || '', b?.data.toString() || '', {
      maxEditLength: 400,
    })
    item.lines = parts?.flatMap((p) =>
      p.value
        .replace(/\n$/, '')
        .split('\n')
        .map((s) => [p.added ? '+' : p.removed ? '-' : ' ', s.replace(/\r$/, '')]),
    )
    return item
  })
}

export function summary(rows, details = false) {
  return rows.map(
    ({ name, from, target, dest, source, notes, status, before, after, original }) => {
      const info = { name, from, target, dest, source, notes, status, files: after?.size || 0 }
      if (details && status !== 'blocked') {
        info.diff = changes(before, after)
        if (original) info.adapt = changes(original, after).filter((f) => f.kind !== 'same')
      }
      return info
    },
  )
}
