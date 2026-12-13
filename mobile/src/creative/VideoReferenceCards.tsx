import {useState,useEffect} from 'react';
import {Image,Platform,Pressable,ScrollView,StyleSheet,Text,ToastAndroid,View} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import {AppIcon} from '../ui/icons';
import {AudioVersionPreview} from './AudioVersionPreview';
import {COLORS} from '../ui/theme';
import {TextAction} from './WorkbenchUI';
import type {MediaKind} from './videoMentions';

type Reference={version_id:string;relative_path:string;mime:string;byte_size:number;state:string;blob_sha256:string};
type Props={
  active?:boolean;tokens?:boolean;kind:MediaKind;rows:Reference[];minimum:number;maximum:number;
  editable:boolean;initialManaged?:string;onSwap?:(id:string)=>void;onAdd:()=>void;
  onPreview:(uri:string)=>void;onReplace:(ids:string[])=>void;
};

type ActionProps={
  label:string;editable:boolean;swap?:()=>void;remove:()=>void;
  layout:'image'|'audio'|'row';
};

export function ReferenceActions({label,editable,swap,remove,layout}:ActionProps){
  const overlay=layout!=='row',dark=layout==='image';
  function button(icon:'close'|'swap_horiz',onPress:()=>void){
    const removing=icon==='close';
    const title=(removing?'移除':'替换')+label;
    return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{disabled:!editable}}
      disabled={!editable} onPress={onPress}
      onLongPress={Platform.OS==='android'?()=>ToastAndroid.show(title,ToastAndroid.SHORT):undefined}
      style={overlay?st.corner:st.arrow}>
      {({pressed})=><View style={[st.badge,dark&&st.scrim,pressed&&st.pressed]}>
        <AppIcon name={icon} size={removing?16:18} color={pressed||dark?'white':removing?COLORS.textMuted:COLORS.primary}/>
      </View>}
    </Pressable>;
  }
  return <View pointerEvents="box-none" style={[overlay?st.corners:st.row,!editable&&st.disabled]}>
    {overlay?button('close',remove):null}
    {swap?button('swap_horiz',swap):null}
    {!overlay?button('close',remove):null}
  </View>;
}

export function ReferenceAudio({row,index,selected,select}:{row:Reference;index:number;selected:boolean;select:(id?:string)=>void}){
  const available=row.state==='AVAILABLE'&&!!row.relative_path;
  return <View style={st.play}>
    {selected&&available?<AudioVersionPreview key={row.version_id} request={{index:index+1,cancel:()=>select()}}
      version={{id:row.version_id,assetId:'',versionNo:1,source:'import',state:'AVAILABLE',relativePath:row.relative_path,mime:row.mime,blobSha256:row.blob_sha256,recipe:{}}}/>:
      <Pressable accessibilityRole="button" accessibilityLabel={'试听音频 '+(index+1)} disabled={!available}
        style={st.action} onPress={()=>select(row.version_id)}>
        <AppIcon name={available?'play_arrow':'cloud_off'} color={available?COLORS.primary:COLORS.textMuted} size={24}/>
      </Pressable>}
  </View>;
}

const imageWidth=164;
export function VideoReferenceCards({active=true,tokens=false,kind,rows,minimum,maximum,editable,onAdd,onPreview,onReplace,initialManaged,onSwap}:Props){
  const [listening,setListening]=useState<string>();
  useEffect(()=>{if(!active)setListening(undefined);},[active]);
  const image=kind==='image',label=image?'参考图':'参考音频';
  function card(row:Reference,index:number){
    const available=row.state==='AVAILABLE'&&!!row.relative_path;
    const title=tokens?'@'+kind+index:(image?'图片 ':'音频 ')+(index+1);
    const name=label+' '+(index+1);
    const size=row.byte_size?(row.byte_size<1024*1024?`${Math.max(1,Math.round(row.byte_size/1024))} KB`:`${(row.byte_size/1024/1024).toFixed(1)} MB`):'';
    const actions=<ReferenceActions layout={image?'image':'row'} label={name} editable={editable} swap={onSwap?()=>onSwap(row.version_id):undefined}
      remove={()=>{
        if(listening===row.version_id)setListening(undefined);
        onReplace(rows.filter(r=>r.version_id!==row.version_id).map(r=>r.version_id));
      }}/>;
    const arrow=(delta:number)=>{
      if(rows.length<2)return null;
      const target=index+delta,disabled=!editable||target<0||target>=rows.length;
      return <Pressable accessibilityRole="button" accessibilityLabel={(delta<0?'向前移动':'向后移动')+name} disabled={disabled}
        style={[st.arrow,{opacity:disabled?0.38:1}]} onPress={()=>{
          const ids=rows.map(r=>r.version_id);
          [ids[index],ids[target]]=[ids[target],ids[index]];
          onReplace(ids);
        }}>
        <View style={[image&&st.badge,image&&st.scrim,image&&delta<0&&st.left]}><AppIcon name={image?'chevron_right':delta<0?'expand_less':'expand_more'} color={image?'white':COLORS.textMuted} size={18}/></View>
      </Pressable>;
    };
    if(image)return <View key={row.version_id} style={[st.card,{width:imageWidth}]}>
      <Pressable accessibilityRole="button" accessibilityLabel={'预览'+name} disabled={!available}
        onPress={()=>onPreview(FileSystem.documentDirectory+row.relative_path)} style={st.image}>
        {available?<Image source={{uri:FileSystem.documentDirectory+row.relative_path}} resizeMethod="resize" style={StyleSheet.absoluteFill}/>:<Text style={st.meta}>原文件待恢复</Text>}
        <Text style={[st.tag,rows.length>1?{top:7}:{bottom:7}]}>{title}</Text>
      </Pressable>
      {rows.length>1?<View style={[st.row,st.reorder]}>{arrow(-1)}{arrow(1)}</View>:null}
      {actions}
    </View>;
    return <View key={row.version_id} style={[st.card,st.row,{paddingLeft:6,paddingVertical:6,flexWrap:'wrap'}]}>
      <ReferenceAudio row={row} index={index} selected={active&&listening===row.version_id} select={setListening}/>
      <View style={{flex:1,minWidth:75,paddingLeft:8}}>
        <Text style={st.name} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
        <Text style={st.meta} numberOfLines={1}>{available?[row.mime?.split('/')[1]?.toUpperCase(),size].filter(Boolean).join(' · '):'原文件待恢复'}</Text>
      </View>
      <View style={[st.row,{marginLeft:'auto'}]}>{arrow(-1)}{arrow(1)}{actions}</View>
    </View>;
  }
  return <View style={{gap:8}}>
    <View style={[st.row,{justifyContent:'space-between'}]}>
      <View><Text style={st.heading}>{label} <Text style={st.meta}>{rows.length}/{maximum}{minimum===0?' · 可选':''}</Text></Text>
        {minimum>0?<Text style={st.meta}>至少 {minimum} 个</Text>:null}</View>
      <TextAction label={'添加'+label} disabled={!editable||rows.length>=maximum} onPress={onAdd}/>
    </View>
    {rows.length?image?<ScrollView horizontal contentOffset={{x:Math.max(0,rows.findIndex(r=>r.version_id===initialManaged))*(imageWidth+8),y:0}}
      showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>{rows.map(card)}</ScrollView>:<View style={{gap:8}}>{rows.map(card)}</View>:null}
  </View>;
}
const st=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center'},
  card:{borderWidth:1,borderColor:COLORS.border,borderRadius:12,overflow:'hidden',backgroundColor:COLORS.surface},
  heading:{fontSize:14,fontWeight:'600',color:COLORS.text},
  meta:{fontSize:11,color:COLORS.textMuted,fontWeight:'400'},
  name:{fontSize:13,fontWeight:'600',color:COLORS.text},
  play:{width:40,height:40,backgroundColor:COLORS.primarySoft,borderRadius:20,overflow:'hidden'},
  image:{height:108,backgroundColor:COLORS.surfaceRaised,justifyContent:'center',alignItems:'center'},
  tag:{position:'absolute',left:7,paddingHorizontal:6,paddingVertical:2,fontSize:11,borderRadius:5,color:'white',backgroundColor:'rgba(15,29,26,0.72)'},
  action:{flex:1,minHeight:40,alignItems:'center',justifyContent:'center'},
  arrow:{width:40,height:40,alignItems:'center',justifyContent:'center'},
  reorder:{position:'absolute',left:0,bottom:0},
  left:{transform:[{rotate:'180deg'}]},
  corners:{position:'absolute',right:0,top:0,bottom:0,justifyContent:'space-between'},
  corner:{width:36,height:36,alignItems:'center',justifyContent:'center'},
  badge:{width:22,height:22,borderRadius:11,alignItems:'center',justifyContent:'center'},
  scrim:{backgroundColor:'rgba(12,23,23,0.68)'},
  pressed:{backgroundColor:COLORS.primary},
  disabled:{opacity:0.45},
});
