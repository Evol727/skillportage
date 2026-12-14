// Package the official x64 runtime with only the application and its two production dependencies.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const project = fileURLToPath(new URL('../', import.meta.url))
const version = '45.7.0'
const checksum = '911cf1d9f6f0af55971f53a3e316b5c22706eaba6c54095f976446932c3cfd82'
const file = 'electron-v' + version + '-win32-x64.zip'
const dist = path.resolve(process.argv[2] || 'dist')
const target = path.join(dist, 'SkillPortage')
const archive = process.argv[3] ? path.resolve(process.argv[3]) : path.join(dist, file)
const windows = process.platform === 'win32'
fs.mkdirSync(dist, { recursive: true })
if (!fs.existsSync(archive)) {
  execFileSync(
    windows ? 'curl.exe' : 'curl',
    [
      '--fail',
      '--location',
      '--retry',
      '3',
      '--output',
      archive,
      'https://github.com/electron/electron/releases/download/v' + version + '/' + file,
    ],
    { stdio: 'inherit' },
  )
}
if (createHash('sha256').update(fs.readFileSync(archive)).digest('hex') !== checksum)
  throw Error('Invalid Electron checksum')
if (fs.existsSync(target)) throw Error('Choose a new output directory')
fs.mkdirSync(target)
if (windows) execFileSync('tar.exe', ['-xf', archive, '-C', target])
else execFileSync('unzip', ['-q', archive, '-d', target])
fs.renameSync(path.join(target, 'electron.exe'), path.join(target, 'SkillPortage.exe'))
const app = path.join(target, 'resources', 'app')
fs.mkdirSync(app, { recursive: true })
const pkg = JSON.parse(fs.readFileSync(path.join(project, 'package.json'), 'utf8'))
fs.writeFileSync(
  path.join(app, 'package.json'),
  JSON.stringify({ ...pkg, main: 'desktop/main.js' }),
)
for (const entry of ['src', 'desktop', 'LICENSE', 'node_modules/yaml', 'node_modules/diff']) {
  fs.cpSync(path.join(project, entry), path.join(app, entry), { recursive: true })
}
console.log(target)
