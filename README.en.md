# Creator Desk

[简体中文](README.md) | English

An Obsidian desktop plugin for **local AI-assisted writing**: leave non-destructive inline annotations on your Markdown notes (**without polluting your source files**), send them in one click to your local coding agent (**Codex CLI, Claude Code, Gemini CLI, OpenCode**, and more) running in **read-only mode**, inspect word-level diffs in the side panel, and **only write changes back when you click Accept**.

No vendor lock-in, no embedded API keys, and no extra cost. Prefer using a web chat or existing agent session? One click on **Copy Handoff** gives you a ready-to-paste prompt.

---

## Why Creator Desk?

When editing articles or technical docs with AI, two common workflows often frustrate writers:

- **Copying back and forth with chat UIs**: tedious pasting, and hard to tell exactly which words were altered in a long paragraph.
- **Letting a local coding agent edit `.md` files directly**: the agent may casually rewrite paragraphs you already liked, making selective approval painful.

**Creator Desk separates feedback from writing**: the AI only produces a structured `proposal.json`, while you review every change card-by-card and decide what enters your note.

---

## Workflow

```mermaid
flowchart LR
    A["1. Select & Annotate<br/>(Decorations only, source stays clean)"] --> B["2. Send to Local AI<br/>(Read-only sandbox + JSON Schema)"]
    B --> C["3. AI Outputs Proposal<br/>(proposal.json, original untouched)"]
    C --> D["4. Review Inline Diff<br/>(Accept / Reject per change, ⌘Z undo)"]
```

---

## Screenshots

### 1. Non-Destructive Annotations & Local AI Dock
Annotate any selection in-place (`注 1` badges render in the editor without touching your Markdown source), pick a detected local AI CLI from the bottom dock, and send in one click:

![Non-destructive annotations and local AI dock](docs/screenshots/01-annotate-and-send.jpg)

### 2. Read-Only Execution with Live Progress
The local coding agent runs inside a read-only sandbox while showing elapsed time and live log output — your original note stays untouched and you can cancel anytime:

![Local agent running in read-only mode](docs/screenshots/02-agent-running.jpg)

### 3. Review & Selective Acceptance
Review each generated suggestion with `+added / -removed` stats, AI rationale, and switchable inline diff / side-by-side cards, then accept or reject per change:

![Reviewing AI proposal cards and accepting changes](docs/screenshots/03-review-and-accept.jpg)

---

## Key Features

- **Non-Destructive Inline Annotations**
  - Selection, multi-paragraph, and whole-document annotations live in `.creator-desk/`. In-editor highlights and `注 1` / `注 2` badges are rendered via CodeMirror 6 decorations — **zero markers written to your `.md` files**.
- **Auto-Detection for Local Coding Agents**
  - Built-in support for **Codex CLI**, **Claude Code**, **Gemini CLI**, **OpenCode**, **Cursor Agent**, **Qwen Code**, **Kimi CLI**, and **Ollama**, plus automatic discovery of executable `claude-*` wrapper scripts on `PATH` and full **Custom Command** support.
  - Switch engines right from the side panel's bottom **Local AI Dock**, view live elapsed time and logs, or cancel/retry anytime.
- **Read-Only Guardrails & Strict Schema Validation**
  - Runs Codex with `--sandbox read-only --ephemeral --output-schema` and Claude Code with `--permission-mode plan --json-schema`, preventing the AI from mutating your vault.
  - Every proposal is validated against batch hashes, document identity, and exact annotation boundaries before display or writeback.
- **PR-Review Style Inline Diffs**
  - Displays `+added / -removed` character stats and red/green inline word-level diffs (automatically falling back to line diffs for very large blocks), with a one-click toggle to inspect raw Original / Proposal blocks.
- **Concurrent Edit Merging & Native Undo**
  - Keep editing other paragraphs while the AI works. When you accept, Creator Desk merges non-conflicting edits and preserves your manual text wherever a conflict occurs.
  - Writebacks use Obsidian's native editor transactions so `⌘Z` / `Ctrl+Z` works out of the box without background re-application.

---

## Installation

### Option 1: Install via BRAT (Recommended)

If you use [BRAT](https://github.com/TfTHacker/obsidian42-brat):

1. Open Obsidian Settings → **BRAT** → **Add Beta plugin**.
2. Enter repository: `anyaloom/obsidian-creator-desk`.
3. Click **Add Plugin** and enable **创作工作台 (Creator Desk)** under **Community plugins**.

### Option 2: Manual Installation from GitHub Releases

1. Download the 4 release assets (`main.js`, `manifest.json`, `styles.css`, `THIRD_PARTY_LICENSES.txt`) from the [latest Release](https://github.com/anyaloom/obsidian-creator-desk/releases/latest).
2. Place them inside `<YourVault>/.obsidian/plugins/creator-desk/`.
3. Reload Obsidian and enable the plugin under **Settings → Community plugins**.

### Option 3: Build from Source

Requires Node.js 18+:

```sh
git clone https://github.com/anyaloom/obsidian-creator-desk.git
cd obsidian-creator-desk
npm ci --ignore-scripts
npm test
npm run build
node --check main.js
```

Copy `main.js`, `manifest.json`, `styles.css`, and `THIRD_PARTY_LICENSES.txt` to `<YourVault>/.obsidian/plugins/creator-desk/`.

---

## Quick Start

1. Open any Markdown note and click the notebook-pen ribbon icon (or run **Open Creator Desk** from the Command Palette).
2. Select text in the editor and click the floating **Add Annotation** pill, or click **Document Request** in the panel. Optionally attach other vault `.md` notes as read-only context.
3. Choose an available local AI from the bottom **Local AI** dropdown and click **Send to Agent**, or click **Copy Handoff** to paste the task into any external AI chat.
4. Review each inline diff card in the **Edits** tab, click **Accept** or **Reject**, and use `⌘Z` / `Ctrl+Z` anytime to undo.

---

## Supported Local AI CLIs

| Engine | Invocation & Read-Only Guard | Notes |
|---|---|---|
| **Codex CLI** | `codex exec --skip-git-repo-check --sandbox read-only --ephemeral --output-schema ... -o ... -` | Detects `codex` on `PATH` and macOS ChatGPT App bundled CLI |
| **Claude Code** | `claude -p --output-format json --no-session-persistence --permission-mode plan --tools Read,Glob,Grep --json-schema ...` | Disables tools when vault reading is turned off |
| **`claude-*` wrappers** | Uses Claude Code read-only `--permission-mode plan --output-format json` | Auto-discovers executable `claude-*` wrappers on `PATH` |
| **Gemini CLI** | `gemini -p "" --output-format json` | Passes prompt via stdin and unwraps JSON responses |
| **OpenCode** | `opencode run --format json ...` | Parses NDJSON event streams cleanly |
| **Cursor Agent** | `cursor-agent -p --output-format json` (or `agent`) | Non-interactive invocation |
| **Qwen Code / Kimi CLI** | `qwen -p --output-format json` / `kimi --print --output-format text` | Extracts and validates structured JSON |
| **Ollama** | `ollama run <model>` | Set your local pulled model name (e.g. `qwen2.5:14b`) in Settings |
| **Custom Command** | Placeholders: `{handoff}`, `{batchDir}`, `{vaultDir}`, `{document}`, `{schemaFile}`, `{outputFile}`, `{proposalFile}` | Parsed without `shell: true` to prevent command injection |

---

## License

[MIT](LICENSE) (bundles `diff@9.0.0`, see [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt)).
