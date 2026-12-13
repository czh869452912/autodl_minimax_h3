import {useEffect,useRef} from 'react';
import {FlatList,Pressable,StyleSheet,Text,View} from 'react-native';
import {COLORS} from '../ui/theme';
import {MediaPreview} from './MediaPreview';
import {IconAction,TextAction} from './WorkbenchUI';
import type {AssetVersion} from './types';

type Props={rows:AssetVersion[];selected?:AssetVersion;onSelect:(v:AssetVersion)=>void;onClose:()=>void;
 onBrowse:()=>void;more?:()=>void;onLock:()=>void;locked:boolean;compact:boolean};

export function ImageHistoryStrip({rows,selected,onSelect,onClose,onBrowse,more,onLock,locked,compact}:Props){
 const list=useRef<FlatList<AssetVersion>>(null);
 const data=selected&&!rows.some(v=>v.id===selected.id)?[...rows,selected]:rows;
 const index=data.findIndex(v=>v.id===selected?.id);
 const side=compact?54:76;
 useEffect(()=>{
   if(index>=0&&!locked)list.current?.scrollToIndex({index,animated:true,viewPosition:0.5});
 },[index,locked,side,selected?.id]);
 return <View style={st.strip} testID="inline-image-history">
   <View style={st.row}>
     <Text style={st.heading} numberOfLines={1}>生成历史 · {data.length}{more?'+':''}</Text>
     <IconAction label={locked?'已锁定历史滚动 · 点击恢复自动滚动':'自动滚动到最新结果 · 点击锁定历史滚动'} icon="lock" selected={locked} onPress={onLock}/>
     <TextAction icon="grid_view" label="全部历史" onPress={onBrowse}/>
     <IconAction label="关闭生成历史" icon="close" onPress={onClose}/>
   </View>
   <FlatList horizontal ref={list} testID="image-filmstrip" showsHorizontalScrollIndicator={false}
     style={{height:side+8,flexGrow:0}} contentContainerStyle={{paddingHorizontal:8}}
     keyboardShouldPersistTaps="handled" data={data} extraData={selected?.id} keyExtractor={v=>v.id}
     getItemLayout={(_,i)=>({length:side+6,offset:(side+6)*i,index:i})}
     initialNumToRender={7} windowSize={4} maxToRenderPerBatch={6} onEndReached={more} onEndReachedThreshold={0.5}
     renderItem={({item})=>{
       const checked=item.id===selected?.id;
       return <Pressable accessibilityRole="button" accessibilityLabel={'预览历史版本 '+item.versionNo}
         accessibilityState={{selected:checked}} onPress={()=>onSelect(item)}
         style={[st.tile,{width:side,height:side,borderColor:checked?COLORS.primary:'transparent'}]}>
         <MediaPreview version={item} compact label={'版本 '+item.versionNo+' 缩略图'} style={st.thumb}/>
         <Text numberOfLines={1} style={[st.badge,checked&&{backgroundColor:COLORS.primary}]}>v{item.versionNo}</Text>
       </Pressable>;
     }}/>
 </View>;
}
const st=StyleSheet.create({
 strip:{backgroundColor:COLORS.surface,borderTopWidth:StyleSheet.hairlineWidth,borderColor:COLORS.border},
 row:{flexDirection:'row',alignItems:'center',paddingHorizontal:10,gap:8},
 heading:{fontSize:12,fontWeight:'600',color:COLORS.text,flex:1},
 tile:{marginRight:6,borderWidth:2,borderRadius:10,padding:2,overflow:'hidden'},
 thumb:{width:'100%',aspectRatio:1,borderRadius:6},
 badge:{position:'absolute',bottom:4,left:4,fontSize:10,fontWeight:'600',paddingHorizontal:5,paddingVertical:1,
   borderRadius:5,overflow:'hidden',color:'white',backgroundColor:'rgba(15,24,25,0.75)'},
});
