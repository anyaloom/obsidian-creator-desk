'use strict';
const T=require('node:test'),A=require('node:assert/strict'),M=require('./merge'),C=require('./core');
const change=(base,after)=>M.parts([{id:'x',start:0,before:base,after,reason:'测试',annotationIds:['note']}]);
T('全文修改分解为局部变化，保留不相交的手改',()=>{const base='开头：原句。\n案例：原例。\n结尾：检查。';const current=base.replace('原例','我的例子'),after=base.replace('原句','AI开头').replace('检查','再次检查');const r=M.combine(base,current,change(base,after));A.equal(r.text,after.replace('原例','我的例子'));A.ok(!Object.values(r.results).some(r=>r.status==='conflict'));});
T('局部冲突保留用户文字，其他位置仍自动写入',()=>{const base='甲是A。\n乙是B。',current=base.replace('A','我的'),after=base.replace('A','AI的').replace('B','新例子');const r=M.combine(base,current,change(base,after));A.equal(r.text,'甲是我的。\n乙是新例子。');A.ok(Object.values(r.results).some(r=>r.status==='conflict'));});
T('相同修改不重复插入，已处理修改被用户改写后不重放',()=>{const base='结果A。',after='结果AI。',incoming=change(base,after),first=M.combine(base,base,incoming);A.equal(first.text,after);A.equal(M.combine(base,after+'手写',incoming,first.results).text,after+'手写');const already=M.combine(base,after,incoming);A.equal(already.text,after);A.ok(Object.values(already.results).every(r=>r.status==='already'));});
T('批注跟随前方插入、其他段落修改与唯一段落移动',()=>{const base='第一段\n\n目标段落\n\n最后一段',n=C.annotation(base,7,11,'调整');n.start=base.indexOf('目标段落');n.end=n.start+4;n.quote='目标段落';for(const text of ['前面新增\n'+base,base.replace('最后一段','我的末段'),'目标段落\n\n第一段\n\n最后一段']){const mapped=M.anchor(n,text,C.hash);A.equal(mapped.stale,false);A.equal(text.slice(mapped.start,mapped.end),'目标段落');}});
T('原文被修改或删除时保留批注为冲突，不自行猜位置',()=>{const base='开头\n原文\n结尾',n=C.annotation(base,3,5,'改');A.equal(M.anchor(n,base.replace('原文','手写新句'),C.hash).stale,true);A.equal(M.anchor(n,base.replace('原文',''),C.hash).stale,true);});
T('重复原文不能因删除而错误绑定另一处',()=>{const base='A相同B相同C',n=C.annotation(base,1,3,'第一处');A.equal(M.anchor(n,'AB相同C',C.hash).stale,true);});
T('整篇要求始终跟随当前全文，空文档也有效',()=>{const n=C.annotation('旧文',0,2,'重写','document');const r=M.anchor(n,'新的全文',C.hash);A.equal(r.quote,'新的全文');A.equal(r.stale,false);A.equal(M.anchor(n,'',C.hash).end,0);});
T('原生撤销同步为 undone，轮询不重放，重做恢复 applied',()=>{const before='原文',after='新文',res={'x:0':{status:'applied'}};const review={results:res,history:[{ids:['x:0'],beforeHash:C.hash(before),afterHash:C.hash(after),beforeResults:{},afterResults:res}],lastObservedHash:C.hash(after)};const undone=M.reconcile(review,C.hash(before));A.equal(undone.results['x:0'].status,'undone');A.equal(M.combine(before,before,change(before,after),undone.results).text,before);A.equal(M.reconcile(undone,C.hash(after)).results['x:0'].status,'applied');});
T('连续两次写入、撤销两次及重做正确标记',()=>{const a={one:{status:'applied'}},b={...a,two:{status:'applied'}},review={results:b,history:[{ids:['one'],beforeHash:'0',afterHash:'1',beforeResults:{},afterResults:a},{ids:['two'],beforeHash:'1',afterHash:'2',beforeResults:a,afterResults:b}]};const one=M.reconcile(review,'1');A.equal(one.results.one.status,'applied');A.equal(one.results.two.status,'undone');const zero=M.reconcile(one,'0');A.equal(zero.results.one.status,'undone');A.equal(M.reconcile(zero,'2').results.two.status,'applied');});
T('diff 分解和合成保留 Unicode、换行及删除',()=>{for(const [a,b] of [['🙂原稿\n尾','📝新稿\n尾'],['甲乙丙',''],['','新增'],['重复\n重复\n','重复\n增加\n重复\n']])A.equal(M.combine(a,a,change(a,b)).text,b);});
T('无并发改动时，随机差异回写等于候选文本',()=>{let seed=1;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed;};const chars=['甲','乙','丙','\n','🙂',' ','A'];for(let i=0;i<180;i++){const make=()=>Array.from({length:random()%40},()=>chars[random()%chars.length]).join('');const a=make(),b=make();A.equal(M.combine(a,a,change(a,b)).text,b);}});
T('调用方修改预览结果不会污染后续定位和合并',()=>{
 const base='开头原句。\n末尾原句。',after='开头新句。\n末尾补充。',expected=M.diff(base,after),returned=M.diff(base,after);
 returned[0].after='调用方修改';returned[0].start=999;returned.reverse();returned.push({start:0,end:0,before:'',after:'额外内容'});
 A.deepEqual(M.diff(base,after),expected);A.equal(M.combine(base,base,change(base,after)).text,after);
});
T('切换稿件和比较方向后仍返回各自的文字差异',()=>{
 const base='甲稿原文。',after='甲稿新文。',expected=M.diff(base,after);
 M.diff('乙稿原文。','乙稿另一种修改。');A.deepEqual(M.diff(base,after),expected);
 A.equal(M.combine(after,after,change(after,base)).text,base);
});
T('inlineDiff 生成合并后的增删片段并能还原前后文本',()=>{
 const before='今天天气很好，我们去散步。',after='今天阳光很好，我们一起去公园散步。';
 const segs=M.inlineDiff(before,after);
 A.equal(segs.filter(s=>s.type!=='add').map(s=>s.text).join(''),before);
 A.equal(segs.filter(s=>s.type!=='del').map(s=>s.text).join(''),after);
 A.ok(segs.some(s=>s.type==='del'&&s.text.includes('天气')));
 A.ok(segs.some(s=>s.type==='add'&&s.text.includes('阳光')));
});
