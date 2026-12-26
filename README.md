# SCP 临床腔

面向 DeepSeek Harness 的 Host-only 插件。它把已批准的 SCP 基金会临床腔规范做成**只在应当使用时进入模型上下文**的规则，而不是给所有回答加一层“临床腔过滤器”。

## 触发规则

插件在每一步只读取用户直接输入的文字，忽略工具结果、助手文字和插件自己注入的消息。

1. **SCP 文本的写作或编辑：默认触发。** 请求起草、改写、重写、润色、修改、编辑、校对、修订或翻译 SCP 基金会文本正文时，不需要用户说出“临床腔”。例如“帮我润色这段 SCP 正文”“把这篇英文 SCP 文档翻译成中文”。
2. **用户明确要求使用临床腔：明示触发。** 例如“请用临床腔解释这条规则”“Please write this in a clinical tone”。单纯询问或谈论临床腔不是求用临床腔；“专业、正式、冷静、客观一点”等泛泛要求也不算。
3. 其他内容不自动触发：普通问答、规则讨论、插件的开发与调试、代码任务、非 SCP 写作等，保持普通助手语言。

为避免误触发，SCP 自动识别会排除“如何写 SCP”“临床腔是什么”“审阅这篇 SCP”等纯讨论或纯评语。拿不准时默认不触发；需要可靠强制时，用户直接说“请用临床腔……”即可。

跨轮接续也能识别：用户先说“接下来给你一篇英文 SCP，请你翻译”，随后只说“已经放了一篇 SCP-9016 到目录下”，插件会把前一句记为待办的 SCP 任务意图，在文档真正交付时触发。插件热重载后用当前会话里的直接用户消息恢复任务意图，不需要用户重复要求。

如果热重载恰好发生在用户消息已经被消费之后，插件会在下一次模型步骤前从会话当前消息面补审最后一条直接用户消息；同一轮只补注入一次，不会重复。该恢复路径不会从工具结果、助手文字或历史中的无关请求制造触发。

## 运行时行为

- 插件启动时从 `skills/scp-clinical-tone/SKILL.md` 读取核心规范，并在 `ctx.skills` 注册为运行时 skill；该 skill 对模型目录和 `/name` 手势都隐藏，只允许本插件注入。
- `agent/pre-step` 命中触发规则时，插件在该步的消息末尾加入标准 `<skill_content>` 块。核心正文才进入上下文；按需索引、例证和术语条目不会随核心一起灌入。
- 一次触发适用于当前任务；直接延续（“继续”“下一段”“接着翻译”）自动沿用。用户转向普通问题、要求停止或改用其他语气时，插件注入一条退役提醒，不继续应用临床腔。
- 明确说“以后所有回答都用临床腔”会形成持续指令，并可用“不用临床腔了，恢复正常语气”撤销。仅说“以后写 SCP 都注意临床腔”属于体裁要求，不会让普通问答变腔。
- 已触发的核心 skill 本身也包含同样的范围规则；即使旧消息仍留在历史里，模式和知识边界也限制它只用于被要求的产出。

## 当前包含的内容

- `skills/scp-clinical-tone/SKILL.md`：核心 skill（六条原则、触发边界、判定例）。
- `skills/scp-clinical-tone/references/loading-index.md`：按需参考与检查器的索引。领域参考、整理后的双语术语条目和检查器脚本尚未拆建；当前能运行的是核心 skill。
- `lib/gate.js`：无外部依赖的确定性触发门；`test/gate.test.mjs` 覆盖触发、误触发、延续和撤销。
- `test/plugin.test.mjs`：覆盖运行时 skill 注册、按条件注入、退役提醒、历史恢复和热重载去重。

```text
dsh-scp-clinical-tone/
├── package.json                 # DSH bundle 清单与脚本
├── cordis.patch.yml             # 插入插件行
├── index.js                     # Host-only 插件入口
├── lib/gate.js                  # 触发门
├── locale/{en,zh}.json          # 插件页显示文案
├── icon.svg                     # 插件图标
├── skills/scp-clinical-tone/    # 核心 skill 与按需索引
├── test/                        # 单元与集成测试
├── README.md
└── CHANGELOG.md
```

## 调试

本地测试（无需启动 Harness）：

```powershell
npm test
```

也可以单独运行 `npm run test:gate` 或 `npm run test:plugin`。测试只依赖 Node.js 内置模块，不需要安装依赖。

插件会把最近一步的判定摘要写到系统临时目录的 `dsh-scp-clinical-tone/<session-id>.json`，字段包括 `reason`、`injected`、`scpWriting`、`explicit`、`continuation` 等；只记录标志和文本长度，不记录用户原文。`_plugin.json` 记录最近一次加载及 skill 注册是否成功。临时诊断文件不会上传到任何地方。

## 限制

- 触发门是为了防止误触发而设计的规则式分类器，不是通用语义理解器；陌生或高度含蓄的请求可能无法自动识别，此时不会误用临床腔。最可靠的办法是明确说“请用临床腔”。
- 本插件不做翻译、不替代模型，也不代替已安装的 Wikidot 插件读写语法。Wikidot 源码仍交给 Wikidot 插件处理；本插件只规定应当以什么语气写文章正文。
- 当前没有常驻风格的 system prompt。插件被停用时，新消息不再注入规范。

## 许可协议

除另有注明外，本项目的插件代码、skill 文本、文档与图标以 [Creative Commons Attribution-ShareAlike 3.0 Unported](https://creativecommons.org/licenses/by-sa/3.0/)（CC BY-SA 3.0）许可协议发布。完整法律文本见 [LICENSE](LICENSE)。再分发或改编时，请遵守该协议的署名与相同方式共享要求。
