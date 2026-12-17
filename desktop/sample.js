// The demo profile never enumerates the user's own folders or PATH.
import fs from 'node:fs'
import path from 'node:path'
import { directories } from '../src/agents.js'
import { apply, history, stateDir } from '../src/history.js'
import { plan } from '../src/plan.js'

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

// Populate a disposable demo history so a real managed update is available to preview.
export function populateAudit(home) {
  if (stateDir() !== path.join(home, 'state')) throw Error('Expected isolated demo history')
  const dirs = directories(home)
  dirs.set('copilot', path.join(home, '.copilot/skills'))
  dirs.set('opencode', path.join(home, '.config/opencode/skills'))
  const source = dirs.get('claude')
  for (const [name, description] of [
    ['changelog', 'Summarize release changes.'],
    ['accessibility', 'Check keyboard navigation and contrast.'],
    ['onboarding', 'Guide contributors through local setup.'],
    ['pr-summary', 'Write a summary of the current changes.'],
    ['qa-checklist', 'Prepare a release checklist.'],
  ]) {
    fs.mkdirSync(path.join(source, name))
    fs.writeFileSync(
      path.join(source, name, 'SKILL.md'),
      '---\nname: ' + name + '\ndescription: ' + description + '\n---\n\n' + description + '\n',
    )
  }
  const template = path.join(source, 'changelog', 'template.md')
  fs.writeFileSync(template, '## Changes\n')
  const batch = (to, only) => {
    const state = history()
    apply(plan(dirs, 'claude', to, only, state.managed), state)
  }
  batch(['codex', 'copilot', 'opencode'], ['changelog', 'doc-writer', 'pr-summary', 'onboarding'])
  batch(['codex', 'cursor'], ['brief', 'accessibility', 'qa-checklist'])
  batch(['gemini', 'hermes', 'deepseek'], ['api-review', 'accessibility', 'pr-summary'])
  fs.appendFileSync(template, '## Breaking changes\n')
  fs.appendFileSync(path.join(source, 'qa-checklist/SKILL.md'), 'Check the upgrade path.\n')
  fs.appendFileSync(
    path.join(source, 'qa-checklist/SKILL.md'),
    'See the [test plan](references/test-plan.md).\n',
  )
  batch(['cursor', 'gemini', 'hermes'], ['changelog', 'doc-writer', 'onboarding'])
}
