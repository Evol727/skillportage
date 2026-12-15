import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { local } from '../src/agents.js'
import { guard } from '../src/files.js'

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

// The archive belongs to the desktop app. Index names from its header only.
// Never extract files, follow archive links, or treat embedded assets as portable skills.
export function bundledNames(archive) {
  if (!guard(path.dirname(archive))) return []
  const info = raw.lstatSync(archive, { throwIfNoEntry: false })
  if (!info?.isFile() || info.nlink !== 1) return []
  const fd = raw.openSync(archive, 'r')
  try {
    const header = Buffer.alloc(16)
    if (raw.readSync(fd, header) !== 16) return []
    const size = header.readUInt32LE(12)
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
