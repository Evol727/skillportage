#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs, stripVTControlCharacters } from 'node:util'
import { directories } from '../src/agents.js'
import { initProject, route } from '../src/project.js'
import { inventory, contains } from '../src/files.js'
import { check, compare, plan, summary } from '../src/plan.js'
import { apply, history, undoPlan, stateDir, recentHistory } from '../src/history.js'
import { doctor } from '../src/doctor.js'
import { projectLock, lockChange, replaceLock } from '../src/lock.js'
import { demo, report } from '../src/report.js'

const help = `SkillPortage · Local agent skill sync

  skillportage demo [--html demo.html]       Try a disposable example
  skillportage agents [--project DIR]        List presets and resolved directories
  skillportage scan [--project DIR]          Discover installed skills
  skillportage init [--project DIR]          Create skillportage.yml in the project
  skillportage check                        Read the project's skillportage.yml
  skillportage doctor [--strict]            Diagnose portability without running skills
  skillportage lock [--apply]               Initialize a lock for matching project copies
  skillportage history                      Show the last 30 active local batches
  skillportage check --project . --from codex --to claude,cursor
                                            Read-only. Exit 2 on differences or blockers
  skillportage plan --from claude --to codex,cursor [--html review.html]
  skillportage sync --from claude --to codex,cursor --only my-skill --apply
  skillportage undo [--apply]                Preview or undo the last batch across scopes

  --path ID=DIR     Override a skills root or register a custom one (repeatable)
  --project DIR     Use project paths instead of personal paths
                    Omit --from, --to and --path to use project config for check/doctor/plan/sync
  --only A,B        Limit source skills by name
  --allow-extra     Check selected source skills, permit unrelated destination skills
  --html FILE       Write an offline review to a NEW file (may contain private text)
  --json            Machine-readable summary
  --apply           Commit sync, undo or lock initialization
  --version         Show version
`

const log = (s) =>
  console.log(stripVTControlCharacters(String(s)).replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ''))

function main() {
  const string = { type: 'string' },
    bool = { type: 'boolean' }
  const { positionals, values: v } = parseArgs({
    allowPositionals: true,
    options: {
      from: string,
      to: string,
      only: string,
      project: string,
      path: { ...string, multiple: true },
      html: string,
      apply: bool,
      strict: bool,
      'allow-extra': bool,
      json: bool,
      help: { ...bool, short: 'h' },
      version: bool,
    },
  })
  const [command] = positionals
  if (v.version)
    return log(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version)
  if (!command || v.help || command === 'help') return log(help)
  if (positionals.length !== 1) throw Error('Unexpected arguments. See --help')
  const flags = {
    scan: ['project', 'path'],
    agents: ['project', 'path'],
    demo: ['html'],
    init: ['from', 'to', 'only', 'project', 'allow-extra'],
    check: ['from', 'to', 'only', 'project', 'path', 'allow-extra'],
    doctor: ['from', 'to', 'only', 'project', 'path', 'strict'],
    history: [],
    lock: ['project', 'apply'],
    plan: ['from', 'to', 'only', 'project', 'path', 'html'],
    sync: ['from', 'to', 'only', 'project', 'path', 'html', 'apply'],
    undo: ['html', 'apply'],
  }
  if (!Object.hasOwn(flags, command)) throw Error('Unknown command. See --help')
  for (const [key, val] of Object.entries(v)) {
    if (key !== 'json' && !flags[command].includes(key))
      throw Error('Unexpected --' + key + ' for ' + command)
    if (typeof val === 'string' && (!val.trim() || val.startsWith('--')))
      throw Error('Missing value for --' + key)
  }
  if (command === 'init') {
    const file = initProject(v.project, v)
    return log(v.json ? JSON.stringify({ command, file }) : 'Created ' + file)
  }
  if (command === 'scan' || command === 'agents') {
    const dirs = directories(v.project, v.path)
    const output = []
    for (const [agent, root] of dirs) {
      const entry = { agent, root }
      if (command === 'scan') {
        try {
          entry.skills = inventory(root, agent).map((s) => s.name)
          if (!entry.skills.length) continue
        } catch (err) {
          entry.error = err.message
        }
      }
      output.push(entry)
    }
    if (v.json) return log(JSON.stringify(output))
    if (!output.length) log('No skills found. Try --project . or --path custom=./skills')
    for (const e of output)
      log(e.agent.padEnd(15) + e.root + (e.skills ? '  ·  ' + e.skills.join(', ') : e.error || ''))
    return
  }
  if (command === 'history') {
    const batches = recentHistory()
    if (v.json) return log(JSON.stringify({ command, batches }))
    if (!batches.length) return log('No active sync batches.')
    for (const batch of batches) {
      log(new Date(batch.time).toISOString() + '  ' + batch.id + '  ' + (batch.project || ''))
      for (const row of batch.rows)
        log('  ' + row.name + '  ' + row.from + ' → ' + row.target + '  ' + row.dest)
    }
    return
  }
  if (command === 'doctor') {
    const result = doctor(route(v))
    if (result.blocked || (v.strict && result.review)) process.exitCode = 2
    if (v.json) return log(JSON.stringify(result))
    for (const r of result.rows) {
      log(r.status.toUpperCase().padEnd(10) + r.name + '  ' + r.from + ' → ' + r.target)
      for (const f of r.findings) log('  ' + f.level + '  ' + f.code + '  ' + f.detail)
    }
    return log('Static checks only · blocked ' + result.blocked + ' · review ' + result.review)
  }
  const { dirs, from, to, only, allowExtra, root } = ['check', 'plan', 'sync', 'lock'].includes(
    command,
  )
    ? route(v)
    : {}
  if (command === 'lock') {
    const lock = projectLock(root)
    if (lock.before !== null) throw Error('skillportage.lock already exists')
    const rows = [...compare(dirs, from, to, only, {}, !allowExtra)]
    const issues = rows.filter((r) => r.status !== 'same').length
    const applied = !!v.apply && issues === 0
    if (issues) process.exitCode = 2
    if (applied) replaceLock(lockChange(lock, rows))
    if (v.json) return log(JSON.stringify({ command, applied, issues, rows: summary(rows) }))
    return log(
      issues
        ? 'Cannot initialize lock. Run check to inspect differences.'
        : applied
          ? 'Created skillportage.lock'
          : 'Verified ' + rows.length + ' matching copies. Use lock --apply to record them.',
    )
  }
  if (command === 'check') {
    const result = check(dirs, from, to, only, allowExtra)
    if (result.issues) process.exitCode = 2
    if (v.json) return log(JSON.stringify(result))
    for (const r of result.rows) {
      if (r.status === 'same') continue
      log(
        r.status.toUpperCase().padEnd(10) +
          r.name +
          '  ' +
          r.from +
          ' → ' +
          r.target +
          '  ' +
          r.dest,
      )
      for (const note of r.notes || []) log('           ' + note)
      for (const f of r.diff)
        log('           ' + f.kind.padEnd(7) + f.file + (f.mode ? '  ' + f.mode : ''))
    }
    log('Checked ' + result.rows.length + ' · issues ' + result.issues + ' · no changes written.')
    return
  }
  const sample = command === 'demo'
  const state = sample ? null : history()
  const lock = projectLock(root)
  const { rows, previous, change } = sample
    ? { rows: demo() }
    : command === 'undo'
      ? undoPlan(state)
      : { rows: plan(dirs, from, to, only, state.managed, lock) }
  const html = v.html || (sample && 'skillportage-demo.html')
  const result = { command, applied: false, rows: summary(rows) }
  if (html) {
    const out = path.resolve(html)
    if (
      !/\.html?$/i.test(out) ||
      contains(stateDir(), out) ||
      (!sample && rows.some((r) => contains(r.dest, out) || contains(r.source, out)))
    )
      throw Error('Choose a new .html file outside skills and history')
    fs.writeFileSync(out, report(summary(rows, true), sample, command === 'undo'), {
      flag: 'wx',
      mode: 0o600,
    })
    result.report = out
    if (!v.json) log('Offline review · ' + out)
  }
  if (!v.json)
    for (const r of result.rows) {
      log(
        r.status.toUpperCase().padEnd(10) +
          r.name +
          '  ' +
          r.from +
          ' → ' +
          r.target +
          (sample ? '' : '  ' + r.dest),
      )
      for (const note of r.notes) log('           ' + note)
    }
  const blocked = rows.some((r) => ['blocked', 'conflict'].includes(r.status))
  if (blocked && !sample) process.exitCode = 2
  if (v.apply && !blocked) {
    result.batch = apply(
      rows,
      state,
      previous,
      change ||
        lockChange(
          lock,
          rows.filter((r) => r.status !== 'same'),
        ),
    )
    result.applied = Boolean(result.batch)
  }
  if (v.json) return log(JSON.stringify(result))
  if (sample) log('Demo · No personal skills read or changed.')
  else if (blocked) log('No changes · resolve issues or narrow --only / --to.')
  else if (!v.apply)
    log('Preview · no changes. Use ' + (previous ? 'undo' : 'sync') + ' with --apply to commit.')
  else log(result.applied ? (previous ? 'Undid ' : 'Applied ') + result.batch : 'Already in sync.')
}

try {
  main()
} catch (e) {
  const message = stripVTControlCharacters(e.message)
  console.error(
    process.argv.includes('--json')
      ? JSON.stringify({ error: message })
      : 'SkillPortage · ' + message,
  )
  process.exitCode = 1
}
