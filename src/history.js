import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import { assertLock, replaceLock } from './lock.js'
import { guard, hash, readSource, readTree, stat, writeTree, contains } from './files.js'

export function stateDir() {
  return path.resolve(
    process.env.SKILLPORTAGE_STATE_DIR || path.join(os.homedir(), '.skillportage'),
  )
}

function metadata(file) {
  if (!stat(file)?.isFile()) throw Error('Invalid history file: ' + file)
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

export function history() {
  const root = stateDir()
  const index = path.join(root, 'index.json')
  if (guard(root) && stat(index)) return metadata(index)
  return { head: null, managed: {} }
}

export function undoPlan(state) {
  if (!state.head) throw Error('No previous sync to undo')
  const record = metadata(path.join(stateDir(), state.head + '.json'))
  const rows = record.rows.map(({ name, from, target, source, dest, saved, expected }) => {
    const before = readTree(dest)
    const after =
      saved &&
      new Map(saved.map(([key, data, exec]) => [key, { data: Buffer.from(data, 'base64'), exec }]))
    const conflict = hash(before) !== expected
    return {
      name,
      from,
      target,
      source,
      dest,
      before,
      after,
      status: conflict ? 'conflict' : after ? 'restore' : 'remove',
      notes: conflict ? ['Destination edited after sync'] : [],
    }
  })
  const change = record.lock && {
    root: record.lock.root,
    before: record.lock.after,
    after: record.lock.before,
  }
  assertLock(change)
  return { rows, previous: record.previous, change }
}

export function recentHistory() {
  let { head } = history()
  const batches = []
  while (head && batches.length < 30) {
    if (!/^[a-f0-9-]{36}$/.test(head)) throw Error('Invalid history ID')
    const file = path.join(stateDir(), head + '.json')
    const record = metadata(file)
    batches.push({
      id: head,
      time: stat(file).mtimeMs,
      project: record.lock?.root,
      rows: record.rows.map(({ name, from, target, dest }) => ({ name, from, target, dest })),
    })
    head = record.previous.head
  }
  return batches
}

function assertCurrent(row) {
  if (hash(readTree(row.dest)) !== hash(row.before)) throw Error('Destination changed: ' + row.dest)
  if (row.target === 'deepseek' && row.after && stat(row.dest + '.md'))
    throw Error('Destination changed: ' + row.dest + '.md')
  if (row.original && hash(readSource(row.source, row.flat)) !== hash(row.original))
    throw Error('Source changed: ' + row.source)
}

// Stage on the same filesystem. Only retire an old directory after verifying its bytes.
function replace(row) {
  const parent = path.dirname(row.dest)
  guard(parent)
  fs.mkdirSync(parent, { recursive: true })
  const stage = fs.mkdtempSync(path.join(parent, '.skillportage-'))
  const old = path.join(stage, 'old'),
    next = path.join(stage, 'new')
  let installed = false
  try {
    if (row.after) {
      fs.mkdirSync(next)
      writeTree(next, row.after)
      if (hash(readTree(next)) !== hash(row.after)) throw Error('Staging verification failed')
    }
    assertCurrent(row)
    if (row.before) fs.renameSync(row.dest, old)
    if (row.after) fs.renameSync(next, row.dest)
    installed = true
  } catch (err) {
    if (stat(old) && !stat(row.dest)) fs.renameSync(old, row.dest)
    throw err
  } finally {
    if (installed && stat(old) && hash(readTree(old)) === hash(row.before))
      fs.rmSync(old, { recursive: true })
    if (!stat(old)) fs.rmSync(stage, { recursive: true })
  }
}

export function apply(rows, state, previous, change) {
  if (rows.some((r) => ['blocked', 'conflict'].includes(r.status)))
    throw Error('Batch stopped. Resolve blocked rows or narrow the selection with --only and --to.')
  const work = rows.filter((r) => r.status !== 'same')
  if (!work.length) return
  assertLock(change)
  const root = stateDir()
  for (const r of work) {
    if ([r.dest, r.source].some((p) => contains(p, root) || contains(root, p)))
      throw Error('Skills and history must be separate')
  }
  guard(root)
  fs.mkdirSync(root, { recursive: true, mode: 0o700 })
  const lock = path.join(root, 'lock')
  if (stat(lock)) throw Error('Sync locked. Check for an interrupted run in ' + root)
  fs.mkdirSync(lock)
  const done = []
  let lockWritten = false
  const id = randomUUID()
  let clean = true
  try {
    if (history().head !== state.head) throw Error('History changed. Preview again.')
    for (const row of work) assertCurrent(row)
    const updated = previous || { head: id, managed: { ...state.managed } }
    if (!previous) {
      const record = {
        lock: change,
        previous: state,
        rows: work.map((r) => {
          const expected = hash(r.after)
          updated.managed[r.dest] = { source: r.source, hash: expected }
          const saved =
            r.before && [...r.before].map(([k, f]) => [k, f.data.toString('base64'), f.exec])
          const { name, from, target, source, dest } = r
          return { name, from, target, source, dest, saved, expected }
        }),
      }
      fs.writeFileSync(path.join(root, id + '.json'), JSON.stringify(record), {
        flag: 'wx',
        mode: 0o600,
      })
    }
    const next = path.join(lock, 'index.json')
    fs.writeFileSync(next, JSON.stringify(updated), { flag: 'wx', mode: 0o600 })
    for (const row of work) {
      replace(row)
      done.push(row)
    }
    if (change) {
      replaceLock(change)
      lockWritten = true
    }
    fs.renameSync(next, path.join(root, 'index.json'))
    return previous ? state.head : id
  } catch (error) {
    if (lockWritten) {
      try {
        replaceLock({ root: change.root, before: change.after, after: change.before })
      } catch {
        clean = false
      }
    }
    for (const r of done.reverse()) {
      try {
        replace({ dest: r.dest, before: r.after, after: r.before })
      } catch {
        clean = false
      }
    }
    if (!clean)
      throw Error('Incomplete rollback. Inspect backups and lock in ' + root, { cause: error })
    throw error
  } finally {
    if (clean) fs.rmSync(lock, { recursive: true })
  }
}
