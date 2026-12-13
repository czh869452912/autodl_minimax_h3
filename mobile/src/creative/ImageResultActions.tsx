import {useState,useEffect} from 'react';
import {Pressable,Text,View} from 'react-native';
import {AppIcon,type IconName} from '../ui/icons';
import {useDenseToolControls} from '../ui/WorkspaceDensity';
import {COLORS} from '../ui/theme';
import {createId} from '../ids';
import {useRouter} from 'expo-router';
import {creativeService} from './runtime';
import {MediaPreview} from './MediaPreview';
import {SettingRow,ParameterSheet} from './WorkbenchUI';
import {resultImageDetails} from './ImageHistorySheet';
import type {AssetVersion} from './types';
import type {CreativeDraft} from './drafts';

type Action=()=>void;
type Props={
  version:AssetVersion; draft:CreativeDraft; unavailable:boolean; close:Action;
  precise?:Action; generate:Action; paint:Action; video:Action;
  compare?:Action; info:Action; asset:Action;
};

export function ImageResultActions({version,draft,unavailable,close,precise,generate,paint,video,compare,info,asset}:Props){
  const router=useRouter();
  const {width,height,seed}=resultImageDetails(version);
  const jobId=version.recipe.jobId;
  const [source,setSource]=useState<CreativeDraft|null>();
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    if(typeof jobId!=='string'||!jobId)setSource(null);
    else if(draft.job_id===jobId&&draft.state==='SUBMITTED')setSource(draft);
    else void creativeService().submittedDraftForJob(jobId).then(row=>{if(active)setSource(row);})
      .catch(()=>{if(active){setSource(null);setError('无法读取此版本的草稿，请重新打开');}});
    return ()=>{active=false;};
  },[jobId,draft]);
  const copy=async()=>{
    if(busy||!source||source.job_id!==jobId)return;
    setBusy(true);
    try{
      const result=await creativeService().execute({name:'draft.copySubmitted',payload:{id:source.id}},createId());
      if(result.status!=='completed')throw new Error();
      close();
      router.push({pathname:'/image-draft/[id]',params:{id:result.value.draftId}});
    }catch{setError('复制失败，请检查此版本的输入素材后重试');setBusy(false);}
  };
  const action=(icon:IconName,label:string,run?:Action)=>{
    const disabled=!run||unavailable||busy;
    return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled}}
      disabled={disabled} onPress={run} style={({pressed})=>({flex:1,minHeight:50,flexDirection:'row',alignItems:'center',
        paddingHorizontal:14,gap:9,borderRadius:12,backgroundColor:pressed?COLORS.primarySoft:COLORS.surfaceRaised,opacity:disabled?0.45:1})}>
      <AppIcon name={icon} size={20} color={COLORS.primary}/>
      <Text style={{flexShrink:1,fontWeight:'600',color:COLORS.text,fontSize:13}}>{label}</Text>
    </Pressable>;
  };
  return <ParameterSheet title="图片操作" onClose={close}>
    <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
      <MediaPreview compact version={version} label="当前版本" style={{width:52,aspectRatio:1,borderRadius:9}}/>
      <View style={{flex:1,gap:3}}>
        <Text style={{fontSize:14,fontWeight:'600',color:COLORS.text}}>版本 {version.versionNo}{width&&height?'   ·   '+width+' × '+height:''}</Text>
        <Text selectable style={{fontSize:12,color:COLORS.textMuted}}>Seed {seed??'未记录'}</Text>
      </View>
    </View>
    <View style={{gap:8}}>
      <View style={{flexDirection:'row',gap:8}}>{action('image','以此图生成',generate)}{action('edit','局部重绘',paint)}</View>
      <View style={{flexDirection:'row',gap:8}}>{action('add_photo_alternate','用作精确参考',precise)}{action('movie_filter','制作视频',video)}</View>
      {!precise?<Text style={{fontSize:12,color:COLORS.textMuted}}>精确参考需要 V5 模型，且不能与局部重绘同时使用。</Text>:null}
    </View>
    <View>
      <SettingRow icon="info" label="图片信息与参数" onPress={info}/>
      {compare?<SettingRow icon="list_alt" label="比较版本" onPress={compare}/>:null}
      <SettingRow icon="grid_view" label="查看素材" onPress={asset}/>
      <SettingRow icon="content_copy" label="复制为新草稿" disabled={busy||!source} onPress={()=>void copy()}/>
      {error||!source?<Text accessibilityLiveRegion="polite" style={{fontSize:12,color:COLORS.textMuted}}>{error||(source===undefined?'读取草稿中…':'此版本没有可复制的生成草稿')}</Text>:null}
    </View>
  </ParameterSheet>;
}

export function UpscaleButton({selected,disabled,onPress}:{selected:boolean;disabled:boolean;onPress:Action}){
  const dense=useDenseToolControls();
  const size=dense?40:48;
  return <Pressable accessibilityRole="button" accessibilityLabel="清晰放大 2×" accessibilityState={{selected,disabled}} disabled={disabled}
    hitSlop={dense?3:5} onPress={onPress} style={({pressed})=>({width:size,minHeight:size,borderRadius:10,justifyContent:'center',alignItems:'center',
      opacity:disabled?0.4:1,backgroundColor:selected?COLORS.primarySoft:pressed?COLORS.surfaceRaised:'transparent'})}>
    <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4} style={{color:selected?COLORS.primary:COLORS.textMuted,fontSize:13,fontWeight:'600'}}>2×</Text>
  </Pressable>;
}
