import {useState,type ReactNode} from 'react';
import {Image,View,Text,StyleSheet} from 'react-native';
import {IconAction,TextAction,SectionHeading} from './WorkbenchUI';
import {NovelAiRangeField} from './NovelAiRangeField';
import {NovelAiToggle} from './NovelAiSettings';
import type {NovelAiDraftInput as Input} from './novelAiProtocol';
import {baseImage} from './imageReferenceState';
import {COLORS} from '../ui/theme';

export function ImageReferencePanel({input,sourceUri,maskUri,editable,change,replace,library,gallery,current,paint,settings,children}:{
 input:Input;sourceUri?:string;maskUri?:string;editable:boolean;change:(p:Partial<Input>)=>void;
 replace:(p:Partial<Input>)=>void;library:(mask:boolean)=>void;gallery:(kind:'mask'|'source'|'metadata')=>void;
 current?:()=>void;paint:()=>void;settings:()=>void;children:ReactNode;
}){
 const [more,setMore]=useState(false);
 const infill=input.action==='infill',base=input.action!=='generate';
 const blocked=input.model==='nai-diffusion-5-curated';
 return <View style={{gap:12}}>
   <View style={r.card}>
     <View style={r.row}>
       {sourceUri?<Image accessibilityLabel="当前底图" source={{uri:sourceUri}} resizeMode="contain" style={r.photo}/>:null}
       <View style={{flex:1,gap:3}}>
         <SectionHeading title={infill?'局部重绘':base?'图生图':'图生图底图'}/>
         <Text style={r.note}>{sourceUri?(infill?'更换底图会清除当前蒙版':'保留底图构图，调整画面细节'):base?'选择底图后才能生成':'添加底图后可调整强度或局部重绘'}</Text>
       </View>
       {base?<IconAction label="移除底图" icon="close" disabled={!editable} onPress={()=>replace(baseImage(null))}/>:null}
     </View>
     <View style={r.row}>
       {current?<TextAction icon="image" label="当前结果" disabled={!editable} onPress={current}/>:null}
       <TextAction icon="grid_view" label="从素材选择底图" disabled={!editable} onPress={()=>library(false)}/>
       <TextAction icon="add_photo_alternate" label="相册" disabled={!editable} onPress={()=>gallery('source')}/>
     </View>
     {sourceUri?<View style={{gap:8}}>
       <View style={r.rule}/>
       {blocked?<TextAction label="切换到 V5 Full 以重绘" onPress={settings}/>:<>
         {infill&&maskUri?<Image source={{uri:maskUri}} style={r.photo} accessibilityLabel="当前蒙版"/>:null}
         {input.preciseReferences?.length?<Text style={r.note}>应用重绘会暂存精确参考，退出重绘后可手动恢复。</Text>:null}
         <View style={r.row}>
           <TextAction label={infill?'编辑蒙版':'局部重绘'} icon="edit" disabled={!editable} onPress={paint}/>
           <TextAction label={more?'收起':'导入蒙版'} icon={more?'expand_less':'expand_more'} disabled={!editable} onPress={()=>setMore(!more)}/>
           {infill?<TextAction label="退出重绘" disabled={!editable} onPress={()=>replace(baseImage(input.sourceVersionId))}/>:null}
         </View>
         {more?<View style={r.row}>
           <TextAction label="从素材选择蒙版" disabled={!editable} onPress={()=>library(true)}/>
           <TextAction label="导入黑白蒙版" disabled={!editable} onPress={()=>gallery('mask')}/>
         </View>:null}
       </>}
       <NovelAiRangeField horizontal label="变化强度" min={0} max={1} value={input.strength} editable={editable} onChange={strength=>change({strength})}/>
       <NovelAiRangeField horizontal label="额外噪声" min={0} max={1} value={input.noise} editable={editable} onChange={noise=>change({noise})}/>
       {infill?<>
         <NovelAiRangeField horizontal label="未遮罩区域变化强度" min={0} max={1} value={input.inpaintStrength} editable={editable} onChange={inpaintStrength=>change({inpaintStrength})}/>
         <NovelAiToggle label="合成回原图" value={input.addOriginalImage} disabled={!editable} onChange={addOriginalImage=>change({addOriginalImage})}/>
       </>:null}
     </View>:null}
   </View>
   <View style={r.card}>
     {input.pausedReferences?.length?<View style={r.row}>
       <Text style={r.note}>已暂存 {input.pausedReferences.length} 张精确参考 · 不计费</Text>
       {!infill&&input.model.startsWith('nai-diffusion-5')?<TextAction label="恢复参考" disabled={!editable} onPress={()=>replace({preciseReferences:[...input.preciseReferences??[],...input.pausedReferences??[]],pausedReferences:[]})}/>:null}
       <IconAction label="清除暂存参考" icon="close" disabled={!editable} onPress={()=>replace({pausedReferences:[]})}/>
     </View>:null}
     {!input.model.startsWith('nai-diffusion-5')?<TextAction label="切换到 V5 使用精确参考" onPress={settings}/>:null}
     {children}
   </View>
   <TextAction label="从图片读取生成参数" icon="tune" disabled={!editable} onPress={()=>gallery('metadata')}/>
 </View>;
}
const r=StyleSheet.create({
 card:{borderColor:COLORS.border,borderWidth:StyleSheet.hairlineWidth,borderRadius:12,padding:12,gap:8,backgroundColor:COLORS.background},
 photo:{width:58,height:66,borderRadius:7,backgroundColor:COLORS.surfaceRaised},
 note:{fontSize:12,color:COLORS.textMuted,lineHeight:17},
 row:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8,justifyContent:'space-between'},
 rule:{height:StyleSheet.hairlineWidth,backgroundColor:COLORS.border},
});
