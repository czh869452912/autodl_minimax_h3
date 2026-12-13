import { useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import type { NovelAiDraftInput } from './novelAiProtocol';
import { ENHANCE_MAGNITUDES, enhanceOutputSize, enhanceScales, enhancementPatch } from './novelAiEnhancement';
import { IconAction, SegmentedChoices, TextAction } from './WorkbenchUI';
import { NovelAiRangeField } from './NovelAiRangeField';
import { COLORS } from '../ui/theme';

export function NovelAiEnhancePanel({ input, update, editable, onClose, versionNo }: { input: NovelAiDraftInput; update: (patch: Partial<NovelAiDraftInput>) => void; editable: boolean; onClose?:()=>void; versionNo?:number }) {
  const [advanced, setAdvanced] = useState(false);
  const {fontScale}=useWindowDimensions();
  const e = input.enhancement;
  if (!e) return null;
  const size = enhanceOutputSize(e), magnitude = ENHANCE_MAGNITUDES.findIndex(m => m.strength === input.strength && m.noise === input.noise);
  return <View style={{paddingHorizontal:14,paddingBottom:4,backgroundColor:COLORS.surface}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
      <Text style={{flex:1,fontWeight:'600',fontSize:14,color:COLORS.text}}>增强{versionNo!=null?' · v'+versionNo:''}</Text>
      <TextAction label={advanced?'基础设置':'高级设置'} icon="tune" onPress={()=>setAdvanced(v=>!v)}/>
      {onClose?<IconAction label="关闭增强" icon="close" onPress={onClose} disabled={!editable}/>:null}
    </View>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:6}}>
      <Text style={{color:COLORS.textMuted,fontSize:12}}>输出尺寸</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{flexShrink:1,fontSize:12,color:COLORS.textMuted,fontVariant:['tabular-nums']}}>
        {e.sourceWidth} × {e.sourceHeight}  →  <Text style={{color:COLORS.text,fontWeight:'600'}}>{e.scale==='max'?'约 ':''}{size.width} × {size.height}</Text>
      </Text>
    </View>
    <SegmentedChoices singleRow label="Enhance 放大比例" value={e.scale} disabled={!editable}
      options={enhanceScales(e.sourceWidth,e.sourceHeight,input.model).map(id=>({id,label:id==='max'?'Max':id+'×'}))}
      onChange={scale=>update(enhancementPatch({...e,scale}))}/>
    <View testID="enhance-controls" style={{flexDirection:'row',gap:20,marginTop:6,minHeight:Math.max(80,Math.ceil(20*fontScale)+60)}}>
      {advanced?<View key="advanced" style={{flex:1,flexDirection:'row',gap:20}}>
        <NovelAiRangeField variant="compact" label="强度" min={0.01} max={0.99} value={input.strength} editable={editable} onChange={strength=>update({strength})}/>
        <NovelAiRangeField variant="compact" label="噪声" min={0} max={0.99} value={input.noise} editable={editable} onChange={noise=>update({noise})}/>
      </View>:<NovelAiRangeField key="magnitude" variant="magnitude" label="变化幅度" min={1} max={5} step={1} value={magnitude+1} editable={editable} onChange={n=>update(ENHANCE_MAGNITUDES[n-1])}/>}
    </View>
  </View>;
}
