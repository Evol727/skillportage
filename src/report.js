import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { directories } from './agents.js'
import { plan } from './plan.js'
import { hash, readTree } from './files.js'

export function demo() {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'portage-demo-'))
  try {
    const dirs = directories(root)
    const put = (agent, name, text, key = 'SKILL.md') => {
      const file = path.join(dirs.get(agent), name, key)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, text)
    }
    const skill = (id, description, body, more = '') =>
      '---\nname: ' + id + '\ndescription: ' + description + '\n' + more + '---\n\n' + body + '\n'
    put(
      'claude',
      'brief',
      skill(
        'brief',
        'Write a one-page project brief.',
        'List the goal, constraints and next steps.',
        'disable-model-invocation: true\nargument-hint: "[topic]"\n',
      ),
    )
    put(
      'claude',
      'brief',
      '# Brief\n\n## Goal\n## Constraints\n## Next steps\n',
      'assets/template.md',
    )
    const review = skill(
      'code-review',
      'Review a pull request.',
      'Check correctness and missing tests.\nCite a file and line for each finding.',
    )
    put('claude', 'code-review', review)
    put('cursor', 'code-review', review)
    put('gemini', 'code-review', review.replace('correctness', 'style'))
    put('codex', 'code-review', review.replace('correctness and missing tests', 'correctness'))
    const dest = path.join(dirs.get('codex'), 'code-review')
    const managed = {
      [dest]: { hash: hash(readTree(dest)), source: path.join(dirs.get('claude'), 'code-review') },
    }
    put(
      'claude',
      'release-notes',
      skill(
        'release-notes',
        'Draft release notes from a changelog.',
        'Group changes by user impact. Link each pull request.',
      ),
    )
    put(
      'claude',
      'triage',
      skill(
        'triage',
        'Group incoming issues by topic.',
        'Find duplicates. Suggest an owner and a priority.',
      ),
    )
    return plan(dirs, 'claude', ['codex', 'cursor', 'gemini'], [], managed).map((r) => ({
      ...r,
      dest: path.relative(root, r.dest).replaceAll('\\', '/'),
      source: path.relative(root, r.source).replaceAll('\\', '/'),
    }))
  } finally {
    fs.rmSync(root, { recursive: true })
  }
}

export function report(rows, sample, undo) {
  const html = fs.readFileSync(new URL('review.html', import.meta.url), 'utf8')
  const payload = JSON.stringify({ rows, sample, undo }).replaceAll('<', '\\u003c')
  return html.replace('__PORTAGE_DATA__', () => payload)
}
