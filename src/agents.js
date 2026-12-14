import { homedir } from 'node:os'
import { resolve, join } from 'node:path'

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

export function directories(project, paths = []) {
  const root = resolve(project || homedir())
  const dirs = new Map(
    Object.entries(agents).map(([agent, [global, local = global]]) => [
      agent,
      join(root, project ? local : global),
    ]),
  )
  for (const pair of paths) {
    const sep = pair.indexOf('=')
    if (sep < 1 || !/^[a-z][a-z0-9-]*$/.test(pair.slice(0, sep)) || !pair.slice(sep + 1).trim())
      throw Error('Use --path agent=directory, e.g. --path local=./my-skills')
    const dir = pair.slice(sep + 1)
    dirs.set(pair.slice(0, sep), resolve(dir.replace(/^~(?=[/\\])/, () => homedir())))
  }
  return dirs
}
