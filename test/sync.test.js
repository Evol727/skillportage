import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { parse } from 'yaml'
import { directories, agents } from '../src/agents.js'
import { plan, summary } from '../src/plan.js'
import { apply, history, undoPlan } from '../src/history.js'
import { demo, report } from '../src/report.js'
import { hash, readTree } from '../src/files.js'

const cli = fileURLToPath(new URL('../bin/skillportage.js', import.meta.url))
const md = (extra = '', body = 'Check inputs.', name = 'audit') =>
  '---\nname: ' + name + '\ndescription: Check the plan.\n' + extra + '---\n' + body + '\n'
const manual = 'disable-model-invocation: true\n'

function sandbox(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'skillportage-test-'))
  const dirs = directories(root)
  const state = process.env.SKILLPORTAGE_STATE_DIR
  process.env.SKILLPORTAGE_STATE_DIR = path.join(root, 'history')
  t.after(() => {
    if (state === undefined) delete process.env.SKILLPORTAGE_STATE_DIR
    else process.env.SKILLPORTAGE_STATE_DIR = state
    fs.rmSync(root, { recursive: true })
  })
  function file(agent, key = 'SKILL.md', name = 'audit') {
    return path.join(dirs.get(agent), name, key)
  }
  function put(agent, text, key, name) {
    const f = file(agent, key, name)
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, text)
    return f
  }
  put('claude', md())
  const run = (...args) =>
    spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' })
  const batch = (...targets) => plan(dirs, 'claude', targets, [], history().managed)
  function commit(...targets) {
    return apply(batch(...targets), history())
  }
  function undo() {
    const state = history()
    const { rows, previous } = undoPlan(state)
    return apply(rows, state, previous)
  }
  return { root, dirs, file, put, run, batch, commit, undo }
}

test('personal paths follow CODEX_HOME and DSH_HOME without changing project presets', (t) => {
  const { root } = sandbox(t)
  const env = { CODEX_HOME: path.join(root, 'code'), DSH_HOME: path.join(root, 'harness') }
  const native = path.join(env.CODEX_HOME, 'skills')
  fs.mkdirSync(native, { recursive: true })
  const personal = directories(null, [], root, env)
  assert.equal(personal.get('codex'), native)
  assert.equal(personal.get('deepseek'), path.join(env.DSH_HOME, 'skills'))
  assert.equal(directories(root, [], root, env).get('codex'), path.join(root, '.agents/skills'))
  fs.mkdirSync(path.join(root, '.agents/skills'), { recursive: true })
  assert.equal(directories(null, [], root, env).get('codex'), path.join(root, '.agents/skills'))
  assert.equal(
    directories(null, ['codex=~/manual'], root, env).get('codex'),
    path.join(root, 'manual'),
  )
})
test('Harness single-file skills round-trip manual invocation and reject stale input', (t) => {
  const { root, dirs, put, run, file } = sandbox(t)
  const single = path.join(dirs.get('deepseek'), 'audit.md')
  put('deepseek', md(), 'SKILL.md', 'ignored/nested')
  fs.writeFileSync(single, md(manual))
  const scan = JSON.parse(run('scan', '--project', root, '--json').stdout)
  assert.deepEqual(scan.find((s) => s.agent === 'deepseek').skills, ['audit'])
  const fromHarness = () => plan(dirs, 'deepseek', ['codex'], [])
  const stale = fromHarness()
  fs.writeFileSync(single, md(manual, 'Updated'))
  assert.throws(() => apply(stale, history()), /Source changed/)
  apply(fromHarness(), history())
  assert.match(
    fs.readFileSync(file('codex', 'agents/openai.yaml'), 'utf8'),
    /allow_implicit_invocation: false/,
  )
  const dest = new Map(dirs).set('deepseek', path.join(root, 'fresh'))
  const back = plan(dest, 'codex', ['deepseek'], [])
  assert.match(back[0].after.get('SKILL.md').data.toString(), /disable-model-invocation: true/)
  assert.equal(plan(dirs, 'codex', ['deepseek'], [])[0].status, 'conflict')
  fs.mkdirSync(dest.get('deepseek'))
  fs.writeFileSync(path.join(dest.get('deepseek'), 'audit.md'), 'new file')
  assert.throws(() => apply(back, history()), /Destination changed/)
})
test('Harness invocation flags stay restricted across formats', (t) => {
  const { dirs, put } = sandbox(t)
  const exportTo = (target) => plan(dirs, 'deepseek', [target], [])[0]
  put('deepseek', md('disable-model-invocation: "YES"\n'))
  assert.match(
    exportTo('codex').after.get('agents/openai.yaml').data.toString(),
    /allow_implicit_invocation: false/,
  )
  assert.equal(exportTo('gemini').status, 'blocked')
  put('deepseek', md('user-invocable: off\n'))
  assert.equal(exportTo('codex').status, 'blocked')
  assert.match(exportTo('claude').after.get('SKILL.md').data.toString(), /user-invocable: false/)
  put('deepseek', md('user-invocable: [yes]\n'))
  assert.equal(exportTo('claude').status, 'blocked')
})
test('DeepSeek duplicate files, links and system targets cannot be synced', (t) => {
  const { dirs, put } = sandbox(t)
  const source = put('deepseek', md())
  const single = path.join(dirs.get('deepseek'), 'audit.md')
  fs.writeFileSync(single, md())
  assert.ok(plan(dirs, 'deepseek', ['cursor'], []).every((r) => r.status === 'blocked'))
  fs.linkSync(source, path.join(dirs.get('deepseek'), 'linked.md'))
  assert.match(plan(dirs, 'deepseek', ['codex'], ['linked'])[0].notes[0], /hard-linked/)
  dirs.set('codex', path.join(dirs.get('codex-legacy'), '.system'))
  assert.equal(plan(dirs, 'claude', ['codex'], [])[0].status, 'blocked')
})
test('every preset accepts a portable skill in an isolated directory', (t) => {
  const { dirs, root } = sandbox(t)
  const source = path.join(root, 'isolated')
  fs.cpSync(dirs.get('claude'), source, { recursive: true })
  dirs.set('custom', source)
  for (const agent of Object.keys(agents)) {
    const [row] = plan(dirs, 'custom', [agent], [])
    assert.equal(row.status, agent === 'claude' ? 'same' : 'create', agent)
  }
})
test('manual Claude skill retains the body and becomes explicit in Codex', (t) => {
  const { put, commit, file } = sandbox(t)
  const body = 'Use the attached template.\r\n第二行。'
  put('claude', md(manual + 'model: sonnet\n', body))
  put('claude', 'interface:\n  display_name: Audit\n', 'agents/openai.yaml')
  commit('codex', 'cursor')
  const text = fs.readFileSync(file('codex'), 'utf8')
  assert.ok(text.endsWith(body + '\n'))
  assert.doesNotMatch(text, /disable-model|model: sonnet/)
  const config = parse(fs.readFileSync(file('codex', 'agents/openai.yaml'), 'utf8'))
  assert.equal(config.policy.allow_implicit_invocation, false)
  assert.equal(config.interface.display_name, 'Audit')
  assert.match(fs.readFileSync(file('cursor'), 'utf8'), /disable-model-invocation: true/)
})
test('Codex policy maps back into a slash command', (t) => {
  const { put, dirs } = sandbox(t)
  put('codex', md())
  put('codex', 'policy:\n  allow_implicit_invocation: false\n', 'agents/openai.yaml')
  const [row] = plan(dirs, 'codex', ['cursor'], [])
  assert.match(row.after.get('SKILL.md').data.toString(), /disable-model-invocation: true/)
})
test('an unsupported manual-only policy stops even valid targets', (t) => {
  const { put, commit, file } = sandbox(t)
  put('claude', md(manual))
  assert.throws(() => commit('codex', 'gemini'), /Batch stopped/)
  assert.equal(fs.existsSync(file('codex')), false)
  assert.equal(history().head, null)
})
test('identical unmanaged skill stays unowned', (t) => {
  const { put, commit, batch } = sandbox(t)
  put('codex', md())
  assert.equal(commit('codex'), undefined)
  put('claude', md('', 'New'))
  assert.equal(batch('codex')[0].status, 'conflict')
})
test('managed update tracks binary assets, removals and two undo steps', (t) => {
  const { put, commit, undo, batch, dirs, file } = sandbox(t)
  const asset = put('claude', Buffer.from([0, 255, 2]), 'assets/data.bin')
  const script = put('claude', 'echo hello', 'scripts/hello.sh')
  fs.chmodSync(script, 0o755)
  const first = commit('codex', 'cursor')
  assert.ok(first)
  assert.equal(commit('codex', 'cursor'), undefined)
  const digest = hash(readTree(path.join(dirs.get('claude'), 'audit')))
  fs.unlinkSync(asset)
  put('claude', md('', 'Changed'))
  assert.equal(batch('codex')[0].status, 'update')
  commit('codex', 'cursor')
  assert.equal(fs.existsSync(file('cursor', 'assets/data.bin')), false)
  undo()
  for (const agent of ['codex', 'cursor'])
    assert.equal(hash(readTree(path.join(dirs.get(agent), 'audit'))), digest)
  assert.equal(undo(), first)
  assert.equal(history().head, null)
  assert.equal(fs.existsSync(file('codex')), false)
})
test('editing the destination prevents sync and undo', (t) => {
  const { put, commit, undo, file } = sandbox(t)
  commit('codex', 'cursor')
  put('cursor', 'Do not lose me')
  assert.throws(() => commit('codex', 'cursor'), /Batch stopped/)
  assert.throws(undo, /Batch stopped/)
  assert.equal(fs.readFileSync(file('cursor'), 'utf8'), 'Do not lose me')
  assert.ok(fs.existsSync(file('codex')))
})
test('a missing managed destination is a conflict', (t) => {
  const { commit, batch, file } = sandbox(t)
  commit('codex')
  fs.rmSync(path.dirname(file('codex')), { recursive: true })
  assert.equal(batch('codex')[0].status, 'conflict')
})
test('a stale plan cannot clobber a newly created file', (t) => {
  const { batch, put, file } = sandbox(t)
  const rows = batch('codex', 'cursor')
  put('cursor', 'local')
  assert.throws(() => apply(rows, history()), /Destination changed/)
  assert.equal(fs.existsSync(file('codex')), false)
})
test('rollback after a second target fails staging', (t) => {
  const { batch, file } = sandbox(t)
  const rows = batch('codex', 'cursor')
  rows[1].after.set('../escape', { data: Buffer.from('unsafe'), exec: false })
  assert.throws(() => apply(rows, history()), /Unsafe file/)
  assert.equal(fs.existsSync(file('codex')), false)
  assert.equal(history().head, null)
})
test('overlapping presets and nested custom paths are rejected', (t) => {
  const { batch, dirs } = sandbox(t)
  assert.throws(() => batch('codex', 'cline'), /Overlapping/)
  dirs.set('sub', path.join(dirs.get('claude'), 'sub'))
  assert.throws(() => batch('sub'), /Overlapping/)
})
test('links inside a skill never get traversed', (t) => {
  const { file, batch, root } = sandbox(t)
  fs.symlinkSync(root, file('claude', 'escape'), 'junction')
  assert.equal(batch('cursor')[0].status, 'blocked')
})
test('sensitive files, hidden commands and inconsistent YAML fail closed', (t) => {
  const { put, batch } = sandbox(t)
  for (const text of [
    'oops',
    md('name: audit\n'),
    md('hooks: {}\n'),
    md('', '!\x60date\x60'),
    md('', '$ARGUMENTS'),
    md('user-invocable: false\n'),
    md('disable-model-invocation: "false"\n'),
    md('', '', 'other'),
  ]) {
    put('claude', text)
    assert.equal(batch('codex')[0].status, 'blocked', text)
  }
  put('claude', md())
  put('claude', 'dummy', '.env.local')
  assert.equal(batch('codex')[0].status, 'blocked')
})
test('folder fallback and multiline description survive normalization', (t) => {
  const { put, batch } = sandbox(t)
  put('claude', '---\r\ndescription: >-\r\n  First\r\n  second\r\n---\r\nBody')
  const [r] = batch('codex')
  assert.match(r.after.get('SKILL.md').data.toString(), /name: audit/)
})
test('category collisions block both sources', (t) => {
  const { dirs, batch } = sandbox(t)
  fs.cpSync(
    path.join(dirs.get('claude'), 'audit'),
    path.join(dirs.get('claude'), 'writing/audit'),
    { recursive: true },
  )
  assert.deepEqual(
    batch('cursor').map((r) => r.status),
    ['blocked', 'blocked'],
  )
})
test('an offline report escapes markup and omits local demo paths', (t) => {
  const { put, batch, root } = sandbox(t)
  put('claude', md('', '</script><img id="injected">'))
  const html = report(summary(batch('codex'), true), false, false)
  assert.equal(html.match(/<\/script>/g).length, 1)
  assert.ok(!html.includes('<img id='))
  const d = report(summary(demo(), true), true, false)
  assert.ok(!d.includes(root))
  assert.ok(!d.includes('portage-demo-'))
  assert.match(d, /allow_implicit_invocation/)
})
test('CLI defaults to dry-run, accepts spaces, returns JSON and refuses report overwrite', (t) => {
  const { run, root } = sandbox(t)
  const args = [
    '--project',
    '.',
    '--from',
    'claude',
    '--to',
    'local',
    '--path',
    'local=custom user',
    '--only',
    'audit',
    '--json',
  ]
  const preview = run('sync', ...args, '--html', 'plan.html')
  assert.equal(preview.status, 0, preview.stderr)
  assert.equal(JSON.parse(preview.stdout).rows[0].status, 'create')
  const out = path.join(root, 'custom user/audit/SKILL.md')
  assert.equal(fs.existsSync(out), false)
  assert.equal(run('plan', ...args, '--html', 'plan.html').status, 1)
  assert.equal(run('plan', ...args, '--apply').status, 1)
  assert.equal(run('sync', ...args, '--apply').status, 0)
  assert.equal(fs.existsSync(out), true)
  assert.equal(run('undo', '--apply').status, 0)
  assert.equal(fs.existsSync(out), false)
})
test('CLI returns 2 on conflicting targets, 1 on bad selection', (t) => {
  const { run, put } = sandbox(t)
  put('codex', 'local')
  const args = ['plan', '--project', '.', '--from', 'claude', '--to', 'codex']
  assert.equal(run(...args).status, 2)
  assert.equal(run(...args, '--only', 'oops').status, 1)
  assert.equal(run(...args, '--to', 'oops').status, 1)
})
