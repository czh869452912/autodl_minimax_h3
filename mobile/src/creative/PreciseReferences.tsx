import {Image,Text,View} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import {COLORS} from '../ui/theme';
import {SectionHeading,IconAction,TextAction,SegmentedChoices} from './WorkbenchUI';
import {NovelAiRangeField} from './NovelAiRangeField';
import {NovelAiToggle} from './NovelAiSettings';
import {referenceConflict,type PreciseReference,type NovelAiDraftInput} from './novelAiProtocol';
import {creativeUI as s} from './creativeUI';

export function PreciseReferences({input,files,editable,onLibrary,onGallery,onChange}:{
  input:NovelAiDraftInput;
  files:{version_id:string;state:string;relative_path:string}[];
  editable:boolean;onLibrary:()=>void;onGallery:()=>void;onChange:(refs:PreciseReference[])=>void;
}){
  const refs=input.preciseReferences??[];
  const allowed=input.model.startsWith('nai-diffusion-5')&&input.action!=='infill'&&!input.enhance&&!input.enhancement;
  if(!allowed&&!refs.length)return input.action==='infill'?<Text style={s.muted}>局部重绘不支持 V5 精确参考</Text>:null;
  const patch=(index:number,value:Partial<PreciseReference>)=>onChange(refs.map((r,i)=>i===index?{...r,...value}:r));
  return <View style={{gap:8}}>
    <SectionHeading title="精确参考" detail={refs.length?`${refs.length} 张 · 另计 ${refs.length*5*input.samples} Anlas`:'每张参考图每次出图加收 5 Anlas'}/>
    {allowed?<View style={{flexDirection:'row',gap:16}}>
      <TextAction label="从素材库添加" icon="grid_view" disabled={!editable} onPress={onLibrary}/>
      <TextAction label="从相册添加" icon="add_photo_alternate" disabled={!editable} onPress={onGallery}/>
    </View>:<Text style={s.error}>{referenceConflict(input)}</Text>}
    {refs.map((r,i)=>{
      const file=files.find(f=>f.version_id===r.versionId);
      return <View key={r.versionId+'-'+i} style={{padding:10,gap:6,backgroundColor:COLORS.background,borderRadius:12}}>
        <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
          {file?.state==='AVAILABLE'?<Image source={{uri:FileSystem.documentDirectory+file.relative_path}} style={{width:52,height:52,borderRadius:8}}/>:null}
          <Text style={{flex:1,fontSize:13,color:COLORS.text}}>参考图 {i+1}{!file?' · 保存中':file.state!=='AVAILABLE'?' · 原件待恢复':''}</Text>
          <IconAction label={`移除精确参考 ${i+1}`} icon="close" disabled={!editable} onPress={()=>onChange(refs.filter((_,k)=>k!==i))}/>
        </View>
        <SegmentedChoices label={`参考类型 ${i+1}`} value={r.type} disabled={!editable} options={[{id:'character',label:'角色'},{id:'style',label:'风格'},{id:'character&style',label:'角色和风格'},{id:'costume',label:'服装'}]} onChange={type=>patch(i,{type,sameOutfit:type==='character&style'})}/>
        <NovelAiRangeField horizontal midpoint={1} label="参考强度" value={r.strength} min={0} max={5} editable={editable} onChange={strength=>patch(i,{strength})}/>
        {r.type.startsWith('character')?<NovelAiToggle label="优先保持相同服装" value={r.sameOutfit} disabled={!editable} onChange={sameOutfit=>patch(i,{sameOutfit})}/>:null}
      </View>;
    })}
  </View>;
}
