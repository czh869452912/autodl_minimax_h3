export type MediaKind='image'|'audio';
type Range={start:number;end:number};
const reference=/@(image|audio)(\d+)(?![a-zA-Z0-9_])/g;

const prefix=/@(?:i(?:m(?:a(?:g(?:e)?)?)?)?|a(?:u(?:d(?:i(?:o)?)?)?)?)?$/i;
export function isMentioning(before:string){return prefix.test(before);}

export function insertMention(prompt:string,selection:Range,token:string){
  const start=Math.min(selection.start,prompt.length);
  const end=Math.min(selection.end,prompt.length);
  const before=prompt.slice(0,start).replace(prefix,'');
  const next=before+token+' ';
  return {prompt:next+prompt.slice(end).replace(/^ /,''),caret:next.length};
}

// H3 references use zero-based positions per media type. Remap once, never cascade replacements.
export function remapMentions(prompt:string,kind:MediaKind,previous:string[],next:string[],replaced?:string){
  return prompt.replace(new RegExp(reference.source+' ?', 'g'),(token,type:string,index:string)=>{
    const id=previous[Number(index)];
    if(type!==kind||!id)return token;
    const position=id===replaced?Number(index):next.indexOf(id);
    return position<0?'':('@'+kind+position+(token.endsWith(' ')?' ':''));
  });
}

export function missingMention(prompt:string,images:number,audios:number){
  for(const [token,type,index] of prompt.matchAll(reference)){
    if(Number(index)>=(type==='image'?images:audios))return token;
  }
}
