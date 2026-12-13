import {completionToken} from './tagCompletion';
import {applyMask,baseImage,imageIssue} from './imageReferenceState';
import {defaultNovelAiDraft,novelAiDraftInput,novelAiSourceIds} from './novelAiProtocol';
import {insertChunk} from './promptChunks';
const base={...defaultNovelAiDraft,...baseImage('base'),model:'nai-diffusion-5-full' as const};
test('a confirmed mask pauses precise references but preserves the files and the underlying image',()=>{
 const input={...base,preciseReferences:[{versionId:'ref',type:'style' as const,strength:1,sameOutfit:false}]};
 expect(()=>applyMask(input,'base',[],null)).toThrow();
 const mask=novelAiDraftInput.parse({...input,...applyMask(input,'base',[],'mask')});
 expect(mask.preciseReferences).toEqual([]);
 expect(mask.pausedReferences).toEqual(input.preciseReferences);
 expect(novelAiSourceIds(mask)).toEqual(['base','mask','ref']);
 expect(imageIssue(mask)).toBeUndefined();
 expect(imageIssue(mask,id=>id==='mask')).toBe('补画蒙版');
 expect({...mask,...baseImage('new')}).toMatchObject({action:'img2img',maskVersionId:null,maskStrokes:[]});
 expect({...mask,...baseImage(null)}).toMatchObject({action:'generate',sourceVersionId:null});
});
test('older incomplete drafts have an explicit repair path',()=>{
 expect(imageIssue({...base,sourceVersionId:null})).toBe('选择底图');
 expect(imageIssue(base,()=>true)).toBe('重新关联底图');
 expect(imageIssue({...base,action:'infill'})).toBe('补画蒙版');
});
test('only used dependencies enter the draft and the cursor is restored before the suffix',()=>{
 const all=[{name:'style',text:'!macro:sky!',group:'color'},{name:'sky',text:'blue'},{name:'other',text:'clouds'}];
 const r=insertChunk('one, old, two',{start:5,end:8},'style',all,[]);
 expect(r.text).toBe('one, !macro:style!, two');
 expect(r.text.slice(r.caret)).toBe(', two');
 expect(r.chunks).toEqual([{name:'style',text:'!macro:sky!'},{name:'sky',text:'blue'}]);
 expect(insertChunk('',undefined,'style',all,[],true)).toMatchObject({text:'blue',chunks:[]});
});

test('local fragment syntax is not sent to online tag lookup',()=>{
 for(const value of ['scene, !macro:test!', 'scene, @test']){
   expect(completionToken(value,{start:value.length,end:value.length})).toBeUndefined();
 }
});
