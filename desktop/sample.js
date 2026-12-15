// The demo profile never enumerates the user's own folders or PATH.
import fs from 'node:fs'
import path from 'node:path'

export function populate(home, language) {
  for (const root of [
    '.claude/skills',
    '.cursor/skills',
    '.agents/skills',
    '.codex',
    '.dsh/skills',
    '.gemini/skills',
    '.config/opencode/skills',
    '.hermes/skills',
    '.copilot/skills',
    '.openclaw',
  ]) {
    fs.mkdirSync(path.join(home, root), { recursive: true })
  }
  const put = (dir, name, description, extra = '') => {
    const root = path.join(home, dir, name)
    fs.mkdirSync(root, { recursive: true })
    fs.writeFileSync(
      path.join(root, 'SKILL.md'),
      '---\nname: ' +
        name +
        '\ndescription: ' +
        description +
        '\n' +
        extra +
        '---\n\n' +
        description +
        '\n',
    )
  }
  put(
    '.claude/skills',
    'api-review',
    language === 'zh'
      ? '对比新旧 API，找出被删除的字段、必填参数和响应格式变化，列出可能受影响的调用方。'
      : 'Compare two API versions for removed fields, new required parameters and changes to response formats. List the clients likely to be affected.',
    language === 'zh'
      ? 'whenToUse: 发布新版本前，检查接口改动是否影响现有用户。\n'
      : 'whenToUse: Before a release, check whether existing clients will still work.\n',
  )
  put('.cursor/skills', 'api-review', 'Check API migrations and examples.')
  put(
    '.claude/skills',
    'brief',
    'Draft a one-page project brief.',
    'disable-model-invocation: true\n',
  )
  put('.cursor/skills-cursor', 'code-review', 'Review a change for regressions.')
  put('.agents/skills', 'data-report', 'Summarize a dataset and its limitations.')
  fs.writeFileSync(
    path.join(home, '.dsh/skills/check-links.md'),
    '---\nname: check-links\ndescription: Review documentation links.\n---\nList broken references.\n',
  )
  put('.gemini/skills', 'design-check', 'Review spacing, contrast and hierarchy.')
  put('.claude/skills', 'doc-writer', 'Write an onboarding guide.')
  put('.codex/plugins/cache/demo/docs/1/skills', 'markdown', 'Prepare a Markdown table.')
  put('.config/opencode/skills', 'release-notes', 'Draft release notes.')
  put('.hermes/skills', 'summarize', 'Summarize the main ideas.')
  put('.copilot/skills', 'test-plan', 'Prioritize tests for a proposed change.')
}
