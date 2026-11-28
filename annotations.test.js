'use strict';
const test=require('node:test'),A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const C=require('./core');
const editorInfoField={};
const Decoration={none:[],mark:spec=>({range:(from,to)=>({from,to,kind:'mark',spec})}),widget:spec=>({range:from=>({from,to:from,kind:'widget',spec})}),set:(items,sort)=>sort?items.sort((a,b)=>a.from-b.from||a.to-b.to):items};
const ViewPlugin={fromClass:(Value,spec)=>({Value,spec})};
const StateEffect={define:()=>{const type={of:value=>({value,is:other=>other===type})};return type;}};
const filename=path.join(__dirname,'annotations.js'),loaded=new Module(filename,module);loaded.filename=filename;loaded.paths=Module._nodeModulePaths(__dirname);
const localRequire=loaded.require.bind(loaded);
loaded.require=name=>name==='obsidian'?{editorInfoField}:name==='@codemirror/view'?{Decoration,ViewPlugin,WidgetType:class {}}:name==='@codemirror/state'?{StateEffect}:localRequire(name);
loaded._compile(fs.readFileSync(filename,'utf8'),filename);
const Markers=loaded.exports;
const note=(text,quote,instruction='解释清楚')=>{const start=text.indexOf(quote);return C.annotation(text,start,start+quote.length,instruction);};

test('装饰按未完成批注编号，重叠和 Unicode 范围保持原始文字',()=>{
 const text='🙂开头。\n这一整段需要解释。\n';
 const notes=[note(text,'这一整段需要解释。\n'),note(text,'需要解释'),{...note(text,'开头'),status:'done'}];
 const before=structuredClone(notes),items=Markers.ranges(notes,text);
 A.equal(items.length,2);A.deepEqual(items.map(item=>item.number),[1,2]);
 A.ok(items[0].start<items[1].start&&items[1].end<items[0].end);
 A.equal(items[0].badge,text.length-1);A.equal(text.slice(items[0].start,items[0].end),notes[0].quote);
 A.deepEqual(notes,before);
});

test('前方插入或唯一原文移动后跟随，原文被删改或重复歧义时不猜位置',()=>{
 const text='开头\n目标段落\n结尾',n=note(text,'目标段落');
 for(const changed of ['前言\n'+text,'目标段落\n开头\n结尾']){const [item]=Markers.ranges([n],changed);A.equal(changed.slice(item.start,item.end),'目标段落');}
 A.deepEqual(Markers.ranges([n],text.replace('目标段落','作者重写')),[]);
 const duplicated='A相同B相同C';A.deepEqual(Markers.ranges([note(duplicated,'相同')],'AB相同C'),[]);
});

test('整篇批注角标避开 YAML，空文档也有效且不要求全文高亮',()=>{
 const text='---\r\ntitle: 标题\r\n---\r\n\r\n# 正文\r\n';
 const [item]=Markers.ranges([C.annotation(text,0,text.length,'重排全文','document')],text);
 A.equal(item.whole,true);A.equal(item.badge,text.indexOf('# 正文'));
 A.equal(Markers.bodyStart('---\n---\n\n正文'),9);
 A.equal(Markers.ranges([C.annotation('',0,0,'写一篇','document')],'')[0].badge,0);
});

test('旧批注缺 baseText 时只在快照仍匹配时展示，无效数据不使编辑器崩溃',()=>{
 const text='开头 原文 结尾',old=note(text,'原文');delete old.baseText;
 A.equal(Markers.ranges([old],text).length,1);A.equal(Markers.ranges([old],'前言 '+text).length,0);
 A.deepEqual(Markers.ranges([null,{id:'broken',scope:'selection',instruction:'未知',start:-1,end:999,baseHash:C.hash(text),quote:'原文'}],text),[]);
});

test('外部批注刷新仅发送 StateEffect，按文档变化重算且不写入正文',async()=>{
 const text='开头 原文 结尾',notes=[note(text,'原文')],calls=[];
 const plugin={entry:p=>{A.equal(p,'wiki/test.md');return {notes};},run:fn=>fn(),focusNote:(p,id)=>calls.push({p,id})};
 const markers=Markers.create(plugin);let content=text;const view={state:{field:field=>{A.equal(field,editorInfoField);return {file:{path:'wiki/test.md'}};},doc:{toString:()=>content}},dom:{ownerDocument:{createElement:()=>({dataset:{},setAttribute(name,value){this[name]=value;}})}}};
 const instance=new markers.extension.Value(view);view.plugin=extension=>extension===markers.extension?instance:null;
 view.dispatch=tr=>{A.ok(!('changes' in tr));instance.update({view,docChanged:false,transactions:[{effects:Array.isArray(tr.effects)?tr.effects:[tr.effects]}]});};
 A.equal(instance.decorations.filter(d=>d.kind==='widget').length,1);
 const widget=instance.decorations.find(d=>d.kind==='widget').spec.widget,button=widget.toDOM(view);
 A.equal(button.textContent,'注 1');A.match(button['aria-label'],/解释清楚/);A.equal(button.contentEditable,'false');
 const event={preventDefault(){},stopPropagation(){}};await button.onclick(event);A.deepEqual(calls,[{p:'wiki/test.md',id:notes[0].id}]);
 notes[0].status='done';markers.refresh(view);A.equal(instance.decorations.length,0);A.equal(content,text);
 notes[0].status='pending';content='前言 '+text;instance.update({view,docChanged:true,transactions:[]});A.equal(instance.decorations.find(d=>d.kind==='mark').from,content.indexOf('原文'));
});
