'use strict';
const test=require('node:test'),A=require('node:assert/strict'),S=require('./selection');
function view(text,start=0,end=0,mode='source',path='a.md'){return {file:{path},getMode:()=>mode,editor:{getValue:()=>text,getCursor:which=>which==='from'?start:end,posToOffset:x=>x}};}
test('多个同名标签选择当前编辑器，而非第一个标签',()=>{const first=view('正文'),second=view('正文',0,2);A.equal(S.preferred([first,second],second,null,'a.md'),second);A.equal(S.preferred([first,second],null,second,'a.md'),second);});
test('跨段快照保持范围，焦点或选区变化不改写已捕获的原文',()=>{const v=view('第一段\n\n第二段',0,8),snap=S.snapshot(v);v.editor.getCursor=()=>0;A.equal(snap.quote,'第一段\n\n第二段');A.equal(snap.end,8);A.equal(S.snapshot(v),null);});
test('阅读模式仅接受能唯一定位的原文，重复与格式不匹配给出提示',()=>{A.equal(S.snapshot(view('# 标题\n\n正文',0,0,'preview'),'正文').start,6);A.match(S.snapshot(view('正文\n正文',0,0,'preview'),'正文').issue,/唯一/);A.match(S.snapshot(view('**加粗**与正文',0,0,'preview'),'加粗与正文').issue,/编辑模式/);A.equal(S.snapshot(view('正文',0,0,'preview'),''),null);});
