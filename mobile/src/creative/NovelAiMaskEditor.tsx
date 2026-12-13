import { useRef, useState } from 'react';
import { Image, PanResponder, Text, View, Modal, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import type { NovelAiDraftInput } from './novelAiProtocol';
import { SegmentedChoices, TextAction } from './WorkbenchUI';
import { creativeUI as s } from './creativeUI';

import {SafeAreaView} from 'react-native-safe-area-context';
import {COLORS} from '../ui/theme';
import {clampImageTransform} from '../ui/useImageGestures';

type Stroke = NovelAiDraftInput['maskStrokes'][number];
/** Coordinates and brush radius use the exact output canvas, including its aspect ratio. */
export function NovelAiMaskEditor({ uri, input, onChange, disabled, maxHeight }: { maxHeight?:number; uri: string; input: NovelAiDraftInput; onChange: (strokes: Stroke[]) => void; disabled: boolean }) {
  const [size, setSize] = useState({ width: 1, height: 1 }), [radius, setRadius] = useState('0.04');
  const [drawing, setDrawing] = useState<Stroke>();
  const active = useRef<Stroke | undefined>(undefined);
  const current = useRef({ input, disabled, size, radius, onChange }); current.current = { input, disabled, size, radius, onChange };
  const screen=useWindowDimensions();
  const [view,setView]=useState({scale:1,x:0,y:0});
  const transform=useRef(view);transform.current=view;
  const pinch=useRef<{distance:number;x:number;y:number;scale:number}|undefined>(undefined);
  const multitouch=(e:GestureResponderEvent)=>{
    const [a,b]=e.nativeEvent.touches;
    if(!b)return !!pinch.current;
    active.current=undefined;setDrawing(undefined);
    const {width,height}=current.current.size;
    const distance=Math.max(1,Math.hypot(a.pageX-b.pageX,a.pageY-b.pageY));
    const x=(a.locationX+b.locationX-width)/2,y=(a.locationY+b.locationY-height)/2;
    const start=pinch.current??={distance,x:x-transform.current.x,y:y-transform.current.y,scale:transform.current.scale};
    const scale=Math.max(1,Math.min(4,start.scale*distance/start.distance));
    setView(clampImageTransform(scale,x-start.x*scale/start.scale,y-start.y*scale/start.scale,width,height));
    return true;
  };
  const point = (x: number, y: number) => ({ x: Math.max(0, Math.min(1, 0.5+((x-transform.current.x)/current.current.size.width-0.5)/transform.current.scale)), y: Math.max(0, Math.min(1, 0.5+((y-transform.current.y)/current.current.size.height-0.5)/transform.current.scale)) });
  const finish = () => { pinch.current=undefined;const stroke = active.current; active.current = undefined; setDrawing(undefined); if (stroke) current.current.onChange([...current.current.input.maskStrokes, stroke]); };
  const responder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => !current.current.disabled && current.current.input.maskStrokes.length < 100 && current.current.input.maskStrokes.reduce((n, stroke) => n + stroke.points.length, 0) < 2048,
    onMoveShouldSetPanResponder: () => Boolean(active.current),
    onPanResponderGrant: e => { pinch.current=undefined;if(multitouch(e))return; active.current = { radius: Number(current.current.radius), points: [point(e.nativeEvent.locationX, e.nativeEvent.locationY)] }; setDrawing(active.current); },
    onPanResponderMove: e => { if(multitouch(e))return; if (active.current && active.current.points.length < 2048) { const p = point(e.nativeEvent.locationX, e.nativeEvent.locationY), last = active.current.points.at(-1)!; if (Math.hypot(p.x-last.x,p.y-last.y) > 0.002) { active.current = { ...active.current, points: [...active.current.points, p] }; setDrawing(active.current); } } },
    onPanResponderRelease: finish, onPanResponderTerminate: ()=>{pinch.current=undefined;active.current=undefined;setDrawing(undefined);}, onPanResponderTerminationRequest: () => false,
  })).current;
  const strokes = [...input.maskStrokes, ...(drawing ? [drawing] : [])];
  return <View style={{ gap: 12 }}>
    <Text style={s.muted}>单指涂抹重绘区域，双指缩放或移动底图。</Text>
    <View accessibilityLabel="重绘蒙版画布" onLayout={e => setSize(e.nativeEvent.layout)} {...responder.panHandlers} style={{ alignSelf:'center',width:maxHeight?Math.min(screen.width-32,maxHeight*input.width/input.height):'100%', aspectRatio: input.width / input.height, backgroundColor: '#18202b', overflow: 'hidden', borderRadius: 12 }}>
      <View pointerEvents="none" style={{flex:1,transform:[{translateX:view.x},{translateY:view.y},{scale:view.scale}]}}>
      <Image source={{ uri }} resizeMode="stretch" style={{ width: '100%', height: '100%' }} />
      <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>{strokes.flatMap((stroke, index) => {
        const diameter = stroke.radius * Math.min(size.width, size.height) * 2;
        return stroke.points.map((p, i) => { const previous = stroke.points[Math.max(0, i-1)], dx=(p.x-previous.x)*size.width, dy=(p.y-previous.y)*size.height, length=Math.hypot(dx,dy); return <View key={`${index}:${i}`} style={{ position: 'absolute', left: (p.x+previous.x)/2*size.width-(length+diameter)/2, top: (p.y+previous.y)/2*size.height-diameter/2, width: length+diameter, height: diameter, borderRadius: diameter/2, backgroundColor: 'rgba(255,226,120,0.7)', transform: [{rotate:`${Math.atan2(dy,dx)}rad`}] }} />; });
      })}</View></View>
    </View>
    <SegmentedChoices label="蒙版画笔大小" value={radius} options={[{id:'0.02',label:'细笔'},{id:'0.04',label:'中笔'},{id:'0.08',label:'粗笔'}]} onChange={setRadius} disabled={disabled} />
    <View style={s.row}><TextAction label="撤销一笔" disabled={disabled || !input.maskStrokes.length} onPress={() => onChange(input.maskStrokes.slice(0,-1))} /><TextAction label="还原缩放" disabled={view.scale===1} onPress={()=>setView({scale:1,x:0,y:0})}/><TextAction label="清空蒙版" disabled={disabled || !input.maskStrokes.length} onPress={() => onChange([])} /></View>
  </View>;
}

export function MaskCanvas({uri,input,initial,close,apply}:{uri:string;input:NovelAiDraftInput;initial:Stroke[];close:()=>void;apply:(s:Stroke[])=>void}){
 const [strokes,setStrokes]=useState(initial);
 const [height,setHeight]=useState(300);
 return <Modal visible animationType="slide" onRequestClose={close}>
  <SafeAreaView style={{flex:1,backgroundColor:COLORS.surface,paddingHorizontal:16}}>
    <View style={s.row}><TextAction label="取消" onPress={close}/><Text style={s.title}>局部重绘</Text><TextAction label="应用蒙版" disabled={!strokes.length} onPress={()=>apply(strokes)}/></View>
    {!!input.preciseReferences?.length&&<Text style={s.muted}>应用后将暂存精确参考，退出重绘后可手动恢复。</Text>}
    <View style={{flex:1,justifyContent:'center'}} onLayout={e=>setHeight(e.nativeEvent.layout.height)}>
      <NovelAiMaskEditor uri={uri} input={{...input,maskStrokes:strokes}} maxHeight={Math.max(50,height-192)} onChange={setStrokes} disabled={false}/>
    </View>
  </SafeAreaView>
 </Modal>;
}
