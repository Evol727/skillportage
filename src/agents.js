import { homedir } from 'node:os'
import { resolve, join, isAbsolute } from 'node:path'
import { existsSync } from 'node:fs'

// Agent id -> [personal, project]. Overrides always point to a skills directory.
export const agents = {
  claude: ['.claude/skills'],
  codex: ['.agents/skills'],
  cursor: ['.cursor/skills'],
  gemini: ['.gemini/skills'],
  copilot: ['.copilot/skills', '.github/skills'],
  opencode: ['.config/opencode/skills', '.opencode/skills'],
  hermes: ['.hermes/skills'],
  antigravity: ['.gemini/config/skills', '.agents/skills'],
  windsurf: ['.codeium/windsurf/skills', '.windsurf/skills'],
  openclaw: ['.openclaw/skills', 'skills'],
  kiro: ['.kiro/skills'],
  qwen: ['.qwen/skills'],
  trae: ['.trae/skills'],
  qoder: ['.qoder/skills'],
  roo: ['.roo/skills'],
  cline: ['.agents/skills'],
  continue: ['.continue/skills'],
  kilo: ['.kilo/skills', '.agents/skills'],
  deepseek: ['.dsh/skills'],
  codebuddy: ['.codebuddy/skills'],
  grok: ['.grok/skills'],
  'codex-legacy': ['.codex/skills', '.codex/skills'],
}

export const local = (dir) => !!dir && isAbsolute(dir) && !/^[/\\]{2}/.test(dir)

// Keep the desktop and CLI in agreement without leaking personal paths into project mode.
export function personalPaths(home, env) {
  const base = (key, fallback) => (local(env[key]) ? resolve(env[key]) : join(home, fallback))
  const codexHome = base('CODEX_HOME', '.codex')
  const native = join(codexHome, 'skills')
  const shared = join(home, '.agents/skills')
  const dshHome = base('DSH_HOME', '.dsh')
  return {
    codexHome,
    native,
    shared,
    codex: !existsSync(shared) && existsSync(native) ? native : shared,
    dshHome,
    deepseek: join(dshHome, 'skills'),
    dshShared: join(base('DSH_AGENTS_HOME', '.agents'), 'skills'),
  }
}

export function directories(project, paths = [], home = homedir(), env = process.env) {
  const root = resolve(project || home)
  const dirs = new Map(
    Object.entries(agents).map(([agent, [global, local = global]]) => [
      agent,
      join(root, project ? local : global),
    ]),
  )
  if (!project) {
    const locations = personalPaths(root, env)
    dirs.set('codex', locations.codex)
    dirs.set('codex-legacy', locations.native)
    dirs.set('deepseek', locations.deepseek)
  }
  for (const pair of paths) {
    const sep = pair.indexOf('=')
    if (sep < 1 || !/^[a-z][a-z0-9-]*$/.test(pair.slice(0, sep)) || !pair.slice(sep + 1).trim())
      throw Error('Use --path agent=directory, e.g. --path local=./my-skills')
    const dir = pair.slice(sep + 1)
    dirs.set(pair.slice(0, sep), resolve(dir.replace(/^~(?=[/\\])/, () => home)))
  }
  return dirs
}
