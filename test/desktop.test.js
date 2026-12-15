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
import { populate } from '../desktop/sample.js'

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
