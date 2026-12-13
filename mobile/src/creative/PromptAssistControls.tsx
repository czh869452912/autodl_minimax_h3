import {useState} from 'react';
import {Pressable,ScrollView,StyleSheet,Text,View} from 'react-native';
import {COLORS} from '../ui/theme';
import {AppIcon} from '../ui/icons';
import type {NovelAiDraftInput} from './novelAiProtocol';

const shortcuts=[
  ['润色','润色，保留原意'],['光影构图','补充光线与构图'],['精简','精简重复描述'],
  ['构思场景','从构思创建场景与角色提示词'],['拆分角色','将不同人物拆分为角色提示词'],
];
export function PromptShortcuts({image,append}:{image:boolean;append:(value:string)=>void}){
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always"
    style={{flexGrow:0}} contentContainerStyle={{paddingHorizontal:10,gap:6}}>
    {shortcuts.slice(0,image?5:3).map(([title,value])=><Pressable key={value} accessibilityRole="button"
      accessibilityLabel={value} accessibilityHint="追加到输入框" onPress={()=>append(value)}
      style={({pressed})=>[styles.shortcut,pressed&&{backgroundColor:COLORS.primarySoft}]}>
      <Text style={styles.action}>{title}</Text>
    </Pressable>)}
  </ScrollView>;
}

export function DraftSummary({prompt,image,workflow}:{prompt:string;image?:NovelAiDraftInput;workflow?:string}){
  const [open,setOpen]=useState(false);
  const rows=[['正向',prompt]];
  if(image){
    if(image.negative&&image.effort!=='medium')rows.push(['负面',image.negative]);
    image.characters.forEach((c,i)=>{
      rows.push(['角色 '+(i+1)+(c.enabled?'':'（停用）'),c.prompt]);
      if(c.negative&&image.effort!=='medium')rows.push(['角色 '+(i+1)+' 负面',c.negative]);
    });
  }
  return <View style={styles.draft}>
    <Pressable accessibilityRole="button" accessibilityLabel="当前草稿" accessibilityState={{expanded:open}} onPress={()=>setOpen(!open)} style={styles.row}>
      <Text style={styles.title}>当前草稿</Text>
      <Text style={[styles.meta,{flex:1}]} numberOfLines={1}>{image?image.model.replace('nai-diffusion-','V')+' · '+image.effort+' · '+image.characters.length+' 角色':workflow}</Text>
      <AppIcon name={open?'expand_less':'expand_more'} size={18}/>
    </Pressable>
    {open?rows.map(([label,value])=><View key={label} style={{marginBottom:6}}>
      <Text style={styles.meta}>{label}</Text><Text selectable style={styles.body}>{value||'尚未填写'}</Text>
    </View>):<Text numberOfLines={2} style={styles.body}>{prompt||'从一个画面想法开始'}</Text>}
    {image&&(image.sourceVersionId||image.preciseReferences?.length)?<Text style={styles.meta}>仅使用文字和参考设置，不分析图片内容</Text>:null}
  </View>;
}

export function TagChanges({original,value}:{original:string;value:string}){
  const tags=(text:string)=>new Set(text.split(/[,，\n]/).map(t=>t.trim()).filter(Boolean));
  const old=tags(original),next=tags(value);
  const added=[...next].filter(t=>!old.has(t)),removed=[...old].filter(t=>!next.has(t));
  return <>
    {removed.length?<Text selectable style={{color:COLORS.danger,fontSize:12,lineHeight:18}}>− {removed.join(', ')}</Text>:null}
    {added.length?<Text selectable style={{color:COLORS.primary,fontSize:12,lineHeight:18}}>＋ {added.join(', ')}</Text>:null}
  </>;
}
const styles=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:10,minHeight:36},
  title:{fontSize:13,color:COLORS.text,fontWeight:'600'},
  body:{color:COLORS.text,fontSize:13,lineHeight:19},
  draft:{borderRadius:10,backgroundColor:COLORS.surfaceRaised,paddingHorizontal:12,paddingBottom:10,gap:2},
  meta:{color:COLORS.textMuted,fontSize:11,lineHeight:17},
  shortcut:{minHeight:34,justifyContent:'center',paddingHorizontal:12,backgroundColor:COLORS.surfaceRaised,borderRadius:9},
  action:{fontSize:12,color:COLORS.primaryActive,fontWeight:'500'},
});
