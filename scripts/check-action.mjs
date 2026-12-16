import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { route } from '../src/project.js'
import { contains } from '../src/files.js'
import { check } from '../src/plan.js'

const env = process.env

// Filenames and validation messages can come from an untrusted pull request.
function error(message) {
  const text = stripVTControlCharacters(message)
    .replaceAll('%', '%25')
    .replaceAll('\r', '%0D')
    .replaceAll('\n', '%0A')
  console.log('::error title=SkillPortage::' + text)
}

try {
  const workspace = env.GITHUB_WORKSPACE
  process.chdir(workspace)
  const project = path.resolve(env.SP_PROJECT || '.')
  const paths = (env.SP_PATHS || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (!contains(workspace, project)) throw Error('Project must stay inside the checkout')
  if (env.SP_ALLOW_EXTRA && !['true', 'false'].includes(env.SP_ALLOW_EXTRA))
    throw Error('allow-extra must be true or false')
  const { dirs, from, to, only, allowExtra } = route({
    project,
    path: paths,
    from: env.SP_FROM,
    to: env.SP_TO,
    only: env.SP_ONLY,
    'allow-extra': env.SP_ALLOW_EXTRA ? env.SP_ALLOW_EXTRA === 'true' : undefined,
  })
  if ([...dirs.values()].some((dir) => !contains(workspace, dir)))
    throw Error('Skills must stay inside the checkout')
  const result = check(dirs, from, to, only, allowExtra)
  for (const row of result.rows) {
    if (row.status === 'same') continue
    const location = path.relative(workspace, row.dest).split(path.sep).join('/')
    const details =
      row.notes || row.diff.map((f) => f.kind + ' ' + f.file + (f.mode ? ' ' + f.mode : ''))
    error(
      row.status +
        ' · ' +
        row.from +
        ' → ' +
        row.target +
        ' · ' +
        location +
        '\n' +
        details.join('\n'),
    )
  }
  console.log('Checked ' + result.rows.length + ' · issues ' + result.issues)
  if (result.issues) process.exitCode = 2
} catch (e) {
  error(e.message)
  process.exitCode = 1
}
