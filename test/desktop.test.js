import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  realpathSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  readFileSync,
  rmSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { service } from '../desktop/service.js'
import { catalog, discover } from '../desktop/discover.js'
import { populate, populateAudit } from '../desktop/sample.js'

function workspace(t, demo = true) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'portage-ui-test-'))
  const home = join(root, 'home'),
    settings = join(root, 'state')
  mkdirSync(home)
  const old = process.env.SKILLPORTAGE_STATE_DIR
  process.env.SKILLPORTAGE_STATE_DIR = settings
  t.after(() => {
    if (old === undefined) delete process.env.SKILLPORTAGE_STATE_DIR
    else process.env.SKILLPORTAGE_STATE_DIR = old
    rmSync(root, { recursive: true })
  })
  if (demo) populate(home)
  const api = service({ home, env: {} })
  const get = (d, id) => d.agents.find((a) => a.id === id)
  const route = (scan, name, agent, target) => ({
    source: scan.skills.find((s) => s.name === name && s.agent === agent).key,
    target,
  })
  return { api, home, root, settings, get, route }
}

test('clean home does not manufacture agents, state or personal folders', (t) => {
  const { home, api, settings } = workspace(t, false)
  const scan = api.scan()
  assert.equal(scan.agents.length, 0)
  assert.equal(scan.available.length, Object.keys(catalog).length)
  assert.ok(!existsSync(settings))
  assert.ok(!existsSync(join(home, '.agents')))
})
test('conflict resolution requires a fresh single-copy preview and restores all local files on undo', (t) => {
  const { api, home, route } = workspace(t)
  const scan = api.scan()
  const target = join(home, '.cursor/skills/api-review')
  const local = join(target, 'local.txt')
  const old = readFileSync(join(target, 'SKILL.md'), 'utf8')
  writeFileSync(local, 'user copy')
  const request = { version: scan.version, routes: [route(scan, 'api-review', 'claude', 'cursor')] }
  assert.equal(api.prepare(request).canApply, false)
  const takeover = () => api.prepare({ ...request, resolve: true })
  const stale = takeover()
  assert.ok(stale.rows[0].diff.find((f) => f.file === 'SKILL.md').lines)
  writeFileSync(local, 'revised')
  assert.throws(() => api.commit(stale), /Destination changed/)
  assert.throws(
    () =>
      api.prepare({
        ...request,
        resolve: true,
        routes: [...request.routes, route(scan, 'brief', 'claude', 'codex')],
      }),
    /Conflict changed/,
  )
  api.commit(takeover())
  assert.ok(!existsSync(local))
  assert.equal(api.recentHistory().length, 1)
  api.commit(api.prepare({ version: api.scan().version, undo: true }))
  assert.equal(readFileSync(local, 'utf8'), 'revised')
  assert.equal(readFileSync(join(target, 'SKILL.md'), 'utf8'), old)
  assert.equal(api.recentHistory().length, 0)
})
test('desktop project respects configured routes and rechecks lock and config before writing', (t) => {
  const { api, home, root, route } = workspace(t)
  const file = join(home, 'skillportage.yml')
  const config = 'from: claude\nto: [cursor]\nonly: [brief]\n'
  writeFileSync(file, config)
  const scan = api.openProject({ root: home })
  assert.deepEqual(
    scan.agents.map((a) => a.id),
    ['claude', 'cursor'],
  )
  assert.equal(scan.skills.length, 1)
  assert.throws(() => api.audit({ version: scan.version, from: 'cursor' }), /Invalid project route/)
  const { cells } = api.audit({ version: scan.version, from: 'claude' })
  assert.equal(cells.length, 1)
  const preview = () =>
    api.prepare({ version: scan.version, routes: [route(scan, 'brief', 'claude', 'cursor')] })
  const old = preview()
  writeFileSync(file, 'from: claude\nto: [codex]\n')
  assert.throws(() => api.commit(old), /Scan changed/)
  writeFileSync(file, config)
  const stale = preview()
  writeFileSync(join(home, 'skillportage.lock'), '{"version":1,"copies":[]}')
  assert.throws(() => api.commit(stale), /lock changed/)
  assert.ok(!existsSync(join(home, '.cursor/skills/brief')))
  api.commit(preview())
  assert.equal(api.scan().project.root, home)
  assert.equal(api.openProject({ root: null }).project, undefined)
  assert.throws(
    () => service({ home, env: {}, restrictToHome: true }).openProject({ root, init: true }),
    /local project/,
  )
})
test('desktop audit is read-only, identifies safe fixes and protects edited copies', (t) => {
  const { api, home, settings, route } = workspace(t)
  const initial = api.scan()
  const first = api.audit({ version: initial.version, from: 'claude' })
  assert.ok(!existsSync(settings))
  const find = (scan, report, name, target) => {
    const key = route(scan, name, 'claude', target).source
    return report.cells.find((r) => r.source === key && r.target === target)
  }
  assert.equal(find(initial, first, 'api-review', 'cursor').status, 'conflict')
  assert.equal(find(initial, first, 'brief', 'gemini').status, 'blocked')
  assert.equal(find(initial, first, 'brief', 'codex').status, 'create')
  assert.ok(!JSON.stringify(first).includes('Draft a one-page project brief.'))
  const routes = [
    route(initial, 'brief', 'claude', 'codex'),
    route(initial, 'brief', 'claude', 'cursor'),
  ]
  api.commit(api.prepare({ version: initial.version, routes }))
  const scan = api.scan()
  const report = () => api.audit({ version: scan.version, from: 'claude' })
  assert.equal(find(scan, report(), 'brief', 'codex').status, 'same')
  writeFileSync(join(home, '.claude/skills/brief/new.txt'), 'private contents')
  writeFileSync(join(home, '.cursor/skills/brief/user.txt'), 'user edits')
  const changed = report()
  const update = find(scan, changed, 'brief', 'codex')
  assert.equal(update.status, 'update')
  assert.deepEqual(
    update.diff.map((d) => d.file),
    ['new.txt'],
  )
  assert.equal(find(scan, changed, 'brief', 'cursor').status, 'conflict')
  assert.ok(!JSON.stringify(changed).includes('private contents'))
  assert.ok(!existsSync(join(home, '.agents/skills/brief/new.txt')))
  assert.throws(() => api.audit({ version: initial.version, from: 'claude' }), /Scan changed/)
  assert.throws(() => api.audit({ version: scan.version, from: 'unknown' }), /personal skills/)
  const repair = api.prepare({ version: scan.version, routes: [update] })
  assert.equal(repair.rows[0].status, 'update')
  assert.ok(api.commit(repair))
  assert.ok(existsSync(join(home, '.agents/skills/brief/new.txt')))
  assert.equal(find(scan, report(), 'brief', 'codex').status, 'same')
})
test('desktop audit groups shared roots and keeps shared skills out of repairs', (t) => {
  const { api, home, route } = workspace(t)
  const scan = api.configure({
    version: api.scan().version,
    id: 'other',
    dir: join(home, '.agents/skills'),
  })
  const result = api.audit({ version: scan.version, from: 'codex' })
  assert.ok(result.shared.some((s) => s.id === 'other' && s.owner === 'codex'))
  const r = route(scan, 'data-report', 'codex', 'deepseek')
  assert.equal(
    result.cells.find((c) => c.source === r.source && c.target === r.target).status,
    'shared',
  )
})
test('the isolated demo has matches, updates, missing, conflicting and blocked skills', (t) => {
  const { home, api } = workspace(t)
  assert.throws(() => populateAudit(home), /isolated/)
  process.env.SKILLPORTAGE_STATE_DIR = join(home, 'state')
  populateAudit(home)
  const { version } = api.scan()
  const { cells } = api.audit({ version, from: 'claude' })
  for (const status of ['same', 'update', 'create', 'conflict', 'blocked'])
    assert.ok(
      cells.some((c) => c.status === status),
      status,
    )
})
test('CLI and application traces are independent of the skills folder', (t) => {
  const { home, get } = workspace(t, false)
  const bin = join(home, 'bin'),
    app = join(home, 'apps')
  mkdirSync(bin)
  writeFileSync(join(bin, 'claude.cmd'), 'not an executable')
  mkdirSync(join(app, 'Cursor'), { recursive: true })
  const scan = discover({}, { home, env: { PATH: bin, APPDATA: app } })
  assert.deepEqual(get(scan, 'claude').signals, ['cli'])
  assert.deepEqual(get(scan, 'cursor').signals, ['app'])
  assert.equal(get(scan, 'cursor').status, 'missing')
})
test('system, built-in and plugin sources remain separate from personal roots', (t) => {
  const { home, api, get } = workspace(t)
  const path = join(home, '.codex/skills/.system/check')
  mkdirSync(path, { recursive: true })
  writeFileSync(join(path, 'SKILL.md'), '---\nname: check\ndescription: Inspect\n---\n')
  const scan = api.scan()
  assert.equal(get(scan, 'codex').count, 1)
  assert.equal(get(scan, 'codex').extra, 2)
  assert.equal(scan.skills.find((s) => s.name === 'markdown').kind, 'plugin')
  assert.equal(scan.skills.find((s) => s.name === 'code-review').kind, 'builtin')
  assert.equal(get(scan, 'openclaw').status, 'missing')
  assert.throws(
    () =>
      api.configure({
        version: scan.version,
        id: 'other',
        dir: join(home, '.cursor/skills-cursor'),
      }),
    /read-only/,
  )
})
test('Windows Hermes location and explicit override are recognized', (t) => {
  const { home, get } = workspace(t, false)
  const app = join(home, 'apps'),
    hermes = join(app, 'hermes/skills')
  mkdirSync(hermes, { recursive: true })
  assert.equal(get(discover({}, { home, env: { LOCALAPPDATA: app } }), 'hermes').dir, hermes)
  const alt = join(home, 'custom')
  mkdirSync(alt)
  assert.equal(
    get(discover({}, { home, env: { LOCALAPPDATA: app, HERMES_HOME: alt } }), 'hermes').dir,
    join(alt, 'skills'),
  )
})
test('missing path can be acknowledged, persisted and reset without writing skills', (t) => {
  const { api, home, get } = workspace(t, false)
  const { version } = api.scan()
  const dir = join(home, '.agents/skills')
  const changed = api.configure({ version, id: 'codex', dir })
  assert.equal(get(changed, 'codex').status, 'planned')
  assert.ok(!existsSync(dir))
  const next = service({ home, env: {} }).scan()
  assert.equal(get(next, 'codex').dir, dir)
  assert.throws(() => api.configure({ version, id: 'codex', reset: true }), /Scan changed/)
  assert.ok(!get(api.configure({ version: changed.version, id: 'codex', reset: true }), 'codex'))
})
test('manual roots reject invalid IDs, misplaced or overbroad directories', (t) => {
  const { api, home } = workspace(t)
  const { version } = api.scan()
  const save = (dir, id = 'local') => api.configure({ version, id, dir })
  assert.throws(() => save(home), /dedicated/)
  assert.throws(() => save('relative'), /absolute/)
  assert.throws(() => save(join(home, '.claude/skills/brief')), /parent folder/)
  assert.throws(() => save(home, 'constructor'), /lowercase/)
  const dir = join(home, 'my skills')
  mkdirSync(dir)
  assert.ok(save(dir).agents.some((a) => a.id === 'local' && a.custom))
})
test('multiple sources and targets share one preview and one undo', (t) => {
  const { api, home, route } = workspace(t)
  const scan = api.scan()
  const { version } = scan
  const routes = [
    route(scan, 'brief', 'claude', 'codex'),
    route(scan, 'brief', 'claude', 'cursor'),
    route(scan, 'data-report', 'codex', 'claude'),
  ]
  const p = api.prepare({ version, routes })
  assert.ok(p.canApply)
  assert.equal(p.rows.length, 3)
  const file = join(home, '.agents/skills/brief/agents/openai.yaml')
  assert.equal(existsSync(file), false)
  api.commit({ token: p.token })
  assert.match(readFileSync(file, 'utf8'), /allow_implicit_invocation: false/)
  assert.throws(() => api.commit({ token: p.token }), /expired/)
  const now = api.scan()
  assert.ok(now.skills.some((s) => s.name === 'brief' && s.agent === 'codex' && s.managed))
  const undo = api.prepare({ version: now.version, undo: true })
  assert.equal(undo.rows.length, 3)
  api.commit(undo)
  assert.equal(existsSync(file), false)
  assert.equal(api.scan().head, null)
})
test('blocked mappings, stale previews and target edits fail closed', (t) => {
  const { api, home, route } = workspace(t)
  const scan = api.scan()
  const { version } = scan
  const routes = [route(scan, 'brief', 'claude', 'codex')]
  const good = api.prepare({ version, routes })
  const bad = api.prepare({
    version,
    routes: [...routes, route(scan, 'brief', 'claude', 'gemini')],
  })
  assert.ok(!bad.canApply)
  assert.throws(() => api.commit(good), /expired/)
  assert.throws(() => api.commit(bad), /expired/)
  const p = api.prepare({ version, routes })
  mkdirSync(join(home, '.agents/skills/brief'))
  assert.throws(() => api.commit(p), /Destination changed/)
})
test('shared roots never get two writes to the same skill in a batch', (t) => {
  const { api, home, route } = workspace(t)
  const d = api.configure({
    version: api.scan().version,
    id: 'shared',
    dir: join(home, '.agents/skills'),
  })
  assert.throws(
    () =>
      api.prepare({
        version: d.version,
        routes: ['shared', 'codex'].map((a) => route(d, 'design-check', 'gemini', a)),
      }),
    /overlapping/,
  )
})
test('a skill already present in a category blocks a second flat copy', (t) => {
  const { api, home, route } = workspace(t)
  const dir = join(home, '.hermes/skills/design/design-check')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'SKILL.md'), 'existing')
  const scan = api.scan()
  const p = api.prepare({
    version: scan.version,
    routes: [route(scan, 'design-check', 'gemini', 'hermes')],
  })
  assert.equal(p.rows[0].status, 'conflict')
  assert.equal(p.canApply, false)
})
test('a plugin skill can be previewed with a runtime warning', (t) => {
  const { api, route } = workspace(t)
  const d = api.scan()
  const p = api.prepare({ version: d.version, routes: [route(d, 'markdown', 'codex', 'cursor')] })
  assert.equal(p.canApply, true)
  assert.match(p.rows[0].notes.join(' '), /dependencies/)
})

test('Codex detects a system-only skills folder, protects it and accepts its parent', (t) => {
  const { home, api, get } = workspace(t, false)
  const native = join(home, '.codex/skills')
  const system = join(native, '.system')
  mkdirSync(join(system, 'review'), { recursive: true })
  writeFileSync(join(system, 'review/SKILL.md'), '---\nname: review\ndescription: test\n---\n')
  const scan = api.scan()
  const codex = get(scan, 'codex')
  assert.equal(codex.dir, native)
  assert.equal(codex.status, 'ready')
  assert.equal(codex.count, 0)
  assert.equal(codex.extra, 1)
  assert.equal(scan.skills[0].kind, 'builtin')
  for (const dir of [system, join(system, 'another'), join(home, '.codex/plugins/cache/other')])
    assert.throws(() => api.configure({ version: scan.version, id: 'codex', dir }), /read-only/)
  mkdirSync(join(home, '.agents/skills'), { recursive: true })
  const next = api.scan()
  assert.equal(get(next, 'codex').dir, join(home, '.agents/skills'))
  const custom = api.configure({ version: next.version, id: 'codex', dir: native })
  assert.equal(get(custom, 'codex').dir, native)
  assert.equal(custom.skills.length, 1)
})
test('DeepSeek Harness is recognized off PATH and the missing folder waits for confirmation', (t) => {
  const { home, get, route } = workspace(t, false)
  const apps = join(home, 'apps')
  const install = join(apps, 'DeepSeek Harness')
  mkdirSync(join(install, 'resources'), { recursive: true })
  const exe = join(install, 'DeepSeek Harness.exe')
  writeFileSync(exe, 'never run')
  const folder = (key, child) => ({ files: { [key]: child } })
  const manifest = [
    'dsh',
    'node_modules',
    '@deepseek-ai',
    'test-package',
    'skills',
    'example',
    'SKILL.md',
  ].reduceRight((tree, key) => folder(key, tree), { size: 1 })
  const json = Buffer.from(JSON.stringify(manifest))
  const header = Buffer.alloc(16)
  header.writeUInt32LE(json.length, 12)
  writeFileSync(join(install, 'resources/app.asar'), Buffer.concat([header, json]))
  const native = join(home, 'codex-home/skills/check')
  mkdirSync(native, { recursive: true })
  writeFileSync(join(native, 'SKILL.md'), '---\nname: check\ndescription: Check\n---\n')
  const env = {
    ProgramFiles: apps,
    CODEX_HOME: join(home, 'codex-home'),
    DSH_HOME: join(home, 'harness'),
  }
  const api = service({ home, env })
  const scan = api.scan()
  const harness = get(scan, 'deepseek')
  assert.equal(harness.label, 'DeepSeek Harness')
  assert.equal(harness.executable, exe)
  assert.equal(harness.status, 'planned')
  assert.equal(harness.dir, join(env.DSH_HOME, 'skills'))
  assert.equal(harness.extra, 1)
  assert.equal(scan.skills.find((s) => s.name === 'example').kind, 'embedded')
  assert.throws(
    () =>
      api.prepare({ version: scan.version, routes: [route(scan, 'example', 'deepseek', 'codex')] }),
    /selected skill/,
  )
  const plan = api.prepare({
    version: scan.version,
    routes: [route(scan, 'check', 'codex', 'deepseek')],
  })
  assert.match(plan.rows[0].notes.join(' '), /confirmation/)
  assert.ok(!existsSync(harness.dir))
  api.commit(plan)
  const target = join(harness.dir, 'check/SKILL.md')
  assert.ok(existsSync(target))
  const next = api.scan()
  assert.equal(get(next, 'deepseek').status, 'ready')
  api.commit(api.prepare({ version: next.version, undo: true }))
  assert.ok(!existsSync(target))
})
test('shared Harness roots show up for both agents without permitting duplicate writes', (t) => {
  const { api, home, get, route } = workspace(t)
  const scan = api.scan()
  assert.deepEqual(get(scan, 'codex').shared, ['DeepSeek Harness'])
  assert.equal(
    scan.skills.find((s) => s.agent === 'deepseek' && s.name === 'data-report').kind,
    'shared',
  )
  assert.throws(
    () =>
      api.prepare({
        version: scan.version,
        routes: [route(scan, 'data-report', 'deepseek', 'codex')],
      }),
    /share a directory/,
  )
  const p = api.prepare({
    version: scan.version,
    routes: [route(scan, 'data-report', 'codex', 'deepseek')],
  })
  assert.equal(p.canApply, false)
  const root = join(home, 'other/skills')
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, 'only-here.md'), '---\nname: only-here\ndescription: Other\n---\n')
  const changed = discover({}, { home, env: { DSH_AGENTS_HOME: join(home, 'other') } })
  assert.equal(get(changed, 'codex').shared.length, 0)
  assert.equal(changed.skills.find((s) => s.name === 'only-here').kind, 'shared')
})
test('two independent traces allow planning while a single uncertain trace still prompts', (t) => {
  const { home, get } = workspace(t, false)
  const apps = join(home, 'apps')
  mkdirSync(join(apps, 'Cursor'), { recursive: true })
  mkdirSync(join(home, '.cursor'))
  mkdirSync(join(home, '.gemini'))
  const scan = discover({}, { home, env: { APPDATA: apps } })
  assert.equal(get(scan, 'cursor').status, 'planned')
  assert.equal(get(scan, 'gemini').status, 'missing')
  assert.ok(!existsSync(join(home, '.cursor/skills')))
})
