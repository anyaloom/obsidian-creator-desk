'use strict';
const C=require('./core');
const M=require('./merge');

function bodyStart(text){
 const frontmatter=/^\uFEFF?---[ \t]*\r?\n(?:[\s\S]*?\r?\n)?(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(text);
 let position=frontmatter?frontmatter[0].length:0;
 while(position<text.length&&/\s/.test(text[position]))position++;
 return position;
}
function ranges(notes,text){
 const result=[];
 (notes||[]).filter(note=>note&&note.status!=='done').forEach((note,index)=>{
  if(typeof note.id!=='string'||typeof note.instruction!=='string'||!['selection','document'].includes(note.scope))return;
  try{
   const located=M.anchor(note,text,C.hash),{start,end}=located;
   if(located.stale||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||end>text.length||text.slice(start,end)!==located.quote)return;
   const whole=note.scope==='document';let badge=whole?bodyStart(text):end;
   if(!whole)while(badge>start&&/\s/.test(text[badge-1]))badge--;
   result.push({note,number:index+1,start,end,badge,whole});
  }catch{
   // If the original cannot be located safely, leave it unmarked; the sidebar keeps the annotation.
  }
 });
 return result;
}
function create(plugin){
 const {editorInfoField}=require('obsidian');
 const {Decoration,ViewPlugin,WidgetType}=require('@codemirror/view');
 const {StateEffect}=require('@codemirror/state');
 class AnnotationBadge extends WidgetType{
 constructor(plugin,path,item){super();this.plugin=plugin;this.path=path;this.note=item.note;this.number=item.number;this.focused=plugin.focusedNoteId===item.note.id;}
 eq(other){return this.path===other.path&&this.note.id===other.note.id&&this.note.instruction===other.note.instruction&&this.number===other.number&&this.focused===other.focused;}
 toDOM(view){
  const button=view.dom.ownerDocument.createElement('button');button.type='button';button.contentEditable='false';
  button.className='cd-annotation-badge'+(this.focused?' is-active':'');button.textContent=`注 ${this.number}`;button.dataset.noteId=this.note.id;
  button.title=`批注 ${this.number}：${this.note.instruction}`;button.setAttribute('aria-label',button.title);
  button.onpointerdown=event=>{event.preventDefault();event.stopPropagation();};button.onpointerup=event=>event.stopPropagation();
  button.onclick=event=>{event.preventDefault();event.stopPropagation();return this.plugin.run(()=>this.plugin.focusNote(this.path,this.note.id));};
  return button;
 }
 ignoreEvent(){return true;}
 }
 const changed=StateEffect.define();
 const pathOf=view=>view.state.field(editorInfoField,false)?.file?.path;
 const build=view=>{
  const path=pathOf(view);if(!path?.endsWith('.md'))return Decoration.none;
  const notes=plugin.entry(path).notes;if(!notes?.length)return Decoration.none;
  const decorations=[];
  for(const item of ranges(notes,view.state.doc.toString())){
   if(!item.whole&&item.end>item.start)decorations.push(Decoration.mark({class:'cd-annotation-highlight'+(plugin.focusedNoteId===item.note.id?' is-active':''),attributes:{'data-cd-note':item.note.id}}).range(item.start,item.end));
   decorations.push(Decoration.widget({widget:new AnnotationBadge(plugin,path,item),side:1}).range(item.badge));
  }
  return Decoration.set(decorations,true);
 };
 const extension=ViewPlugin.fromClass(class{
  constructor(view){this.path=pathOf(view);this.decorations=build(view);}
  update(update){const path=pathOf(update.view);if(update.docChanged||path!==this.path||update.transactions.some(tr=>tr.effects.some(effect=>effect.is(changed)))){this.path=path;this.decorations=build(update.view);}}
 },{decorations:value=>value.decorations});
 return {extension,refresh(editorView){if(editorView?.plugin(extension))editorView.dispatch({effects:changed.of(null)});}};
}
module.exports={create,ranges,bodyStart};
