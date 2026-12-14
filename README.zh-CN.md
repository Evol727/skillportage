# SkillPortage

**把技能同步给不同的 AI 助手，先看清哪些内容会被改写。**

[English](README.md) · [下载交互式演示](https://github.com/Evol727/skillportage/releases/download/v0.2.0/SkillPortage-Demo.html) · [版本发布](https://github.com/Evol727/skillportage/releases) · [反馈适配问题](https://github.com/Evol727/skillportage/issues/new?template=compatibility.md)

**[下载 Windows x64 免安装版](https://github.com/Evol727/skillportage/releases/download/v0.2.0/SkillPortage-Windows-x64.zip)** · [校验文件](https://github.com/Evol727/skillportage/releases/download/v0.2.0/SHA256SUMS.txt)

![示例环境中的技能矩阵，有五项同步任务等待预览](docs/desktop-zh.png)

## Windows 桌面版

完整解压 ZIP，双击 `SkillPortage.exe`。无需另装 Node.js。该版本未签名，请从项目发布页下载并核对 SHA-256。图中使用模拟数据。

1. **确认目录。** 启动时检查常见配置目录、应用数据和命令行程序的位置，不会执行 Agent。找不到的个人技能目录会集中弹窗提示。点「指定目录」浏览文件夹，或直接保存建议路径，首次确认同步时再创建。如果整个应用没被识别，点「添加 Agent」选择预设或自定义技能库。
2. **勾选技能。** 每行代表一个技能，每列代表一个目标。点技能名查看各份副本，同名时可切换来源。可以逐格勾选或点列头批量选择筛选结果，也可以隐藏不用的列。
3. **预览并安装。** 支持把多个来源的技能一次分配给不同目标。展开「适配变化」和「目标文件」核对实际差异。清除冲突项后，点击「确认安装」才会写入。
4. **撤销。** 左下角可预览并撤销最近一批同步。本地有手动修改时停止。取消勾选只会移出待同步清单。

桌面版处理个人目录，项目级目录可通过命令行操作。配置残留可能来自已卸载的客户端，多个 Agent 也可能读取同一个共享目录。矩阵里的对勾表示找到文件副本，实际加载情况要在目标应用里核对。内置和插件缓存作为额外只读来源，缓存取最近修改的版本。复制后可能仍需原客户端的专用工具。

手动指定的目录存放在 `~/.skillportage/desktop.json`，可通过 `SKILLPORTAGE_STATE_DIR` 更换位置。应用外观等偏好保存在 Electron 的本机用户目录。使用 `SkillPortage.exe --demo` 可在独立的示例环境中体验。

例如，你有一个只允许手动运行的 Claude Code 技能。同步给 Codex 时，工具会把 `disable-model-invocation: true` 转为 `agents/openai.yaml` 里的 `policy.allow_implicit_invocation: false`。同步给 Cursor 时保留原开关。若目标缺少已验证的等价设置，例如 Gemini CLI，整批暂停。可以缩小目标范围再试。

## 快速体验

下载 [HTML 演示](https://github.com/Evol727/skillportage/releases/download/v0.2.0/SkillPortage-Demo.html)，双击用浏览器打开即可。切换「冲突」检查可能被覆盖的内容，切换「已阻止」了解无法转换的原因。示例只含模拟数据。

命令行需要 Node.js 22 或更高版本及 npm。发布包已包含运行依赖。

```sh
npm install -g https://github.com/Evol727/skillportage/releases/download/v0.2.0/skillportage-0.2.0.tgz
skillportage demo
```

打开当前目录生成的 `skillportage-demo.html`。也可以先下载压缩包，再执行 `npm install -g --offline ./skillportage-0.2.0.tgz`。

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

共 22 个命令行路径预设，覆盖 21 类 Agent。Claude Code、Codex 和 Cursor 之间提供手动调用策略转换。Codex 默认使用 `.agents/skills`，旧目录 `.codex/skills` 可用 `codex-legacy` 读取。多个 Agent 可能发现同一个共享目录，调用限制只对识别对应字段的客户端有效。

其余预设提供技能目录复制和通用校验，包括 Gemini CLI、GitHub Copilot、OpenCode、Hermes、Antigravity、Windsurf、OpenClaw、Kiro、Qwen、Trae、Qoder、Roo、Cline、Continue、Kilo、DeepSeek、CodeBuddy 和 Grok。预设通过模拟目录测试，未逐一启动所有客户端验证。

- 支持直接存放和最多两层分类目录，输出按技能名平铺。跳过隐藏目录，重名时停止。
- `SKILL.md` 使用 UTF-8 和 YAML 文件头，必须有描述。名称缺失时从目录补全，名称须与目录一致，使用小写英文字母、数字和单个连字符。
- 脚本、参考文档、附件、二进制文件和空目录一起复制。工具不会运行脚本。改写 YAML 时可能丢失注释和排版。POSIX 权限只保留可执行标记。
- 导出 Claude 技能时会移除部分专属字段并提示。钩子、可识别的动态命令、变量和无法保留的调用限制可能阻止同步。工具权限、MCP 依赖和脚本运行环境仍需单独确认。

## 写入、冲突与撤销

只有 `sync --apply` 和 `undo --apply` 会修改技能目录。已有的非托管同名技能不会被覆盖，内容完全一致也不会自动接管。发现冲突时请先比较差异，若确实要重新同步，可自行将原目录备份到别处。

更新会替换已托管技能的整个目录，包括删除来源中已经移除的附件。来源中整个技能消失时，目标技能仍保留。写入和撤销前会核对 SHA-256，发现手动改动会停止。默认是本机单向同步，没有常驻后台或遥测。

历史快照存放于 `~/.skillportage`，可设置 `SKILLPORTAGE_STATE_DIR` 指向技能目录之外的专用可信目录。撤销按共享该历史目录的所有项目逆序执行。撤销后快照仍保留。普通写入失败会尝试回滚。断电或同时编辑可能需要手工恢复，遇到残留锁请先备份历史和隐藏暂存目录，核对快照和目标后再清理失效锁。

工具会拦截链接、部分敏感文件名、超出 32 MiB 或 1,000 个条目的技能和超过 16 层的内部目录。仍须自行检查敏感信息。报告可能包含私人路径、指令和源码，请勿直接上传。退出码 0 表示成功，1 为运行或参数错误，2 为冲突或阻止。

## 从源码运行

```sh
git clone https://github.com/Evol727/skillportage.git
cd skillportage
npm ci --ignore-scripts
npm test
node bin/skillportage.js plan --path claude=examples/skills --from claude --to codex,cursor --project ./sandbox --html review.html
```

欢迎通过[适配反馈模板](https://github.com/Evol727/skillportage/issues/new?template=compatibility.md)提交脱敏后的最小示例，注明两个客户端的版本。详见[贡献指南](CONTRIBUTING.md)与 [MIT 许可证](LICENSE)。
