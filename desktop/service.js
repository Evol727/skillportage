import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import { guard, contains, stat, checkTarget, readSource } from '../src/files.js'
import { compare, fileChanges, plan, summary } from '../src/plan.js'
import { history, apply, stateDir, undoPlan } from '../src/history.js'
import { discover } from './discover.js'

const overlap = (a, b) => contains(a, b) || contains(b, a)
const same = (a, b) => path.relative(a, b) === ''
const settingsFile = () => path.join(stateDir(), 'desktop.json')

function settings() {
  if (!guard(stateDir()) || !stat(settingsFile())) return { paths: {} }
  if (!stat(settingsFile()).isFile()) throw Error('Invalid desktop settings file')
  const data = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'))
  if (!data.paths || Object.getPrototypeOf(data.paths) !== Object.prototype)
    throw Error('Invalid paths')
  for (const [id, dir] of Object.entries(data.paths)) {
    validateId(id)
    if (!path.isAbsolute(dir)) throw Error('Invalid path')
  }
  return data
}

function save(data) {
  guard(stateDir())
  fs.mkdirSync(stateDir(), { recursive: true, mode: 0o700 })
  const temp = path.join(stateDir(), randomUUID() + '.tmp')
  fs.writeFileSync(temp, JSON.stringify(data, null, 2), { flag: 'wx', mode: 0o600 })
  fs.renameSync(temp, settingsFile())
}

function validateId(id) {
  if (
    typeof id !== 'string' ||
    !/^[a-z][a-z0-9-]{0,35}$/.test(id) ||
    id in Object.prototype ||
    id === 'codex-legacy'
  )
    throw Error('Use a short lowercase ID, e.g. my-agent')
}

export function service(options = {}) {
  let snapshot, pending
  function scan() {
    pending = null
    const prefs = settings()
    const data = discover(prefs, options)
    data.agents.sort(
      (a, b) =>
        Number(['missing', 'error'].includes(a.status)) -
        Number(['missing', 'error'].includes(b.status)),
    )
    const state = history()
    for (const skill of data.skills) skill.managed = !!state.managed[skill.dir]
    snapshot = { ...data, version: randomUUID(), head: state.head }
    return snapshot
  }
  function check(v) {
    if (!snapshot || v !== snapshot.version) throw Error('Scan changed. Refresh and select again.')
  }
  function alternateCopy(row) {
    return snapshot.skills.find(
      (f) =>
        f.agent === row.target &&
        ['personal', 'shared', 'legacy'].includes(f.kind) &&
        f.name === row.name &&
        !same(f.dir, row.dest),
    )
  }
  function audit({ version, from }) {
    check(version)
    const sources = snapshot.skills.filter((s) => s.agent === from && s.kind === 'personal')
    if (!sources.length) throw Error('Select an agent with personal skills')
    const dirs = new Map(snapshot.agents.map((a) => [a.id, a.dir]))
    const targets = []
    const shared = []
    for (const a of snapshot.agents) {
      if (a.id === from || !['ready', 'planned'].includes(a.status)) continue
      const owner = [from, ...targets].find((k) => same(dirs.get(k), a.dir))
      if (owner) shared.push({ id: a.id, owner })
      else targets.push(a.id)
    }
    const cells = []
    if (!targets.length) return { from, targets, shared, cells }
    const state = history()
    const lookup = new Map(sources.map((s) => [s.dir, s]))
    for (const row of compare(dirs, from, targets, [], state.managed)) {
      const source = lookup.get(row.source)
      if (!source || source.name !== row.name)
        throw Error('Scan changed. Refresh and select again.')
      const alt = alternateCopy(row)
      const cell = {
        source: source.key,
        target: row.target,
        status: row.status,
        dest: row.dest,
        notes: row.notes,
        diff: fileChanges(row),
      }
      if (alt && !['blocked', 'conflict'].includes(row.status)) {
        cell.status = 'conflict'
        cell.notes = ['Same name in another skill location: ' + alt.dir]
        if (!row.before && alt.kind === 'shared' && !alt.error) {
          cell.dest = alt.dir
          try {
            const before = readSource(alt.dir, alt.flat)
            if (!before) throw Error('Scan changed. Refresh and select again.')
            cell.diff = fileChanges({ ...row, before })
            if (!cell.diff.length || same(alt.dir, source.dir)) {
              cell.status = 'shared'
              cell.notes = ['Shared path · check activation in other agents']
            }
          } catch (e) {
            cell.status = 'blocked'
            cell.notes = [e.message]
            cell.diff = []
          }
        }
      }
      cells.push(cell)
    }
    if (cells.length !== sources.length * targets.length)
      throw Error('Scan changed. Refresh and select again.')
    return { from, targets, shared, cells }
  }
  function configure({ version, id, dir, reset }) {
    check(version)
    validateId(id)
    const prefs = settings()
    if (reset) delete prefs.paths[id]
    else {
      if (typeof dir !== 'string' || !dir.trim()) throw Error('Select an absolute local directory')
      const home = options.home || os.homedir()
      let root = dir.trim().replace(/^~(?=[/\\])/, () => home)
      if (!path.isAbsolute(root) || /^[/\\]{2}/.test(root))
        throw Error('Select an absolute local directory')
      root = path.resolve(root)
      checkTarget(root)
      if (options.restrictToHome && !contains(home, root))
        throw Error('Demo folders must stay inside the demo profile')
      if (contains(root, home) || overlap(root, stateDir()) || root === path.parse(root).root)
        throw Error('Choose a dedicated skills folder')
      if (guard(root) && stat(path.join(root, 'SKILL.md')))
        throw Error('Select the parent folder containing the skill directories')
      const defaults = [...snapshot.agents, ...snapshot.available].find(
        (a) => a.id === id,
      )?.original
      if (!stat(root) && !guard(path.dirname(root)) && (!defaults || !same(defaults, root)))
        throw Error('Parent directory does not exist')
      for (const a of snapshot.agents) {
        if (a.id !== id && overlap(root, a.dir) && !same(root, a.dir))
          throw Error('Overlapping agent directory: ' + a.label)
        for (const l of a.locations) {
          if (a.id === 'codex' && l.kind === 'builtin' && same(path.dirname(l.root), root)) continue
          if (['builtin', 'plugin', 'embedded'].includes(l.kind) && overlap(l.root, root))
            throw Error('Built-in and plugin folders are read-only')
        }
      }
      prefs.paths[id] = root
    }
    save(prefs)
    return scan()
  }
  function prepare({ version, routes, undo = false }) {
    check(version)
    pending = null
    const state = history()
    let rows = [],
      previous
    if (undo) {
      if (state.head !== snapshot.head) throw Error('History changed. Refresh and review again.')
      ;({ rows, previous } = undoPlan(state))
    } else {
      if (!Array.isArray(routes) || !routes.length || routes.length > 500)
        throw Error('Choose 1–500 destinations')
      const clients = new Map(snapshot.agents.map((a) => [a.id, a]))
      const sources = new Map(snapshot.skills.map((s) => [s.key, s]))
      const groups = new Map()
      for (const route of routes) {
        const s = sources.get(route.source),
          t = clients.get(route.target)
        if (!s || !t || s.error || !['ready', 'planned'].includes(t.status))
          throw Error('Check the selected skill and directory')
        if (s.agent === t.id || overlap(s.root, t.dir))
          throw Error('Source and target share a directory')
        const k = JSON.stringify([s.agent, s.root, t.id])
        if (!groups.has(k)) groups.set(k, { s, t, names: new Set() })
        groups.get(k).names.add(s.name)
      }
      const dirs = new Map(snapshot.agents.map((a) => [a.id, a.dir]))
      for (const { s, t, names } of groups.values()) {
        const roots = new Map(dirs).set(s.agent, s.root)
        const planned = plan(roots, s.agent, [t.id], [...names], state.managed)
        if (['builtin', 'plugin'].includes(s.kind)) {
          for (const row of planned)
            row.notes.push('Bundled skill · check plugin tools and runtime dependencies')
        }
        for (const row of planned) {
          if (t.status === 'planned') row.notes.push('Create skills folder on confirmation')
          if (t.shared.length) row.notes.push('Also visible to · ' + t.shared.join(', '))
          const selected = snapshot.skills.find(
            (f) => f.root === s.root && f.name === row.name && f.agent === s.agent,
          )
          if (!selected || !same(selected.dir, row.source)) throw Error('Source moved. Scan again.')
          if (alternateCopy(row)) {
            row.status = 'conflict'
            if (!row.notes.includes('Same name in a DeepSeek Markdown file'))
              row.notes.unshift('Same name in another skill location')
          }
        }
        rows.push(...planned)
      }
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i]
        if (rows.some((q, j) => i !== j && (overlap(r.dest, q.dest) || overlap(r.dest, q.source))))
          throw Error('Duplicate or overlapping target. Check shared folders.')
      }
    }
    const token = randomUUID()
    const canApply =
      !rows.some((r) => ['blocked', 'conflict'].includes(r.status)) &&
      rows.some((r) => r.status !== 'same')
    if (canApply) pending = { token, rows, state, previous }
    return { token, canApply, rows: summary(rows, true) }
  }
  function commit({ token }) {
    if (!pending || pending.token !== token)
      throw Error('Preview expired. Review the changes again.')
    const { rows, state, previous } = pending
    pending = null
    const batch = apply(rows, state, previous)
    return { batch }
  }
  return { scan, configure, audit, prepare, commit }
}
