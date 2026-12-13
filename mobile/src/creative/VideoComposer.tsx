import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Image,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import {COLORS} from '../ui/theme';
import {AppIcon} from '../ui/icons';
import {IconAction,TextAction} from './WorkbenchUI';
import {ReferenceActions,ReferenceAudio} from './VideoReferenceCards';
import type {MediaKind} from './videoMentions';
import {insertMention,isMentioning} from './videoMentions';
import type {readDraftInputs} from './drafts';

type Row=Awaited<ReturnType<typeof readDraftInputs>>[number];
type Props={
  rows:Row[]; text:string; editable:boolean; h3:boolean; keyboard:boolean; compact:boolean;
  media:boolean; hasPrompt:boolean; onChange:(text:string)=>void; onPreview:(uri:string)=>void;
  active:boolean; canChangeMedia:boolean; swap:(kind:MediaKind,id:string)=>void; remove:(kind:MediaKind,id:string)=>void;
  manage:(id?:string)=>void; expand:()=>void; assist:()=>void; collapse?:()=>void; quick?:ReactNode; children?:ReactNode;
};

export function VideoComposer({rows,text,editable,h3,keyboard,compact,media,hasPrompt,onChange,onPreview,active,canChangeMedia,swap,remove,manage,expand,assist,collapse,quick,children}:Props){
  const field=useRef<TextInput>(null);
  const [selection,setSelection]=useState({start:text.length,end:text.length});
  const [listening,setListening]=useState<string>();
  useEffect(()=>{if(!active||!rows.some(r=>r.version_id===listening))setListening(undefined);},[active,rows,listening]);
  const mentioning=h3&&!compact&&keyboard&&isMentioning(text.slice(0,selection.start));
  const insert=(token:string)=>{
    if(!editable)return;
    const next=token==='@'?{prompt:text.slice(0,selection.start)+'@'+text.slice(selection.end),caret:selection.start+1}:insertMention(text,selection,token);
    if(next.prompt.length>10000)return;
    onChange(next.prompt);
    const range={start:next.caret,end:next.caret};
    setSelection(range);
    field.current?.focus();
    requestAnimationFrame(()=>field.current?.setNativeProps({selection:range}));
  };
  const short=keyboard||compact;
  const side=short?48:76;
  const references=media?<View style={{gap:4}}>
    {!short?<View style={st.row}>
      <Text style={st.title}>参考素材</Text>
      <TextAction label={rows.length?'管理素材':'添加素材'} icon={rows.length?'grid_view':'add'} onPress={()=>manage()}/>
    </View>:null}
    <ScrollView testID="video-reference-strip" horizontal showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="always" style={{height:side,flexGrow:0}} contentContainerStyle={{alignItems:'center',gap:8}}>
      {(['image','audio'] as const).map(kind=>rows.filter(r=>(r.slot==='audio')===(kind==='audio')).map((r,i)=>{
        const image=kind==='image',available=r.state==='AVAILABLE'&&!!r.relative_path;
        const token='@'+kind+i,label=h3?token:(image?'图':'音频')+(i+1);
        const name=(image?'参考图 ':'参考音频 ')+(i+1);
        const preview=()=>available?onPreview(FileSystem.documentDirectory+r.relative_path):manage(r.version_id);
        const cite=keyboard&&h3&&available;
        const play=<ReferenceAudio row={r} index={i} selected={active&&listening===r.version_id} select={setListening}/>;
        return <View key={r.version_id} style={[st.tile,{width:short?(image?side:108):96,height:side,borderColor:mentioning?COLORS.primary:COLORS.border}]}>
          {image?<Pressable accessibilityRole="button" accessibilityLabel={cite?'插入 '+token:'预览'+name}
            accessibilityHint={cite?'长按查看素材':'长按管理素材'} onPress={cite?()=>insert(token):preview} onLongPress={cite?preview:()=>manage(r.version_id)}
            style={({pressed})=>[st.cover,{opacity:pressed?0.65:1}]}>
            {available?<Image resizeMethod="resize" source={{uri:FileSystem.documentDirectory+r.relative_path}} style={StyleSheet.absoluteFill}/>:<AppIcon name="cloud_off" size={19}/>}
            <Text numberOfLines={1} adjustsFontSizeToFit style={short?st.tag:st.token}>{!available?'缺失':label}</Text>
          </Pressable>:<View style={[st.cover,{flexDirection:short?'row':'column',gap:2,paddingRight:short?0:32}]}>
            {play}
            {short?<Pressable accessibilityRole="button" accessibilityLabel={cite?'插入 '+token:'管理'+name} onPress={cite?()=>insert(token):()=>manage(r.version_id)}
              style={{height:44,width:60,alignItems:'center',justifyContent:'center'}}><Text style={st.audioLabel}>{available?label:'缺失'}</Text></Pressable>
              :<Text style={st.audioLabel}>{available?label:'缺失'}</Text>}
          </View>}
          {!short?<ReferenceActions layout={image?'image':'audio'} label={name} editable={canChangeMedia}
            swap={()=>swap(kind,r.version_id)} remove={()=>{if(listening===r.version_id)setListening(undefined);remove(kind,r.version_id);}}/>:null}
        </View>;
      }))}
      <Pressable accessibilityRole="button" accessibilityLabel="添加或管理参考素材" onPress={()=>manage()} style={[st.tile,{height:side,width:side,borderStyle:'dashed',borderColor:COLORS.controlBorder}]}>
        <AppIcon name="add" size={22} color={COLORS.primary}/>
      </Pressable>
      {!rows.length?<Text style={st.hint}>添加图片或音频</Text>:null}
      {mentioning&&rows.length?<Text style={st.hint}>点选插入</Text>:null}
    </ScrollView>
  </View>:null;
  return <View style={[st.wrap,compact?{paddingVertical:5,gap:5}:{flex:1,gap:keyboard?5:12}]}>
    {references}
    {compact?<Pressable accessibilityRole="button" accessibilityLabel="编辑视频提示词" onPress={expand} style={[st.row,st.summary]}>
      <Text numberOfLines={1} style={{flex:1,color:text?COLORS.text:COLORS.textMuted,fontSize:13}}>{text||'描述动作、运镜与声音…'}</Text>
      <AppIcon name="expand_less" size={18}/>
    </Pressable>:hasPrompt?<View style={{flex:1,minHeight:0,gap:4}}>
      <View style={st.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="编辑视频提示词" onPress={()=>field.current?.focus()}>
          <Text style={st.title}>动作与运镜</Text>
        </Pressable>
        <View style={st.row}>
          <TextAction label="帮我写提示词" icon="smart_toy" disabled={!editable} onPress={assist}/>
          {collapse&&!keyboard?<IconAction icon="expand_more" label="收起视频编辑" onPress={collapse}/>:null}
        </View>
      </View>
      <View style={st.editor}>
        <TextInput ref={field} accessibilityLabel="视频镜头提示词" placeholder="描述主体的动作、镜头运动与声音…" placeholderTextColor={COLORS.textMuted}
          maxLength={10000} selectionColor={COLORS.primary} value={text} onChangeText={onChange} onSelectionChange={e=>setSelection(e.nativeEvent.selection)}
          editable={editable} autoCorrect={false} spellCheck={false} multiline style={st.prompt}/>
        <View style={[st.row,{paddingHorizontal:10,minHeight:32}]}>
          {h3&&rows.length?<Pressable accessibilityRole="button" accessibilityLabel="引用素材" hitSlop={5} onPress={()=>insert('@')}>
            <Text style={{fontSize:12,color:COLORS.primaryActive}}>@ 引用素材</Text>
          </Pressable>:<View/>}
          <Text style={st.hint}>{text.length} / 10000</Text>
        </View>
      </View>
      {children}
    </View>:null}
    {!keyboard&&!compact?quick:null}
  </View>;
}
const st=StyleSheet.create({
  wrap:{width:'100%',maxWidth:760,alignSelf:'center',paddingHorizontal:14,paddingVertical:8,minHeight:0},
  row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:6},
  title:{color:COLORS.text,fontSize:14,fontWeight:'600'},
  hint:{color:COLORS.textMuted,fontSize:11},
  summary:{backgroundColor:COLORS.surfaceRaised,minHeight:40,paddingHorizontal:12,borderRadius:10},
  editor:{flex:1,minHeight:0,borderColor:COLORS.border,borderWidth:1,borderRadius:12,backgroundColor:COLORS.surface},
  prompt:{flex:1,padding:12,fontSize:14,lineHeight:22,color:COLORS.text,textAlignVertical:'top'},
  tile:{justifyContent:'center',alignItems:'center',backgroundColor:COLORS.surfaceRaised,borderWidth:1,borderRadius:10,overflow:'hidden'},
  token:{position:'absolute',bottom:6,left:5,maxWidth:54,paddingHorizontal:4,paddingVertical:2,fontSize:10,color:'white',borderRadius:4,backgroundColor:'rgba(12,23,23,0.68)'},
  audioLabel:{fontSize:11,color:COLORS.primaryActive},
  cover:{alignSelf:'stretch',flex:1,alignItems:'center',justifyContent:'center'},
  tag:{position:'absolute',bottom:0,left:0,right:0,color:'white',textAlign:'center',fontSize:10,backgroundColor:'rgba(15,29,26,0.72)'},
});
