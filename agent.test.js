'use strict';
const test = require('node:test');
const A = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const C = require('./core');
const Agent = require('./agent');

const base = '# 测试稿\n\n开头：旧句子。\n\n结尾：保留内容。\n';

function sampleSelectionRequest() {
 const start = base.indexOf('旧句子');
 const note = C.annotation(base, start, start + 3, '改得更具体', 'selection');
 return C.makeRequest('draft.md', base, [note]);
}

function sampleDocumentRequest() {
 const note = C.annotation(base, 0, base.length, '改成口播风格', 'document');
 return C.makeRequest('draft.md', base, [note]);
}

test('buildSchema 为选区和整篇模式生成严格 JSON Schema', () => {
 const selReq = sampleSelectionRequest();
 const selSchema = Agent.buildSchema(selReq);
 A.equal(selSchema.additionalProperties, false);
 A.deepEqual(selSchema.required, ['mode', 'edits']);
 A.deepEqual(selSchema.properties.edits.items.properties.annotationId.enum, [selReq.notes[0].id]);

 const docReq = sampleDocumentRequest();
 const docSchema = Agent.buildSchema(docReq);
 A.equal(docSchema.additionalProperties, false);
 A.deepEqual(docSchema.required, ['mode', 'content', 'reason']);
 A.deepEqual(docSchema.properties.mode.enum, ['document']);
});

test('buildInvocation 为各引擎生成安全只读命令且不经 shell 拼接', () => {
 const ctx = {
  executable: '/usr/local/bin/tool',
  vaultDir: '/tmp/vault',
  batchDir: '/tmp/vault/.creator-desk/batches/b1',
  handoffFile: '/tmp/vault/.creator-desk/batches/b1/handoff.md',
  schemaFile: '/tmp/vault/.creator-desk/batches/b1/agent-schema.json',
  outputFile: '/tmp/vault/.creator-desk/batches/b1/agent-output.json',
  proposalFile: '/tmp/vault/.creator-desk/batches/b1/proposal.json',
  prompt: '请修改 $(rm -rf /)',
  schemaJson: '{"type":"object"}',
  document: 'draft.md',
 };

 const codex = Agent.buildInvocation('codex', { model: 'gpt-5' }, ctx);
 A.ok(codex.args.includes('read-only'));
 A.ok(codex.args.includes('--ephemeral'));
 A.ok(codex.args.includes('--output-schema'));
 A.equal(codex.args.at(-1), '-');
 A.equal(codex.stdin, ctx.prompt);

 const claude = Agent.buildInvocation('claude', { allowVaultRead: false, model: 'sonnet' }, ctx);
 A.ok(claude.args.includes('--permission-mode'));
 A.ok(claude.args.includes('plan'));
 A.equal(claude.args[claude.args.indexOf('--tools') + 1], '');
 A.equal(claude.args[claude.args.indexOf('--model') + 1], 'sonnet');

 const opencode = Agent.buildInvocation('opencode', {}, ctx);
 A.equal(opencode.args[0], 'run');
 A.equal(opencode.stdin, null);

 const gemini = Agent.buildInvocation('gemini', { model: 'gemini-2.5-pro' }, ctx);
 A.deepEqual(gemini.args, ['-p', '', '--output-format', 'json', '-m', 'gemini-2.5-pro']);
 A.equal(gemini.stdin, ctx.prompt);

 const cursor = Agent.buildInvocation('cursor', { model: 'sonnet' }, ctx);
 A.deepEqual(cursor.args, ['-p', '--output-format', 'json', '--model', 'sonnet']);

 const qwen = Agent.buildInvocation('qwen', {}, ctx);
 A.deepEqual(qwen.args, ['-p', '--output-format', 'json']);

 const kimi = Agent.buildInvocation('kimi', { model: 'kimi-k2' }, ctx);
 A.deepEqual(kimi.args, ['--print', '--output-format', 'text', '-m', 'kimi-k2']);

 A.throws(() => Agent.buildInvocation('ollama', { model: '' }, ctx), /模型名称/);
 const ollama = Agent.buildInvocation('ollama', { model: 'qwen2.5:14b' }, ctx);
 A.deepEqual(ollama.args, ['run', 'qwen2.5:14b']);

 const wrapper = Agent.buildInvocation('wrapper:claude-alt', { allowVaultRead: true }, ctx);
 A.ok(wrapper.args.includes('--permission-mode'));
 A.ok(!wrapper.args.includes('--json-schema'));

 const custom = Agent.buildInvocation(
  'custom',
  { customArgs: '--dir "{batchDir}" --out {outputFile}', customInputMode: 'none' },
  ctx
 );
 A.deepEqual(custom.args, ['--dir', ctx.batchDir, '--out', ctx.outputFile]);
 A.equal(custom.stdin, null);
});

test('extractProposalPayload 与 normalizeProposal 支持多种 CLI 输出格式并拦截非法标识', () => {
 const req = sampleSelectionRequest();
 const reqHash = C.hash(JSON.stringify(req));
 const annId = req.notes[0].id;

 // 1. Claude structured_output 包装
 const fromClaude = Agent.extractProposalPayload(
  JSON.stringify({
   type: 'result',
   structured_output: { mode: 'edits', edits: [{ annotationId: annId, after: '更具体的表达' }] },
  })
 );
 const norm1 = Agent.normalizeProposal(fromClaude, req, reqHash, base);
 A.equal(norm1.edits[0].id, 'edit-1');
 A.equal(norm1.edits[0].reason, '');

 // 2. Markdown 代码块包裹
 const fromFence = Agent.extractProposalPayload(
  '思考完成：\n```json\n' +
   JSON.stringify({ mode: 'edits', edits: [{ id: 'e1', annotationId: annId, after: '新句子', reason: '润色' }] }) +
   '\n```'
 );
 const norm2 = Agent.normalizeProposal(fromFence, req, reqHash, base);
 A.equal(norm2.edits[0].after, '新句子');

 // 3. OpenCode NDJSON 事件流
 const ndjson = [
  JSON.stringify({ type: 'step_start' }),
  JSON.stringify({ type: 'text', part: { text: '{"mode":"edits","edits":[{"annotationId":"' + annId + '",' } }),
  JSON.stringify({ type: 'text', part: { text: '"after":"分段句子","reason":"拆分"}] }' } }),
 ].join('\n');
 const fromStream = Agent.extractProposalPayload(ndjson);
 const norm3 = Agent.normalizeProposal(fromStream, req, reqHash, base);
 A.equal(norm3.edits[0].after, '分段句子');

 // 4. Gemini { response } 包装
 const fromGemini = Agent.extractProposalPayload(
  JSON.stringify({
   response:
    '```json\n' +
    JSON.stringify({ mode: 'edits', edits: [{ annotationId: annId, after: 'Gemini 建议', reason: '更清晰' }] }) +
    '\n```',
  })
 );
 const norm4 = Agent.normalizeProposal(fromGemini, req, reqHash, base);
 A.equal(norm4.edits[0].after, 'Gemini 建议');

 // 5. 非法 annotationId 必须被拒绝
 A.throws(() =>
  Agent.normalizeProposal({ mode: 'edits', edits: [{ annotationId: 'unknown-id', after: 'x', reason: 'y' }] }, req, reqHash, base)
 );
});

test('detectAgents 自动识别 PATH 中的 AI CLI 与 claude-* 封装脚本', async t => {
 const binDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cd-bin-test-'));
 t.after(() => fs.rm(binDir, { recursive: true, force: true }));
 for (const name of ['gemini', 'qwen', 'claude-custom-gateway']) {
  const file = path.join(binDir, name);
  await fs.writeFile(file, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
 }
 const detected = Agent.detectAgents({ PATH: binDir });
 A.equal(detected.find(a => a.id === 'gemini')?.available, true);
 A.equal(detected.find(a => a.id === 'qwen')?.available, true);
 const wrapper = detected.find(a => a.id === 'wrapper:claude-custom-gateway');
 A.ok(wrapper && wrapper.available);
 const withoutCodex = detected.map(a => (a.id === 'codex' ? { ...a, available: false } : a));
 const resolved = Agent.resolveProvider({ provider: 'auto' }, withoutCodex);
 A.equal(resolved.id, 'gemini');
});

test('runAgent 通过模拟 CLI 完成 stdout、outputFile、超时与取消控制', async t => {
 const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cd-agent-test-'));
 const batchDir = path.join(root, '.creator-desk/batches/b1');
 await fs.mkdir(batchDir, { recursive: true });
 t.after(() => fs.rm(root, { recursive: true, force: true }));

 const req = sampleSelectionRequest();
 const reqHash = C.hash(JSON.stringify(req));
 const annId = req.notes[0].id;

 // 1. stdout 返回合法 JSON
 const scriptStdout = "process.stdin.resume();process.stdin.on('end',()=>{console.log(JSON.stringify({mode:'edits',edits:[{annotationId:'" + annId + "',after:'清晰的新句子',reason:'测试润色'}]}));});";
 const r1 = await Agent.runAgent({
  providerId: 'custom',
  executable: process.execPath,
  settings: { customArgs: `-e "${scriptStdout}"`, customInputMode: 'stdin', timeoutSec: 30 },
  request: req,
  requestHash: reqHash,
  base,
  vaultDir: root,
  batchDir,
 }).promise;
 A.equal(r1.alreadyProposalFile, false);
 A.equal(r1.proposal.edits[0].after, '清晰的新句子');

 // 2. 写入 outputFile 优先读取
 const scriptFile = "const fs=require('fs');const out=process.argv[1];fs.writeFileSync(out,JSON.stringify({mode:'edits',edits:[{annotationId:'" + annId + "',after:'来自输出文件',reason:'文件写入'}]}));";
 const r2 = await Agent.runAgent({
  providerId: 'custom',
  executable: process.execPath,
  settings: { customArgs: `-e "${scriptFile}" {outputFile}`, customInputMode: 'none', timeoutSec: 30 },
  request: req,
  requestHash: reqHash,
  base,
  vaultDir: root,
  batchDir,
 }).promise;
 A.equal(r2.proposal.edits[0].after, '来自输出文件');

 // 3. 超时自动终止
 await A.rejects(
  () =>
   Agent.runAgent({
    providerId: 'custom',
    executable: process.execPath,
    settings: { customArgs: '-e "setTimeout(()=>{},5000)"', customInputMode: 'none', timeoutSec: 1 },
    timeoutMs: 120,
    request: req,
    requestHash: reqHash,
    base,
    vaultDir: root,
    batchDir,
   }).promise,
  err => err.timedOut === true
 );

 // 4. 手动 cancel() 立即终止
 const logs = [];
 const runner = Agent.runAgent({
  providerId: 'custom',
  executable: process.execPath,
  settings: { customArgs: '-e "console.log(\'working\');setTimeout(()=>{},5000)"', customInputMode: 'none', timeoutSec: 30 },
  request: req,
  requestHash: reqHash,
  base,
  vaultDir: root,
  batchDir,
  onLog: line => logs.push(line),
 });
 setTimeout(() => runner.cancel(), 80);
 await A.rejects(() => runner.promise, err => err.cancelled === true);
});
