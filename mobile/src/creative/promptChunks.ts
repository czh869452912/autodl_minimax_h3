export type PromptChunk={name:string;text:string;group?:string;color?:string};
export function expandPromptChunks(text:string,chunks:PromptChunk[],stack:string[]=[]):string{
 const result=text.replace(/!macro:([^!]+)!/g,(_token,name:string)=>{
  if(stack.includes(name))throw new Error(`片段循环引用：${[...stack,name].join(' → ')}`);
  if(stack.length>=16)throw new Error('片段嵌套超过16层');
  const matches=chunks.filter(c=>c.name===name);
  if(matches.length!==1)throw new Error(matches.length?`片段名称重复：${name}`:`找不到片段：${name}`);
  return expandPromptChunks(matches[0].text,chunks,[...stack,name]);
 });
 if(result.length>10000)throw new Error('展开后的提示词超过10000字符');
 return result;
}
export function mergePromptChunks(saved:PromptChunk[],draft:PromptChunk[]){
 return [...saved.filter(c=>!draft.some(d=>d.name===c.name)),...draft];
}

export type ChunkRange={start:number;end:number};
export function insertChunk(value:string,range:ChunkRange|undefined,name:string,all:PromptChunk[],draft:PromptChunk[],plain=false){
 const token='!macro:'+name+'!';
 const expanded=expandPromptChunks(token,all);
 const {start,end}=range??{start:value.length,end:value.length};
 if(start<0||end<start||end>value.length)throw new Error('请重新选择插入位置');
 const left=value.slice(0,start),right=value.slice(end);
 const before=left&&!/[,，\s{\[]$|::$/.test(left)?', ':'';
 const after=right&&!/^[,，\s}\]]|^::/.test(right)?', ':'';
 const prefix=left+before+(plain?expanded:token)+after;
 const text=prefix+right;
 if(text.length>10000)throw new Error('提示词超过 10000 字符');
 const needed=new Set<string>();
 const collect=(body:string)=>{
   for(const match of body.matchAll(/!macro:([^!]+)!/g)){
     if(needed.has(match[1]))continue;
     needed.add(match[1]);
     const part=all.find(c=>c.name===match[1]);
     if(part)collect(part.text);
   }
 };
 if(!plain)collect(token);
 const chunks=mergePromptChunks(draft,all.filter(c=>needed.has(c.name))).map(({name,text})=>({name,text}));
 if(chunks.length>50)throw new Error('本次引用片段超过50个');
 return {text,chunks,caret:prefix.length};
}
