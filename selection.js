'use strict';
function snapshot(view,domText=''){
 const editor=view?.editor,path=view?.file?.path;
 if(!editor||!path?.endsWith('.md'))return null;
 const text=editor.getValue();
 let start,end,issue='';
 if(view.getMode()==='preview'){
  if(!domText)return null;start=text.indexOf(domText);end=start+domText.length;
  // Rendered Markdown is not a source map. Only an exact, unique match is safe.
  if(start<0||text.indexOf(domText,start+1)>=0)issue='阅读视图中的这段文字无法唯一对应原文。请切换到编辑模式后重新选择。';
 }else{
  start=editor.posToOffset(editor.getCursor('from'));end=editor.posToOffset(editor.getCursor('to'));
  if(end<=start)return null;
 }
 return {editor,path,text,start,end,quote:issue?domText:text.slice(start,end),issue};
}
function preferred(views,active,last,path){
 const matching=views.filter(v=>v.file?.path===path);
 if(matching.includes(active))return active;
 if(matching.includes(last))return last;
 return matching[0];
}
module.exports={snapshot,preferred};
