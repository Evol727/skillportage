import fs from 'node:fs'
import path from 'node:path'
import { parseDocument, stringify } from 'yaml'
import { directories } from './agents.js'
import { checkName, contains, guard, stat } from './files.js'
import { select } from './plan.js'

const filename = 'skillportage.yml'
const mapping = (value) => value && Object.getPrototypeOf(value) === Object.prototype
const id = (s) => typeof s === 'string' && /^[a-z][a-z0-9-]*$/.test(s)
const list = (s) => (s ? s.split(',').map((v) => v.trim()) : [])

function validate(root, config) {
  const fields = ['from', 'to', 'only', 'paths', 'allow-extra']
  if (!mapping(config)) throw Error('Expected a mapping in ' + filename)
  for (const key of Object.keys(config))
    if (!fields.includes(key)) throw Error('Unknown key in ' + filename + ': ' + key)
  const { from, to, only = [], paths = {}, 'allow-extra': allowExtra = false } = config
  if (!id(from) || !Array.isArray(to) || !to.length || !to.every(id))
    throw Error('Expected from and a non-empty to list in ' + filename)
  if (new Set(to).size !== to.length) throw Error('Duplicate target in ' + filename)
  if (typeof allowExtra !== 'boolean') throw Error('allow-extra must be true or false')
  if (!Array.isArray(only) || (config.only !== undefined && !only.length))
    throw Error('Expected a non-empty only list in ' + filename)
  for (const name of only) {
    if (typeof name !== 'string') throw Error('Invalid skill name in ' + filename)
    checkName(name)
  }
  if (!mapping(paths)) throw Error('Expected a paths mapping in ' + filename)
  const dirs = directories(root)
  for (const [agent, value] of Object.entries(paths)) {
    if (
      !id(agent) ||
      typeof value !== 'string' ||
      !value.trim() ||
      path.win32.isAbsolute(value) ||
      /[:\x00-\x1f]/.test(value) ||
      value
        .split(/[\\/]/)
        .some(
          (part) =>
            /^(?:~|\.\.|\.git|\.skillportage)$/i.test(part) || (/[. ]$/.test(part) && part !== '.'),
        )
    )
      throw Error('Use a project-relative skills directory for ' + agent)
    const dir = path.resolve(root, value.replaceAll('\\', '/'))
    if (!contains(root, dir) || dir === root)
      throw Error('Choose a skills directory inside the project')
    dirs.set(agent, dir)
  }
  select(dirs, from, to)
  return { dirs, from, to, only, allowExtra, root }
}

export function initProject(project, options) {
  const root = path.resolve(project || '.')
  if (!guard(root)) throw Error('Project directory not found')
  const file = path.join(root, filename)
  const config = { from: options.from || 'codex', to: list(options.to || 'claude,cursor') }
  if (options.only) config.only = list(options.only)
  if (options['allow-extra']) config['allow-extra'] = true
  validate(root, config)
  if (stat(file)) throw Error(filename + ' already exists')
  fs.writeFileSync(file, stringify(config), { flag: 'wx', mode: 0o600 })
  return file
}

// Explicit routes preserve the CLI's existing personal/project defaults. A route
// supplied by a repository always stays in that project, even for sync --apply.
export function route(options) {
  const only = list(options.only)
  if (options.from || options.to || options.path?.length) {
    return {
      dirs: directories(options.project, options.path),
      from: options.from,
      to: list(options.to),
      only,
      allowExtra: options['allow-extra'] || false,
    }
  }
  const root = path.resolve(options.project || '.')
  const file = path.join(root, filename)
  const info = guard(root) && stat(file)
  if (!info) throw Error('Specify --from and --to or run skillportage init in the project')
  if (!info.isFile() || info.nlink !== 1 || info.size > 65536)
    throw Error('Expected a regular ' + filename + ' file up to 64 KiB')
  const doc = parseDocument(fs.readFileSync(file, 'utf8'), { prettyErrors: false })
  if (doc.errors.length || doc.warnings.length) throw Error('Invalid YAML in ' + filename)
  const result = validate(root, doc.toJS({ maxAliasCount: 0 }))
  if (only.length) {
    if (result.only.length && only.some((s) => !result.only.includes(s)))
      throw Error('--only must stay within the configured skill selection')
    result.only = only
  }
  if (options['allow-extra'] !== undefined) result.allowExtra = options['allow-extra']
  return result
}
