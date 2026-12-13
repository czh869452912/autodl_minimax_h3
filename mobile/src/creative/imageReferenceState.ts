import {referenceConflict,type NovelAiDraftInput as Input} from './novelAiProtocol';

export function baseImage(sourceVersionId:string|null):Partial<Input>{
 return {sourceVersionId,action:sourceVersionId?'img2img':'generate',maskStrokes:[],maskVersionId:null,enhance:false,enhancement:null};
}
export function applyMask(input:Input,source:string,strokes:Input['maskStrokes'],maskVersionId:string|null):Partial<Input>{
 if(!maskVersionId&&!strokes.length)throw new Error('请先涂抹要重绘的区域');
 if(input.model==='nai-diffusion-5-curated')throw new Error('局部重绘需要切换到 V5 Full');
 const pause=input.preciseReferences?.length?{pausedReferences:[...input.pausedReferences??[],...input.preciseReferences],preciseReferences:[]}: {};
 return {...baseImage(source),action:'infill',maskStrokes:strokes,maskVersionId,...pause};
}
export function imageIssue(input:Input,unavailable:(id:string)=>boolean=()=>false){
 if(input.action!=='generate'){
   if(!input.sourceVersionId)return '选择底图';
   if(unavailable(input.sourceVersionId))return '重新关联底图';
   if(input.action==='infill'){
     if(input.model==='nai-diffusion-5-curated')return '切换重绘模型';
     if(input.maskVersionId?unavailable(input.maskVersionId):!input.maskStrokes.length)return '补画蒙版';
   }
 }
 if(referenceConflict(input)||input.preciseReferences?.some(r=>unavailable(r.versionId)))return '调整精确参考';
}
export function imageMode(input:Input){
 return input.action==='infill'?'重绘':input.action==='img2img'?'图生图':input.preciseReferences?.length?'参考 '+input.preciseReferences.length:'';
}
