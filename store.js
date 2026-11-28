'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const C=require('./core');
class Store{
 constructor(root){this.root=path.resolve(root);this.home='.creator-desk';}
 async safe(relative,{write=false}={}){
  C.assert(typeof relative==='string'&&relative&&!relative.includes('\\')&&!relative.includes('\0'),'非法文件路径');
  const parts=relative.split('/');C.assert(parts.every(p=>p&&p!=='.'&&p!=='..'),'路径越界');
  // Reject every symlink below the vault, including internal links and storage links.
  let absolute=this.root;for(const part of parts){absolute=path.join(absolute,part);try{const s=await fs.lstat(absolute);C.assert(!s.isSymbolicLink(),'不读取或写入符号链接路径');}catch(e){if(e.code!=='ENOENT')throw e;if(!write)throw e;}}
  return absolute;
 }
 async read(relative){const file=await this.safe(relative);const stat=await fs.stat(file);C.assert(stat.size<=12*1024*1024,'文件超过 12 MB，请拆分材料');return fs.readFile(file,'utf8');}
 async write(relative,text){
  const file=await this.safe(relative,{write:true});await fs.mkdir(path.dirname(file),{recursive:true});await this.safe(relative,{write:true});
  const temp=file+'.tmp-'+C.id();await fs.writeFile(temp,text,{flag:'wx',mode:0o600});
  try{await this.safe(relative,{write:true});await fs.rename(temp,file);}catch(e){await fs.unlink(temp).catch(()=>{});throw e;}
 }
 async json(relative,fallback){try{return JSON.parse(await this.read(relative));}catch(e){if(e.code==='ENOENT'&&fallback!==undefined)return structuredClone(fallback);throw e;}}
 async put(relative,data){return this.write(relative,JSON.stringify(data,null,2)+'\n');}
 batchPath(id){C.assert(/^[a-zA-Z0-9-]+$/.test(id),'批次标识不合法');return `${this.home}/batches/${id}`;}
 async state(){const data=await this.json(`${this.home}/state.json`,{schemaVersion:1,documents:{}});C.assert(data.schemaVersion===1&&data.documents&&typeof data.documents==='object'&&!Array.isArray(data.documents),'批注存储格式不支持；请保留原文件并检查');return data;}
 async saveState(data){await this.put(`${this.home}/state.json`,data);}
 async create(document,text,notes,sourcePaths,documentId){
  await this.safe(document);const sources=[];const snapshots=[];
  for(const source of [...new Set(sourcePaths)]){
   C.assert(typeof source==='string'&&source.toLowerCase().endsWith('.md'),'参考资料仅支持 Markdown');
   const content=await this.read(source);const name=`context/${sources.length+1}.md`;
   sources.push({path:source,snapshot:name,hash:C.hash(content)});snapshots.push({name,content});
  }
  const r=C.makeRequest(document,text,notes,sources);if(documentId)r.documentId=documentId;const dir=this.batchPath(r.batchId);const raw=JSON.stringify(r,null,2)+'\n';
  await this.write(`${dir}/original.md`,text);for(const s of snapshots)await this.write(`${dir}/${s.name}`,s.content);
  await this.write(`${dir}/handoff.md`,C.handoff(r,C.hash(raw),path.join(this.root,dir)));
  await this.put(`${dir}/review.json`,{schemaVersion:1,accepted:[],rejected:[],results:{},history:[],proposalHash:null});
  // request.json is the last file: incomplete directories are not offered as ready batches.
  await this.write(`${dir}/request.json`,raw);return r;
 }
 async list(){
  let names;try{names=await fs.readdir(await this.safe(`${this.home}/batches`));}catch(e){if(e.code==='ENOENT')return [];throw e;}
  const list=[];for(const name of names){try{const r=await this.json(`${this.batchPath(name)}/request.json`);C.assert(r.batchId===name&&typeof r.created==='string'&&typeof r.document==='string','批次索引不完整');list.push(r);}catch(e){if(e.code!=='ENOENT')list.push({batchId:name,invalid:true,created:'',document:'无法读取的批次'});}}
  return list.sort((a,b)=>b.created.localeCompare(a.created));
 }
 async load(id){
  const dir=this.batchPath(id),raw=await this.read(`${dir}/request.json`),request=JSON.parse(raw),base=await this.read(`${dir}/original.md`);C.validateRequest(request,base);C.assert(request.batchId===id,'目录与批次不匹配');
  const review=await this.json(`${dir}/review.json`);C.assert(review.schemaVersion===1&&Array.isArray(review.accepted)&&Array.isArray(review.rejected)&&Array.isArray(review.history),'审阅记录不完整');
  let proposalRaw;try{proposalRaw=await this.read(`${dir}/proposal.json`);}catch(e){if(e.code==='ENOENT')return {dir,request,base,review,waiting:true};throw e;}
  const proposal=JSON.parse(proposalRaw);const changes=C.validateProposal(proposal,request,C.hash(raw),base);const proposalHash=C.hash(proposalRaw);
  C.assert(!review.proposalHash||review.proposalHash===proposalHash,'建议文件在审阅后被改写；请保留此批次并新建交接');
  C.assert([...review.accepted,...review.rejected].every(id=>changes.some(e=>e.id===id)),'审阅记录引用了未知建议');
  return {dir,request,base,review,proposal,changes,proposalHash,waiting:false};
 }
 async saveReview(batch){await this.put(`${batch.dir}/review.json`,batch.review);}
 async begin(batch,before,after,nextReview){
  C.assert(!batch.review.pending,'上次写入尚未核对，请先恢复状态');const revision=C.id();const dir=`${batch.dir}/revisions/${revision}`;
  await this.write(`${dir}/before.md`,before);await this.write(`${dir}/after.md`,after);
  if(nextReview.history.at(-1)&&!nextReview.history.at(-1).snapshot)nextReview.history.at(-1).snapshot=revision;
  await this.put(`${dir}/operation.json`,{beforeHash:C.hash(before),afterHash:C.hash(after),nextReview});
  batch.review.pending=revision;batch.review.proposalHash=batch.proposalHash;await this.saveReview(batch);return revision;
 }
 async recover(batch,current){
  if(!batch.review.pending)return batch;
  const revision=batch.review.pending,dir=`${batch.dir}/revisions/${revision}`;
  const op=await this.json(`${dir}/operation.json`);
  if(C.hash(current)===op.afterHash){batch.review=op.nextReview;}
  else if(C.hash(current)===op.beforeHash){delete batch.review.pending;}
  else throw new Error('上次写入未完成且正文又有变化。已保留前后快照，请核对 revisions 后重新交接。');
  await this.saveReview(batch);return batch;
 }
}
module.exports=Store;
