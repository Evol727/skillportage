import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { maxIntroBytes, parseIntro, skillIntro } from '../desktop/intro.js'
import { bundledNames } from '../desktop/harness.js'
import { discover } from '../desktop/discover.js'
import { populate } from '../desktop/sample.js'

function profile(t) {
  const home = fs.mkdtempSync(path.join(fs.realpathSync(tmpdir()), 'skill-intro-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  return home
}

test('long descriptions and when-to-use text survive BOM, CRLF and folded YAML', () => {
  const long = '检查接口变化。'.repeat(80)
  const intro = parseIntro(
    '\uFEFF---\r\ndescription: >\r\n  ' +
      long +
      '\r\n  检查参数。\r\nwhenToUse: 发布前\r\n---\r\nOther text.',
  )
  assert.deepEqual(intro, {
    description: long + ' 检查参数。',
    whenToUse: '发布前',
    descriptionSource: 'description',
  })
  assert.equal(parseIntro('---\ndescription: same\nwhen_to_use: same\n---').whenToUse, '')
  const capped = parseIntro('a'.repeat(4094) + '📕' + 'b'.repeat(400))
  assert.equal(capped.description, 'a'.repeat(4094) + '…')
})

test('short descriptions take precedence over body excerpts', () => {
  const result = parseIntro(
    '---\nmetadata:\n  short-description: Plan a trip\n---\n# Heading\n\nBody',
  )
  assert.equal(result.description, 'Plan a trip')
  assert.equal(result.descriptionSource, 'short')
  assert.equal(
    parseIntro('---\nshort-description: Edit photos\n---\nBody').description,
    'Edit photos',
  )
})

test('fallback skips examples, HTML comments, headings and images and stops at a paragraph', () => {
  const body = [
    '# Title',
    '<!-- internal',
    'ignored -->',
    '~~~sh',
    'do not show',
    '~~~',
    '![sample](file.png)',
    '',
    'Review all',
    'local changes.',
    '',
    'Private later section.',
  ].join('\n')
  const result = parseIntro('---\ndescription: [broken\n---\n' + body)
  assert.equal(result.description, 'Review all local changes.')
  assert.equal(result.descriptionSource, 'excerpt')
  assert.equal(parseIntro('---\nname: hidden').descriptionSource, 'unavailable')
  assert.equal(parseIntro('# No intro\n\n    command\n').descriptionSource, 'none')
  assert.equal(parseIntro('---\nwhenToUse: Before deployment\n---').whenToUse, 'Before deployment')
})

test('same-name copies keep separate descriptions, including standalone Markdown', (t) => {
  const home = profile(t)
  populate(home, 'zh')
  const scan = () => discover({}, { home, env: {} }).skills
  const initial = scan()
  const copies = initial.filter((s) => s.name === 'api-review')
  assert.equal(copies.length, 2)
  assert.match(copies.find((s) => s.agent === 'claude').whenToUse, /发布/)
  assert.match(copies.find((s) => s.agent === 'cursor').description, /migrations/)
  const flat = initial.find((s) => s.name === 'check-links')
  assert.match(flat.description, /documentation/)
  fs.writeFileSync(flat.dir, '# Links\n\nUpdated introduction.')
  const refreshed = scan().find((s) => s.name === 'check-links')
  assert.equal(refreshed.description, 'Updated introduction.')
  assert.equal(refreshed.descriptionSource, 'excerpt')
  assert.equal(fs.readFileSync(flat.dir, 'utf8'), '# Links\n\nUpdated introduction.')
})

test('missing, hard-linked and oversized files stay unreadable', (t) => {
  const dir = profile(t)
  const file = path.join(dir, 'SKILL.md')
  assert.equal(skillIntro({ dir }).descriptionSource, 'unavailable')
  fs.writeFileSync(file, Buffer.alloc(maxIntroBytes + 1, 65))
  assert.equal(skillIntro({ dir }).descriptionSource, 'unavailable')
  fs.writeFileSync(file, 'linked')
  fs.linkSync(file, path.join(dir, 'other'))
  assert.equal(skillIntro({ dir }).descriptionSource, 'unavailable')
})

test('Harness reads bounded embedded introductions and ignores invalid offsets and links', (t) => {
  const file = path.join(profile(t), 'app.asar')
  const payload = Buffer.from('---\ndescription: Embedded example\n---\n')
  const entry = { size: payload.length, offset: '3' }
  const skill = (file) => ({ files: { 'SKILL.md': file } })
  let tree = {
    files: {
      valid: skill(entry),
      linked: skill({ link: 'other' }),
      outside: skill({ ...entry, unpacked: true }),
      negative: skill({ ...entry, offset: '-2' }),
      past: skill({ ...entry, offset: '10000' }),
      invalid: skill({ ...entry, size: -1 }),
      large: skill({ ...entry, size: maxIntroBytes + 1 }),
    },
  }
  for (const key of ['skills', 'example', '@deepseek-ai', 'node_modules', 'dsh'])
    tree = { files: { [key]: tree } }
  const json = Buffer.from(JSON.stringify(tree))
  const header = Buffer.alloc(16)
  header.writeUInt32LE(8 + json.length + 2, 4)
  header.writeUInt32LE(json.length, 12)
  fs.writeFileSync(
    file,
    Buffer.concat([header, json, Buffer.alloc(2), Buffer.from('abc'), payload]),
  )
  const names = bundledNames(file)
  assert.equal(names.length, 6)
  for (const item of names) {
    assert.match(item.error, /view only/)
    assert.equal(skillIntro(item).description, item.name === 'valid' ? 'Embedded example' : '')
  }
})
