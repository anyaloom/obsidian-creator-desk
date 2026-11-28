'use strict';
const M = require('./merge');

const SVG_NS = 'http://www.w3.org/2000/svg';

function icon(doc, paths, cls = 'cd-icon') {
 const svg = doc.createElementNS(SVG_NS, 'svg');
 svg.setAttribute('viewBox', '0 0 24 24');
 svg.setAttribute('width', '14');
 svg.setAttribute('height', '14');
 svg.setAttribute('fill', 'none');
 svg.setAttribute('stroke', 'currentColor');
 svg.setAttribute('stroke-width', '2');
 svg.setAttribute('stroke-linecap', 'round');
 svg.setAttribute('stroke-linejoin', 'round');
 svg.setAttribute('aria-hidden', 'true');
 if (cls) svg.setAttribute('class', cls);
 for (const d of paths) {
  const p = doc.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', d);
  svg.appendChild(p);
 }
 return svg;
}

const ICONS = {
 pen: ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z'],
 file: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z', 'M14 2v6h6'],
 refresh: ['M3 12a9 9 0 0 1 15-6.7L21 8', 'M21 3v5h-5', 'M21 12a9 9 0 0 1-15 6.7L3 16', 'M3 21v-5h5'],
 gear: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z', 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z'],
 sparkle: ['m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z'],
 copy: ['M9 9h11v11H9z', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'],
};

// Native DOM, so the same panel can be exercised in a browser fixture without a second UI.
function mount(root, host) {
 const doc = root.ownerDocument;
 let tab = 'notes';
 const rawViews = new Set();

 function el(tag, text, cls, parent = root) {
  const e = doc.createElement(tag);
  if (text !== null) e.textContent = text;
  if (cls) e.className = cls;
  parent.appendChild(e);
  return e;
 }

 function button(parent, text, fn, primary = false, disabled = false, cls = '', svgPaths = null) {
  const b = el('button', null, [primary ? 'mod-cta' : '', cls].filter(Boolean).join(' '), parent);
  b.type = 'button';
  b.disabled = disabled;
  if (svgPaths) b.appendChild(icon(doc, svgPaths));
  if (text) el('span', text, '', b);
  b.onclick = () => host.run(fn);
  return b;
 }

 function section(parent, label, text, kind) {
  const box = el('section', null, 'cd-section cd-' + kind, parent);
  el('h4', label, 'cd-section-title', box);
  el('div', text, 'cd-section-text', box);
  return box;
 }

 function diffStats(segments) {
  let added = 0;
  let removed = 0;
  for (const seg of segments) {
   if (seg.type === 'add') added += seg.text.length;
   else if (seg.type === 'del') removed += seg.text.length;
  }
  return { added, removed };
 }

 function diffSection(parent, segments) {
  const box = el('section', null, 'cd-section cd-diff', parent);
  el('h4', '差异对照', 'cd-section-title', box);
  const body = el('div', null, 'cd-section-text cd-diff-text', box);
  for (const seg of segments) {
   if (seg.type === 'equal') {
    body.appendChild(doc.createTextNode(seg.text));
   } else if (seg.type === 'del') {
    el('del', seg.text, 'cd-diff-del', body);
   } else {
    el('ins', seg.text, 'cd-diff-add', body);
   }
  }
  return box;
 }

 function heading(parent, number, label, location) {
  const row = el('div', null, 'cd-card-heading', parent);
  el('span', String(number), 'cd-index', row);
  el('strong', label, 'cd-card-title', row);
  if (location) el('span', location, 'cd-location', row);
  return row;
 }

 function focusCard(selector, key, id) {
  for (const card of root.querySelectorAll(selector)) {
   const selected = card.dataset[key] === id;
   card.classList.toggle('is-focused', selected);
   if (selected) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
 }

 function render(model) {
  const active = doc.activeElement;
  if (root.contains(active) && ['TEXTAREA', 'INPUT', 'SELECT'].includes(active.tagName)) return;
  root.replaceChildren();
  root.classList.add('creator-desk');

  const top = el('header', null, 'cd-heading');
  const brand = el('div', null, 'cd-brand', top);
  brand.appendChild(icon(doc, ICONS.pen, 'cd-brand-icon'));
  el('h3', '创作工作台', '', brand);
  const topTools = el('div', null, 'cd-top-tools', top);
  if (host.redetectAgents) {
   const refBtn = button(topTools, '', () => host.redetectAgents(), false, false, 'cd-icon-btn', ICONS.refresh);
   refBtn.title = '重新检测本机 AI CLI';
   refBtn.setAttribute('aria-label', '重新检测本机 AI CLI');
  }
  const setBtn = button(topTools, '设置', () => host.openSettings?.(), false, false, 'cd-settings-btn', ICONS.gear);
  setBtn.title = '打开本地 Agent 联动设置';

  const pathBar = el('div', null, 'cd-path-pill');
  pathBar.appendChild(icon(doc, ICONS.file, 'cd-path-icon'));
  const pathText = el('span', model.document ? model.document.split('/').pop() : '打开一篇 Markdown 稿件开始', 'cd-path-name', pathBar);
  pathText.title = model.document || '';

  const nav = el('div', null, 'cd-tabs');
  nav.setAttribute('role', 'tablist');
  for (const [key, label, count, pulsing] of [
   ['notes', '我的批注', model.notes.length || 0, false],
   ['edits', '改稿对比', 0, Boolean(model.activeRun)],
  ]) {
   const b = el('button', null, tab === key ? 'is-active' : '', nav);
   b.type = 'button';
   b.setAttribute('role', 'tab');
   b.setAttribute('aria-selected', String(tab === key));
   el('span', label, '', b);
   if (count > 0) el('span', String(count), 'cd-tab-badge', b);
   if (pulsing) el('span', '', 'cd-pulse-dot', b);
   b.onclick = () => {
    tab = key;
    render(model);
   };
  }

  if (model.error) {
   const box = el('div', model.error, 'cd-error');
   box.setAttribute('role', 'alert');
  }

  const body = el('section', null, 'cd-body');
  body.setAttribute('aria-label', { notes: '我的批注', edits: '改稿对比' }[tab]);

  if (tab === 'notes') {
   const actions = el('div', null, 'cd-actions cd-primary-actions', body);
   button(actions, '添加选区批注', () => host.addNote('selection'), false, !model.document, 'cd-action-pill');
   button(actions, '整篇修改要求', () => host.addNote('document'), false, !model.document, 'cd-action-pill');

   if (model.document && (host.addSource || model.sources?.length)) {
    const srcWrap = el('div', null, 'cd-sources', body);
    const srcHead = el('div', null, 'cd-sources-head', srcWrap);
    el('span', `参考资料 (${model.sources?.length || 0})`, 'cd-label', srcHead);
    if (host.addSource) {
     button(srcHead, '+ 添加资料', () => host.addSource(), false, false, 'cd-inline-btn');
    }
    if (model.sources?.length) {
     const chips = el('div', null, 'cd-source-chips', srcWrap);
     for (const sp of model.sources) {
      const chip = el('span', null, 'cd-chip', chips);
      const nameBtn = el('button', sp.split('/').pop(), 'cd-chip-name', chip);
      nameBtn.type = 'button';
      nameBtn.title = sp;
      nameBtn.onclick = () => host.run(() => host.openSource?.(sp));
      if (host.removeSource) {
       const rm = el('button', '×', 'cd-chip-remove', chip);
       rm.type = 'button';
       rm.setAttribute('aria-label', `移除参考资料 ${sp}`);
       rm.onclick = () => host.run(() => host.removeSource(sp));
      }
     }
    }
   }

   if (!model.notes.length) {
    const emptyBox = el('div', null, 'cd-empty', body);
    el('p', '还没有批注', 'cd-empty-title', emptyBox);
    el('p', '在正文划选任意句子或段落，点击浮动按钮即可留下修改意见；也可直接添加“整篇修改要求”。', 'cd-empty-sub', emptyBox);
   }

   for (const [index, note] of model.notes.entries()) {
    const card = el('article', null, 'cd-note', body);
    card.dataset.noteId = note.id;
    card.classList.toggle('is-focused', note.id === model.focusedNoteId);
    const line =
     typeof note.baseText === 'string' && Number.isInteger(note.start)
      ? note.baseText.slice(0, note.start).split('\n').length
      : null;
    const head = heading(card, index + 1, note.scope === 'document' ? '整篇要求' : '选区批注', line ? '第 ' + line + ' 行' : '');
    const miniTools = el('div', null, 'cd-mini-tools', head);
    button(miniTools, '定位', () => host.locate(note), false, false, 'cd-mini-btn');
    button(miniTools, '编辑', () => host.editNote(note), false, false, 'cd-mini-btn');
    button(miniTools, '×', () => host.removeNote(note.id), false, false, 'cd-mini-btn cd-mini-del');

    if (note.scope === 'selection') {
     section(card, '原文选区', note.quote, 'original');
    } else {
     section(card, '作用范围', '整篇稿件', 'original');
    }
    section(card, '修改要求', note.instruction, 'feedback');
    if (note.status === 'undone') el('p', '对应的 AI 修改已撤销，可继续编辑修改要求。', 'cd-help cd-card-tip', card);
    if (note.stale) {
     el('p', '这段原文已被改动、删除或无法唯一定位，请重新绑定。', 'cd-warning', card);
     const row = el('div', null, 'cd-actions cd-note-actions', card);
     button(row, note.scope === 'document' ? '绑定当前全文' : '绑定当前选区', () => host.reanchor(note), true);
    }
   }

   if (model.notes.length && (host.sendToAgent || host.copyHandoff)) {
    const hasStale = model.notes.some(n => n.stale);
    const running = Boolean(model.activeRun);
    const bar = el('div', null, 'cd-handoff-bar', body);
    const agentInfo = model.agent;
    const availableAgents = (model.detectedAgents || []).filter(a => a.available);

    const pickerRow = el('div', null, 'cd-picker-row', bar);
    const statusDot = el('span', '', 'cd-status-dot ' + (agentInfo?.available ? 'is-ready' : 'is-off'), pickerRow);
    statusDot.title = agentInfo?.available ? `可用：${agentInfo.executable}` : '未检测到本地 AI';
    el('span', '本地 AI', 'cd-picker-label', pickerRow);

    if (host.selectProvider) {
     const sel = el('select', null, 'cd-agent-select', pickerRow);
     sel.setAttribute('aria-label', '选择本地 AI 引擎');
     const autoLabel = availableAgents.length
      ? `自动选择（${availableAgents[0].name}）`
      : '自动选择（未检测到）';
     const optAuto = el('option', autoLabel, '', sel);
     optAuto.value = 'auto';
     for (const a of availableAgents) {
      const opt = el('option', a.id.startsWith('wrapper:') ? `${a.name}（兼容脚本）` : a.name, '', sel);
      opt.value = a.id;
     }
     for (const a of (model.detectedAgents || []).filter(x => !x.available && !x.id.startsWith('wrapper:'))) {
      const opt = el('option', `${a.name}（未安装）`, '', sel);
      opt.value = a.id;
     }
     const optCustom = el('option', '自定义命令…', '', sel);
     optCustom.value = 'custom';
     sel.value = model.providerSetting || 'auto';
     sel.onchange = () => host.run(() => host.selectProvider(sel.value));
    } else {
     el('span', agentInfo?.available ? agentInfo.name : '未配置', 'cd-picker-value', pickerRow);
    }

    const actionsRow = el('div', null, 'cd-actions cd-dock-actions', bar);
    if (host.sendToAgent) {
     const sendLabel = running
      ? `正在由 ${model.activeRun.label} 改稿…`
      : agentInfo?.available
      ? `发给 ${agentInfo.name} 改稿`
      : '去设置本地 AI';
     button(
      actionsRow,
      sendLabel,
      () => (agentInfo?.available ? host.sendToAgent() : host.openSettings?.()),
      true,
      running || hasStale,
      'cd-send-btn',
      ICONS.sparkle
     );
    }
    if (host.copyHandoff) {
     button(actionsRow, '复制交接词', () => host.copyHandoff(), false, hasStale, 'cd-copy-btn', ICONS.copy);
    }
    if (hasStale) {
     el('p', '有批注位置失效，请先重新绑定后再发送。', 'cd-help', bar);
    } else if (agentInfo?.available) {
     el('p', '只读模式运行：AI 仅返回建议，点采用后才会写入正文。', 'cd-help', bar);
    } else {
     el('p', '暂未检测到 Codex / Claude / Gemini / OpenCode 等 CLI，可直接点“复制交接词”交给任意 AI。', 'cd-help', bar);
    }
   }
  }

  if (tab === 'edits') {
   const b = model.batch;
   const activeRun = model.activeRun;
   const runError = model.runError;

   if (activeRun) {
    const runCard = el('article', null, 'cd-run-card', body);
    const head = el('div', null, 'cd-card-heading', runCard);
    el('span', '', 'cd-pulse-dot cd-pulse-inline', head);
    el('strong', `正在由 ${activeRun.label} 生成改稿建议`, 'cd-card-title', head);
    const elapsed = Math.max(0, Math.floor((Date.now() - activeRun.startedAt) / 1000));
    el('span', `${elapsed}s`, 'cd-location', head);
    el('div', null, 'cd-progress-track', runCard).appendChild(el('div', null, 'cd-progress-bar'));
    el('p', '正在以只读模式分析批注，原稿保持不变…', 'cd-help cd-run-desc', runCard);
    if (activeRun.logs?.length) {
     const pre = el('pre', activeRun.logs.slice(-5).join('\n'), 'cd-run-log', runCard);
     pre.setAttribute('aria-label', '运行日志');
    }
    const row = el('div', null, 'cd-actions', runCard);
    if (host.cancelAgent) button(row, '取消运行', () => host.cancelAgent());
   } else if (runError) {
    const errCard = el('article', null, 'cd-run-card cd-run-error', body);
    const head = el('div', null, 'cd-card-heading', errCard);
    el('span', '!', 'cd-index cd-index-warn', head);
    el('strong', '本地 Agent 调用未完成', 'cd-card-title', head);
    el('p', runError.message, 'cd-warning', errCard);
    if (runError.stderr) {
     const details = el('details', null, 'cd-run-details', errCard);
     el('summary', '查看详细错误输出', '', details);
     el('pre', runError.stderr.slice(-1200), 'cd-run-log', details);
    }
    const row = el('div', null, 'cd-actions', errCard);
    if (host.retryAgent) button(row, '重试', () => host.retryAgent(), true);
    if (host.openSettings) button(row, '检查设置', () => host.openSettings());
    if (host.copyHandoff) button(row, '复制交接词', () => host.copyHandoff(runError.batchId));
   }

   const pending =
    b && !b.waiting && !b.legacy
     ? b.changes.filter(change => b.parts.some(p => p.parentId === change.id && !b.review.results?.[p.id]))
     : [];

   if (!b || b.legacy || (!b.waiting && !b.review.pending && !pending.length)) {
    if (!activeRun && !runError) {
     const emptyBox = el('div', null, 'cd-empty', body);
     el('p', '暂无待决定的修改', 'cd-empty-title', emptyBox);
     el('p', '在“我的批注”点击发给本地 AI，或外部 AI 写入 proposal.json 后，这里会自动出现差异对比。', 'cd-empty-sub', emptyBox);
    }
   } else {
    if (b.processingError) el('p', b.processingError, 'cd-warning', body);
    if (b.waiting) {
     if (!activeRun && !runError) {
      el('p', '等待 AI 返回修改，原文保持不变。', 'cd-empty', body);
      if (host.copyHandoff) {
       const row = el('div', null, 'cd-actions', body);
       button(row, '复制本批次交接词', () => host.copyHandoff(b.request.batchId));
      }
     }
    } else {
     if (b.review.pending) {
      el('p', '上次写入未完成，需要核对快照。', 'cd-warning', body);
      button(body, '核对上次写入', () => host.recover());
     }
     if (b.review.bodyEdited) {
      el('p', '正文已有手动编辑。采用时会保留这些改动，冲突处留给你处理。', 'cd-help', body);
     }
     const disabled = !!b.review.pending;
     const reviewBar = el('div', null, 'cd-review-bar', body);
     el('span', `待审阅 ${pending.length} 处修改`, 'cd-label', reviewBar);
     if (pending.length > 1) {
      button(reviewBar, '全部采用', () => host.accept(pending.map(c => c.id), b.proposalHash, b.request.batchId), true, disabled, 'cd-inline-btn');
     }
     for (const change of pending) {
      const card = el('article', null, 'cd-change', body);
      card.dataset.changeId = change.id;
      const requests = (b.request.notes || []).filter(n => change.annotationIds?.includes(n.id));
      const currentIndex = model.notes.findIndex(n => n.id === requests[0]?.id);
      const number = currentIndex >= 0 ? currentIndex + 1 : b.changes.indexOf(change) + 1;
      const head = heading(card, number, '修改建议', '');
      const segments = M.inlineDiff(change.before, change.after);
      const stats = diffStats(segments);
      const statWrap = el('span', null, 'cd-diff-stats', head);
      if (stats.added > 0) el('span', `+${stats.added}`, 'cd-stat-add', statWrap);
      if (stats.removed > 0) el('span', `-${stats.removed}`, 'cd-stat-del', statWrap);

      const showRaw = rawViews.has(change.id);
      const toggle = el('button', showRaw ? '差异视图' : '原文/改稿', 'cd-toggle-btn', head);
      toggle.type = 'button';
      toggle.onclick = () => {
       if (rawViews.has(change.id)) rawViews.delete(change.id);
       else rawViews.add(change.id);
       render(model);
      };

      if (showRaw) {
       section(card, '原文', change.before, 'original');
       section(card, 'AI 改稿', change.after || '（删除这段文字）', 'proposal');
      } else {
       diffSection(card, segments);
      }

      if (requests.length) {
       section(
        card,
        requests.length === 1 && requests[0].scope === 'selection' ? '我的批注' : '本次修改要求',
        requests.map((n, i) => (requests.length > 1 ? i + 1 + '. ' : '') + n.instruction).join('\n\n'),
        'feedback'
       );
      }
      if (change.reason) el('p', '改稿说明：' + change.reason, 'cd-rationale', card);
      const row = el('div', null, 'cd-actions cd-change-actions', card);
      button(row, '定位原文', () => host.locateChange(change.id, b.proposalHash, b.request.batchId));
      const decideGroup = el('div', null, 'cd-decide-group', row);
      button(decideGroup, '不采用', () => host.reject([change.id], b.proposalHash, b.request.batchId), false, disabled);
      button(
       decideGroup,
       b.proposal.mode === 'document' ? '采用此稿' : '采用这处',
       () => host.accept([change.id], b.proposalHash, b.request.batchId),
       true,
       disabled
      );
     }
    }
   }
  }
 }

 return {
  render,
  setTab(name) {
   tab = name;
  },
  focusNote(id) {
   focusCard('.cd-note', 'noteId', id);
  },
  focusChange(id) {
   focusCard('.cd-change', 'changeId', id);
  },
  destroy() {
   root.replaceChildren();
  },
 };
}
module.exports = { mount };
