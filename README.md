# Creator Desk（创作工作台）

简体中文 | [English](README.en.md)

一个面向 **本地 AI 协作写作** 的 Obsidian 桌面插件：在笔记里像传统审阅一样划词批注（**绝不污染 Markdown 原文**），一键调用你本机的 **Codex CLI / Claude Code / Gemini CLI / OpenCode** 等 Coding Agent 在**只读模式**下生成修改建议，在右侧面板用红绿行内差异对比逐条审阅，**只有你点击“采用”后才会写回正文**。

不绑定任何模型厂商、不内置 API Key、不额外收费；没有装本地 CLI 时，也可以一键“复制交接词”交给任意网页或桌面端 AI 对话框。

---

## 为什么做这个插件

用 AI 改文章或技术文档时，常见的两种方式各有一个痛点：

- **复制到网页聊天框里改**：来回粘贴很麻烦，模型改完一整段后很难一眼看清到底动了哪几个字。
- **让本地 Coding Agent 直接编辑 `.md` 文件**：AI 一顺手就把你本来写得很好的句子甚至上下文全重写了，很难逐条挑着接受。

**Creator Desk 把“提意见”和“改正文”彻底拆开**：AI 永远只负责输出结构化的候选建议（`proposal.json`），最终由你在右侧差异卡片里决定采用哪几条、不采用哪几条。

---

## 工作流程

```mermaid
flowchart LR
    A["1. 划词批注 / 整篇要求<br/>(高亮与角标仅在视图渲染)"] --> B["2. 选定本地 AI 一键发送<br/>(只读沙盒 + Schema 约束)"]
    B --> C["3. AI 写入结构化建议<br/>(proposal.json，不动原稿)"]
    C --> D["4. 右侧行内红绿 Diff 审阅<br/>(逐条采用 / 拒绝，支持 ⌘Z)"]
```

---

## 界面预览

### 1. 划词批注 & 一键联动本地 AI
在编辑器中划词留下批注（`注 1` 角标仅在视图层渲染，不污染原稿），底部下拉即可切换本机检测到的 AI CLI 一键发起改稿：

![划词批注与一键联动本地 AI](docs/screenshots/01-annotate-and-send.jpg)

### 2. 只读模式实时运行
后台以只读沙盒调用本地 Agent（如 Codex CLI），实时展示运行计时与日志，原稿全程保持不变，随时支持取消：

![本地 Agent 只读运行状态](docs/screenshots/02-agent-running.jpg)

### 3. 差异审阅 & 确认采用
建议生成后右侧自动展开修改卡片，展示 `+added / -removed` 统计与改稿说明（支持行内红绿差异视图与原文/改稿视图切换），由你决定逐条采用或不采用：

![审阅改稿建议与确认采用](docs/screenshots/03-review-and-accept.jpg)

---

## 核心特性

- **非破坏性批注，保持原稿纯净**
  - 选区批注、跨段批注与整篇修改要求保存在 `.creator-desk/`，编辑器里的高亮与 `注 1` / `注 2` 角标通过 CodeMirror 6 装饰绘制，**不向 Markdown 源文件写入任何注释或标签**。
- **自动识别本机多种 Coding Agent（开箱即用）**
  - 内置支持 8 类主流本地 AI CLI：**Codex CLI**、**Claude Code**、**Gemini CLI**、**OpenCode**、**Cursor Agent**、**Qwen Code**、**Kimi CLI**、**Ollama**，自动发现 `PATH` 中可执行的 `claude-*` 兼容封装脚本，也支持自定义任意 CLI 命令。
  - 在右侧面板底部提供**本地 AI 联动坞**，绿点状态灯 + 下拉框一键切换引擎，支持实时运行计时、流式日志摘要、取消与重试。
- **只读保护 + 严格 Schema 校验**
  - 调用 Codex 时默认启用 `--sandbox read-only --ephemeral --output-schema`，调用 Claude Code 时默认启用 `--permission-mode plan --json-schema`，确保 AI 无法改写源文件。
  - 所有建议在展示和写入前都会经过 `core.js` 的哈希、批次和选区范围校验。
- **PR Review 级行内差异对照**
  - 右侧“改稿对比”卡片展示变更字数统计（`+N` / `-M`）和红删绿增的逐字差异对照（大段文本自动切为行级对比），支持一键切换“差异视图 / 原文改稿”。
- **并发编辑合并 & 原生撤销**
  - 等待 AI 改稿期间你仍可继续修改文档其他段落；点击采用时，插件自动保留未冲突的手改内容，同一位置冲突则保留你的文字。
  - 写回通过 Obsidian 原生编辑器事务执行，支持 `⌘Z` / `Ctrl+Z` 撤销，且后台轮询不会把已撤销或已处理的批次重新写回。

---

## 安装方法

### 方式一：通过 BRAT 安装（推荐）

如果你已安装 [BRAT](https://github.com/TfTHacker/obsidian42-brat) 插件：

1. 打开 Obsidian 设置 → **BRAT** → **Add Beta plugin**；
2. 填入仓库地址：`anyaloom/obsidian-creator-desk`；
3. 点击 **Add Plugin** 并在 **第三方插件** 中启用 **创作工作台**。

### 方式二：从 GitHub Release 手动安装

1. 前往 [Releases 页面](https://github.com/anyaloom/obsidian-creator-desk/releases/latest) 下载最新版本（如 `0.5.1`）附件中的 4 个文件：
   - `main.js`
   - `manifest.json`
   - `styles.css`
   - `THIRD_PARTY_LICENSES.txt`
2. 在你的 Obsidian 库目录下创建 `<Vault>/.obsidian/plugins/creator-desk/` 并放入上述 4 个文件。
3. 重启 Obsidian，在 **设置 → 第三方插件** 中启用 **创作工作台**。

### 方式三：从源码构建

需要 Node.js 18+：

```sh
git clone https://github.com/anyaloom/obsidian-creator-desk.git
cd obsidian-creator-desk
npm ci --ignore-scripts
npm test
npm run build
node --check main.js
```

构建完成后将根目录的 `main.js`、`manifest.json`、`styles.css`、`THIRD_PARTY_LICENSES.txt` 复制到 `<Vault>/.obsidian/plugins/creator-desk/`。

---

## 快速上手

1. **打开工作台**：打开任意 Markdown 笔记，点击左侧栏的笔记图标，或按 `⌘P`（macOS）/ `Ctrl+P` 搜索 **“创作工作台：打开创作工作台”**。
2. **添加批注**：
   - **选区批注**：在正文中划选任意句子、跨段文字，点击浮动的 **“添加批注”** 气泡（或右键菜单）。
   - **整篇要求**：点击面板顶部 **“整篇修改要求”** 调整全文结构或口吻。
   - **附带参考资料（可选）**：点击 **“+ 添加资料”** 选入库内其他 Markdown 笔记，随本批次一起供 AI 参考。
3. **发给本地 AI 或复制交接**：
   - 在面板底部下拉框选择本机检测到的 AI（默认“自动选择”），点击 **`发给 <Agent> 改稿`**；
   - 如果想交给已经在聊天的网页/桌面端 AI，点击 **`复制交接词`** 粘贴过去，让它把结果写入提示的 `proposal.json` 路径。
4. **审阅与采用**：
   - 完成后自动切到 **“改稿对比”** 页并定位首处修改；
   - 逐条点击 **“采用这处”** / **“全部采用”** / **“不采用”**，不满意可随时 `⌘Z` 撤销。

---

## 支持的本地 AI 与安全调用方式

点击面板右上角 **⚙ 设置** 可随时查看本机检测到的 CLI 路径、指定模型名称、调整超时时间或关闭“允许只读引用库内其他笔记”：

| 引擎 | 调用参数与只读保护 | 说明 |
|---|---|---|
| **Codex CLI** | `codex exec --skip-git-repo-check --sandbox read-only --ephemeral --output-schema ... -o ... -` | 自动探测 `PATH` 与 macOS ChatGPT App 内置 `codex` |
| **Claude Code** | `claude -p --output-format json --no-session-persistence --permission-mode plan --tools Read,Glob,Grep --json-schema ...` | 关闭只读引用时禁用工具 |
| **`claude-*` 兼容脚本** | 复用 Claude Code 只读 `--permission-mode plan --output-format json` | 自动发现 `PATH` 中可执行的 `claude-*` 封装脚本 |
| **Gemini CLI** | `gemini -p "" --output-format json` | 通过 stdin 传递提示词并自动解包响应 JSON |
| **OpenCode** | `opencode run --format json ...` | 通过 JSON 事件流解析建议并校验 |
| **Cursor Agent** | `cursor-agent -p --output-format json`（兼容 `agent`） | 非交互只读调用 |
| **Qwen Code / Kimi CLI** | `qwen -p --output-format json` / `kimi --print --output-format text` | 提取结构化 JSON 并校验 |
| **Ollama** | `ollama run <model>` | 需在设置中填写本机已拉取的模型名（如 `qwen2.5:14b`） |
| **自定义命令** | 支持占位符 `{handoff}`、`{batchDir}`、`{vaultDir}`、`{document}`、`{schemaFile}`、`{outputFile}`、`{proposalFile}` | 参数经词法切分直接 `spawn`，绝不经 shell 拼接 |

---

## 进阶：在外部 AI 会话中直接提交候选稿

如果外部 AI 会话未从插件新建批次，也可以通过 Obsidian CLI 调用已加载插件的 `stageProposal(path, base, content, reason)`，把整篇候选稿直接推送到右侧审阅队列：

```js
await plugin.serial(() => plugin.stageProposal(path, base, content, reason));
```

- `path`：库内相对路径（`.md`）
- `base`：AI 读取时的原文文本（用于哈希与冲突校验）
- `content`：完整候选稿内容
- `reason`：本次修改说明

---

## 本地数据目录与安全边界

- `.obsidian/plugins/creator-desk/`：插件运行文件与 `data.json`（插件设置）
- `.creator-desk/state.json`：当前批注、锚点与文档映射状态
- `.creator-desk/batches/<batchId>/`：每次交接的 `original.md`、`request.json`、`handoff.md`、`agent-schema.json`、`proposal.json` 与 `review.json`
- `.creator-desk/batches/<batchId>/revisions/`：每次采用写回前后的快照与操作日志

`core.js` 与 `store.js` 会拦截所有越界路径（`..`）、隐藏目录（`.` 开头）、只读原始资料目录以及符号链接，确保读写仅发生在合法的库内 Markdown 文件与工作台数据目录中。

---

## 模块结构

| 文件 | 职责 |
|---|---|
| `agent.js` | 本地 AI CLI 探测、JSON Schema 构造、安全命令调度与多格式输出归一化 |
| `core.js` | 路径安全校验、批注与候选结构校验、交接说明生成 |
| `merge.js` | 基于 `diff@9.0.0` 的差异切分、行内红绿对比、选区锚点重定位与冲突合并 |
| `store.js` | 本地批次、快照与崩溃恢复日志存储 |
| `annotations.js` | CodeMirror 6 正文高亮与 `注 N` 角标装饰扩展 |
| `ui.js` | 右侧批注面板、AI 联动坞、运行态与差异对比视图渲染 |
| `plugin.js` | Obsidian 视图、设置页、命令面板、事件监听与队列协调 |
| `build.js` | 零外部配置将各模块与 `diff@9.0.0` 打包为单文件 `main.js` |

---

## License

本项目采用 [MIT License](LICENSE) 开源（打包内置 `diff@9.0.0`，第三方许可见 [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt)）。
