import fs from 'node:fs'
import path from 'node:path'
import { parseDocument } from 'yaml'
import { stat } from '../src/files.js'

export const maxIntroBytes = 256 * 1024

// Display only plain, bounded text. Skill authors control every character here.
function text(value) {
  if (typeof value !== 'string') return ''
  const line = value.replace(/\s+/g, ' ').trim()
  if (line.length <= 4096) return line
  return line.slice(0, 4095).replace(/[\uD800-\uDBFF]$/, '') + '…'
}

function paragraph(body) {
  let fence = '',
    comment = false
  const lines = []
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim()
    if (comment) {
      if (line.includes('-->')) comment = false
      continue
    }
    if (fence) {
      if (line.startsWith(fence) && !line.slice(fence.length).trim()) fence = ''
      continue
    }
    const marker = /^([\x60]{3,}|~{3,})/.exec(line)
    if (marker || line.startsWith('<!--')) {
      if (lines.length) break
      if (marker) fence = marker[1]
      else comment = !line.includes('-->')
      continue
    }
    if (
      !line ||
      /^(?:[#>|<!]|[-*_]{3,}$|\[.*?\]:|\[!|[$%] )/.test(line) ||
      /^(?:    |\t)/.test(raw)
    ) {
      if (lines.length) break
      continue
    }
    lines.push(line.replace(/^[-*+] +/, ''))
  }
  return text(lines.join(' '))
}

export function parseIntro(markdown) {
  const md = markdown.replace(/^\uFEFF/, '')
  let description = '',
    whenToUse = '',
    descriptionSource = 'description',
    body = md
  if (/^---[ \t]*\r?\n/.test(md)) {
    const head = /^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(md)
    if (!head) return { description: '', whenToUse: '', descriptionSource: 'unavailable' }
    body = md.slice(head[0].length)
    try {
      const yaml = parseDocument(head[1], { prettyErrors: false })
      if (!yaml.errors.length) {
        description = text(yaml.get('description'))
        whenToUse = text(yaml.get('whenToUse')) || text(yaml.get('when_to_use'))
        if (!description) {
          description =
            text(yaml.getIn(['metadata', 'short-description'])) ||
            text(yaml.get('short-description'))
          descriptionSource = 'short'
        }
      }
    } catch {
      // Invalid metadata must not prevent reading a separate introductory paragraph.
    }
  }
  if (!description) {
    description = paragraph(body)
    descriptionSource = description ? 'excerpt' : 'none'
  }
  if (description === whenToUse) whenToUse = ''
  return { description, whenToUse, descriptionSource }
}

export function skillIntro(item) {
  const missing = { description: '', whenToUse: '', descriptionSource: 'unavailable' }
  if (item.intro) return item.intro
  if (item.error) return missing
  try {
    const file = item.flat ? item.dir : path.join(item.dir, 'SKILL.md')
    const info = stat(file)
    if (!info?.isFile() || info.nlink !== 1 || info.size > maxIntroBytes) return missing
    return parseIntro(fs.readFileSync(file, 'utf8'))
  } catch {
    return missing
  }
}
