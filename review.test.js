'use strict';
const test=require('node:test'),A=require('node:assert/strict');
const fs=require('node:fs/promises'),fsSync=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const C=require('./core'),M=require('./merge'),Store=require('./store');

// Exercise the real plugin decision methods and disk journal without starting Obsidian.
const source=path.join(__dirname,'plugin.js'),loaded=new Module(source,module);
loaded.filename=source;loaded.paths=Module._nodeModulePaths(__dirname);
const localRequire=loaded.require.bind(loaded);
loaded.require=name=>name==='obsidian'?Object.fromEntries(['Plugin','PluginSettingTab','Setting','ItemView','Modal','Notice','MarkdownView','FileSystemAdapter','FuzzySuggestModal'].map(name=>[name,class {}])):localRequire(name);
loaded._compile(fsSync.readFileSync(source,'utf8'),source);
const CreatorDesk=loaded.exports;
const fixtureHome=path.join(os.tmpdir(),'obsidian-creator-desk-test');
const original='# 测试稿\n\n开头：原句。\n\n案例：原例。\n\n结尾：人工检查。\n';

async function fixture(t){
 await fs.mkdir(fixtureHome,{recursive:true});
 const root=await fs.mkdtemp(path.join(fixtureHome,'node-')),documentPath='wiki/draft.md';
 await fs.mkdir(path.join(root,'wiki'));await fs.writeFile(path.join(root,documentPath),original);
 const p=Object.create(CreatorDesk.prototype),store=new Store(root),documentId=C.id();
 let text=original,writes=0,sequence=0;
 const previousDocument=global.document;
 global.document={querySelector:()=>null};
 Object.assign(p,{store,data:{schemaVersion:1,documents:{[documentPath]:{documentId,notes:[],sources:[]}}},queue:Promise.resolve(),currentPath:documentPath,batchId:'',error:'',observed:new Map(),ownWrites:new Set(),batchErrors:new Map(),anchorsHydrated:true,lastEditTime:0,
  app:{workspace:{getLeavesOfType:()=>[],getActiveFile:()=>({path:documentPath,extension:'md'})}},
  refresh:async()=>{},presentBatch:async()=>{},
  current:async name=>{A.equal(name||p.currentPath,documentPath);return text;},
  applyText:async(name,before,after)=>{A.equal(name,documentPath);A.equal(text,before);text=after;writes++;}
 });
 t.after(async()=>{global.document=previousDocument;await fs.rm(root,{recursive:true,force:true});});
 function selection(quote){const start=original.indexOf(quote);return C.annotation(original,start,start+quote.length,'改得自然');}
 async function batch({whole=false,delivery='review',waiting=false,content=original.replace('原句','AI开头').replace('原例','AI案例')}={}){
  const notes=whole?[C.annotation(original,0,original.length,'调整全文','document')]:[selection('原句'),selection('原例')];
  const request=await store.create(documentPath,original,notes,[],documentId),dir=store.batchPath(request.batchId);
  // Distinct times keep supersession deterministic even within the same millisecond.
  request.created=new Date(Date.UTC(2026,9,31,0,0,++sequence)).toISOString();
  if(delivery===null)delete request.delivery;else request.delivery=delivery;
  await store.put(dir+'/request.json',request);
  if(!waiting){
   const requestHash=C.hash(await store.read(dir+'/request.json'));
   const proposal=whole?{schemaVersion:1,batchId:request.batchId,requestHash,status:'ready',mode:'document',reason:'调整全文',content}:{schemaVersion:1,batchId:request.batchId,requestHash,status:'ready',mode:'edits',edits:[{id:'opening',annotationId:notes[0].id,after:'AI开头',reason:'调整开头'},{id:'example',annotationId:notes[1].id,after:'AI案例',reason:'调整例子'}]};
   await store.put(dir+'/proposal.json',proposal);
  }
  p.batchId=request.batchId;p.entry().notes=notes.map(note=>({...note,submittedBatch:request.batchId}));
  return store.load(request.batchId);
 }
 return {p,store,batch,get text(){return text;},set text(value){text=value;},get writes(){return writes;}};
}

test('新交接使用人工审阅，要求 AI 只返回候选结果',()=>{
 const note=C.annotation(original,0,original.length,'调整全文','document'),request=C.makeRequest('wiki/draft.md',original,[note]);
 A.equal(request.delivery,'review');
 const handoff=C.handoff(request,'request-hash','/fixture/batch');
 A.match(handoff,/proposal\.json/);A.match(handoff,/采用|采纳|确认/);A.doesNotMatch(handoff,/自动合并无冲突部分并写回|不需要逐条采纳/);
});

test('候选结果返回及后台轮询均不写正文',async t=>{
 const f=await fixture(t),b=await f.batch();
 await f.p.processBatch(b.request.batchId);await f.p.tick({allowReveal:false});
 A.equal(f.text,original);A.equal(f.writes,0);
 const saved=await f.store.load(b.request.batchId);
 A.ok(!Object.values(saved.review.results||{}).some(result=>['applied','already'].includes(result.status)));
});

test('首次观察原文不误报手改，后续真实变化仍能识别',async t=>{
 const f=await fixture(t),b=await f.batch();
 let saved=await f.p.processBatch(b.request.batchId);
 A.equal(saved.review.lastObservedHash,b.request.baseHash);A.notEqual(saved.review.bodyEdited,true);
 f.text=original+'作者补充。\n';saved=await f.p.processBatch(b.request.batchId);
 A.equal(saved.review.bodyEdited,true);A.equal(saved.review.lastObservedHash,C.hash(f.text));A.equal(f.writes,0);
});

test('整篇候选定位首处未处理的文字差异，不选中全文',async t=>{
 const f=await fixture(t),b=await f.batch({whole:true}),parts=M.parts(b.changes);
 A.ok(parts.length>=2);b.review.results[parts[0].id]={status:'rejected'};await f.store.saveReview(b);
 let located;f.p.locate=async note=>{located=note;};
 await f.p.locateChange('document',b.proposalHash,b.request.batchId);
 A.equal(located.scope,'selection');A.equal(located.start,parts[1].start);A.equal(located.end,parts[1].end);
 A.ok(located.start>0&&located.end<original.length);A.equal(located.quote,original.slice(located.start,located.end));
 A.equal(f.text,original);A.equal(f.writes,0);
});

test('采用只写入所选建议，拒绝另一处不改变正文',async t=>{
 const f=await fixture(t),b=await f.batch();
 await f.p.accept(['opening'],b.proposalHash,b.request.batchId);
 A.equal(f.text,original.replace('原句','AI开头'));A.equal(f.writes,1);
 let saved=await f.store.load(b.request.batchId);
 A.ok(M.parts(saved.changes).filter(part=>part.parentId==='opening').every(part=>saved.review.results[part.id]?.status==='applied'));
 A.ok(M.parts(saved.changes).filter(part=>part.parentId==='example').every(part=>!saved.review.results[part.id]));
 await f.p.reject(['example'],saved.proposalHash,saved.request.batchId);
 saved=await f.store.load(b.request.batchId);
 A.ok(M.parts(saved.changes).filter(part=>part.parentId==='example').every(part=>saved.review.results[part.id]?.status==='rejected'));
 await f.p.tick({allowReveal:false});A.equal(f.text,original.replace('原句','AI开头'));A.equal(f.writes,1);
});

test('全部不采用只更新审阅记录，不写正文',async t=>{
 const f=await fixture(t),b=await f.batch();
 await f.p.reject(['opening','example'],b.proposalHash,b.request.batchId);
 A.equal(f.text,original);A.equal(f.writes,0);
 const saved=await f.store.load(b.request.batchId);
 A.ok(Object.values(saved.review.results).length>0);A.ok(Object.values(saved.review.results).every(result=>result.status==='rejected'));
});

test('用户手改不相交段落后仍可采用，保留用户文字',async t=>{
 const f=await fixture(t),b=await f.batch({whole:true,content:original.replace('原句','AI开头')});
 f.text=original.replace('人工检查','我补充的检查说明');
 await f.p.accept(['document'],b.proposalHash,b.request.batchId);
 A.equal(f.text,original.replace('原句','AI开头').replace('人工检查','我补充的检查说明'));A.equal(f.writes,1);
});

test('采用时同一位置冲突保留用户文字，其余已选修改正常写入',async t=>{
 const f=await fixture(t),b=await f.batch({whole:true});
 f.text=original.replace('原句','我写的开头');
 await f.p.accept(['document'],b.proposalHash,b.request.batchId);
 A.equal(f.text,original.replace('原句','我写的开头').replace('原例','AI案例'));
 const saved=await f.store.load(b.request.batchId),statuses=Object.values(saved.review.results).map(result=>result.status);
 A.ok(statuses.includes('conflict'));A.ok(statuses.includes('applied'));
 A.ok(f.p.entry().notes.every(note=>note.status==='done'));
});

test('面板只选择最新批次，处理完也不回退旧批次',async t=>{
 const f=await fixture(t),old=await f.batch(),latest=await f.batch();let model;
 f.p.app.workspace.getLeavesOfType=type=>type==='creator-desk'?[{view:{ui:{render:value=>{model=value;}}}}]:[];
 f.p.refresh=CreatorDesk.prototype.refresh.bind(f.p);f.p.batchId=old.request.batchId;
 await f.p.refresh(true);A.equal(model.batchId,latest.request.batchId);A.equal(model.batches.length,1);
 await f.p.reject(['opening','example'],latest.proposalHash,latest.request.batchId);
 A.equal(model.batchId,latest.request.batchId);A.equal(model.batches.length,1);
 A.ok(model.batch.parts.every(part=>model.batch.review.results[part.id]));
 const waiting=await f.batch({waiting:true});await f.p.refresh(true);
 A.equal(model.batchId,waiting.request.batchId);A.equal(model.batch.waiting,true);A.equal(model.batches.length,1);
});

test('采用后原生撤销的正文在轮询时不重放',async t=>{
 const f=await fixture(t),b=await f.batch();
 await f.p.accept(['opening'],b.proposalHash,b.request.batchId);
 f.text=original;f.p.observe(f.p.currentPath,original);
 await f.p.processBatch(b.request.batchId);await f.p.tick({allowReveal:false});
 A.equal(f.text,original);A.equal(f.writes,1);
 const saved=await f.store.load(b.request.batchId);
 A.ok(M.parts(saved.changes).filter(part=>part.parentId==='opening').every(part=>saved.review.results[part.id]?.status==='undone'));
});

for(const delivery of ['auto',null])test(`历史 ${delivery||'无 delivery'} 批次不重放且不可直接采用`,async t=>{
 const f=await fixture(t),b=await f.batch({delivery});
 await f.p.processBatch(b.request.batchId);await f.p.tick({allowReveal:false});
 A.equal(f.text,original);A.equal(f.writes,0);
 await A.rejects(()=>f.p.accept(['opening'],b.proposalHash,b.request.batchId));
 A.equal(f.text,original);A.equal(f.writes,0);
});

test('用户点采用时旧候选哈希不再匹配，拒绝写入',async t=>{
 const f=await fixture(t),b=await f.batch();
 const changed=structuredClone(b.proposal);changed.edits[0].after='结果已被后改';
 await f.store.put(b.dir+'/proposal.json',changed);
 await A.rejects(()=>f.p.accept(['opening'],b.proposalHash,b.request.batchId));
 A.equal(f.text,original);A.equal(f.writes,0);
});

test('已有更新交接时不能再采用被取代的旧结果',async t=>{
 const f=await fixture(t),old=await f.batch();
 await f.batch({waiting:true});f.p.batchId=old.request.batchId;
 await A.rejects(()=>f.p.accept(['opening'],old.proposalHash,old.request.batchId));
 A.equal(f.text,original);A.equal(f.writes,0);
});

test('拒绝未知建议标识时不动正文或其他建议状态',async t=>{
 const f=await fixture(t),b=await f.batch();
 await A.rejects(()=>f.p.reject(['missing'],b.proposalHash,b.request.batchId));
 A.equal(f.text,original);A.equal(f.writes,0);
 const saved=await f.store.load(b.request.batchId);A.deepEqual(saved.review.results,{});
});
