# SkillPortage

**跨 Agent 检查技能和附件，预览适配差异，再同步或撤销。** [项目检查与 GitHub Actions](#项目一致性检查)

[English](README.md) · [下载交互式演示](https://github.com/Evol727/skillportage/releases/download/v0.4.0/SkillPortage-Demo.html) · [版本发布](https://github.com/Evol727/skillportage/releases) · [反馈适配问题](https://github.com/Evol727/skillportage/issues/new?template=compatibility.md)

**[下载 Windows x64 免安装版](https://github.com/Evol727/skillportage/releases/download/v0.4.0/SkillPortage-Windows-x64.zip)** · [校验文件](https://github.com/Evol727/skillportage/releases/download/v0.4.0/SHA256SUMS.txt)

![一致性检查按来源比较每个目标的技能和附件](docs/audit-zh.png)

在 Windows 桌面版左侧打开**一致性检查**，选择个人技能来源，或点**打开项目**读取 `skillportage.yml`。点状态查看路径、转换提示和文件差异。勾选缺失或待更新项，点**预览修复**，核对后再确认。冲突项需逐个处理。

## 项目同步与冲突处理

- 在桌面端点「打开项目」，选择含 `skillportage.yml` 的目录。若配置不存在，可确认创建默认配置。项目与个人目录可随时切换。
- 在「一致性检查」里点开单个可处理的冲突，逐个文件对照现有副本和适配结果。可以保留目标，也可勾选确认后「备份并接管」。接管会替换整个目标技能目录，包括删除目标独有的文件。同名位置冲突和不兼容的转换仍会被阻止。
- 「同步历史」和 `skillportage history` 显示最近 30 批尚未撤销的本地操作。撤销仍按时间倒序进行，项目同步会同时恢复锁文件。预览后目标或锁文件改变时，需重新检查。

![左右对照目标和适配结果，核对后才能确认接管](docs/conflict-zh.png)

### 已有项目如何建立跨机器基线

[安装命令行工具](#项目一致性检查)后，在已有 `skillportage.yml` 的可信项目根目录逐步执行。核对结果后再写入。已有锁文件时跳过最后两步。

```sh
skillportage check
skillportage doctor --strict --json
skillportage lock
skillportage lock --apply
```

`lock` 只预览。`lock --apply` 要求所选副本与适配结果完全相同，遵循配置中的 `only` 和 `allow-extra`，不会覆盖现有锁文件。新项目可直接用 `sync --apply`，它只为实际写入的副本记录基线。显式指定 `--from`、`--to` 或 `--path` 会绕过项目配置和锁文件。

将 `skillportage.lock` 与配置、来源和目标一起审查并提交。锁文件只含版本、Agent ID、相对路径和摘要。新克隆可据此更新匹配的副本，备份留在本机。目标的换行符或可执行标记发生变化也可能触发冲突。

### 兼容性诊断

「兼容性诊断」和 `doctor` 静态检查常见的 Markdown 本地链接、脚本解释器、工具权限和适配限制。不会运行技能，也无法确认客户端已加载或依赖可用。发现阻断问题返回 2，警告仅在 `--strict` 下返回 2，参数或运行错误返回 1。诊断独立于文件一致性检查和同步。

![诊断示例显示缺失附件和无法保留的调用限制](docs/doctor-zh.png)

## 项目一致性检查

安装 Node.js 22+，在要检查的项目根目录执行下面的命令。

```sh
npm install -g https://github.com/Evol727/skillportage/releases/download/v0.4.0/skillportage-0.4.0.tgz
skillportage init --from codex --to claude,cursor
skillportage check
```

这条命令以 `.agents/skills/` 为准，分别计算 Claude 和 Cursor 应收到的内容，再对照 `.claude/skills/` 和 `.cursor/skills/`。例如，手动调用策略正确转换后会通过检查，单独改动 `assets/template.md` 会失败。脚本、参考文档、二进制附件、空目录和 POSIX 可执行标记都参与比较。检查不读同步历史，不写文件，不运行技能，也无法判断客户端实际加载了哪些技能。

- 退出码 `0` 表示一致，`2` 表示缺失、内容变化、目标独有、重名冲突或适配受阻，`1` 表示参数或运行错误（包括来源为空）。
- 默认比较两边发现的技能。用 `--allow-extra` 保留目标专属技能，或用 `--only brief,triage` 限定检查范围。两者都会检查选中技能里的多余文件。
- `--json` 输出每个目标的状态和文件差异，不含文件正文。`add`、`edit`、`remove` 表示要让目标与预期一致所需的操作。用相同目录参数运行 `plan` 复核，再决定是否执行 `sync --apply`。同步使用真实目录，不创建软链接，也不会自动清理目标独有的技能。

### 团队共用一份配置

`init` 只创建新的 `skillportage.yml`，不会覆盖已有配置。下面是一个只检查指定技能、允许目标保留专属技能的例子。

```yaml
from: codex
to: [claude, cursor]
only: [brief, triage]
allow-extra: true
paths:
  codex: .agents/skills
```

只需填写 `from` 和 `to`。配置中的 `paths` 可以覆盖预设或定义新 ID，路径必须在项目内。将配置提交到仓库后，团队可统一使用 `skillportage check`、`skillportage plan` 和 `skillportage sync --apply`。执行写入前请检查配置与来源，尤其是外部仓库。已有同名未托管副本即使来自 Git 检出也不会被覆盖。

默认在当前目录查找配置，也可用 `--project 目录` 指定项目。单独传 `--only` 可进一步缩小配置范围。显式使用 `--from`、`--to` 或 `--path` 时会跳过配置，需要提供完整来源和目标。例如 `skillportage check --project . --from codex --to claude,cursor`。

### GitHub Actions

将下面的工作流保存为项目的 `.github/workflows/skills.yml`，与 `skillportage.yml` 一起提交。任一目标不一致时检查失败。

```yaml
name: Check agent skills
on: [push, pull_request]
permissions:
  contents: read
jobs:
  skills:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
        with:
          persist-credentials: false
      - uses: Evol727/skillportage@v0.4.0
```

Action 默认检查仓库根目录，支持 `project`、`only` 和 `allow-extra`。也可显式传入 `from`、`to` 及可选的 `paths`（每行一条 `ID=目录`，相对于仓库根目录）跳过配置文件。检查范围限于仓库内。Action 使用临时目录安装锁定的运行依赖，检查失败时在日志中标出目标和文件。仓库内的调用示例见[测试工作流](.github/workflows/test.yml)。

## Windows 桌面版

![示例环境中的技能矩阵，有五项同步任务等待预览](docs/desktop-zh.png)

完整解压 ZIP，打开 **SkillPortage** 文件夹，双击 **SkillPortage.exe**。请保留同目录下的运行文件，无需另装 Node.js。该版本未签名，请从项目发布页下载并核对 SHA-256。图中使用模拟数据。

1. **确认目录。** 启动时检查常见配置目录、应用数据和命令行程序的位置，不会执行 Agent。「待创建」表示已经定位默认目录，首次确认安装时才会创建。路径不确定或无法读取时，点弹窗中的「指定目录」手动选择。未识别的应用可以通过「添加 Agent」选择预设或自定义技能库。
2. **查看简介，勾选技能。** 点技能名或旁边的「简介」查看用途和来源。每列代表一个目标，可以逐格勾选或点列头批量选择筛选结果。
3. **预览并安装。** 支持把多个来源的技能一次分配给不同目标。展开「适配变化」和「目标文件」核对实际差异。清除冲突项后，点击「确认安装」才会写入。
4. **撤销。** 左下角可预览并撤销最近一批同步。本地有手动修改时停止。取消勾选只会移出待同步清单。

### 这个技能有什么用？

![在示例环境中查看同名技能的简介和适用场景](docs/intro-zh.png)

在搜索框输入用途关键词，点「简介」就能看到匹配的说明。如果多个 Agent 有同名技能，可分别点「查看简介」比较。只有点「用作来源」才会切换同步来源。

简介在本机读取，保留作者原文。优先显示 `description`，缺失时使用短说明或标明出处的正文首段。文档中提供了 `whenToUse` 或 `when_to_use` 时，还会显示适用场景。每段最多显示 4096 个字符，超过 256 KiB 的技能文档不读取简介。查看时不会运行脚本或上传内容。

### 识别范围

桌面版默认扫描个人目录，打开项目后按项目配置扫描。配置残留可能来自已卸载的客户端，多个 Agent 也可能读取同一个共享目录。矩阵里的对勾表示找到文件副本，实际加载情况要在目标应用里核对。内置和插件缓存作为额外只读来源，缓存取最近修改的版本。复制后可能仍需原客户端的专用工具。

手动指定的目录存放在 `~/.skillportage/desktop.json`，可通过 `SKILLPORTAGE_STATE_DIR` 更换位置。应用外观等偏好保存在 Electron 的本机用户目录。使用 `SkillPortage.exe --demo` 可在独立的示例环境中体验。

例如，你有一个只允许手动运行的 Claude Code 技能。同步给 Codex 时，工具会把 `disable-model-invocation: true` 转为 `agents/openai.yaml` 里的 `policy.allow_implicit_invocation: false`。同步给 Cursor 时保留原开关。若目标缺少已验证的等价设置，例如 Gemini CLI，整批暂停。可以缩小目标范围再试。

## 快速体验

下载 [HTML 演示](https://github.com/Evol727/skillportage/releases/download/v0.4.0/SkillPortage-Demo.html)，双击用浏览器打开即可。切换「冲突」检查可能被覆盖的内容，切换「已阻止」了解无法转换的原因。示例只含模拟数据。

命令行需要 Node.js 22 或更高版本及 npm。发布包已包含运行依赖。

```sh
npm install -g https://github.com/Evol727/skillportage/releases/download/v0.4.0/skillportage-0.4.0.tgz
skillportage demo
```

打开当前目录生成的 `skillportage-demo.html`。也可以先下载压缩包，再执行 `npm install -g --offline ./skillportage-0.4.0.tgz`。

### 从自己的技能开始

```sh
skillportage scan
skillportage agents
skillportage plan --from claude --to codex,cursor --only brief --html review.html
skillportage sync --from claude --to codex,cursor --only brief --apply
skillportage undo
skillportage undo --apply
```

把 `brief` 换成扫描结果里的技能名。先用浏览器打开报告，再决定是否执行写入。每次运行都会重新计算计划，报告需要使用新文件名。去掉 `--only` 会选中来源里的全部技能。

| 使用场景 | 命令或选项 |
| --- | --- |
| 查看个人目录或项目目录 | `skillportage agents` 或 `skillportage agents --project .` |
| 扫描当前项目 | `skillportage scan --project .` |
| 项目级同步预览 | `skillportage plan --project . --from cursor --to claude,copilot` |
| 指定 Codex 目录 | `--path codex=./staging/codex` |
| 添加自定义来源 | `skillportage plan --path local=./my-skills --from local --to gemini` |
| 限制技能范围 | `--only brief,triage` |
| 供程序读取摘要 | `--json` |
| 查看上次同步的撤销计划 | `skillportage undo --html undo.html` |

`--path` 指向存放多个技能文件夹的上一级目录，可以多次使用。相对路径始终从当前工作目录解析。默认使用个人目录，传入 `--project 目录` 后改用项目预设。

## 兼容范围

共 22 个命令行路径预设，覆盖 21 类 Agent。Claude Code、Codex、Cursor 和 DeepSeek Harness 之间提供手动调用策略转换。多个 Agent 可能发现同一个共享目录，调用限制只对识别对应字段的客户端有效。

其余预设提供技能目录复制和通用校验，包括 Gemini CLI、GitHub Copilot、OpenCode、Hermes、Antigravity、Windsurf、OpenClaw、Kiro、Qwen、Trae、Qoder、Roo、Cline、Continue、Kilo、CodeBuddy 和 Grok。预设通过模拟目录测试，未逐一启动所有客户端验证。

- [Codex](https://developers.openai.com/codex/skills/) 默认使用 `~/.agents/skills`。如果该目录不存在，SkillPortage 会识别已有的 `$CODEX_HOME/skills`，通常为 `~/.codex/skills`。命令行可用 `codex-legacy` 直接选择后者。桌面版会单列系统技能和插件缓存。
- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/skill/skill-filesystem/README.md) 使用 `$DSH_HOME/skills`，通常为 `~/.dsh/skills`。桌面版还会列出 `$DSH_AGENTS_HOME/skills` 里的共享技能，默认位于 `~/.agents/skills`。命令行可用 `--path deepseek=~/.agents/skills` 选择共享位置。支持根目录下的 `名称/SKILL.md` 和 `名称.md`，导出单文件时会生成独立技能文件夹。已有同名 Markdown 文件时会阻止安装。
- Windows 桌面版会检查 Harness 的安装记录和常见安装目录。应用包内置技能可查看名称、路径和可读取的简介，不支持单独安装。
- 其余预设支持直接存放和最多两层分类目录，输出按技能名平铺。扫描个人技能时跳过隐藏目录，重名时停止。
- `SKILL.md` 使用 UTF-8 和 YAML 文件头，必须有描述。名称缺失时从目录补全，名称须与目录一致，使用小写英文字母、数字和单个连字符。
- 脚本、参考文档、附件、二进制文件和空目录一起复制。工具不会运行脚本。改写 YAML 时可能丢失注释和排版。POSIX 权限只保留可执行标记。
- 导出 Claude 技能时会移除部分专属字段并提示。钩子、可识别的动态命令、变量和无法保留的调用限制可能阻止同步。工具权限、MCP 依赖和脚本运行环境仍需单独确认。

## 写入、冲突与撤销

命令行中只有 `sync --apply` 和 `undo --apply` 会修改技能目录。普通同步不会自动接管未托管副本。遇到冲突时先核对差异，再决定是否在桌面端逐个备份并接管。

更新会替换已托管技能的整个目录，包括删除来源中已经移除的附件。来源中整个技能消失时，目标技能仍保留。写入和撤销前会核对 SHA-256，发现手动改动会停止。默认是本机单向同步，没有常驻后台或遥测。

历史快照存放于 `~/.skillportage`，可设置 `SKILLPORTAGE_STATE_DIR` 指向技能目录之外的专用可信目录。撤销按共享该历史目录的所有项目逆序执行。撤销后快照仍保留。普通写入失败会尝试回滚。断电或同时编辑可能需要手工恢复，遇到残留锁请先备份历史和隐藏暂存目录，核对快照和目标后再清理失效锁。

工具会拦截链接、部分敏感文件名、超出 32 MiB 或 1,000 个条目的技能和超过 16 层的内部目录。仍须自行检查敏感信息。报告可能包含私人路径、指令和源码，请勿直接上传。退出码 0 表示成功，1 为运行或参数错误，2 为冲突、阻止或 `check` 发现差异。

## 从源码运行

```sh
git clone https://github.com/Evol727/skillportage.git
cd skillportage
npm ci --ignore-scripts
npm test
node bin/skillportage.js plan --path claude=examples/skills --from claude --to codex,cursor --project ./sandbox --html review.html
```

欢迎通过[适配反馈模板](https://github.com/Evol727/skillportage/issues/new?template=compatibility.md)提交脱敏后的最小示例，注明两个客户端的版本。详见[贡献指南](CONTRIBUTING.md)与 [MIT 许可证](LICENSE)。
