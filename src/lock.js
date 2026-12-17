import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { guard, hash, stat, contains } from './files.js'

const limit = 4 * 1024 ** 2
const file = (root) => path.join(root, 'skillportage.lock')
const portable = (root, dir) => path.relative(root, dir).split(path.sep).join('/')
const invalidPath = (p) =>
  /[:\\\x00-\x1f]/.test(p) || p.split('/').some((s) => !s || s === '.' || s === '..')

function read(root) {
  if (!guard(root)) throw Error('Project directory not found')
  const info = stat(file(root))
  if (!info) return null
  if (!info.isFile() || info.nlink !== 1 || info.size > limit)
    throw Error('Expected a regular skillportage.lock up to 4 MiB')
  return fs.readFileSync(file(root), 'utf8')
}

export function projectLock(root) {
  if (!root) return
  const before = read(root)
  const entries = new Map()
  if (before !== null) {
    const doc = JSON.parse(before)
    if (doc?.version !== 1 || !Array.isArray(doc.copies)) throw Error('Invalid skillportage.lock')
    for (const item of doc.copies) {
      if (
        !item ||
        !['from', 'target', 'source', 'dest', 'hash'].every((k) => typeof item[k] === 'string') ||
        !/^[a-f0-9]{64}$/.test(item.hash) ||
        entries.has(item.dest) ||
        [item.dest, item.source].some(invalidPath)
      )
        throw Error('Invalid skillportage.lock entry')
      const { from, target, source, dest, hash } = item
      entries.set(dest, { from, target, source, dest, hash })
    }
  }
  return { root, before, entries }
}

// Never resolve paths from a repository lock. Look up only routes already selected by the planner.
export function baseline(lock, row) {
  if (!lock) return
  const { root, entries } = lock
  const entry = entries.get(portable(root, row.dest))
  if (
    entry &&
    entry.from === row.from &&
    entry.target === row.target &&
    entry.source === portable(root, row.source)
  )
    return { source: row.source, hash: entry.hash }
}

export function lockChange(lock, rows) {
  if (!lock || !rows.length) return
  const { root, before } = lock
  const entries = new Map(lock.entries)
  for (const row of rows) {
    if (![row.source, row.dest].every((p) => contains(root, p)))
      throw Error('Route outside project')
    const dest = portable(root, row.dest)
    const source = portable(root, row.source)
    if ([dest, source].some(invalidPath)) throw Error('Invalid project path for skillportage.lock')
    entries.set(dest, {
      from: row.from,
      target: row.target,
      source,
      dest,
      hash: hash(row.after),
    })
  }
  const copies = [...entries.keys()].sort().map((key) => entries.get(key))
  const after = JSON.stringify({ version: 1, copies }, null, 2) + '\n'
  if (Buffer.byteLength(after) > limit) throw Error('skillportage.lock exceeds 4 MiB')
  return { root, before, after }
}

export function assertLock(change) {
  if (change && read(change.root) !== change.before)
    throw Error('skillportage.lock changed. Review the project again.')
}

export function replaceLock(change) {
  assertLock(change)
  const dest = file(change.root)
  if (change.after === null) return fs.unlinkSync(dest)
  if (change.before === null)
    return fs.writeFileSync(dest, change.after, { flag: 'wx', mode: 0o600 })
  const temp = dest + '.' + randomUUID()
  fs.writeFileSync(temp, change.after, { flag: 'wx', mode: 0o600 })
  try {
    assertLock(change)
    fs.renameSync(temp, dest)
  } finally {
    if (stat(temp)) fs.unlinkSync(temp)
  }
}
