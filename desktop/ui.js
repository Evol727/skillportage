import { badge, icon } from './icons.js'

const $ = (id) => document.getElementById(id)
const modal = $('modal')
const call = (...args) => window.portage.call(...args)
let data,
  audit,
  auditFilter = '',
  repairs = new Map(),
  page = 'grid',
  source = '',
  filter = '',
  query = '',
  pendingOnly = false,
  busy = false,
  toastTimer
let zh = (localStorage.lang || navigator.language).startsWith('zh')
let dark = localStorage.theme === 'dark'
let picks = new Map(),
  preferred = new Map(),
  hidden = new Set(JSON.parse(localStorage.hiddenAgents || '[]'))
const t = (cn, en) => (zh ? cn : en)
function el(parent, tag, cls = '', txt) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (txt !== undefined) e.textContent = txt
  if (parent) parent.append(e)
  return e
}
const div = (p, c, s) => el(p, 'div', c, s)
const span = (p, c, s) => el(p, 'span', c, s)
const clear = (id) => {
  const root = $(id)
  root.replaceChildren()
  return root
}
const agent = (id) => data.agents.find((a) => a.id === id)
const copy = (key) => data.skills.find((s) => s.key === key)
const word = (k) =>
  ({
    personal: t('个人', 'Personal'),
    managed: t('已同步', 'Managed'),
    legacy: t('旧目录', 'Legacy'),
    plugin: t('插件缓存', 'Plugin cache'),
    builtin: t('内置', 'Built-in'),
    embedded: t('内置 · 仅查看', 'Embedded · View only'),
    installed: t('已找到程序', 'Installed'),
    shared: t('共享目录', 'Shared'),
    missing: t('未找到目录', 'Not found'),
    error: t('无法读取', 'Unreadable'),
    planned: t('待创建', 'Planned'),
    ready: t('已找到', 'Ready'),
    manual: t('手动指定', 'Manual'),
    app: t('应用记录', 'App data'),
    config: t('配置目录', 'Config'),
    folder: t('技能目录', 'Skills folder'),
    cli: t('命令行', 'CLI'),
    same: t('内容一致', 'In sync'),
    update: t('更新', 'Update'),
    create: t('新增', 'Create'),
    blocked: t('已阻止', 'Blocked'),
    conflict: t('冲突', 'Conflict'),
    remove: t('移除', 'Remove'),
    restore: t('恢复', 'Restore'),
    add: t('增加', 'Add'),
    edit: t('改动', 'Edit'),
  })[k] || k
const messages = [
  ['Verified against skillportage.lock', '目标与项目锁文件记录一致。'],
  ['Conflict changed. Check again.', '冲突已变化，请重新检查。'],
  ['skillportage.lock changed. Review the project again.', '锁文件已变更，请重新检查项目。'],
  ['The latest batch belongs to another scope', '最近一次同步不属于此项目，请在同步历史中核对。'],
  ['Invalid skillportage.lock', '项目锁文件无效'],
  ['Scan changed. Refresh and select again.', '技能清单已变化，请重新扫描后再选择。'],
  ['Choose 1–500 destinations', '每批可预览 1 到 500 项，请缩小选择范围。'],
  ['Select an agent with personal skills', '请先添加包含个人技能的 Agent。'],
  ['Duplicate name in source categories', '来源目录中存在同名技能。'],
  ['Expected a regular SKILL.md file', 'SKILL.md 必须是普通文件。'],
  ['Description must be 1–1024 characters', '技能描述应为 1 到 1024 个字符。'],
  ['No verified manual-only mapping for ', '无法保留仅手动调用限制，目标为 '],
  [
    'Bundled skill · check plugin tools and runtime dependencies',
    '内置或插件技能，请检查目标是否具备所需工具和环境。',
  ],
  ['Existing unmanaged skill', '已有同名技能，不会覆盖。'],
  ['Destination changed or source switched', '目标已修改或来源已改变。'],
  ['Same name in another skill location', '其他技能目录中存在同名技能。'],
  ['Same name in a DeepSeek Markdown file', 'DeepSeek Harness 已有同名 Markdown 技能。'],
  ['Single Markdown file → SKILL.md', '将单文件技能转换为目录内的 SKILL.md。'],
  [
    'Embedded in DeepSeek Harness · view only',
    '随 DeepSeek Harness 打包的资源，仅供查看，无法单独同步。',
  ],
  ['Create skills folder on confirmation', '确认安装后才会创建技能目录。'],
  ['Also visible to · ', '此目录也会被以下应用读取 · '],
  ['Destination edited after sync', '同步后目标被修改。'],
  ['Manual only →', '仅手动调用 →'],
  ['Omitted Claude field ·', '已移除专属字段 ·'],
  ['Shared path · check activation in other agents', '共享目录，其他 Agent 也可能加载此技能。'],
  [
    'Linked skill or category. Use its real directory as --path',
    '此处是链接，请手动指定真实目录。',
  ],
  ['Check allowed-tools support and permissions', '请确认目标的工具权限。'],
  ['Hooks or dynamic commands require manual review', '钩子或动态命令需人工审查。'],
  ['Claude variables require a manual rewrite', 'Claude 变量需要手动改写。'],
  ['Kept extra fields ·', '保留了附加字段 ·'],
  ['Frontmatter name must match the folder', '技能名和文件夹名称不一致。'],
  ['Missing YAML frontmatter', '缺少 YAML 文件头。'],
  ['Select the parent folder containing the skill directories', '请选择此技能文件夹的上一级目录。'],
  ['Choose a dedicated skills folder', '请选择单独存放技能的目录。'],
  ['Parent directory does not exist', '上级目录不存在。'],
  ['Select an absolute local directory', '请选择本地绝对路径。'],
  ['Use a short lowercase ID, e.g. my-agent', '请用小写英文字母开头的短名称，例如 my-agent。'],
  [
    'Use a portable lower-case skill name, up to 64 characters',
    '技能名称需要小写字母、数字和单个连字符，最长 64 个字符。',
  ],
  ['Built-in and plugin folders are read-only', '内置目录与插件缓存为只读来源。'],
  [
    'Duplicate or overlapping target. Check shared folders.',
    '目标重复或路径重叠，请检查共享目录。',
  ],
  ['Destination changed:', '目标已变化，请重新扫描。'],
  ['Source changed:', '来源已变化，请重新扫描。'],
  ['Invalid or unsupported YAML in ', 'YAML 格式有误或不受支持，文件为 '],
  ['Excluded sensitive or generated path: ', '已拦截敏感或生成文件 '],
]
function local(text) {
  const item = zh && messages.find(([key]) => text.startsWith(key))
  return item ? item[1] + text.slice(item[0].length) : text
}
function btn(p, cls, ico, label, onclick, title = label) {
  const b = el(p, 'button', cls)
  if (ico) b.append(icon(ico))
  if (label) span(b, 'truncate', label)
  b.title = title
  b.setAttribute('aria-label', title)
  b.onclick = onclick
  return b
}
function select(p, items, value, handler, label) {
  const box = el(p, 'select')
  for (const [id, title] of items) box.add(new Option(title, id))
  box.value = value
  box.onchange = () => handler(box.value)
  box.setAttribute('aria-label', label)
  return box
}
function status(p, k) {
  const e = span(p, 'status ' + k)
  span(e, 'indicator')
  span(e, '', word(k))
}
function toast(text) {
  clearTimeout(toastTimer)
  $('toast').textContent = text
  $('toast').hidden = false
  toastTimer = setTimeout(() => ($('toast').hidden = true), 4600)
}
function error(text) {
  if (!modal.open) return toast(text)
  let area =
    modal.querySelector('.notice-error') || div(modal.querySelector('.dialog-body'), 'notice-error')
  area.textContent = text
  area.scrollIntoView({ block: 'nearest' })
}
async function task(fn) {
  if (busy) return
  busy = true
  document.body.classList.add('busy')
  try {
    await fn()
  } catch (e) {
    error(local(e.message))
  } finally {
    busy = false
    document.body.classList.remove('busy')
  }
}
function popup(title, wide = false) {
  modal.replaceChildren()
  modal.className = wide ? 'wide' : ''
  const head = div(modal, 'dialog-head row between')
  el(head, 'h2', '', title)
  btn(head, 'ghost', 'close', '', () => modal.close(), t('关闭', 'Close'))
  const body = div(modal, 'dialog-body')
  const foot = div(modal, 'dialog-footer row')
  if (!modal.open) modal.showModal()
  return { body, foot }
}
modal.oncancel = (e) => {
  if (busy) e.preventDefault()
}
const missing = () => data.agents.filter((a) => ['missing', 'error'].includes(a.status))
function goto(dest, id = '') {
  if (dest !== 'audit' && dest !== 'doctor') {
    audit = null
    repairs.clear()
    auditFilter = ''
  }
  page = dest
  source = id
  query = ''
  filter = ''
  pendingOnly = false
  render()
}
function uniqueCount(list) {
  return new Set(list.map((s) => s.name)).size
}
function refresh(first = false) {
  return task(async () => {
    const old = data,
      next = await call('scan')
    if (next.example) {
      zh = next.example === 'zh'
      for (const [name, target] of [
        ['brief', 'codex'],
        ['brief', 'cursor'],
        ['data-report', 'claude'],
        ['code-review', 'gemini'],
        ['doc-writer', 'opencode'],
      ]) {
        const s = next.skills.find((s) => s.name === name)
        if (s) picks.set(name + ':' + target, { source: s.key, target })
      }
      data = next
    }
    await load(next)
    if (first) {
      if (next.smoke) {
        await inspect('claude')
        document.body.classList.remove('busy')
        busy = false
        const { smokeTest } = await import('./smoke.js')
        await smokeTest()
        await call('ready')
        return
      }
      const key = JSON.stringify(missing().map((a) => [a.id, a.status, a.dir]))
      if (next.example) {
        if (next.showAudit || next.showDoctor || next.showConflict)
          await inspect('claude', next.showDoctor ? 'doctor' : 'audit')
        if (next.showConflict) await compareCopy(audit.cells.find((c) => c.resolvable))
        document.body.classList.remove('busy')
        if (next.showIntro) document.querySelector('tbody .name').click()
        await document.fonts.ready
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        await call('ready')
        return
      }
      if (missing().length && localStorage.missingDismissed !== key) missingDialog(key)
      await call('ready')
    } else if (old) toast(t('已重新扫描', 'Scan complete'))
  })
}
async function load(next) {
  const remap = (k) => {
    const old = data?.skills.find((s) => s.key === k)
    return old && next.skills.find((s) => s.dir === old.dir && s.agent === old.agent)
  }
  const kept = new Map()
  for (const [key, r] of picks) {
    const a = agent(r.target),
      b = next.agents.find((b) => b.id === r.target),
      s = remap(r.source)
    if (s && a && b && a.dir === b.dir) kept.set(key, { source: s.key, target: b.id })
  }
  picks = kept
  preferred = new Map(
    [...preferred].map(([name, k]) => [name, remap(k)?.key]).filter((pair) => pair[1]),
  )
  data = next
  if (!agent(source)) source = ''
  if (!picks.size) pendingOnly = false
  if (data.agents.every((a) => hidden.has(a.id))) hidden.clear()
  if (page === 'audit' || page === 'doctor') return inspect(audit?.from, page)
  render()
}
function render() {
  document.documentElement.lang = zh ? 'zh-CN' : 'en'
  document.body.classList.toggle('dark', dark)
  const scroll = document.querySelector('.agent-list')?.scrollTop || 0
  const sidebar = clear('sidebar')
  const brand = div(sidebar, 'brand')
  span(brand, 'logo').append(icon('layers'))
  span(brand, '', 'SkillPortage')
  const nav = (root, name, ic, active, click, count, a) => {
    const b = btn(root, 'nav' + (active ? ' active' : ''), ic, name, click)
    if (a) b.prepend(badge(a))
    if (count !== undefined) span(b, 'total', String(count))
    return b
  }
  if (!data.project)
    nav(
      sidebar,
      t('全部技能', 'All skills'),
      'matrix',
      page === 'grid' && !source,
      () => goto('grid'),
      uniqueCount(data.skills),
    )
  nav(sidebar, t('一致性检查', 'Consistency'), 'audit', page === 'audit', () =>
    task(() => inspect(audit?.from || source)),
  )
  nav(sidebar, t('兼容性诊断', 'Diagnostics'), 'check', page === 'doctor', () =>
    task(() => inspect(audit?.from || source, 'doctor')),
  ).id = 'doctor'
  nav(sidebar, t('打开项目', 'Open project'), 'folder', false, () => switchProject(false)).id =
    'project'
  if (data.project)
    nav(sidebar, t('返回个人技能', 'Personal skills'), 'matrix', false, () =>
      switchProject(true),
    ).id = 'personal'
  else
    nav(
      sidebar,
      t('Agent 目录', 'Directories'),
      'folder',
      page === 'paths',
      () => goto('paths'),
      data.agents.length,
    )
  const st = div(
    sidebar,
    'side-title row between',
    data.project ? t('项目目录', 'PROJECT') : t('技能来源', 'SOURCES'),
  )
  if (!data.project) btn(st, 'mini', 'plus', '', () => edit(), t('添加 Agent', 'Add agent'))
  const list = div(sidebar, 'agent-list')
  for (const a of data.agents) {
    const b = nav(
      list,
      a.label,
      null,
      source === a.id,
      () => (data.project ? projectInfo() : goto('grid', a.id)),
      a.count + a.extra,
      a,
    )
    b.title = a.label + ' · ' + word(a.status) + ' · ' + a.dir
  }
  list.scrollTop = scroll
  const low = div(sidebar, 'side-bottom')
  nav(low, t('撤销上次同步', 'Undo last sync'), 'undo', false, () => review(true)).disabled =
    !data.head
  nav(low, t('同步历史', 'Sync history'), 'layers', false, showHistory).id = 'history'
  const pref = div(low, 'row')
  span(pref, 'grow muted', 'v' + data.appVersion)
  btn(
    pref,
    'mini',
    null,
    t('EN', '中'),
    () => {
      zh = !zh
      localStorage.lang = zh ? 'zh' : 'en'
      render()
    },
    t('切换至英语', 'Switch to Chinese'),
  )
  btn(
    pref,
    'mini',
    dark ? 'sun' : 'moon',
    '',
    () => {
      dark = !dark
      localStorage.theme = dark ? 'dark' : 'light'
      document.body.classList.toggle('dark', dark)
    },
    t('切换外观', 'Toggle theme'),
  )
  btn(pref, 'mini', 'help', '', help, t('使用说明', 'Help'))
  const head = clear('header')
  clear('notice')
  clear('toolbar')
  clear('body')
  clear('actions')
  if (page === 'audit' || page === 'doctor') return auditView(head)
  const heading = div(head, 'grow')
  const name =
    page === 'paths'
      ? t('Agent 目录', 'Agent directories')
      : source
        ? agent(source).label
        : t('技能矩阵', 'Skill matrix')
  const line = div(heading, 'title')
  el(line, 'h1', '', name)
  span(
    line,
    'pill accent',
    page === 'paths'
      ? data.agents.length
      : uniqueCount(data.skills.filter((s) => !source || s.agent === source)),
  )
  el(
    heading,
    'p',
    'truncate',
    page === 'paths'
      ? t(
          '检查识别依据和个人技能目录，可手动指定其他位置。',
          'Review detection signals and change personal skill folders.',
        )
      : source
        ? agent(source).dir
        : t(
            '点技能名查看简介，勾选目标 Agent 后可预览同步。',
            'Click a skill to read its overview, then choose where to install it.',
          ),
  )
  const right = div(head, 'header-right')
  btn(right, '', 'refresh', t('重新扫描', 'Scan'), () => refresh())
  btn(right, 'primary', 'plus', t('添加 Agent', 'Add agent'), () => edit())
  const notice = $('notice')
  if (page === 'grid' && missing().length) {
    const box = div(notice, 'banner row')
    box.append(icon('warn'))
    span(
      box,
      'grow',
      t(
        missing().length + ' 个 Agent 的个人技能目录未找到或无法读取。',
        missing().length === 1
          ? 'One personal skills folder is missing or unreadable.'
          : missing().length + ' personal skills folders missing or unreadable.',
      ),
    )
    btn(box, 'ghost', null, t('指定目录', 'Set folders'), () => missingDialog())
  }
  if (page === 'grid') grid()
  else paths()
}
function missingDialog(key) {
  const { body, foot } = popup(t('未找到部分技能目录', 'Missing skill folders'))
  el(
    body,
    'p',
    '',
    t(
      '检测到应用或配置痕迹，但下列个人目录缺失或不可读。可选已有目录，或确认默认位置，首次同步时再创建。',
      'App or config traces exist. Choose a folder or confirm the default for creation on first sync.',
    ),
  )
  for (const a of missing()) {
    const row = div(body, 'entry')
    row.append(badge(a))
    const info = div(row, 'grow')
    el(info, 'h3', '', a.label)
    div(info, 'pathline', a.dir)
    if (a.status === 'planned') div(info, 'muted', local('Create skills folder on confirmation'))
    if (a.executable) div(info, 'pathline', t('程序 · ', 'App · ') + a.executable)
    btn(row, '', null, t('指定目录', 'Set folder'), () => edit(a))
  }
  if (key) {
    const label = el(foot, 'label', 'grow row muted')
    const box = el(label, 'input')
    box.type = 'checkbox'
    box.onchange = () => (localStorage.missingDismissed = box.checked ? key : '')
    span(label, '', t('相同缺失项不再弹出', 'Remember this list'))
  }
  btn(foot, '', null, t('稍后处理', 'Later'), () => modal.close())
  btn(foot, 'primary', null, t('管理全部目录', 'All folders'), () => {
    modal.close()
    goto('paths')
  })
}
function paths() {
  const root = $('body')
  if (!data.agents.length) return empty(root)
  for (const a of data.agents) {
    const entry = div(root, 'entry')
    entry.append(badge(a))
    const info = div(entry, 'grow')
    const line = div(info, 'row wrap')
    el(line, 'h3', '', a.label)
    status(line, a.status)
    span(line, 'muted', a.signals.map(word).join(' · '))
    div(info, 'pathline', a.dir)
    if (a.shared.length)
      div(info, 'muted', t('共用此目录的应用 · ', 'Shared with · ') + a.shared.join(', '))
    const extras = a.locations.filter((l) => l.kind !== 'personal')
    if (extras.length) {
      const more = el(info, 'details')
      el(more, 'summary', '', t('其他来源（只读）', 'Other sources (read-only)') + ' · ' + a.extra)
      for (const loc of extras)
        div(more, 'pathline', word(loc.kind) + ' (' + loc.count + ') · ' + loc.root)
    }
    for (const w of data.warnings.filter((w) => w.id === a.id)) div(info, 'pathline', w.message)
    btn(entry, 'ghost link', null, t(a.count + ' 个个人技能', a.count + ' personal'), () =>
      goto('grid', a.id),
    )
    btn(entry, '', 'folder', t('设置', 'Edit'), () => edit(a))
  }
  const bar = $('actions')
  span(
    bar,
    'muted',
    t(
      '仅扫描常见位置。配置记录可能来自已卸载的应用。',
      'Standard locations only. App data may outlast an installation.',
    ),
  )
  btn(bar, '', null, t('返回技能矩阵', 'Back to matrix'), () => goto('grid'))
}
function edit(existing) {
  const { body, foot } = popup(
    existing ? existing.label + ' · ' + t('指定目录', 'Set folder') : t('添加 Agent', 'Add agent'),
  )
  const options = existing
    ? [existing]
    : [
        ...data.available,
        { id: '', label: t('自定义 Agent 或技能库', 'Custom agent or library'), dir: '' },
      ]
  let chosen = options[0]
  const pick = () => {
    input.value = chosen.dir
    extra.hidden = !!chosen.id
    hint.textContent = chosen.original ? t('默认位置 · ', 'Default · ') + chosen.original : ''
  }
  if (!existing) {
    el(body, 'label', 'field', t('选择未识别的 Agent', 'Choose an undetected agent'))
    select(
      body,
      options.map((a) => [a.id, a.label]),
      chosen.id,
      (id) => {
        chosen = options.find((a) => a.id === id)
        pick()
      },
      'Agent',
    )
  }
  const extra = div(body, '')
  el(extra, 'label', 'field', t('自定义标识', 'Custom ID'))
  const idBox = el(extra, 'input')
  idBox.placeholder = 'my-agent'
  el(body, 'label', 'field', t('个人技能目录', 'Personal skills folder'))
  const line = div(body, 'row')
  const input = el(line, 'input', 'grow')
  input.placeholder = t('输入绝对路径，或浏览文件夹', 'Absolute path or browse')
  btn(line, '', 'folder', t('浏览', 'Browse'), () =>
    task(async () => {
      const d = await call('choose')
      if (d) input.value = d
    }),
  )
  const hint = div(body, 'pathline')
  pick()
  el(
    body,
    'p',
    '',
    t(
      '选择包含多个技能文件夹的上级目录，例如 skills/示例名称/SKILL.md 中的 skills。保存只记录路径，首次同步时才会创建缺失目录。',
      'Select the parent of skill folders. Saving remembers the path. Missing folders are created only on first sync.',
    ),
  )
  const save = (reset) =>
    task(async () => {
      const id = chosen.id || idBox.value.trim()
      if (!existing && !chosen.id && [...data.agents, ...data.available].some((a) => a.id === id))
        throw Error(
          t('该名称已存在，请选择对应的 Agent。', 'ID already exists. Select that agent.'),
        )
      const next = await call('configure', { version: data.version, id, dir: input.value, reset })
      modal.close()
      hidden.delete(id)
      localStorage.hiddenAgents = JSON.stringify([...hidden])
      await load(next)
      toast(t('已更新目录，未改动技能。', 'Folders updated. No skills changed.'))
    })
  if (existing?.custom)
    btn(
      foot,
      'ghost',
      null,
      existing.preset ? t('恢复自动识别', 'Reset to auto') : t('移出列表', 'Forget folder'),
      () => save(true),
    )
  div(foot, 'grow')
  btn(foot, '', null, t('取消', 'Cancel'), () => modal.close())
  btn(foot, 'primary', null, t('保存路径', 'Save folder'), () => save(false))
}
function empty(root) {
  const box = div(root, 'blank')
  box.append(icon('folder'))
  el(box, 'h2', '', t('没找到可用的技能', 'No matching skills'))
  div(
    box,
    'muted',
    t(
      '请检查筛选条件，或手动选择包含技能的目录。',
      'Check filters or point to an existing skill library.',
    ),
  )
  btn(box, '', 'plus', t('指定技能目录', 'Set skills folder'), () =>
    edit(source ? agent(source) : undefined),
  )
}
function grid() {
  const bar = $('toolbar')
  const tools = div(bar, 'tools')
  const box = div(tools, 'search')
  box.append(icon('search'))
  const search = el(box, 'input')
  search.type = 'search'
  search.value = query
  search.placeholder = t('搜索技能名称、用途或来源', 'Search names, uses or agents')
  search.setAttribute('aria-label', search.placeholder)
  el(box, 'kbd', '', '/')
  search.oninput = () => {
    query = search.value
    table()
  }
  select(
    tools,
    [
      ['', t('全部类型', 'All types')],
      ...['personal', 'shared', 'builtin', 'embedded', 'plugin', 'legacy', 'managed'].map((k) => [
        k,
        word(k),
      ]),
    ],
    filter,
    (v) => {
      filter = v
      table()
    },
    t('技能类型', 'Skill type'),
  )
  const end = div(bar, 'tools')
  const pending = btn(
    end,
    '',
    null,
    '',
    () => {
      pendingOnly = !pendingOnly
      table()
    },
    t('仅看待同步', 'Show pending'),
  )
  pending.id = 'pending'
  btn(end, '', 'columns', t('显示列', 'Columns'), columns)
  table()
}
function columns() {
  const { body, foot } = popup(t('显示哪些 Agent', 'Visible agents'))
  el(
    body,
    'p',
    '',
    t('只影响显示。已勾选的任务会保留在预览里。', 'Hiding a column keeps its queued changes.'),
  )
  const draft = new Set(hidden)
  const boxes = []
  for (const a of data.agents) {
    const row = el(body, 'label', 'choice')
    const box = el(row, 'input')
    box.type = 'checkbox'
    box.checked = !draft.has(a.id)
    boxes.push(box)
    box.onchange = () => (box.checked ? draft.delete(a.id) : draft.add(a.id))
    row.append(badge(a))
    span(row, 'grow', a.label)
    status(row, a.status)
  }
  btn(foot, 'ghost', null, t('显示全部', 'Select all'), () => {
    draft.clear()
    for (const b of boxes) b.checked = true
  })
  btn(foot, 'primary', null, t('完成', 'Done'), () => {
    if (data.agents.length && data.agents.every((a) => draft.has(a.id)))
      return error(t('请至少显示一个目标。', 'Show at least one target.'))
    hidden = draft
    localStorage.hiddenAgents = JSON.stringify([...hidden])
    modal.close()
    table()
  })
}
function groups() {
  const map = new Map()
  const q = query.trim().toLowerCase()
  for (const s of data.skills) {
    if (!map.has(s.name)) map.set(s.name, [])
    map.get(s.name).push(s)
  }
  const entries = []
  for (const [name, all] of map) {
    const variants = all.filter(
      (s) =>
        (!source || source === s.agent) &&
        (!filter || filter === s.kind || (filter === 'managed' && s.managed)),
    )
    const matches = q
      ? variants.filter((s) =>
          [s.description, s.whenToUse, name, agent(s.agent).label]
            .join(' ')
            .toLowerCase()
            .includes(q),
        )
      : variants
    if (!matches.length) continue
    const queued = [...picks.values()].find((r) => copy(r.source)?.name === name)
    if (pendingOnly && !queued) continue
    const s =
      variants.find((s) => s.key === queued?.source) ||
      variants.find((s) => s.key === preferred.get(name)) ||
      variants.find((s) => s.kind === 'personal' && !s.error && !s.managed) ||
      variants.find((s) => !s.error && !s.managed) ||
      variants.find((s) => !s.error) ||
      variants.find((s) => !s.managed) ||
      variants[0]
    const intro = matches.includes(s) ? s : matches[0]
    entries.push({ name, all, s, intro, variants, locked: queued && queued.source !== s.key })
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name))
}
const routeKey = (s, a) => s.name + ':' + a.id
const unavailable = (a) => !['ready', 'planned'].includes(a.status)
function location(row, a) {
  const existing = row.all.find((s) => s.agent === a.id && s.kind === 'personal')
  if (a.id === row.s.agent) return 'source'
  if (existing && !existing.managed) return 'installed'
  if (row.all.some((s) => s.agent === a.id && ['shared', 'legacy'].includes(s.kind)))
    return 'shared'
  if (row.locked || row.s.error) return 'disabled'
  if (unavailable(a)) return 'missing'
  if (row.s.root === a.dir) return 'shared'
  return existing ? 'managed' : 'new'
}
function table(keep = false) {
  const root = $('body'),
    top = root.scrollTop,
    x = root.scrollLeft
  root.replaceChildren()
  const entries = groups(),
    targets = data.agents.filter((a) => !hidden.has(a.id))
  const toggle = $('pending')
  toggle.textContent = t('待同步 ', 'Pending ') + picks.size
  toggle.className = pendingOnly ? 'primary' : ''
  toggle.setAttribute('aria-pressed', String(pendingOnly))
  actions()
  if (!entries.length) return empty(root)
  const tbl = el(root, 'table')
  const cols = el(tbl, 'colgroup')
  el(cols, 'col', 'first')
  for (const a of targets) el(cols, 'col', 'target')
  const head = el(el(tbl, 'thead'), 'tr')
  const title = el(head, 'th')
  const text = div(title, 'row')
  span(text, '', t('技能名称', 'Skill'))
  span(text, 'pill', entries.length)
  div(title, 'skill-meta', t('来源 / 类型', 'Source / Type'))
  for (const a of targets) {
    const th = el(head, 'th')
    const b = btn(
      th,
      'column',
      null,
      '',
      () => {
        if (unavailable(a)) return edit(a)
        const rows = entries.filter((r) => ['new', 'managed'].includes(location(r, a)))
        if (!rows.length)
          return toast(t('当前列没有可选目标。', 'No selectable cells in this column.'))
        const clearAll = rows.every((r) => picks.has(routeKey(r.s, a)))
        for (const { s } of rows) {
          const key = routeKey(s, a)
          if (clearAll) picks.delete(key)
          else picks.set(key, { source: s.key, target: a.id })
        }
        table(true)
      },
      a.label +
        ' · ' +
        word(a.status) +
        ' · ' +
        (unavailable(a)
          ? t('指定目录', 'Set folder')
          : t('批量切换当前筛选结果', 'Toggle visible rows')) +
        ' · ' +
        a.dir,
    )
    b.append(badge(a))
    span(b, a.id === 'deepseek' ? 'harness-name' : 'truncate', a.label)
  }
  const tbody = el(tbl, 'tbody')
  for (const row of entries) {
    const { s, name, variants } = row
    const selected = [...picks.values()].some((r) => r.source === s.key)
    const tr = el(tbody, 'tr', selected ? 'pending' : '')
    const first = el(tr, 'td')
    const about = btn(
      first,
      'name',
      null,
      name,
      () => detail(row),
      t('查看技能简介 · ', 'View skill overview · ') + name,
    )
    about.setAttribute('aria-haspopup', 'dialog')
    const tip = row.intro.description || row.intro.whenToUse
    if (tip) about.title = name + ' · ' + (tip.length > 200 ? tip.slice(0, 200) + '…' : tip)
    const label = span(about, 'about-link')
    label.append(icon('book'), t('简介', 'About'))
    const meta = div(first, 'skill-meta row')
    if (variants.length > 1) {
      const opts = variants.map((v) => [v.key, agent(v.agent).label + ' · ' + word(v.kind)])
      const box = select(
        meta,
        opts,
        s.key,
        (val) => {
          if (selected) {
            box.value = s.key
            return toast(
              t('请先取消这一行的待同步选择。', 'Clear this row before switching source.'),
            )
          }
          preferred.set(name, val)
          table(true)
        },
        t('选择来源 ', 'Select source ') + name,
      )
      box.title = s.dir
    } else {
      span(meta, 'truncate', agent(s.agent).label)
      span(meta, 'pill', word(s.managed ? 'managed' : s.kind))
    }
    if ((s.error && s.kind !== 'embedded') || row.locked)
      span(
        meta,
        'pill warn',
        s.error ? t('需检查', 'Review') : t('其他来源已选', 'Queued elsewhere'),
      )
    for (const a of targets) {
      const cell = el(tr, 'td'),
        kind = location(row, a),
        key = routeKey(s, a)
      const on = picks.get(key)?.source === s.key
      const reason = {
        source: t('来源', 'Source'),
        installed: t('已有个人副本，查看详情', 'Personal copy exists'),
        missing: t('指定目录', 'Set folder'),
        shared: t('在共享或其他目录中已有此技能', 'Already in a shared or secondary folder'),
        disabled: t('请检查来源', 'Check source'),
        managed: t('检查更新', 'Check for updates'),
        new: t('选择安装', 'Select install'),
      }[kind]
      const b = btn(
        cell,
        'cell ' + kind,
        null,
        '',
        () => {
          if (kind === 'missing') return edit(a)
          if (!['new', 'managed'].includes(kind)) return detail(row)
          if (on) picks.delete(key)
          else picks.set(key, { source: s.key, target: a.id })
          table(true)
        },
        name + ' → ' + a.label + ' · ' + reason,
      )
      if (['source', 'installed', 'shared'].includes(kind)) {
        span(b, 'symbol ' + kind).append(icon(kind === 'source' ? 'up' : 'check'))
      } else if (kind === 'disabled') {
        b.disabled = true
        b.textContent = '–'
      } else if (kind === 'missing') {
        b.append(icon('folder'))
      } else if (kind === 'managed' && !on) {
        span(b, 'symbol').append(icon('check'))
        b.append(icon('refresh'))
      } else {
        if (kind === 'managed') b.append(icon('refresh'))
        span(b, 'toggle' + (on ? ' on' : ''))
        b.setAttribute('role', 'switch')
        b.setAttribute('aria-checked', String(on))
      }
    }
  }
  if (keep) {
    root.scrollTop = top
    root.scrollLeft = x
  } else {
    root.scrollTop = 0
    root.scrollLeft = 0
  }
}
function actions() {
  const bar = clear('actions')
  const info = div(bar, 'legend muted')
  for (const [cls, ic, label] of [
    ['source', 'up', t('来源', 'Source')],
    ['installed', 'check', t('已有副本', 'Present')],
    ['', 'refresh', t('可检查更新', 'Managed')],
    ['', 'folder', t('需指定', 'Set folder')],
  ]) {
    const item = div(info, 'row' + (ic === 'folder' ? ' optional' : ''))
    if (cls) span(item, 'symbol ' + cls).append(icon(ic))
    else item.append(icon(ic))
    span(item, '', label)
  }
  const right = div(bar, 'row')
  if (picks.size)
    btn(right, 'ghost', null, t('清空', 'Clear'), () => {
      picks.clear()
      pendingOnly = false
      table(true)
    })
  btn(right, 'primary', 'sync', t('预览同步', 'Preview') + '  (' + picks.size + ')', () =>
    review(false),
  ).disabled = !picks.size
}
const personalSources = () =>
  data.agents.filter(
    (a) => a.count && a.status === 'ready' && (!data.project || data.project.from === a.id),
  )
const fixable = (cell) => ['create', 'update'].includes(cell.status)
const fixKey = (cell) => copy(cell.source).name + ':' + cell.target
const auditLabel = (status) =>
  ({
    same: t('一致', 'Match'),
    create: t('缺失', 'Missing'),
    update: t('待更新', 'Outdated'),
    shared: t('共享', 'Shared'),
    conflict: t('冲突', 'Conflict'),
    blocked: t('受阻', 'Blocked'),
  })[status]

async function inspect(id, dest = 'audit') {
  const options = personalSources()
  const from = options.find((a) => a.id === id) || options.sort((a, b) => b.count - a.count)[0]
  repairs.clear()
  auditFilter = ''
  audit = null
  if (from) {
    try {
      audit = await call('audit', { version: data.version, from: from.id })
    } catch (error) {
      goto(data.project ? 'audit' : 'grid')
      throw error
    }
  }
  goto(dest)
}
function auditView(head) {
  const heading = div(head, 'grow')
  const diagnosis = page === 'doctor'
  el(
    heading,
    'h1',
    '',
    diagnosis ? t('兼容性诊断', 'Compatibility diagnostics') : t('一致性检查', 'Consistency check'),
  )
  el(
    heading,
    'p',
    'truncate',
    data.project
      ? data.project.root
      : diagnosis
        ? t(
            '静态检查适配规则、附件和运行环境，不执行技能。',
            'Static checks for policies, references and runtimes. No skill code runs.',
          )
        : t(
            '对照来源适配后的内容，点击状态查看文件差异。',
            'Compare adapted copies. Click a status to inspect files.',
          ),
  )
  const right = div(head, 'header-right')
  if (data.project) btn(right, '', 'folder', t('项目配置', 'Project settings'), projectInfo)
  btn(right, '', 'refresh', t('重新检查', 'Recheck'), () => refresh())
  if (!audit && data.project) {
    const box = div($('body'), 'blank')
    el(box, 'h2', '', t('项目来源中未找到技能', 'No skills in the project source'))
    div(box, 'pathline', agent(data.project.from).dir)
    return
  }
  if (!audit) return empty($('body'))
  const tools = div($('toolbar'), 'tools')
  span(tools, 'muted', t('对照来源', 'Source'))
  tools.append(badge(agent(audit.from)))
  const sources = personalSources().map((a) => [a.id, a.label + ' · ' + a.count])
  select(
    tools,
    sources,
    audit.from,
    (id) => task(() => inspect(id, page)),
    t('对照来源', 'Source'),
  ).title = agent(audit.from).dir
  const search = div($('toolbar'), 'search')
  search.append(icon('search'))
  const input = el(search, 'input')
  input.type = 'search'
  input.value = query
  input.placeholder = t('搜索来源技能', 'Search source skills')
  input.setAttribute('aria-label', input.placeholder)
  input.oninput = () => {
    query = input.value
    if (diagnosis) diagnosticRows()
    else auditTable(false)
  }
  if (diagnosis) return diagnostics()
  if (data.project?.extras.length)
    btn(
      $('notice'),
      'ghost link',
      'warn',
      t('目标独有技能', 'Destination-only skills') + ' · ' + data.project.extras.length,
      projectInfo,
    )
  if (audit.shared.length) {
    const pairs = audit.shared.map((s) => agent(s.id).label + ' / ' + agent(s.owner).label)
    div(
      $('notice'),
      'muted',
      t('共用目录，仅检查一次 · ', 'Shared folders checked once · ') + pairs.join(', '),
    )
  }
  const counts = div($('notice'), 'audit-counts')
  for (const key of ['', 'same', 'create', 'update', 'conflict', 'blocked', 'shared']) {
    const n = key ? audit.cells.filter((c) => c.status === key).length : audit.cells.length
    if (key && !n) continue
    const b = btn(counts, 'stat ' + key, null, key ? auditLabel(key) : t('全部', 'All'), () => {
      auditFilter = key
      auditTable(false)
    })
    b.dataset.kind = key
    el(b, 'strong', '', n)
  }
  auditTable(false)
}
function auditTable(keep = true) {
  const root = $('body'),
    top = root.scrollTop,
    x = root.scrollLeft
  root.replaceChildren()
  for (const b of document.querySelectorAll('.stat'))
    b.setAttribute('aria-pressed', String(b.dataset.kind === auditFilter))
  const matches = (c) => !auditFilter || c.status === auditFilter
  const skills = new Map(data.skills.map((s) => [s.key, s]))
  const q = query.trim().toLowerCase()
  const rows = [...Map.groupBy(audit.cells, (c) => c.source)].filter(
    ([key, cells]) => skills.get(key).name.toLowerCase().includes(q) && cells.some(matches),
  )
  const visible = rows.flatMap(([, cells]) => cells.filter((c) => matches(c) && fixable(c)))
  function toggle(cells) {
    const all = cells.every((c) => repairs.has(fixKey(c)))
    if (!all && new Set([...repairs.keys(), ...cells.map(fixKey)]).size > 500) {
      toast(local('Choose 1–500 destinations'))
      return auditTable()
    }
    for (const c of cells) {
      if (all) repairs.delete(fixKey(c))
      else repairs.set(fixKey(c), { source: c.source, target: c.target })
    }
    auditTable()
  }
  const bar = clear('actions')
  const all = visible.length && visible.every((c) => repairs.has(fixKey(c)))
  btn(
    bar,
    'ghost link',
    all ? 'close' : 'check',
    all ? t('取消本页选择', 'Deselect visible') : t('选择可修复项', 'Select fixable'),
    () => toggle(visible),
  ).disabled = !visible.length
  const right = div(bar, 'row')
  if (repairs.size)
    btn(right, 'ghost', null, t('清空', 'Clear'), () => {
      repairs.clear()
      auditTable()
    })
  else
    span(
      right,
      'muted',
      t('仅缺失和待更新项可修复', 'Only missing and outdated copies can be fixed'),
    )
  btn(right, 'primary', 'sync', t('预览修复', 'Preview fixes') + '  (' + repairs.size + ')', () =>
    review(false, true),
  ).disabled = !repairs.size
  if (!rows.length) {
    const box = div(root, 'blank')
    box.append(icon('audit'))
    el(
      box,
      'h2',
      '',
      audit.targets.length
        ? t('没有匹配的技能', 'No matching skills')
        : t('还没有独立的目标目录', 'No separate destinations yet'),
    )
    if (!audit.targets.length)
      btn(box, '', 'folder', t('管理 Agent 目录', 'Manage folders'), () => goto('paths'))
    return
  }
  const tbl = el(root, 'table', 'audit-table')
  const cols = el(tbl, 'colgroup')
  el(cols, 'col', 'first')
  for (const id of audit.targets) el(cols, 'col', 'audit-col')
  const head = el(el(tbl, 'thead'), 'tr')
  const sourceCell = el(head, 'th')
  div(sourceCell, 'row', t('来源技能', 'Source skills') + ' · ' + rows.length)
  div(sourceCell, 'skill-meta', agent(audit.from).label)
  for (const id of audit.targets) {
    const a = agent(id)
    const subset = visible.filter((c) => c.target === id)
    const b = btn(
      el(head, 'th'),
      'column',
      null,
      '',
      () => toggle(subset),
      a.label + ' · ' + t('切换本列可修复项', 'Toggle fixable copies') + ' · ' + a.dir,
    )
    b.disabled = !subset.length
    b.append(badge(a))
    span(b, id === 'deepseek' ? 'harness-name' : 'truncate', a.label)
  }
  const body = el(tbl, 'tbody')
  for (const [key, cells] of rows) {
    const s = skills.get(key)
    const tr = el(body, 'tr')
    const td = el(tr, 'td')
    const name = div(td, 'truncate', s.name)
    name.title = s.dir
    const blurb = div(td, 'skill-meta truncate', s.description || word(s.kind))
    blurb.title = s.description || ''
    for (const c of cells) {
      const label = auditLabel(c.status)
      const desc = s.name + ' → ' + agent(c.target).label + ' · ' + label
      const cell = div(el(tr, 'td'), 'audit-cell' + (matches(c) ? '' : ' dim'))
      if (fixable(c)) {
        const box = el(cell, 'input')
        box.type = 'checkbox'
        box.checked = repairs.has(fixKey(c))
        box.disabled = !matches(c)
        box.setAttribute('aria-label', t('选择修复 ', 'Select fix ') + desc)
        box.onchange = () => toggle([c])
      }
      const b = btn(cell, 'result ' + c.status, null, label, () => auditDetail(c, toggle), desc)
      if (!fixable(c))
        b.prepend(
          icon({ same: 'check', conflict: 'warn', blocked: 'close', shared: 'layers' }[c.status]),
        )
    }
  }
  root.scrollTop = keep ? top : 0
  root.scrollLeft = keep ? x : 0
}
function switchProject(personal) {
  task(async () => {
    const next = await call('openProject', { personal, zh })
    if (!next) return
    picks.clear()
    preferred.clear()
    repairs.clear()
    audit = null
    page = personal ? 'grid' : 'audit'
    source = filter = query = ''
    modal.close()
    await load(next)
  })
}
function projectInfo() {
  const { body, foot } = popup(t('项目配置', 'Project settings'), true)
  const p = data.project
  div(body, 'pathline', p.root + '/skillportage.yml')
  el(
    body,
    'p',
    '',
    t(
      '直接编辑配置文件后，点「重新检查」载入。同步时更新 skillportage.lock，建议和技能一起提交。',
      'Edit the configuration file and recheck to reload. Commit skillportage.lock with the skills after a sync.',
    ),
  )
  for (const a of data.agents) {
    const row = div(body, 'entry')
    row.append(badge(a))
    const info = div(row, 'grow')
    el(
      info,
      'h3',
      '',
      a.label + ' · ' + (a.id === p.from ? t('来源', 'Source') : t('目标', 'Destination')),
    )
    div(info, 'pathline', a.dir)
  }
  if (p.only.length) div(body, 'pathline', 'only · ' + p.only.join(', '))
  if (p.extras.length) {
    el(
      body,
      'h3',
      'copies-title',
      t('目标独有技能（不会自动删除）', 'Destination only (kept on disk)'),
    )
    for (const item of p.extras) div(body, 'pathline', agent(item.id).label + ' / ' + item.name)
  }
  btn(foot, 'primary', null, t('关闭', 'Close'), () => modal.close())
}
function showHistory() {
  task(async () => {
    const batches = await call('recentHistory')
    const { body, foot } = popup(t('同步历史', 'Sync history'), true)
    el(
      body,
      'p',
      '',
      t(
        '本机最近 30 批尚未撤销的同步，按时间倒序显示。只能撤销最新一批。',
        'Up to 30 active batches across this machine. Only the latest can be undone.',
      ),
    )
    if (!batches.length) div(body, 'blank', t('暂无记录', 'No active batches'))
    for (const batch of batches) {
      const panel = el(body, 'details', 'review')
      panel.open = batch === batches[0]
      const line = el(
        panel,
        'summary',
        '',
        new Date(batch.time).toLocaleString(zh ? 'zh-CN' : 'en') +
          ' · ' +
          batch.rows.length +
          t(' 项', ' changes'),
      )
      line.title = batch.id
      if (batch.project) div(panel, 'pathline', batch.project)
      for (const r of batch.rows) {
        el(panel, 'h3', 'copies-title', r.name + ' · ' + r.from + ' → ' + r.target)
        div(panel, 'pathline', r.dest)
      }
    }
    btn(foot, '', null, t('关闭', 'Close'), () => modal.close())
    if (batches.length && (!data.project || batches[0].project === data.project.root))
      btn(foot, 'primary', 'undo', t('预览撤销', 'Preview undo'), () => review(true))
  })
}
const diagnosisLabel = (s) =>
  ({
    pass: t('通过', 'Pass'),
    review: t('需核对', 'Review'),
    blocked: t('有问题', 'Issues'),
    'missing-file': t('引用的附件不存在', 'Missing local file'),
    'invalid-link': t('链接编码无效', 'Invalid link encoding'),
    'external-path': t('引用了技能目录外的路径', 'Path outside the skill'),
    'runtime-unverified': t('在本机 PATH 中未找到解释器', 'Runtime not found on PATH'),
    'tool-permissions': t('请核对目标的工具权限', 'Check tool permissions'),
    dependencies: t('请确认目标已配置相关依赖', 'Verify dependencies on the target'),
    'omitted-field': t('适配时移除字段', 'Field omitted on export'),
    compatibility: t('兼容性问题', 'Compatibility issue'),
    duplicate: t('名称冲突', 'Duplicate name'),
  })[s] || s
function diagnostics() {
  const counts = div($('notice'), 'audit-counts')
  for (const key of ['', 'blocked', 'review', 'pass']) {
    const n = audit.cells.filter((c) => !key || c.diagnostic.status === key).length
    const b = btn(
      counts,
      'stat ' + ({ blocked: 'blocked', review: 'conflict', pass: 'same' }[key] || ''),
      null,
      key ? diagnosisLabel(key) : t('全部', 'All'),
      () => {
        auditFilter = key
        diagnosticRows()
      },
    )
    b.dataset.kind = key
    el(b, 'strong', '', n)
  }
  span(
    $('actions'),
    'muted',
    t(
      '仅分析来源及适配结果。通过不代表客户端实际加载或依赖可用。',
      'Static source and adaptation checks cannot confirm runtime activation.',
    ),
  )
  btn($('actions'), '', 'audit', t('查看一致性', 'Check copies'), () =>
    task(() => inspect(audit.from)),
  )
  diagnosticRows()
}
function diagnosticRows() {
  const root = clear('body')
  for (const b of document.querySelectorAll('.stat'))
    b.setAttribute('aria-pressed', String(b.dataset.kind === auditFilter))
  const ranks = { blocked: 0, review: 1, pass: 2 }
  const rows = audit.cells
    .map((c) => c.diagnostic)
    .filter(
      (r) =>
        (!auditFilter || r.status === auditFilter) &&
        r.name.toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => ranks[a.status] - ranks[b.status])
  if (!rows.length) div(root, 'blank', t('没有匹配的检查结果', 'No matching checks'))
  for (const row of rows) {
    const box = div(root, 'entry')
    box.append(badge(agent(row.target)))
    const info = div(box, 'grow')
    const top = div(info, 'row wrap')
    el(top, 'h3', '', row.name)
    span(top, 'muted', agent(row.from).label + ' → ' + agent(row.target).label)
    for (const f of row.findings)
      div(info, 'pathline', diagnosisLabel(f.code) + ' · ' + local(f.detail))
    span(
      box,
      'pill ' + { pass: 'good', review: 'warn', blocked: 'bad' }[row.status],
      diagnosisLabel(row.status),
    )
  }
  root.scrollTop = 0
}
async function compareCopy(c) {
  const plan = await call('prepare', {
    version: data.version,
    routes: [{ source: c.source, target: c.target }],
    resolve: true,
  })
  const [r] = plan.rows
  const { body, foot } = popup(t('解决冲突 · ', 'Resolve conflict · ') + r.name, true)
  modal.classList.add('compare')
  div(
    body,
    'banner',
    t(
      '接管会先备份，再用适配后的来源替换整个目标目录。目标独有的文件也会移除，可从同步历史撤销。',
      'Taking over saves a backup, then replaces the entire destination, including files found only there. Undo is available in sync history.',
    ),
  )
  const files = r.diff.filter((f) => f.kind !== 'same')
  const tabs = div(body, 'row wrap file-tabs')
  const halves = div(body, 'split')
  const panes = []
  for (const [label, file] of [
    [t('当前目标', 'Current destination') + ' · ' + agent(r.target).label, r.dest],
    [t('适配后', 'After adaptation') + ' · ' + agent(r.from).label, r.source],
  ]) {
    const half = div(halves, 'grow')
    el(half, 'h3', '', label)
    div(half, 'pathline', file)
    panes.push(el(half, 'pre'))
  }
  const show = (file) => {
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.title === file.file))
    for (const [i, pane] of panes.entries()) {
      pane.replaceChildren()
      if ((i === 0 && file.kind === 'add') || (i === 1 && file.kind === 'remove'))
        span(pane, 'muted', t('无此文件', 'File absent'))
      else if (!file.lines)
        span(
          pane,
          'muted',
          t('仅显示文件信息', 'Metadata only') +
            ' · ' +
            (i === 0 ? (file.beforeSize ?? file.size) : file.size) +
            ' B',
        )
      else
        for (const [sign, text] of file.lines) {
          if (sign === (i === 0 ? '+' : '-')) continue
          span(pane, sign === '-' ? 'minus' : sign === '+' ? 'plus' : '', sign + ' ' + text)
        }
      pane.scrollTop = 0
    }
  }
  for (const f of files)
    btn(
      tabs,
      '',
      null,
      word(f.kind) + ' · ' + f.file + (f.mode ? ' ' + f.mode : ''),
      () => show(f),
      f.file,
    )
  show(files[0])
  const label = el(foot, 'label', 'row grow muted')
  const accept = el(label, 'input')
  accept.type = 'checkbox'
  span(label, '', t('已核对整个目录，允许替换', 'I reviewed the full folder and allow replacement'))
  btn(foot, '', null, t('保留目标', 'Keep destination'), () => modal.close())
  const apply = btn(foot, 'primary', null, t('备份并接管', 'Back up & replace'), () =>
    task(async () => {
      if (!accept.checked) return
      await call('commit', { token: plan.token })
      modal.close()
      await load(await call('scan'))
      toast(t('已备份并接管，可撤销。', 'Backed up and replaced. Undo is available.'))
    }),
  )
  apply.disabled = true
  accept.onchange = () => {
    apply.disabled = !accept.checked
  }
}
function auditDetail(c, toggle) {
  if (c.resolvable) return task(() => compareCopy(c))
  const s = copy(c.source)
  const { body, foot } = popup(s.name + ' · ' + auditLabel(c.status), true)
  for (const [a, file] of [
    [agent(s.agent), s.dir],
    [agent(c.target), c.dest],
  ]) {
    const box = div(body, 'review')
    const line = div(box, 'row')
    line.append(badge(a))
    el(line, 'h3', '', a.label)
    span(line, 'muted', a.id === s.agent ? t('来源', 'Source') : t('目标', 'Destination'))
    div(box, 'pathline', file)
  }
  for (const note of c.notes) div(body, 'notice', local(note))
  if (c.diff.length) {
    el(body, 'h3', 'copies-title', t('目标文件差异', 'Destination changes') + ' · ' + c.diff.length)
    for (const f of c.diff)
      div(
        body,
        'pathline',
        word(f.kind) + '  ' + f.file + '  ' + f.size + ' B' + (f.mode ? ' ' + f.mode : ''),
      )
  } else if (c.status === 'same')
    el(
      body,
      'p',
      '',
      t('目标与适配后的技能及附件一致。', 'Skill and attachments match the adapted source.'),
    )
  btn(foot, '', null, t('关闭', 'Close'), () => modal.close())
  if (fixable(c))
    btn(
      foot,
      'primary',
      null,
      repairs.has(fixKey(c)) ? t('取消选择', 'Deselect') : t('选择修复', 'Select fix'),
      () => {
        toggle([c])
        modal.close()
      },
    )
}
function detail({ s, all, intro }) {
  const { body, foot } = popup(s.name, true)
  const panel = el(body, 'section', 'overview')
  const heading = div(panel, 'row wrap')
  heading.append(icon('book'))
  el(heading, 'h3', '', t('技能简介', 'Skill overview'))
  const credits = span(heading, 'muted')
  const content = div(panel, 'selectable')
  content.setAttribute('aria-live', 'polite')
  const section = div(body, 'row copies-title')
  el(section, 'h3', '', t('来源与位置', 'Sources and locations'))
  span(section, 'pill', String(all.length))
  const switches = new Map()
  function show(item) {
    credits.textContent = agent(item.agent).label + ' · ' + word(item.kind)
    content.replaceChildren()
    const origin = {
      excerpt: t('摘自技能正文', 'From the skill document'),
      short: t('作者短说明', 'Author summary'),
    }[item.descriptionSource]
    if (origin) div(content, 'intro-origin', origin)
    if (item.description) el(content, 'p', '', item.description)
    else if (!item.whenToUse)
      el(
        content,
        'p',
        '',
        item.descriptionSource === 'unavailable'
          ? t(
              '无法读取简介。请检查下方路径和文件权限，或重新扫描。',
              'Overview unavailable. Check the path and file permissions, or rescan.',
            )
          : t('技能文档中没有可显示的简介。', 'No introduction was found in this skill document.'),
      )
    if (item.whenToUse) {
      div(content, 'intro-origin', t('适用场景', 'When to use'))
      el(content, 'p', '', item.whenToUse)
    }
    for (const [key, button] of switches) {
      const current = item.key === key
      button.setAttribute('aria-pressed', String(current))
      button.lastElementChild.textContent = current
        ? t('正在查看', 'Viewing')
        : t('查看简介', 'View overview')
    }
    body.scrollTop = 0
  }
  for (const item of all) {
    const box = div(body, 'review')
    const line = div(box, 'row wrap')
    const a = agent(item.agent)
    line.append(badge(a))
    el(line, 'h3', '', a.label)
    span(line, 'pill', word(item.kind))
    if (item.key === s.key) span(line, 'pill accent', t('当前来源', 'Source'))
    if (item.managed) span(line, 'pill good', word('managed'))
    if (all.length > 1) {
      div(line, 'grow')
      const button = btn(
        line,
        'ghost link view-copy',
        'book',
        t('查看简介', 'View overview'),
        () => show(item),
        t('查看简介 · ', 'View overview · ') + a.label + ' · ' + word(item.kind),
      )
      switches.set(item.key, button)
    }
    div(box, 'pathline', item.demoPath || item.dir)
    if (item.error) div(box, 'notice', local(item.error))
    if (item.key !== s.key && !item.error)
      btn(box, 'ghost link', null, t('用作来源', 'Use as source'), () => {
        if ([...picks.values()].some((r) => copy(r.source).name === s.name))
          return error(t('请先取消该技能的待同步任务。', 'Clear this skill from the queue first.'))
        preferred.set(s.name, item.key)
        modal.close()
        goto('grid')
      })
  }
  show(intro)
  if (all.length > 1)
    span(
      foot,
      'muted grow',
      t('查看其他简介不会切换同步来源。', 'Viewing another copy keeps your sync source.'),
    )
  btn(foot, 'primary', null, t('关闭', 'Done'), () => modal.close())
}
function review(undo, repair = false) {
  task(async () => {
    const queue = repair ? repairs : picks
    const plan = await call('prepare', { version: data.version, routes: [...queue.values()], undo })
    const { body, foot } = popup(
      undo
        ? t('撤销上次同步', 'Undo last batch')
        : repair
          ? t('修复预览', 'Review fixes')
          : t('同步预览', 'Review sync'),
      true,
    )
    const issues = plan.rows.filter((r) => ['blocked', 'conflict'].includes(r.status))
    const changes = plan.rows.filter((r) => !['blocked', 'conflict', 'same'].includes(r.status))
    el(
      body,
      'p',
      '',
      undo
        ? t(
            '将撤销共享历史中的最近一批操作，请核对所有目标目录。',
            'The last batch may include other projects. Check all destinations.',
          )
        : data.project
          ? t(
              '确认后写入所选项目目录并更新 skillportage.lock。',
              'Confirmation updates selected project folders and skillportage.lock.',
            )
          : t(
              '仅在确认后写入个人技能目录。安装后可能需要重启目标 Agent。',
              'Confirm to write the selected folders. You may need to restart the target agent.',
            ),
    )
    if (issues.length)
      div(
        body,
        'banner',
        t(
          '已暂停整批同步，请处理冲突或移除受阻项。',
          'Batch paused. Resolve issues or remove blocked items.',
        ),
      )
    for (const r of plan.rows) {
      const box = div(body, 'review')
      const line = div(box, 'row wrap')
      el(line, 'h3', '', r.name)
      span(
        line,
        'grow muted',
        (agent(r.from)?.label || r.from) + ' → ' + (agent(r.target)?.label || r.target),
      )
      status(line, r.status)
      div(box, 'pathline', r.dest)
      for (const n of r.notes) div(box, 'notice', local(n))
      for (const [label, files] of [
        [t('适配变化', 'Adaptation'), r.adapt],
        [t('目标文件', 'Destination files'), r.diff],
      ]) {
        if (!files?.length) continue
        const list = el(box, 'details')
        el(list, 'summary', '', label + ' · ' + files.length)
        for (const f of files) {
          div(
            list,
            'pathline',
            word(f.kind) + '  ' + f.file + '  ' + f.size + ' B' + (f.mode ? ' ' + f.mode : ''),
          )
          if (f.lines?.length) {
            const pre = el(list, 'pre')
            for (const [sign, txt] of f.lines)
              span(pre, sign === '+' ? 'plus' : sign === '-' ? 'minus' : '', sign + ' ' + txt)
          }
        }
      }
    }
    if (issues.length && !undo)
      btn(foot, 'ghost link', null, t('移除受阻项', 'Remove blocked'), () => {
        for (const r of issues) queue.delete(r.name + ':' + r.target)
        modal.close()
        pendingOnly = false
        if (repair) auditTable()
        else table(true)
        if (queue.size) review(false, repair)
      })
    div(foot, 'grow')
    btn(foot, '', null, t('返回', 'Back'), () => modal.close())
    btn(
      foot,
      'primary',
      null,
      (undo
        ? t('确认撤销', 'Undo')
        : repair
          ? t('确认修复', 'Apply fixes')
          : t('确认安装', 'Install')) +
        '  (' +
        changes.length +
        ')',
      () =>
        task(async () => {
          await call('commit', { token: plan.token })
          modal.close()
          queue.clear()
          pendingOnly = false
          toast(
            undo
              ? t('已撤销上次同步', 'Last sync undone')
              : t('同步完成，共 ' + changes.length + ' 项。', changes.length + ' changes applied.'),
          )
          await load(await call('scan'))
        }),
    ).disabled = !plan.canApply
  })
}
function help() {
  const { body, foot } = popup(t('如何同步技能', 'How to sync'))
  for (const [title, content] of [
    [
      t('一致性检查', 'Consistency check'),
      t(
        '选择个人技能来源或打开项目。点状态查看文件差异，勾选缺失或待更新项后可预览修复。逐个核对冲突，接管会先备份，再替换整个目标技能目录。',
        'Choose a personal source or open a project. Click a status to inspect files. Preview fixes for missing or outdated copies. Review conflicts individually. Replacement backs up the entire destination skill folder first.',
      ),
    ],
    [
      t('兼容性诊断', 'Diagnostics'),
      t(
        '检查文档引用的附件、脚本解释器和工具权限。诊断不会运行技能，请在目标客户端确认能否使用。',
        'Check linked files, script runtimes and tool permissions. Diagnostics never run skills. Confirm activation in the destination client.',
      ),
    ],
    [
      t('1 · 找到来源', '1 · Find a source'),
      t(
        '点技能名或「简介」查看用途、适用场景和实际路径。简介取自本地技能文档，可按原文搜索。同名时可分别查看，再用「用作来源」选择要同步的版本。',
        'Click a name or About to see its purpose and location. Search the original text from local skill documents. For multiple copies, read each overview and choose Use as source separately.',
      ),
    ],
    [
      t('2 · 指定目录', '2 · Locate folders'),
      t(
        '应用或配置痕迹只表示可能安装过该 Agent。找不到目录时请指定技能的上级目录。多个 Agent 可能读取同一个目录。',
        'App data is a hint. Choose the parent of skill folders. Some agents share a root.',
      ),
    ],
    [
      t('3 · 勾选目标并预览', '3 · Review destinations'),
      t(
        '点列头批量选择当前筛选结果。已有的个人副本不会被强制覆盖。插件和内置技能可能依赖原客户端的专属能力。',
        'Click a column header to select visible rows. Existing personal copies are protected. Bundled skills may require tools specific to the source.',
      ),
    ],
    [
      t('4 · 在确认后写入', '4 · Apply and undo'),
      t(
        '项目同步会更新 skillportage.lock，可随项目提交。备份和历史保存在本机。撤销按最近一次同步恢复目标文件和相应的项目锁文件。',
        'Project sync updates skillportage.lock. Commit it with the project. Backups and history stay local. Undo restores the last batch and its prior project lock.',
      ),
    ],
  ]) {
    el(body, 'h3', '', title)
    el(body, 'p', '', content)
  }
  btn(foot, 'primary', null, t('知道了', 'Got it'), () => modal.close())
}
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !modal.open && page === 'grid' && e.target.tagName !== 'INPUT') {
    e.preventDefault()
    document.querySelector('input[type=search]')?.focus()
  }
})
refresh(true)
