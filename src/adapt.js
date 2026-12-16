import { parseDocument, stringify } from 'yaml'

const codex = (id) => ['codex', 'codex-legacy'].includes(id)
const slash = (id) => ['claude', 'cursor', 'deepseek'].includes(id)
const standard = new Set([
  'name',
  'description',
  'license',
  'compatibility',
  'metadata',
  'allowed-tools',
])
const claudeOnly = ['argument-hint', 'model', 'effort', 'context', 'agent', 'description-length']
const sidecar = 'agents/openai.yaml'
const decoder = new TextDecoder('utf-8', { fatal: true })

function object(text, file) {
  const doc = parseDocument(text, { schema: 'core', prettyErrors: false })
  if (doc.errors.length || doc.warnings.length)
    throw Error('Invalid or unsupported YAML in ' + file)
  const value = doc.toJS({ maxAliasCount: 0 })
  if (!value || Object.getPrototypeOf(value) !== Object.prototype)
    throw Error('Expected a YAML mapping in ' + file)
  return value
}

export function adapt(files, name, from, to, notes) {
  if (to === 'claude' && ['synced', 'anthropic-skills'].includes(name))
    throw Error('Claude reserves the directory "' + name + '"')
  const md = decoder.decode(files.get('SKILL.md').data)
  const match = /^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(md)
  if (!match || match.index !== 0) throw Error('Missing YAML frontmatter')
  const meta = object(match[1], 'SKILL.md')
  const body = md.slice(match[0].length)
  const emit = new Map(files)
  const save = (key, text) =>
    emit.set(key, { data: Buffer.from(text), exec: files.get(key)?.exec || false })
  let changed = false
  if (meta.name === undefined) {
    meta.name = name
    changed = true
    notes.push('Added name from the directory')
  }
  if (meta.name !== name) throw Error('Frontmatter name must match the folder')
  if (
    typeof meta.description !== 'string' ||
    !meta.description.trim() ||
    [...meta.description].length > 1024
  )
    throw Error('Description must be 1–1024 characters')
  if (
    meta.compatibility !== undefined &&
    (typeof meta.compatibility !== 'string' || [...meta.compatibility].length > 500)
  )
    throw Error('Invalid compatibility field')
  if (
    meta.metadata !== undefined &&
    (!meta.metadata || Object.getPrototypeOf(meta.metadata) !== Object.prototype)
  )
    throw Error('metadata must be a mapping')
  if (Object.hasOwn(meta, 'hooks') || /!\x60|^\s*!\s*(?:\[.*\]\()?\$\(/m.test(body))
    throw Error('Hooks or dynamic commands require manual review')
  if (from === 'deepseek') {
    for (const key of ['disable-model-invocation', 'user-invocable']) {
      const flag = meta[key]
      if (flag === undefined || typeof flag === 'boolean') continue
      if (
        !['string', 'number'].includes(typeof flag) ||
        !/^(true|false|yes|no|on|off|1|0)$/i.test(flag)
      )
        throw Error('Invalid invocation policy')
      meta[key] = /^(true|yes|on|1)$/i.test(flag)
      changed = true
    }
  }
  if (meta['user-invocable'] === false && !['claude', 'deepseek'].includes(to))
    throw Error('Hidden command cannot be preserved on this target')
  if (Object.hasOwn(meta, 'paths') && to !== 'claude')
    throw Error('Path-scoped activation needs manual review')

  let config
  if (files.has(sidecar)) {
    config = object(decoder.decode(files.get(sidecar).data), sidecar)
    if (
      config.policy !== undefined &&
      (!config.policy || Object.getPrototypeOf(config.policy) !== Object.prototype)
    )
      throw Error('Invalid OpenAI policy')
    if (config.dependencies && !codex(to))
      notes.push('Review Codex tool dependencies on the destination')
  }
  const explicit = meta['disable-model-invocation']
  const implicit = config?.policy?.allow_implicit_invocation
  for (const flag of [explicit, implicit, meta['user-invocable']])
    if (flag !== undefined && typeof flag !== 'boolean') throw Error('Invalid invocation policy')
  if (explicit !== undefined && explicit === implicit)
    throw Error('Conflicting invocation policies')
  if (explicit === true || implicit === false) {
    if (codex(to)) {
      if (implicit !== false) {
        config ??= {}
        config.policy ??= {}
        config.policy.allow_implicit_invocation = false
        emit.delete('agents/')
        save(sidecar, stringify(config))
        notes.push('Manual only → agents/openai.yaml · allow_implicit_invocation: false')
      }
    } else if (slash(to)) {
      if (explicit !== true) {
        meta['disable-model-invocation'] = true
        changed = true
        notes.push('Manual only → disable-model-invocation: true')
      }
    } else throw Error('No verified manual-only mapping for ' + to)
  }
  if (!slash(to) && explicit !== undefined) {
    delete meta['disable-model-invocation']
    changed = true
  }
  if (from === 'claude' && to !== 'claude') {
    for (const key of claudeOnly)
      if (Object.hasOwn(meta, key)) {
        notes.push('Omitted Claude field · ' + key)
        delete meta[key]
        changed = true
      }
  }
  if (/\$\{?CLAUDE_|\$ARGUMENTS|\$\d/.test(body) && to !== 'claude')
    throw Error('Claude variables require a manual rewrite')
  if (Object.hasOwn(meta, 'allowed-tools'))
    notes.push('Check allowed-tools support and permissions')
  if (meta.compatibility) notes.push('Requirements · ' + meta.compatibility)
  const extra = Object.keys(meta).filter(
    (k) => !standard.has(k) && k !== 'disable-model-invocation',
  )
  if (extra.length) notes.push('Kept extra fields · ' + extra.join(', '))
  if (changed) save('SKILL.md', '---\n' + stringify(meta, { lineWidth: 0 }) + '---\n' + body)
  return emit
}
