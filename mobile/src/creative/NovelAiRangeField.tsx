import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import type { GestureResponderEvent } from 'react-native';
import { NovelAiNumberField } from './NovelAiNumberField';
import { COLORS } from '../ui/theme';

export function NovelAiRangeField({ label, value, min, max, editable, onChange, step=0.01, midpoint, horizontal=false, variant }: { label: string; value: number; min: number; max: number; editable: boolean; onChange: (value: number) => void; step?:number; midpoint?:number; horizontal?:boolean; variant?:"magnitude"|"compact" }) {
  const [dragValue,setDragValue]=useState<number>();
  const [width, setWidth] = useState(0), start = useRef(0),touch=useRef({x:0,y:0}),vertical=useRef(false),pending=useRef<number|undefined>(undefined);
  const clamp = (n: number) => Number((Math.round(Math.min(max, Math.max(min, n))/step)*step).toFixed(4));
  const mid=midpoint??(min+max)/2;
  const shown=dragValue??value;
  const position=Math.min(1,Math.max(0,shown<=mid?(shown-min)/(mid-min)/2:0.5+(shown-mid)/(max-mid)/2));
  const fromX=(x:number)=>{
    const t=(x-start.current)/width;
    return clamp(t<=0.5?min+t*2*(mid-min):mid+(t-0.5)*2*(max-mid));
  };
  const fromTouch=(event:GestureResponderEvent)=>{if(editable&&width>0)onChange(fromX(event.nativeEvent.pageX));};
  const magnitude=variant==='magnitude',compact=variant==='compact';
  const caption={fontSize:12,color:COLORS.textMuted};
  return <View style={{flex:horizontal?undefined:1,minWidth:0,gap:4}}>{horizontal?<Text style={{fontSize:12,lineHeight:17,color:COLORS.textMuted}}>{label}</Text>:null}<View style={{minWidth:0,gap:variant?2:16,flexDirection:horizontal?'row':'column',alignItems:horizontal?'center':undefined}}>
    {magnitude?<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',height:34}}>
      <Text style={caption}>保留原貌</Text>
      <Text style={{color:COLORS.text,fontSize:13,fontWeight:'600'}}>{label} · {shown||'自定义'}</Text>
      <Text style={caption}>更多变化</Text>
    </View>:<View style={compact?{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}:horizontal?{width:84}:undefined}>
    {compact?<Text style={caption}>{label}</Text>:null}
    <NovelAiNumberField hideLabel={horizontal||compact} containerStyle={{flexGrow:0,flexBasis:compact?74:'auto'}} label={horizontal?label:`${label}（${min}–${max}）`} value={dragValue??value} editable={editable} onChange={n => { if (n !== null) onChange(clamp(n)); }} /></View>}
    <View accessibilityRole="adjustable" accessibilityLabel={`${label} 滑块`} accessibilityState={{ disabled: !editable }}
      accessibilityValue={magnitude&&!shown?{text:"自定义"}:{ min, max, now:shown }} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={event => { if (editable) onChange(clamp(value + (event.nativeEvent.actionName === 'increment' ? step : -step))); }}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => editable} onMoveShouldSetResponder={() => editable}
      onResponderGrant={event => { start.current = event.nativeEvent.pageX - event.nativeEvent.locationX; touch.current={x:event.nativeEvent.pageX,y:event.nativeEvent.pageY};vertical.current=false;pending.current=undefined; }}
      onResponderMove={event=>{const dx=Math.abs(event.nativeEvent.pageX-touch.current.x),dy=Math.abs(event.nativeEvent.pageY-touch.current.y);if(dy>8&&dy>dx){vertical.current=true;setDragValue(undefined);}if(!vertical.current&&dx>5&&width>0){pending.current=fromX(event.nativeEvent.pageX);setDragValue(pending.current);}}}
      onResponderRelease={event=>{setDragValue(undefined);if(!vertical.current){if(pending.current!==undefined)onChange(pending.current);else fromTouch(event);}}}
      onResponderTerminate={()=>setDragValue(undefined)} onResponderTerminationRequest={()=>true} style={{ flex:horizontal?1:undefined,minWidth:0,height:variant?40:34,marginHorizontal:11, justifyContent: 'center', opacity: editable ? 1 : 0.45 }}>
      <View pointerEvents="none" style={{ height: 6, backgroundColor: COLORS.border, borderRadius: 3 }}>
        {magnitude?Array.from({length:5},(_,i)=><View key={i} style={{position:'absolute',left:`${25*i}%`,top:-2,width:10,height:10,marginLeft:-5,borderRadius:5,backgroundColor:i<shown?COLORS.primary:COLORS.border}}/>):null}
        <View style={{ height: 6, borderRadius: 3, backgroundColor: COLORS.primary, width: `${position * 100}%` }} />
        {(!magnitude||shown>0)?<View style={{ position: 'absolute', top: -8, left: `${position * 100}%`, marginLeft: -10, width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: COLORS.primary, backgroundColor: COLORS.surface }} />:null}
      </View>
    </View>
  </View></View>;
}
