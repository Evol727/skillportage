import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import { guard, contains, stat, checkTarget, readSource, inventory } from '../src/files.js'
import { compare, fileChanges, plan, summary } from '../src/plan.js'
import { history, apply, stateDir, undoPlan, recentHistory } from '../src/history.js'
import { discover, catalog } from './discover.js'
import { route, initProject } from '../src/project.js'
import { projectLock, lockChange } from '../src/lock.js'
import { diagnose } from '../src/doctor.js'
import { skillIntro } from './intro.js'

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

function projectData(root) {
  const { dirs, from, to, only, allowExtra } = route({ project: root })
  const skills = [],
    agents = [],
    extras = []
  const ids = [from, ...to]
  const project = {
    root,
    from,
    to,
    only,
    allowExtra,
    extras,
    signature: JSON.stringify([ids.map((id) => [id, dirs.get(id)]), only, allowExtra]),
  }
  const lock = projectLock(root)
  const managed = {}
  const names = new Set()
  for (const id of ids) {
    const dir = dirs.get(id)
    const entries = inventory(dir, id).filter((s) => !only.length || only.includes(s.name))
    if (id === from) {
      for (const item of entries) names.add(item.name)
      for (const name of only) if (!names.has(name)) throw Error('Skill not found: ' + name)
    }
    const label = Object.hasOwn(catalog, id) ? catalog[id][0] : id
    const counts = Map.groupBy(entries, (s) => s.name)
    agents.push({
      id,
      label,
      dir,
      count: entries.length,
      extra: 0,
      status: stat(dir) ? 'ready' : 'planned',
      shared: [],
    })
    for (const item of entries) {
      if (id !== from && !names.has(item.name) && !allowExtra) extras.push({ id, name: item.name })
      const error =
        item.error ||
        (counts.get(item.name).length > 1 ? 'Duplicate name in source categories' : '')
      skills.push({
        ...item,
        key: String(skills.length),
        agent: id,
        root: dir,
        kind: 'personal',
        error,
        ...(id === from ? skillIntro(item) : {}),
      })
      if (lock.entries.has(path.relative(root, item.dir).split(path.sep).join('/')))
        managed[item.dir] = true
    }
  }
  return { project, agents, skills, available: [], warnings: [], managed }
}

export function service(options = {}) {
  let snapshot, pending
  function scan(root = snapshot?.project?.root) {
    pending = null
    const data = root ? projectData(root) : discover(settings(), options)
    data.agents.sort(
      (a, b) =>
        Number(['missing', 'error'].includes(a.status)) -
        Number(['missing', 'error'].includes(b.status)),
    )
    const state = history()
    for (const skill of data.skills)
      skill.managed = !!state.managed[skill.dir] || !!data.managed?.[skill.dir]
    snapshot = { ...data, version: randomUUID(), head: state.head }
    return snapshot
  }
  function openProject({ root, init = false }) {
    if (!root) return scan(null)
    if (
      !path.isAbsolute(root) ||
      /^[/\\]{2}/.test(root) ||
      !guard(root) ||
      (options.restrictToHome && !contains(options.home, root))
    )
      throw Error('Select a local project folder')
    if (init) initProject(root, {})
    return scan(root)
  }
  function currentLock() {
    const project = snapshot.project
    if (!project) return
    const { dirs, from, to, only, allowExtra } = route({ project: project.root })
    if (
      JSON.stringify([[from, ...to].map((id) => [id, dirs.get(id)]), only, allowExtra]) !==
      project.signature
    )
      throw Error('Scan changed. Refresh and select again.')
    return projectLock(project.root)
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
    const { project } = snapshot
    if (project && from !== project.from) throw Error('Invalid project route')
    const lock = currentLock()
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
    const cache = new Map()
    for (const row of compare(
      dirs,
      from,
      targets,
      project?.only || [],
      state.managed,
      false,
      lock,
    )) {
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
        diagnostic: diagnose(row, options.env, cache),
        resolvable:
          row.status === 'conflict' && !alt && !row.collision && !!row.before?.has('SKILL.md'),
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
    if (snapshot.project) throw Error('Edit skillportage.yml to change project paths')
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
  function prepare({ version, routes, undo = false, resolve = false }) {
    check(version)
    pending = null
    const state = history()
    const lock = undo ? undefined : currentLock()
    let rows = [],
      previous,
      change
    if (undo) {
      if (state.head !== snapshot.head) throw Error('History changed. Refresh and review again.')
      ;({ rows, previous, change } = undoPlan(state))
      if (snapshot.project && change?.root !== snapshot.project.root)
        throw Error('The latest batch belongs to another scope')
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
        if (
          snapshot.project &&
          (s.agent !== snapshot.project.from || !snapshot.project.to.includes(t.id))
        )
          throw Error('Invalid project route')
        if (s.agent === t.id || overlap(s.root, t.dir))
          throw Error('Source and target share a directory')
        const k = JSON.stringify([s.agent, s.root, t.id])
        if (!groups.has(k)) groups.set(k, { s, t, names: new Set() })
        groups.get(k).names.add(s.name)
      }
      const dirs = new Map(snapshot.agents.map((a) => [a.id, a.dir]))
      for (const { s, t, names } of groups.values()) {
        const roots = new Map(dirs).set(s.agent, s.root)
        const planned = plan(roots, s.agent, [t.id], [...names], state.managed, lock)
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
          if (alternateCopy(row) && row.status !== 'blocked') {
            row.collision = true
            row.status = 'conflict'
            if (!row.notes.includes('Same name in a DeepSeek Markdown file'))
              row.notes.unshift('Same name in another skill location')
          }
        }
        rows.push(...planned)
      }
      if (resolve) {
        const [row] = rows
        if (
          routes.length !== 1 ||
          rows.length !== 1 ||
          row.status !== 'conflict' ||
          row.collision ||
          !row.before?.has('SKILL.md') ||
          !row.after
        )
          throw Error('Conflict changed. Check again.')
        row.status = 'update'
        row.notes = ['Back up the entire destination before replacing it']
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
    if (canApply) {
      if (!undo)
        change = lockChange(
          lock,
          rows.filter((r) => r.status !== 'same'),
        )
      pending = { token, rows, state, previous, change }
    }
    return { token, canApply, rows: summary(rows, true) }
  }
  function commit({ token }) {
    if (!pending || pending.token !== token)
      throw Error('Preview expired. Review the changes again.')
    const { rows, state, previous, change } = pending
    pending = null
    if (!previous) currentLock()
    const batch = apply(rows, state, previous, change)
    return { batch }
  }
  return { scan, openProject, configure, audit, prepare, commit, recentHistory }
}
