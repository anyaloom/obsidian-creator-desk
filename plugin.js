'use strict';
const path = require('node:path');
const { Plugin, PluginSettingTab, Setting, ItemView, Modal, Notice, MarkdownView, FileSystemAdapter, FuzzySuggestModal } = require('obsidian');
const C = require('./core');
const M = require('./merge');
const Store = require('./store');
const Agent = require('./agent');
const UI = require('./ui');
const Selection = require('./selection');
const Markers = require('./annotations');
const VIEW = 'creator-desk';

class InputModal extends Modal {
 constructor(app, title, value, onSave, quote = '') {
  super(app);
  this.title = title;
  this.value = value;
  this.onSave = onSave;
  this.quote = quote;
 }
 onOpen() {
  this.titleEl.setText(this.title);
  if (this.quote) this.contentEl.createEl('blockquote', { text: this.quote.slice(0, 900) });
  const label = this.contentEl.createEl('label', { text: '你希望怎样改？' });
  const input = label.createEl('textarea', { cls: 'cd-input' });
  input.value = this.value;
  input.rows = 6;
  input.placeholder = '例如：把这几段合并，先讲具体例子；或把整篇改成三分钟口播稿。';
  const error = this.contentEl.createEl('p', { cls: 'cd-error' });
  error.hidden = true;
  const row = this.contentEl.createDiv({ cls: 'cd-actions' });
  const cancel = row.createEl('button', { text: '取消' });
  cancel.onclick = () => this.close();
  const save = row.createEl('button', { text: '保存要求', cls: 'mod-cta' });
  save.onclick = async () => {
   save.disabled = true;
   try {
    await this.onSave(input.value);
    this.close();
   } catch (e) {
    error.textContent = e.message;
    error.hidden = false;
   } finally {
    save.disabled = false;
   }
  };
  input.focus();
 }
 onClose() {
  this.contentEl.empty();
 }
}

class SourceModal extends FuzzySuggestModal {
 constructor(app, callback) {
  super(app);
  this.callback = callback;
  this.setPlaceholder('搜索要加入的 Markdown 资料');
 }
 getItems() {
  return this.app.vault.getMarkdownFiles().filter(f => !f.path.startsWith('.'));
 }
 getItemText(file) {
  return file.path;
 }
 onChooseItem(file) {
  this.callback(file.path);
 }
}

class DeskView extends ItemView {
 constructor(leaf, plugin) {
  super(leaf);
  this.plugin = plugin;
 }
 getViewType() {
  return VIEW;
 }
 getDisplayText() {
  return '创作工作台';
 }
 getIcon() {
  return 'notebook-pen';
 }
 async onOpen() {
  this.ui = UI.mount(this.contentEl, this.plugin.host());
  await this.plugin.refresh(true);
 }
 async onClose() {
  this.ui?.destroy();
 }
}

class CreatorDeskSettingTab extends PluginSettingTab {
 constructor(app, plugin) {
  super(app, plugin);
  this.plugin = plugin;
 }
 display() {
  const { containerEl } = this;
  containerEl.empty();
  containerEl.createEl('h2', { text: '创作工作台 — 本地 Agent 联动设置' });

  const detectedBox = containerEl.createDiv({ cls: 'cd-agent-detect' });
  const renderDetected = () => {
   detectedBox.empty();
   const header = detectedBox.createDiv({ cls: 'cd-sources-head' });
   header.createEl('strong', { text: '本机已检测到的 Agent CLI' });
   const btn = header.createEl('button', { text: '重新检测', cls: 'cd-inline-btn' });
   btn.type = 'button';
   btn.onclick = () => {
    this.plugin.detectedAgents = Agent.detectAgents();
    renderDetected();
    this.plugin.refresh(true);
   };
   const list = detectedBox.createEl('ul');
   for (const item of this.plugin.detectedAgents || []) {
    list.createEl('li', {
     text: item.available ? `✓ ${item.name}：${item.executable}` : `✗ ${item.name}：未检测到`,
    });
   }
  };
  renderDetected();

  new Setting(containerEl)
   .setName('本地 Agent 引擎')
   .setDesc('选择点击“开始改稿”时调用的本地工具；“自动选择”按 Codex → Claude → Gemini → OpenCode → Cursor → Qwen → Kimi → 封装脚本顺序选用。')
   .addDropdown(dd => {
    dd.addOption('auto', '自动选择（推荐）');
    for (const p of Agent.BUILTIN_PROVIDERS) {
     const found = (this.plugin.detectedAgents || []).find(a => a.id === p.id);
     dd.addOption(p.id, found?.available ? `${p.name}（已安装）` : p.name);
    }
    for (const w of (this.plugin.detectedAgents || []).filter(a => a.id.startsWith('wrapper:'))) {
     dd.addOption(w.id, `${w.name}（封装脚本）`);
    }
    dd.addOption('custom', '自定义命令');
    dd.setValue(this.plugin.settings.provider || 'auto');
    dd.onChange(async value => {
     this.plugin.settings.provider = value;
     await this.plugin.saveSettings();
     this.display();
    });
   });

  new Setting(containerEl)
   .setName('可执行文件路径（可选覆盖）')
   .setDesc('若 CLI 安装在非标准路径，可在此填写绝对路径；留空则自动探测。')
   .addText(text =>
    text
     .setPlaceholder('/opt/homebrew/bin/claude')
     .setValue(this.plugin.settings.executable || '')
     .onChange(async value => {
      this.plugin.settings.executable = value.trim();
      await this.plugin.saveSettings();
     })
   );

  new Setting(containerEl)
   .setName('模型名称（可选）')
   .setDesc('留空则使用对应 Agent 的默认模型配置。')
   .addText(text =>
    text
     .setPlaceholder('例如 gpt-5 / sonnet / deepseek-chat')
     .setValue(this.plugin.settings.model || '')
     .onChange(async value => {
      this.plugin.settings.model = value.trim();
      await this.plugin.saveSettings();
     })
   );

  new Setting(containerEl)
   .setName('允许只读引用库内其他笔记')
   .setDesc('启用后，Agent 可只读检索当前库内笔记上下文，但禁止改写任何源文件。')
   .addToggle(toggle =>
    toggle.setValue(this.plugin.settings.allowVaultRead !== false).onChange(async value => {
     this.plugin.settings.allowVaultRead = value;
     await this.plugin.saveSettings();
    })
   );

  new Setting(containerEl)
   .setName('单次运行超时（秒）')
   .setDesc('超时后自动终止子进程，不影响原稿。')
   .addText(text =>
    text
     .setPlaceholder('180')
     .setValue(String(this.plugin.settings.timeoutSec || 180))
     .onChange(async value => {
      const n = Number.parseInt(value, 10);
      if (Number.isFinite(n) && n >= 10) {
       this.plugin.settings.timeoutSec = n;
       await this.plugin.saveSettings();
      }
     })
   );

  if (this.plugin.settings.provider === 'custom') {
   containerEl.createEl('h3', { text: '自定义命令配置' });
   new Setting(containerEl)
    .setName('命令路径')
    .setDesc('要执行的可执行文件名或绝对路径（不使用 shell 拼接）。')
    .addText(text =>
     text
      .setPlaceholder('/usr/local/bin/my-agent')
      .setValue(this.plugin.settings.customCommand || '')
      .onChange(async value => {
       this.plugin.settings.customCommand = value.trim();
       await this.plugin.saveSettings();
      })
    );

   new Setting(containerEl)
    .setName('参数模板')
    .setDesc('支持占位符：{handoff} {batchDir} {vaultDir} {document} {schemaFile} {outputFile} {proposalFile}')
    .addText(text =>
     text
      .setPlaceholder('--schema {schemaFile} --output {outputFile}')
      .setValue(this.plugin.settings.customArgs || '')
      .onChange(async value => {
       this.plugin.settings.customArgs = value;
       await this.plugin.saveSettings();
      })
    );

   new Setting(containerEl)
    .setName('标准输入传递 Prompt')
    .setDesc('关闭后仅通过参数占位符传递文件路径，不写 stdin。')
    .addToggle(toggle =>
     toggle.setValue(this.plugin.settings.customInputMode !== 'none').onChange(async value => {
      this.plugin.settings.customInputMode = value ? 'stdin' : 'none';
      await this.plugin.saveSettings();
     })
    );
  }
 }
}

module.exports = class CreatorDesk extends Plugin {
 async onload() {
  C.assert(this.app.vault.adapter instanceof FileSystemAdapter, '创作工作台目前仅支持桌面本地知识库');
  this.store = new Store(this.app.vault.adapter.getBasePath());
  this.data = await this.store.state();
  this.settings = { ...Agent.defaultSettings(), ...(await this.loadData() || {}) };
  this.detectedAgents = Agent.detectAgents();
  this.queue = Promise.resolve();
  this.error = '';
  this.currentPath =
   this.app.workspace.getActiveFile()?.path ||
   this.data.lastDocument ||
   Object.keys(this.data.documents).at(-1) ||
   '';
  this.batchId = '';
  this.signature = '';
  this.observed = new Map();
  this.ownWrites = new Set();
  this.batchErrors = new Map();
  this.activeRun = null;
  this.runError = null;

  this.registerView(VIEW, leaf => new DeskView(leaf, this));
  this.addSettingTab(new CreatorDeskSettingTab(this.app, this));
  this.addRibbonIcon('notebook-pen', '打开创作工作台', () => this.run(() => this.open()));
  this.addCommand({ id: 'open', name: '打开创作工作台', callback: () => this.run(() => this.open()) });
  this.addCommand({ id: 'send-to-agent', name: '发送待处理批注给本地 Agent 改稿', callback: () => this.run(() => this.sendToAgent()) });
  this.addCommand({ id: 'copy-handoff', name: '复制交接词给外部 AI', callback: () => this.run(() => this.copyHandoff()) });
  for (const [scope, name] of [
   ['selection', '添加选区批注（支持跨段）'],
   ['document', '添加整篇修改要求'],
  ]) {
   this.addCommand({
    id: 'add-' + scope,
    name,
    editorCallback: (editor, info) => this.run(() => this.addNote(scope, editor, info.file?.path)),
   });
  }
  this.registerEvent(
   this.app.workspace.on('editor-menu', (menu, editor, info) => {
    menu.addItem(item =>
     item
      .setTitle('添加创作批注（支持跨段）')
      .setIcon('message-square-plus')
      .onClick(() => this.run(() => this.addNote('selection', editor, info.file?.path)))
    );
    menu.addItem(item =>
     item
      .setTitle('添加整篇修改要求')
      .setIcon('file-pen-line')
      .onClick(() => this.run(() => this.addNote('document', editor, info.file?.path)))
    );
   })
  );
  this.registerEvent(
   this.app.workspace.on('file-open', file => {
    if (file?.path === this.readingSource) return;
    if (file?.extension === 'md' && this.currentPath !== file.path) {
     this.readingSource = '';
     this.currentPath = file.path;
     this.batchId = '';
     this.error = '';
     this.refresh(true);
    }
   })
  );
  this.setupSelection();
  this.markers = Markers.create(this);
  this.registerEditorExtension(this.markers.extension);
  this.registerEvent(
   this.app.workspace.on('editor-change', (editor, info) => {
    if (info.file) this.observe(info.file.path, editor.getValue());
   })
  );
  this.registerEvent(
   this.app.vault.on('rename', (file, old) => {
    if (file.extension === 'md') this.run(() => this.renameDocument(old, file.path));
   })
  );
  this.registerInterval(
   window.setInterval(() => {
    if (this.activeRun && this.app.workspace.getLeavesOfType(VIEW).length) {
     this.refresh(true);
    }
    if (!this.busy && !this.tickPending) {
     this.tickPending = true;
     this.serial(() => this.tick())
      .catch(e => {
       this.error = e.message;
      })
      .finally(() => {
       this.tickPending = false;
      });
    }
   }, 1500)
  );
 }

 async saveSettings() {
  await this.saveData(this.settings);
  await this.refresh(true);
 }

 async selectProvider(providerId) {
  this.settings.provider = providerId || 'auto';
  await this.saveSettings();
 }

 async redetectAgents() {
  this.detectedAgents = Agent.detectAgents();
  const count = this.detectedAgents.filter(a => a.available).length;
  new Notice(count ? `已检测到 ${count} 个可用本地 AI` : '未检测到本地 AI CLI，可在设置中配置自定义命令');
  await this.refresh(true);
 }

 openSettings() {
  this.app.setting?.open?.();
  this.app.setting?.openTabById?.(this.manifest.id);
 }

 setupSelection() {
  this.lastMarkdownView = this.app.workspace.getActiveViewOfType(MarkdownView);
  this.registerEvent(
   this.app.workspace.on('active-leaf-change', leaf => {
    if (leaf?.view instanceof MarkdownView) this.lastMarkdownView = leaf.view;
   })
  );
  this.registerDomEvent(document, 'pointerdown', event => {
   if (event.target?.closest?.('.cd-selection-toolbar')) return;
   this.dragging = true;
   this.hideSelectionToolbar();
  });
  this.registerDomEvent(document, 'pointerup', event => {
   this.dragging = false;
   if (event.target?.closest?.('.cd-selection-toolbar')) return;
   this.syncSelection();
  });
  this.registerDomEvent(document, 'keyup', event => {
   if (event.key === 'Escape') {
    this.hideSelectionToolbar();
    this.lastSelection = null;
    return;
   }
   this.syncSelection();
  });
  this.registerDomEvent(document, 'selectionchange', () => {
   clearTimeout(this.selectionTimer);
   if (!this.dragging) this.selectionTimer = window.setTimeout(() => this.syncSelection(), 60);
  });
  this.registerDomEvent(document, 'scroll', () => this.hideSelectionToolbar(), true);
  this.register(() => {
   clearTimeout(this.selectionTimer);
   this.hideSelectionToolbar();
  });
 }

 hideSelectionToolbar() {
  this.selectionToolbar?.remove();
  this.selectionToolbar = null;
 }

 syncSelection() {
  if (this.unloaded || document.querySelector('.modal-container')) {
   this.hideSelectionToolbar();
   return;
  }
  const selection = document.getSelection();
  const anchor = selection?.anchorNode;
  const view = this.app.workspace
   .getLeavesOfType('markdown')
   .map(l => l.view)
   .find(v => v instanceof MarkdownView && anchor && v.containerEl.contains(anchor) && v.containerEl.contains(selection.focusNode));
  if (!view) {
   this.hideSelectionToolbar();
   return;
  }
  const parent = anchor.nodeType === 1 ? anchor : anchor.parentElement;
  if (!parent?.closest('.cm-content,.markdown-preview-view')) {
   this.hideSelectionToolbar();
   return;
  }
  const captured = Selection.snapshot(view, selection.toString());
  if (!captured) {
   this.lastSelection = null;
   this.hideSelectionToolbar();
   return;
  }
  try {
   C.targetPath(captured.path);
  } catch {
   this.hideSelectionToolbar();
   return;
  }
  this.lastMarkdownView = view;
  this.lastSelection = captured;
  if (!selection.rangeCount) return;
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  this.hideSelectionToolbar();
  const toolbar = document.createElement('div');
  toolbar.className = 'cd-selection-toolbar';
  toolbar.setAttribute('role', 'toolbar');
  toolbar.setAttribute('aria-label', '选区创作操作');
  const label = document.createElement('span');
  label.textContent = `已选 ${captured.quote.length} 字符`;
  toolbar.appendChild(label);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mod-cta';
  button.textContent = '添加批注';
  button.setAttribute('aria-label', '为选中文字添加创作批注');
  button.onpointerdown = event => event.preventDefault();
  button.onclick = () => this.run(() => this.addNote('selection', captured.editor, captured.path, captured));
  toolbar.appendChild(button);
  document.body.appendChild(toolbar);
  this.selectionToolbar = toolbar;
  const box = toolbar.getBoundingClientRect();
  toolbar.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - box.width - 8)) + 'px';
  toolbar.style.top = Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - box.height - 8)) + 'px';
 }

 run(fn) {
  const task = this.serial(async () => {
   this.error = '';
   return fn();
  });
  return task.catch(e => {
   this.error = e.message;
   new Notice(e.message, 8000);
   this.refresh(true);
  });
 }

 serial(fn) {
  const task = this.queue.then(async () => {
   this.busy = true;
   try {
    return await fn();
   } finally {
    this.busy = false;
   }
  });
  this.queue = task.catch(() => {});
  return task;
 }

 host() {
  const self = this;
  return {
   run: fn => self.run(fn),
   refresh: () => self.refresh(true),
   addNote: scope => self.addNote(scope),
   editNote: n => self.editNote(n),
   reanchor: n => self.reanchor(n),
   removeNote: id => self.removeNote(id),
   locate: n => self.locate(n),
   locateChange: (id, hash, batchId) => self.locateChange(id, hash, batchId),
   accept: (ids, hash, batchId) => self.accept(ids, hash, batchId),
   reject: (ids, hash, batchId) => self.reject(ids, hash, batchId),
   keep: id => self.keepCurrent(id),
   revise: () => self.addNote('document'),
   recover: () => self.recover(),
   addSource: () => self.addSource(),
   openSource: p => self.openSource(p),
   removeSource: p => self.removeSource(p),
   sendToAgent: () => self.sendToAgent(),
   cancelAgent: () => self.cancelAgent(),
   retryAgent: () => self.retryAgent(),
   copyHandoff: batchId => self.copyHandoff(batchId),
   openSettings: () => self.openSettings(),
   selectProvider: id => self.selectProvider(id),
   redetectAgents: () => self.redetectAgents(),
  };
 }

 entry(pathKey = this.currentPath) {
  return this.data.documents[pathKey] || { notes: [], sources: [] };
 }

 async updateEntry(pathKey, entry) {
  const next = structuredClone(this.data);
  entry.documentId = entry.documentId || this.entry(pathKey).documentId || C.id();
  next.documents[pathKey] = entry;
  next.lastDocument = pathKey;
  await this.store.saveState(next);
  this.data = next;
  this.refreshMarkers(pathKey);
  await this.refresh(true);
 }

 refreshMarkers(pathKey) {
  if (!this.markers) return;
  for (const view of this.views(pathKey)) this.markers.refresh(view.editor.cm);
 }

 async focusNote(pathKey, id) {
  const note = this.entry(pathKey).notes.find(n => n.id === id && n.status !== 'done');
  C.assert(note, '这条批注已处理或撤回');
  this.currentPath = pathKey;
  this.focusedNoteId = id;
  this.hideSelectionToolbar();
  await this.open({ followActive: false });
  for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) leaf.view.ui?.setTab('notes');
  this.refreshMarkers(pathKey);
  await this.refresh(true);
  for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) leaf.view.ui?.focusNote(id);
 }

 views(pathKey) {
  return this.app.workspace
   .getLeavesOfType('markdown')
   .map(l => l.view)
   .filter(v => v instanceof MarkdownView && v.file?.path === pathKey);
 }

 editor(pathKey = this.currentPath) {
  return Selection.preferred(this.views(pathKey), this.app.workspace.getActiveViewOfType(MarkdownView), this.lastMarkdownView, pathKey)?.editor;
 }

 async current(pathKey = this.currentPath) {
  C.targetPath(pathKey);
  await this.store.safe(pathKey);
  const file = this.app.vault.getAbstractFileByPath(pathKey);
  C.assert(file?.extension === 'md', '主稿已移动或不存在，请重新选择');
  const disk = await this.app.vault.read(file);
  for (const view of this.views(pathKey)) {
   C.assert(view.editor.getValue() === disk, '编辑器内容还没有保存，或多个窗口内容不一致。请稍后重试。');
  }
  return disk;
 }

 async open({ followActive = true } = {}) {
  const active = this.app.workspace.getActiveFile();
  if (followActive && active?.extension === 'md' && active.path !== this.readingSource && active.path !== this.currentPath) {
   this.currentPath = active.path;
   this.batchId = '';
  }
  let leaf = this.app.workspace.getLeavesOfType(VIEW)[0];
  if (!leaf) {
   leaf = this.app.workspace.getRightLeaf(false);
   C.assert(leaf, '无法打开右侧面板');
   await leaf.setViewState({ type: VIEW, active: true });
  }
  await this.app.workspace.revealLeaf(leaf);
 }

 async addNote(scope, editor, pathKey = this.currentPath, captured) {
  if (scope === 'selection' && !editor && this.lastSelection?.path === pathKey) captured = this.lastSelection;
  editor = captured?.editor || editor || this.editor(pathKey);
  C.targetPath(pathKey);
  C.assert(editor, '请先打开一篇 Markdown 稿件');
  if (captured?.issue) throw new Error(captured.issue);
  const text = captured?.text ?? editor.getValue();
  C.assert(editor.getValue() === text, '选中文字后正文已变化，请重新选择');
  const start = captured?.start ?? editor.posToOffset(editor.getCursor('from'));
  const end = captured?.end ?? editor.posToOffset(editor.getCursor('to'));
  this.hideSelectionToolbar();
  if (scope === 'selection') C.assert(end > start, '先选中文字，可跨多个段落；整篇改写请点击“整篇修改要求”。');
  const modal = new InputModal(
   this.app,
   scope === 'document' ? '整篇修改要求' : '添加选区批注',
   '',
   value =>
    this.serial(async () => {
     const note = M.anchor(C.annotation(text, start, end, value, scope), editor.getValue(), C.hash);
     C.assert(!note.stale, '这段原文在填写要求期间发生变化，请重新选择');
     const entry = structuredClone(this.entry(pathKey));
     entry.notes.push(note);
     this.currentPath = pathKey;
     await this.updateEntry(pathKey, entry);
     await this.open();
     new Notice('要求已保存到本地');
    }),
   scope === 'selection' ? text.slice(start, end) : '范围：整篇稿件，包括结构与段落顺序'
  );
  modal.open();
  return modal;
 }

 async editNote(note) {
  const pathKey = this.currentPath;
  new InputModal(
   this.app,
   '编辑修改要求',
   note.instruction,
   value =>
    this.serial(async () => {
     C.assert(value.trim(), '请填写要求');
     const entry = structuredClone(this.entry(pathKey));
     const item = entry.notes.find(n => n.id === note.id);
     C.assert(item, '批注已被撤回');
     item.instruction = value.trim();
     item.status = 'pending';
     delete item.submittedBatch;
     await this.updateEntry(pathKey, entry);
    }),
   note.scope === 'selection' ? note.quote : '范围：整篇稿件'
  ).open();
 }

 async removeNote(id) {
  const entry = structuredClone(this.entry());
  entry.notes = entry.notes.filter(n => n.id !== id);
  await this.updateEntry(this.currentPath, entry);
 }

 async reanchor(note) {
  const text = await this.current();
  const editor = this.editor();
  C.assert(editor, '先打开主稿');
  const start = editor.posToOffset(editor.getCursor('from'));
  const end = editor.posToOffset(editor.getCursor('to'));
  const updated = C.annotation(text, start, end, note.instruction, note.scope);
  updated.id = note.id;
  updated.status = 'pending';
  const entry = structuredClone(this.entry());
  entry.notes = entry.notes.map(n => (n.id === note.id ? updated : n));
  await this.updateEntry(this.currentPath, entry);
 }

 async locate(note) {
  const pathKey = this.currentPath;
  await this.app.workspace.openLinkText(pathKey, '', false);
  const editor = this.editor(pathKey);
  C.assert(editor, '无法打开编辑器');
  const located = M.anchor(note, editor.getValue(), C.hash);
  C.assert(!located.stale, '原文已被修改、删除或无法唯一定位，请选择新位置后绑定');
  const range = { from: editor.offsetToPos(located.start), to: editor.offsetToPos(located.end) };
  editor.setSelection(range.from, range.to);
  editor.scrollIntoView(range, true);
  editor.focus();
 }

 async addSource() {
  const pathKey = this.currentPath;
  C.assert(pathKey, '先打开主稿');
  new SourceModal(this.app, p =>
   this.run(async () => {
    const entry = structuredClone(this.entry(pathKey));
    if (!entry.sources.includes(p)) entry.sources.push(p);
    await this.updateEntry(pathKey, entry);
   })
  ).open();
 }

 async openSource(pathKey) {
  this.readingSource = pathKey;
  try {
   await this.app.workspace.openLinkText(pathKey, '', true);
  } catch (e) {
   this.readingSource = '';
   throw e;
  }
 }

 async removeSource(pathKey) {
  const entry = structuredClone(this.entry());
  entry.sources = entry.sources.filter(p => p !== pathKey);
  await this.updateEntry(this.currentPath, entry);
 }

 async createBatch() {
  const pathKey = this.currentPath;
  const text = await this.current(pathKey);
  await this.alignNotes(pathKey, text);
  const entry = structuredClone(this.entry(pathKey));
  const notes = entry.notes.filter(n => n.status !== 'done');
  C.assert(notes.length, '没有待处理要求，请新增批注或整篇要求');
  C.assert(!notes.some(n => n.stale), '有批注原文被改动或无法唯一定位，请先重新绑定这些批注');
  if (!entry.documentId) {
   entry.documentId = C.id();
   await this.updateEntry(pathKey, entry);
  }
  const r = await this.store.create(pathKey, text, notes, entry.sources, entry.documentId);
  this.batchId = r.batchId;
  for (const n of entry.notes) {
   if (notes.some(note => note.id === n.id)) n.submittedBatch = r.batchId;
  }
  await this.updateEntry(pathKey, entry);
  for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) leaf.view.ui?.setTab('edits');
  await this.refresh(true);
  return r;
 }

 async runBatchWithAgent(batchId) {
  C.assert(!this.activeRun, '已有本地 Agent 正在运行中');
  const resolved = Agent.resolveProvider(this.settings, this.detectedAgents);
  C.assert(resolved.available, '未检测到可用本地 Agent CLI，请先安装 Codex / Claude Code / OpenCode 或在设置中配置命令。');
  const dirRel = this.store.batchPath(batchId);
  const rawRequest = await this.store.read(`${dirRel}/request.json`);
  const request = JSON.parse(rawRequest);
  const base = await this.store.read(`${dirRel}/original.md`);
  const sourcesContent = [];
  for (const s of request.sources || []) {
   try {
    const content = await this.store.read(`${dirRel}/${s.snapshot}`);
    sourcesContent.push({ path: s.path, content });
   } catch {}
  }
  const batchDir = path.join(this.store.root, dirRel);
  this.runError = null;
  for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) leaf.view.ui?.setTab('edits');

  const runner = Agent.runAgent({
   providerId: resolved.id,
   settings: this.settings,
   request,
   requestHash: C.hash(rawRequest),
   base,
   sourcesContent,
   vaultDir: this.store.root,
   batchDir,
   executable: resolved.executable,
   onLog: line => {
    if (!this.activeRun || this.activeRun.batchId !== batchId) return;
    this.activeRun.logs.push(line);
    if (this.activeRun.logs.length > 20) this.activeRun.logs.shift();
   },
  });

  this.activeRun = {
   batchId,
   provider: resolved.id,
   label: resolved.name,
   startedAt: Date.now(),
   logs: [`正在启动 ${resolved.name}…`],
   cancel: runner.cancel,
  };
  await this.refresh(true);

  runner.promise
   .then(result =>
    this.serial(async () => {
     if (!result.alreadyProposalFile) {
      await this.store.put(`${dirRel}/proposal.json`, result.proposal);
     }
     this.activeRun = null;
     this.runError = null;
     await this.tick({ allowReveal: true });
     new Notice(`${resolved.name} 已生成修改建议，请在右侧审阅`);
    })
   )
   .catch(err =>
    this.serial(async () => {
     this.activeRun = null;
     if (err?.cancelled) {
      new Notice('已取消本地 Agent 运行');
     } else {
      this.runError = { batchId, message: err?.message || '调用本地 Agent 失败', stderr: err?.stderr || '' };
      new Notice(this.runError.message, 8000);
     }
     await this.refresh(true);
    })
   );
 }

 async sendToAgent() {
  C.assert(!this.activeRun, '已有本地 Agent 正在运行中');
  const resolved = Agent.resolveProvider(this.settings, this.detectedAgents);
  if (!resolved.available) {
   new Notice('未检测到可用本地 Agent CLI，已为你打开设置页。');
   this.openSettings();
   return;
  }
  const r = await this.createBatch();
  await this.runBatchWithAgent(r.batchId);
 }

 async retryAgent() {
  C.assert(!this.activeRun, '已有本地 Agent 正在运行中');
  const targetBatch = this.runError?.batchId;
  if (targetBatch) {
   try {
    const b = await this.store.load(targetBatch);
    if (b.waiting) {
     await this.runBatchWithAgent(targetBatch);
     return;
    }
   } catch {}
  }
  await this.sendToAgent();
 }

 cancelAgent() {
  if (!this.activeRun) return;
  this.activeRun.cancel();
 }

 async copyHandoff(existingBatchId) {
  let batchId = existingBatchId;
  if (!batchId) {
   const r = await this.createBatch();
   batchId = r.batchId;
  }
  const dirRel = this.store.batchPath(batchId);
  const absDir = path.join(this.store.root, dirRel);
  const handoffPath = path.join(absDir, 'handoff.md');
  const proposalPath = path.join(absDir, 'proposal.json');
  const promptText = `请读取并严格遵循交接文档：${handoffPath}\n只把结果写入：${proposalPath}，不要直接修改原稿 Markdown 文件。`;
  if (navigator?.clipboard?.writeText) {
   await navigator.clipboard.writeText(promptText);
   new Notice('交接提示词已复制到剪贴板，可直接发给外部 AI');
  } else {
   new Notice(`请手动打开交接文件：${handoffPath}`, 8000);
  }
 }

 async stageProposal(pathKey, base, content, reason) {
  C.targetPath(pathKey);
  C.assert(typeof base === 'string' && typeof content === 'string' && content.trim() && typeof reason === 'string' && reason.trim(), '请提供原文、候选稿和修改说明');
  await this.current(pathKey);
  const entry = structuredClone(this.entry(pathKey));
  entry.documentId ||= C.id();
  const note = C.annotation(base, 0, base.length, reason, 'document');
  const r = await this.store.create(pathKey, base, [note], entry.sources, entry.documentId);
  const dir = this.store.batchPath(r.batchId);
  entry.notes.push({ ...note, submittedBatch: r.batchId });
  await this.updateEntry(pathKey, entry);
  await this.store.put(`${dir}/proposal.json`, {
   schemaVersion: 1,
   batchId: r.batchId,
   requestHash: C.hash(await this.store.read(`${dir}/request.json`)),
   status: 'ready',
   mode: 'document',
   content,
   reason,
  });
  await this.tick();
  return r;
 }

 async loadBatch() {
  C.assert(this.batchId, '请先选择修改批次');
  return this.store.load(this.batchId);
 }

 async applyText(pathKey, before, after) {
  C.assert((await this.current(pathKey)) === before, '正文刚刚又有变化，等待下一次合并');
  const editorView = Selection.preferred(this.views(pathKey), this.app.workspace.getActiveViewOfType(MarkdownView), this.lastMarkdownView, pathKey);
  this.ownWrites ??= new Set();
  this.ownWrites.add(pathKey);
  try {
   if (editorView) {
    const editor = editorView.editor;
    const changes = M.diff(before, after).map(c => ({ from: editor.offsetToPos(c.start), to: editor.offsetToPos(c.end), text: c.after }));
    if (changes.length) editor.transaction({ changes }, 'creator-desk');
    await editorView.save();
   } else {
    const file = this.app.vault.getAbstractFileByPath(pathKey);
    await this.app.vault.process(file, data => {
     C.assert(data === before, '正文刚刚又有变化，等待下一次合并');
     return after;
    });
   }
   C.assert((await this.app.vault.read(this.app.vault.getAbstractFileByPath(pathKey))) === after, '写入后内容不一致，已保存快照，请核对');
  } finally {
   this.ownWrites.delete(pathKey);
  }
 }

 observe(pathKey, text) {
  if (this.ownWrites?.has(pathKey)) return;
  this.lastEditTime = Date.now();
  this.observed ??= new Map();
  const hashes = this.observed.get(pathKey) || [];
  hashes.push(C.hash(text));
  this.observed.set(pathKey, hashes.slice(-100));
 }

 resolveDocument(request) {
  if (request.documentId) {
   const entry = Object.entries(this.data.documents).find(([, value]) => value.documentId === request.documentId);
   C.assert(entry, '主稿标识无法定位，请重新交接');
   return entry[0];
  }
  return request.document;
 }

 async renameDocument(old, pathKey) {
  const entry = this.data.documents[old];
  if (!entry) return;
  C.targetPath(pathKey);
  C.assert(!this.data.documents[pathKey], '新路径已有创作记录，请核对后再继续');
  const next = structuredClone(this.data);
  next.documents[pathKey] = next.documents[old];
  delete next.documents[old];
  if (next.lastDocument === old) next.lastDocument = pathKey;
  await this.store.saveState(next);
  this.data = next;
  if (this.currentPath === old) this.currentPath = pathKey;
  this.lastSelection = null;
  this.refreshMarkers(pathKey);
  await this.refresh(true);
 }

 async alignNotes(pathKey, text) {
  const entry = structuredClone(this.entry(pathKey));
  if (!entry.notes.length) return;
  const changed = entry.notes.map(note => {
   if (note.status === 'done') return note;
   return M.anchor(note, text, C.hash);
  });
  if (JSON.stringify(changed) !== JSON.stringify(entry.notes)) {
   entry.notes = changed;
   await this.updateEntry(pathKey, entry);
  }
 }

 async hydrateAnchors() {
  const requests = await this.store.list();
  let changed = false;
  for (const [pathKey, entry] of Object.entries(this.data.documents)) {
   for (const n of entry.notes || []) {
    if (typeof n.baseText === 'string') continue;
    try {
     const text = await this.current(pathKey);
     if (C.hash(text) === n.baseHash) {
      n.baseText = text;
      changed = true;
      continue;
     }
    } catch {}
    const r = requests.find(r => r.document === pathKey && r.baseHash === n.baseHash);
    if (r) {
     n.baseText = await this.store.read(this.store.batchPath(r.batchId) + '/original.md');
     changed = true;
    }
   }
  }
  if (changed) {
   await this.store.saveState(this.data);
   for (const pathKey of Object.keys(this.data.documents)) this.refreshMarkers(pathKey);
  }
 }

 async syncResults(b, current) {
  b.review.results ??= {};
  let review = b.review;
  if (!review.lastObservedHash) review = { ...review, lastObservedHash: b.request.baseHash };
  const pathKey = this.resolveDocument(b.request);
  const observed = this.observed?.get(pathKey) || [];
  for (const h of [...observed, C.hash(current)]) review = M.reconcile(review, h);
  if (JSON.stringify(review) !== JSON.stringify(b.review)) {
   b.review = review;
   await this.store.saveReview(b);
  }
  return b;
 }

 async completeNotes(b) {
  const pathKey = this.resolveDocument(b.request);
  const entry = structuredClone(this.entry(pathKey));
  const parts = M.parts(b.changes);
  let changed = false;
  for (const note of entry.notes) {
   const requestNote = b.request.notes.find(n => n.id === note.id);
   if (!requestNote || note.instruction !== requestNote.instruction || (note.submittedBatch && note.submittedBatch !== b.request.batchId)) continue;
   if (!b.changes.some(change => change.annotationIds?.includes(note.id))) continue;
   const relevant = parts.filter(p => p.annotationIds?.includes(note.id));
   const states = relevant.map(p => b.review.results?.[p.id]?.status);
   const status = states.some(s => !s || (s === 'conflict' && b.request.delivery !== 'review'))
    ? 'pending'
    : states.some(s => s === 'undone')
    ? 'undone'
    : 'done';
   if (note.status !== status) {
    note.status = status;
    changed = true;
   }
  }
  if (changed) await this.updateEntry(pathKey, entry);
 }

 async processBatch(id) {
  let b = await this.store.load(id);
  if (!['review', 'auto'].includes(b.request.delivery)) return b;
  const pathKey = this.resolveDocument(b.request);
  const current = await this.current(pathKey);
  if (b.waiting) return b;
  if (b.review.pending) b = await this.store.recover(b, current);
  b = await this.syncResults(b, current);
  await this.completeNotes(b);
  return b;
 }

 async reviewBatch(expectedHash, expectedBatchId) {
  const b = await this.processBatch(expectedBatchId);
  C.assert(!b.waiting, '建议尚未返回');
  C.assert(b.request.delivery === 'review', '这是升级前的历史批次，请从当前正文重新交接');
  C.assert(b.request.batchId === this.batchId && b.proposalHash === expectedHash, '建议或当前批次发生变化，请刷新后重新审阅');
  const pathKey = this.resolveDocument(b.request);
  const latest = (await this.store.list()).find(r => {
   try {
    return !r.invalid && this.resolveDocument(r) === pathKey;
   } catch {
    return false;
   }
  });
  C.assert(latest?.batchId === b.request.batchId, '已有更新的交接批次，请查看最新建议');
  return b;
 }

 async accept(ids, expectedHash, expectedBatchId) {
  const b = await this.reviewBatch(expectedHash, expectedBatchId);
  const pathKey = this.resolveDocument(b.request);
  const current = await this.current(pathKey);
  C.assert(Array.isArray(ids) && ids.length && ids.every(id => b.changes.some(c => c.id === id)), '没有可采用的建议');
  const selected = M.parts(b.changes).filter(p => ids.includes(p.parentId));
  C.assert(selected.some(p => !b.review.results?.[p.id]), '建议已处理，请刷新查看');
  const merged = M.combine(b.base, current, selected, b.review.results);
  const next = structuredClone(b.review);
  next.results = merged.results;
  next.proposalHash = b.proposalHash;
  if (merged.text !== current) {
   next.lastObservedHash = C.hash(merged.text);
   next.bodyEdited = false;
   next.history.push({
    id: C.id(),
    ids: merged.ids,
    beforeHash: C.hash(current),
    afterHash: C.hash(merged.text),
    beforeResults: structuredClone(b.review.results),
    afterResults: structuredClone(merged.results),
    time: new Date().toISOString(),
   });
   await this.store.begin(b, current, merged.text, next);
   const latest = await this.store.load(expectedBatchId);
   C.assert(latest.proposalHash === expectedHash, '修改结果在写入前发生变化，已停止');
   const newest = (await this.store.list()).find(r => {
    try {
     return !r.invalid && this.resolveDocument(r) === pathKey;
    } catch {
     return false;
    }
   });
   C.assert(newest?.batchId === expectedBatchId, '已有更新的交接批次，已停止写入');
   await this.applyText(pathKey, current, merged.text);
  }
  if (JSON.stringify(next) !== JSON.stringify(b.review)) {
   b.review = next;
   await this.store.saveReview(b);
  }
  await this.completeNotes(b);
  await this.alignNotes(pathKey, await this.current(pathKey));
  await this.refresh(true);
  const conflicted = selected.some(p => merged.results[p.id]?.status === 'conflict');
  new Notice(conflicted ? '冲突处已保留你的文字，其他修改已处理。需要调整请重新提出要求。' : '已采用并保存');
  return b;
 }

 async reject(ids, expectedHash, expectedBatchId) {
  const b = await this.reviewBatch(expectedHash, expectedBatchId);
  C.assert(Array.isArray(ids) && ids.length && ids.every(id => b.changes.some(c => c.id === id)), '建议不存在');
  const selected = M.parts(b.changes).filter(p => ids.includes(p.parentId) && (!b.review.results?.[p.id] || b.review.results[p.id].status === 'conflict'));
  C.assert(selected.length, '建议已处理，请刷新查看');
  b.review.results ??= {};
  for (const p of selected) {
   b.review.results[p.id] = { status: 'rejected', before: p.before, after: p.after, reason: p.reason, annotationIds: p.annotationIds };
  }
  b.review.proposalHash = b.proposalHash;
  await this.store.saveReview(b);
  await this.completeNotes(b);
  await this.refresh(true);
 }

 async locateChange(id, expectedHash, expectedBatchId) {
  const b = await this.store.load(expectedBatchId);
  C.assert(!b.waiting && b.proposalHash === expectedHash, '建议发生变化，请刷新');
  const change = b.changes.find(c => c.id === id);
  C.assert(change, '建议不存在');
  this.currentPath = this.resolveDocument(b.request);
  const parts = M.parts([change]);
  const part = parts.find(p => !b.review.results?.[p.id]) || parts[0] || change;
  await this.locate({ ...part, quote: part.before, scope: 'selection', baseText: b.base, baseHash: b.request.baseHash });
 }

 async presentBatch(b) {
  const pathKey = this.resolveDocument(b.request);
  this.currentPath = pathKey;
  this.batchId = b.request.batchId;
  this.readingSource = '';
  await this.app.workspace.openLinkText(pathKey, '', false);
  await this.open({ followActive: false });
  for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) leaf.view.ui?.setTab('edits');
  await this.refresh(true);
  const part = M.parts(b.changes).find(p => !b.review.results?.[p.id]);
  if (part) {
   try {
    await this.locate({ ...part, quote: part.before, scope: 'selection', baseText: b.base, baseHash: b.request.baseHash });
   } catch {
    new Notice('建议已在右侧展示；原文位置变化，请手动对照。');
   }
  }
  for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) leaf.view.ui?.focusChange(part?.parentId);
  b.review.presentedHash = b.proposalHash;
  b.review.proposalHash = b.proposalHash;
  await this.store.saveReview(b);
 }

 async tick({ allowReveal = true } = {}) {
  if (this.unloaded) return;
  if (!this.anchorsHydrated) {
   await this.hydrateAnchors();
   this.anchorsHydrated = true;
  }
  const requests = await this.store.list();
  const latest = new Map();
  const groups = new Map();
  this.batchErrors ??= new Map();
  for (const r of requests) {
   if (r.invalid) continue;
   let pathKey;
   try {
    pathKey = this.resolveDocument(r);
   } catch {
    continue;
   }
   if (!latest.has(pathKey)) latest.set(pathKey, r);
   if (!groups.has(pathKey)) groups.set(pathKey, []);
   groups.get(pathKey).push(r);
  }
  for (const [pathKey, r] of latest) {
   try {
    for (const older of groups.get(pathKey).slice(1)) {
     try {
      await this.processBatch(older.batchId);
      this.batchErrors.delete(older.batchId);
     } catch (e) {
      this.batchErrors.set(older.batchId, e.message);
     }
    }
    await this.alignNotes(pathKey, await this.current(pathKey));
    const b = await this.processBatch(r.batchId);
    this.batchErrors.delete(r.batchId);
    this.observed?.delete(pathKey);
    const canReveal = allowReveal && !document.querySelector('.modal-container') && Date.now() - (this.lastEditTime || 0) > 900;
    if (canReveal && !b.waiting && r.delivery === 'review' && b.review.presentedHash !== b.proposalHash) {
     await this.presentBatch(b);
    }
   } catch (e) {
    this.batchErrors.set(r.batchId, e.message);
   }
  }
  if (this.app.workspace.getLeavesOfType(VIEW).length) await this.refresh(false);
 }

 async keepCurrent(id) {
  const b = await this.loadBatch();
  C.assert(b.review.results?.[id]?.status === 'conflict', '这处冲突已处理');
  b.review.results[id].status = 'kept';
  await this.store.saveReview(b);
  await this.completeNotes(b);
  await this.refresh(true);
 }

 async recover() {
  const b = await this.loadBatch();
  await this.store.recover(b, await this.current(this.resolveDocument(b.request)));
  await this.refresh(true);
 }

 async refresh(force = false) {
  if (this.refreshing || this.unloaded) return;
  this.refreshing = true;
  try {
   const batches = (await this.store.list())
    .filter(b => {
     try {
      return this.resolveDocument(b) === this.currentPath;
     } catch {
      return false;
     }
    })
    .slice(0, 1);
   this.batchId = batches[0]?.batchId || '';
   let batch = null;
   let error = this.error;
   try {
    if (this.batchId) {
     batch = await this.store.load(this.batchId);
     batch.parts = batch.waiting ? [] : M.parts(batch.changes);
     batch.processingError = this.batchErrors?.get(this.batchId);
    }
   } catch (e) {
    error = e.message;
   }
   const entry = this.entry();
   let current;
   try {
    current = await this.current();
   } catch {}
   if (batch) {
    batch.legacy = batch.request.delivery !== 'review';
    batch.superseded = batches[0]?.batchId !== batch.request.batchId;
   }
   const model = {
    document: this.currentPath,
    notes: entry.notes
     .filter(n => n.status !== 'done')
     .map(n => (current !== undefined ? M.anchor(n, current, C.hash) : n)),
    sources: entry.sources,
    batches,
    batchId: this.batchId,
    batch,
    focusedNoteId: this.focusedNoteId,
    error,
    agent: Agent.resolveProvider(this.settings, this.detectedAgents),
    detectedAgents: this.detectedAgents || [],
    providerSetting: this.settings?.provider || 'auto',
    activeRun: this.activeRun
     ? {
        batchId: this.activeRun.batchId,
        provider: this.activeRun.provider,
        label: this.activeRun.label,
        startedAt: this.activeRun.startedAt,
        logs: [...this.activeRun.logs],
       }
     : null,
    runError: this.runError,
   };
   const signature = C.hash(JSON.stringify(model));
   if (force || signature !== this.signature) {
    this.signature = signature;
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) leaf.view.ui?.render(model);
   }
  } catch (e) {
   if (force) {
    this.error = e.message;
    new Notice('创作工作台：' + e.message);
   }
  } finally {
   this.refreshing = false;
  }
 }

 onunload() {
  this.unloaded = true;
  this.activeRun?.cancel?.();
 }
};
