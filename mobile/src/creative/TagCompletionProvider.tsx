import {createContext,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {BackHandler,Keyboard,NativeModules,Pressable,ScrollView,StyleSheet,Text,View,useWindowDimensions} from 'react-native';
import {AppIcon} from '../ui/icons';
import {COLORS} from '../ui/theme';
import {localTags,officialTags,rankSuggestions,rememberTag,type TagSuggestion} from './tagDictionary';
type Request={chunks?:TagSuggestion[];owner:object;query:string;model:string;target:number|null;apply:(tag:string)=>void};
const Context=createContext<{show:(r:Request)=>void;hide:(owner:object)=>void;enabled:boolean;setEnabled:(enabled:boolean)=>void}|null>(null);
export const useTagCompletion=()=>useContext(Context);
const Suggestions=createContext<ReactNode>(null);
export function TagSuggestionBar({visible}:{visible:boolean}){
 const bar=useContext(Suggestions);
 return visible?<>{bar}</>:null;
}
export function TagCompletionProvider({children,docked=false}:{children:ReactNode;docked?:boolean}){
 const [request,setRequest]=useState<Request>(),[result,setResult]=useState<{request:Request;online:boolean;items:TagSuggestion[]}>(),[online,setOnline]=useState(true),[enabled,setEnabled]=useState(true);
 const live=useRef(request);live.current=request;
 const api=useMemo(()=>({enabled,setEnabled,show:(r:Request)=>setRequest(r),hide:(owner:object)=>setRequest(old=>old?.owner===owner?undefined:old)}),[enabled]);
 useEffect(()=>{const sub=Keyboard.addListener('keyboardDidHide',()=>setRequest(undefined));return()=>sub.remove();},[]);
 useEffect(()=>{
  setResult(undefined);
  if(!request||!enabled||request.chunks)return;
  let active=true,local:TagSuggestion[]=[],official:TagSuggestion[]=[];
  const valid=()=>active&&live.current===request;
  const lookup=async(remote:boolean)=>{
   const caret=await NativeModules.AutoDLMedia?.focusedInputCaret?.(request.target);
   if(!valid()||!caret||caret.composing)return;
   if(remote)official=await officialTags(request.model,request.query);
   else local=await localTags(request.query);
   if(valid())setResult({request,online,items:rankSuggestions([...local,...official],request.query)});
  };
  const timer=setTimeout(()=>void lookup(false).catch(()=>undefined),120);
  const remote=online?setTimeout(()=>void lookup(true).catch(()=>undefined),450):undefined;
  return()=>{active=false;clearTimeout(timer);clearTimeout(remote);};
 },[request,online,enabled]);
 // A new caret can render before the old lookup effect is cleaned up.
 const items=request?.chunks??(result&&result.request===request&&result.online===online?result.items:[]);
 const bar=enabled?<SuggestionRow request={request} items={items} online={online}
   onToggle={()=>setOnline(!online)} onClose={()=>setEnabled(false)}
   onPick={tag=>{
    if(!request||live.current!==request)return;
    if(!request.chunks)rememberTag(tag);
    request.apply(tag);
    setRequest(undefined);
   }}/>:null;
 return <Context.Provider value={api}>
   <Suggestions.Provider value={bar}>
     <View style={{flex:1}}>{children}{!docked&&request?bar:null}</View>
   </Suggestions.Provider>
 </Context.Provider>;
}

const categories:Record<number,{label:string;color:string}>={
 6:{label:'片段',color:COLORS.primaryActive},
 0:{label:'标签',color:COLORS.textMuted},
 1:{label:'画师',color:'#894091'},
 3:{label:'作品',color:'#935616'},
 4:{label:'角色',color:'#3159a5'},
 5:{label:'其他',color:'#726154'},
};
function categoryOf(item:TagSuggestion){
 return item.category==null ? (item.source==='local'?categories[0]:undefined) : categories[item.category]??categories[5];
}
function description(item:TagSuggestion){
 const type=categoryOf(item);
 const detail=[item.source==='official'?'官方':'',item.translation].filter(Boolean).join(' · ');
 return {type,detail,label:[type?.label,detail].filter(Boolean).join(' · ')};
}
type Browse={request:Request;anchor?:string;filter:string};

function SuggestionRow({request,items,online,onToggle,onClose,onPick}:{
 request?:Request;items:TagSuggestion[];online:boolean;
 onToggle:()=>void;onClose:()=>void;onPick:(name:string)=>void;
}){
 const {fontScale}=useWindowDimensions();
 const [available,setAvailable]=useState(0);
 const [browse,setBrowse]=useState<Browse>();
 const row=useRef<ScrollView>(null);
 const grid=useRef<ScrollView>(null);
 const offset=useRef(0);
 const edges=useMemo(()=>new Map<string,number>(),[request,online]);
 const expanded=browse&&browse.request===request&&items.length?browse:undefined;
 useEffect(()=>{
   setBrowse(undefined);
   offset.current=0;
   row.current?.scrollTo({x:0,animated:false});
 },[request,online]);
 // Only the IME and font size affect layout. The picker floats above this slot.
 const height=Math.max(44,Math.ceil(32*fontScale)+10);
 const collapse=()=>setBrowse(undefined);
 useEffect(()=>{
   if(!expanded)return;
   const back=BackHandler.addEventListener('hardwareBackPress',()=>{collapse();return true;});
   return ()=>back.remove();
 },[expanded]);
 const open=()=>{
   if(!request||!items.length)return;
   const anchor=items.find(item=>(edges.get(item.name)??0)>offset.current+4)?.name;
   setBrowse({request,anchor,filter:'全部'});
 };
 const candidate=(item:TagSuggestion,index:number)=>{
   const {type,detail,label}=description(item);
   return <Pressable key={item.name} accessibilityRole="button" accessibilityLabel={(request?.chunks?'引用片段 ':'补全标签 ')+item.name}
     accessibilityValue={{text:label}} onPress={()=>onPick(item.name)}
     onLayout={expanded?undefined:event=>{
       const {x,width}=event.nativeEvent.layout;
       edges.set(item.name,x+width);
     }}
     style={expanded?styles.gridTarget:styles.target}>
     {({pressed})=><View style={[styles.chip,expanded&&styles.gridChip,index===0&&styles.best,pressed&&styles.pressed]}>
       <Text numberOfLines={expanded?undefined:1} style={[styles.word,index===0&&styles.first]}>{item.name.replaceAll('_',' ')}</Text>
       <Text numberOfLines={1} style={styles.meta}>
         {type?<Text style={{color:type.color,fontWeight:'600'}}>{type.label}</Text>:null}
         {type&&detail?' · ':''}{detail}
       </Text>
     </View>}
   </Pressable>;
 };
 const filters=request?.chunks?['全部']:['全部','角色','画师','作品','标签','其他','官方'];
 const matches=(item:TagSuggestion,filter:string)=>filter==='全部'||(filter==='官方'?item.source==='official':categoryOf(item)?.label===filter);
 const filtered=expanded?items.filter(item=>matches(item,expanded.filter)):[];
 return <>
   {expanded?<View style={[styles.overlay,{height:available}]}>
     <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={collapse}/>
     <View style={[styles.panel,{maxHeight:Math.min(height*5+12,Math.max(height+12,available*0.65),available)}]}>
       <ScrollView ref={grid} key={expanded.filter} accessibilityLabel="展开的标签候选" keyboardShouldPersistTaps="always"
         style={styles.grid} contentContainerStyle={styles.gridItems} persistentScrollbar>
         {filtered.map((item,index)=><View key={item.name} style={styles.cell}
           onLayout={item.name===expanded.anchor?event=>{
             grid.current?.scrollTo({y:event.nativeEvent.layout.y,animated:false});
           }:undefined}>
           {candidate(item,index)}
         </View>)}
       </ScrollView>
     </View>
   </View>:null}
   <View testID="tag-suggestion-dock" style={[styles.dock,{height}]} onLayout={event=>setAvailable(event.nativeEvent.layout.y)}>
     {expanded?<ScrollView horizontal accessibilityLabel="按类型筛选" style={styles.list}
       keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.items}>
       {filters.map(filter=>{
         const count=items.filter(item=>matches(item,filter)).length;
         const selected=expanded.filter===filter;
         return count?<Pressable key={filter} accessibilityRole="button" accessibilityLabel={`筛选${filter}`}
           accessibilityState={{selected}} onPress={()=>setBrowse({...expanded,filter,anchor:undefined})} style={styles.target}>
           <Text style={[styles.filter,selected&&styles.selected]}>{filter} {count}</Text>
         </Pressable>:null;
       })}
     </ScrollView>:<>
       {request?.chunks?<View style={styles.source}><AppIcon name="tag" size={16}/><Text style={styles.sourceLabel}>片段</Text></View>:<Pressable accessibilityRole="switch" accessibilityLabel="切换在线标签建议"
         accessibilityState={{checked:online}} accessibilityValue={{text:online?'在线和本地':'仅本地'}}
         onPress={onToggle} style={({pressed})=>[styles.source,pressed&&styles.pressed]}>
         <AppIcon name={online?'cloud':'cloud_off'} size={16} color={online?COLORS.primary:COLORS.textMuted}/>
         <Text style={[styles.sourceLabel,online&&styles.accent]}>{online?'联网':'本地'}</Text>
       </Pressable>}
       <View style={styles.divider}/>
       <ScrollView ref={row} horizontal accessibilityLabel="标签补全候选列表" style={styles.list}
         onScroll={event=>{offset.current=event.nativeEvent.contentOffset.x;}} scrollEventThrottle={16}
         contentOffset={{x:offset.current,y:0}} contentContainerStyle={styles.items}
         keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}>
         {!items.length?<View style={styles.hint}>
           <AppIcon name="tag" size={15}/>
           <Text numberOfLines={1} style={styles.hintText}>{request?.chunks?'未找到片段':'输入标签查看建议'}</Text>
         </View>:items.map(candidate)}
       </ScrollView>
     </>}
     {items.length?<Pressable accessibilityRole="button" accessibilityLabel={expanded?'收起标签候选':'展开标签候选'}
       accessibilityState={{expanded:!!expanded}} onPress={expanded?collapse:open}
       style={({pressed})=>[styles.action,pressed&&styles.pressed]}>
       <AppIcon name={expanded?'expand_more':'expand_less'} size={23} color={COLORS.primary}/>
     </Pressable>:null}
     <Pressable accessibilityRole="button" accessibilityLabel="本次关闭标签补全"
       onPress={onClose} style={({pressed})=>[styles.action,pressed&&styles.pressed]}>
       <AppIcon name="close" size={17}/>
     </Pressable>
   </View>
 </>;
}

const styles=StyleSheet.create({
 dock:{width:'100%',maxWidth:760,alignSelf:'center',flexDirection:'row',alignItems:'center',flexShrink:0,
   backgroundColor:COLORS.background,borderTopWidth:StyleSheet.hairlineWidth,borderColor:COLORS.border},
 source:{alignItems:'center',justifyContent:'center',height:'100%',minWidth:44,paddingHorizontal:6,gap:1},
 sourceLabel:{fontSize:10,fontWeight:'600',color:COLORS.textMuted,includeFontPadding:false},
 accent:{color:COLORS.primary},
 divider:{width:1,height:22,backgroundColor:COLORS.border},
 list:{flex:1},
 items:{paddingHorizontal:4,alignItems:'center'},
 target:{height:'100%',justifyContent:'center',paddingHorizontal:3},
 chip:{justifyContent:'center',paddingHorizontal:9,height:'86%',borderRadius:9,
   backgroundColor:COLORS.surface,borderColor:COLORS.border,borderWidth:StyleSheet.hairlineWidth},
 best:{backgroundColor:COLORS.primarySoft,borderColor:COLORS.primarySoft},
 word:{fontSize:13,lineHeight:17,includeFontPadding:false,color:COLORS.text,fontWeight:'500'},
 first:{fontWeight:'700',color:COLORS.primaryActive},
 meta:{fontSize:10.5,lineHeight:14,includeFontPadding:false,color:COLORS.textMuted},
 hint:{flexDirection:'row',alignItems:'center',gap:6,paddingLeft:7},
 hintText:{fontSize:12,color:COLORS.textMuted},
 action:{height:'100%',width:40,alignItems:'center',justifyContent:'center'},
 overlay:{position:'absolute',left:0,right:0,top:0,justifyContent:'flex-end',zIndex:25},
 panel:{alignSelf:'center',width:'100%',maxWidth:760,backgroundColor:COLORS.background,
   borderTopLeftRadius:14,borderTopRightRadius:14,elevation:8,overflow:'hidden'},
 grid:{flexGrow:0},
 gridItems:{flexDirection:'row',flexWrap:'wrap',gap:5,padding:8},
 cell:{maxWidth:'100%'},
 gridTarget:{minHeight:44,flexGrow:1},
 gridChip:{height:'auto',flexGrow:1,paddingVertical:5},
 filter:{fontSize:12,fontWeight:'600',color:COLORS.textMuted,paddingHorizontal:8,paddingVertical:5,borderRadius:8},
 selected:{color:COLORS.primaryActive,backgroundColor:COLORS.primarySoft},
 pressed:{backgroundColor:COLORS.border},
});

export function TagCompletionToggle(){
 const api=useTagCompletion();if(!api)return null;
 return <Pressable accessibilityRole="switch" accessibilityLabel="标签补全" accessibilityState={{checked:api.enabled}} onPress={()=>api.setEnabled(!api.enabled)} style={{paddingHorizontal:8,paddingVertical:10}}><Text style={{fontSize:12,color:api.enabled?COLORS.primary:COLORS.textMuted}}>标签补全：{api.enabled?'开':'关'}</Text></Pressable>;
}
