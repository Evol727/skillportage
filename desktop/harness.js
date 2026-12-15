import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { local } from '../src/agents.js'
import { guard } from '../src/files.js'
import { maxIntroBytes, parseIntro } from './intro.js'

const exe = 'DeepSeek Harness.exe'
const raw = process.versions.electron ? createRequire(import.meta.url)('original-fs') : fs

// Read only the install location for the Harness desktop installer. Never run its executable.
function registered(env) {
  if (process.platform !== 'win32' || !local(env.SystemRoot)) return
  const reg = path.join(env.SystemRoot, 'System32/reg.exe')
  const key =
    'Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\1bf39983-50d0-5fe0-9ef4-cece76f67c5e'
  for (const hive of ['HKCU', 'HKLM']) {
    try {
      const output = execFileSync(reg, ['query', hive + '\\' + key, '/v', 'InstallLocation'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 1200,
        stdio: ['ignore', 'pipe', 'ignore'],
      })
      const dir = /InstallLocation\s+REG_SZ\s+(.+)/i.exec(output)?.[1].trim()
      if (local(dir) && fs.existsSync(path.join(dir, exe))) return dir
    } catch {
      // Portable installations and restricted machines may have no registry entry.
    }
  }
}

export function harnessInstall(env, roots, live) {
  const dirs = roots.flatMap((root) => [
    path.join(root, 'DeepSeek Harness'),
    path.join(root, 'dsh-desktop'),
  ])
  const dir = dirs.find((d) => fs.existsSync(path.join(d, exe))) || (live && registered(env))
  return dir ? path.join(dir, exe) : undefined
}

// ASAR offsets are relative to the end of the padded header. Only read a bounded
// SKILL.md entry from this same file descriptor, never external paths or links.
function embeddedIntro(fd, start, length, file) {
  if (
    file.unpacked ||
    file.link ||
    !Number.isSafeInteger(file.size) ||
    file.size <= 0 ||
    file.size > maxIntroBytes ||
    typeof file.offset !== 'string' ||
    !/^\d+$/.test(file.offset)
  )
    return
  const pos = start + Number(file.offset)
  if (!Number.isSafeInteger(pos) || pos > length - file.size) return
  try {
    const bytes = Buffer.alloc(file.size)
    if (raw.readSync(fd, bytes, 0, bytes.length, pos) === bytes.length)
      return parseIntro(bytes.toString('utf8'))
  } catch {
    // Still list the name if its description is unavailable.
  }
}

export function bundledNames(archive) {
  if (!guard(path.dirname(archive))) return []
  const info = raw.lstatSync(archive, { throwIfNoEntry: false })
  if (!info?.isFile() || info.nlink !== 1) return []
  const fd = raw.openSync(archive, 'r')
  try {
    const header = Buffer.alloc(16)
    if (raw.readSync(fd, header) !== 16) return []
    const size = header.readUInt32LE(12)
    const start = 8 + header.readUInt32LE(4)
    if (!size || size > 16 * 1024 ** 2 || size > info.size - 16) return []
    const body = Buffer.alloc(size)
    if (raw.readSync(fd, body) !== size) return []
    const packages = JSON.parse(body.toString()).files?.dsh?.files?.node_modules?.files?.[
      '@deepseek-ai'
    ]?.files
    const found = []
    const safe = (name) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)
    for (const [pkg, node] of Object.entries(packages || {})) {
      if (!safe(pkg)) continue
      for (const type of ['skills', 'assets']) {
        for (const [name, folder] of Object.entries(node.files?.[type]?.files || {})) {
          const file = folder.files?.['SKILL.md']
          if (safe(name) && file && !file.link)
            found.push({
              name,
              intro: start >= 16 + size ? embeddedIntro(fd, start, info.size, file) : undefined,
              dir: path.join(archive, 'dsh/node_modules/@deepseek-ai', pkg, type, name),
              error: 'Embedded in DeepSeek Harness · view only',
            })
        }
      }
    }
    return found
  } finally {
    raw.closeSync(fd)
  }
}
