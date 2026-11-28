'use strict';
const {diffChars,diffLines}=require('diff');
let lastDiff;
function diff(before,after){
 if(before===after)return [];
 if(before.length+after.length>400000)throw Error('稿件较大，请拆分后交接；本次未写入正文');
 if(lastDiff?.before===before&&lastDiff.after===after)return lastDiff.changes.map(c=>({...c}));
 const components=diffChars(before,after,{timeout:1500,maxEditLength:30000});
 if(!components)throw Error('文本变化过大，无法及时定位；本次未写入正文');
 let offset=0,open=null;const changes=[];
 for(const c of components){if(!c.added&&!c.removed){if(open){changes.push(open);open=null;}offset+=c.value.length;continue;}
  if(!open)open={start:offset,end:offset,before:'',after:''};
  if(c.removed){open.before+=c.value;offset+=c.value.length;open.end=offset;}else open.after+=c.value;
 }
 if(open)changes.push(open);lastDiff={before,after,changes};return changes.map(c=>({...c}));
}
function overlaps(a,b){
 if(a.start===a.end)return b.start<=a.start&&a.start<=b.end;
 if(b.start===b.end)return a.start<=b.start&&b.start<=a.end;
 return a.start<b.end&&b.start<a.end;
}
function mapRange(change,userChanges){
 const hits=userChanges.filter(u=>overlaps(change,u));
 let shift=0;for(const u of userChanges)if(u.end<=change.start&&!hits.includes(u))shift+=u.after.length-(u.end-u.start);
 if(hits.length)return {conflict:true,hits,start:change.start+shift};
 return {start:change.start+shift,end:change.end+shift};
}
function parts(changes){return changes.flatMap(change=>diff(change.before,change.after).map((part,index)=>({...part,start:part.start+change.start,end:part.end+change.start,id:change.id+':'+index,parentId:change.id,reason:change.reason,annotationIds:change.annotationIds})));}
function combine(base,current,incoming,results={}){
 const user=diff(base,current),edits=[],out={...results};
 for(const part of incoming){
  if(out[part.id]&&out[part.id].status!=='conflict')continue;
  // A conflicted result remains stopped until the author keeps it or sends a new batch.
  if(out[part.id]?.status==='conflict')continue;
  const mapped=mapRange(part,user);
  if(mapped.conflict){const same=mapped.hits.length===1&&mapped.hits[0].start===part.start&&mapped.hits[0].end===part.end&&mapped.hits[0].after===part.after;
   out[part.id]={status:same?'already':'conflict',before:part.before,after:part.after,current:mapped.hits.map(h=>h.after).join(''),reason:part.reason,annotationIds:part.annotationIds};continue;
  }
  if(current.slice(mapped.start,mapped.end)!==part.before){out[part.id]={status:'conflict',before:part.before,after:part.after,current:'原文无法唯一定位',reason:part.reason,annotationIds:part.annotationIds};continue;}
  edits.push({...part,...mapped});out[part.id]={status:'applied',before:part.before,after:part.after,reason:part.reason,annotationIds:part.annotationIds};
 }
 let text=current;for(const e of edits.sort((a,b)=>b.start-a.start))text=text.slice(0,e.start)+e.after+text.slice(e.end);
 return {text,results:out,ids:edits.map(e=>e.id),edits};
}
function occurrences(text,quote){const found=[];if(!quote)return found;let pos=0;while((pos=text.indexOf(quote,pos))>=0){found.push(pos);pos+=Math.max(1,quote.length);}return found;}
function anchor(note,text,hash){
 if(note.baseHash===hash(text))return {...note,baseText:text,stale:false};
 if(note.scope==='document')return {...note,start:0,end:text.length,quote:text,baseText:text,baseHash:hash(text),stale:false};
 let position;
 if(typeof note.baseText==='string'){
  const found=occurrences(text,note.quote),old=occurrences(note.baseText,note.quote);
  const mapped=mapRange(note,diff(note.baseText,text));
  if(!mapped.conflict&&text.slice(mapped.start,mapped.end)===note.quote&&found.length===old.length)position=mapped.start;
  if(position===undefined&&found.length===1&&old.length===1)position=found[0];
  if(position===undefined&&found.length>1){const prefix=note.baseText.slice(Math.max(0,note.start-48),note.start),suffix=note.baseText.slice(note.end,note.end+48);const contextual=found.filter(p=>(!prefix||text.slice(Math.max(0,p-prefix.length),p)===prefix)&&(!suffix||text.slice(p+note.quote.length,p+note.quote.length+suffix.length)===suffix));if(contextual.length===1)position=contextual[0];}
 }
 if(position===undefined)return {...note,stale:true};
 return {...note,start:position,end:position+note.quote.length,baseText:text,baseHash:hash(text),stale:false};
}
function reconcile(review,currentHash){
 if(review.lastObservedHash===currentHash)return review;
 const next=structuredClone(review);next.results=structuredClone(next.results||{});next.lastObservedHash=currentHash;next.bodyEdited=true;
 const history=next.history||[];
 for(let i=history.length-1;i>=0;i--){const op=history[i];const after=op.afterHash===currentHash,before=op.beforeHash===currentHash;if(!before&&!after)continue;
  if(!op.afterResults||!op.beforeResults)continue;
  const target=after?op.afterResults:op.beforeResults;
  for(const id of Object.keys(next.results||{})){
   if(target[id])next.results[id]=structuredClone(target[id]);
   else if(history.slice(after?i+1:i).some(o=>o.ids?.includes(id)))next.results[id]={...next.results[id],status:'undone'};
  }
  next.bodyEdited=false;break;
 }
 return next;
}
function inlineDiff(before,after){
 if(before===after)return before?[{type:'equal',text:before}]:[];
 const useLines=before.length+after.length>4000;
 const tokens=useLines?diffLines(before,after):diffChars(before,after,{timeout:800,maxEditLength:12000});
 if(!tokens)return [...(before?[{type:'del',text:before}]:[]),...(after?[{type:'add',text:after}]:[])];
 const segments=[];
 for(const t of tokens){
  const type=t.added?'add':t.removed?'del':'equal';
  if(segments.length&&segments[segments.length-1].type===type)segments[segments.length-1].text+=t.value;
  else segments.push({type,text:t.value});
 }
 return segments;
}
module.exports={diff,overlaps,mapRange,parts,combine,anchor,reconcile,inlineDiff};
