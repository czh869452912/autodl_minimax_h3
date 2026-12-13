import {useFallbackBack} from '../../src/navigation/useFallbackBack';
import {returnToProject} from '../../src/navigation/creativeNavigation';
import {TaskTiming} from '../../src/tasks/TaskCardRow';
import { useCallback, useState } from 'react';
import { Linking,ScrollView, Text, View,Pressable,StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { getDatabase } from '../../src/storage/databaseClient';
import { createJobRepository } from '../../src/jobs/repository';
import type { JobRecord } from '../../src/jobs/types';
import type { CreativeDraft } from '../../src/creative/drafts';
import { CreativeResults, creativeJobLabel } from '../../src/creative/CreativeResults';
import { creativeUI as s } from '../../src/creative/creativeUI';
import { CompactWorkbench, IconAction, TextAction as ListAction } from '../../src/creative/WorkbenchUI';
import {COLORS} from '../../src/ui/theme';
import {AppIcon} from '../../src/ui/icons';
import { getTaskServices } from '../../src/tasks/taskServices';
import { imageFailureMessage,taskProviderPresentation } from '../../src/tasks/providerPresentation';

export default function CreativeTask() {
  const { id, projectId, planId, returnToWorkbench } = useLocalSearchParams<{ id: string; projectId?:string;planId?:string;returnToWorkbench?:string }>();
  const router = useRouter();
  useFallbackBack(()=>router.replace('/(tabs)/tasks'));
  const [job, setJob] = useState<JobRecord>();
  const [draft, setDraft] = useState<CreativeDraft | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [expanded,setExpanded]=useState(false);
  const [busy,setBusy]=useState(false);
  const provider=taskProviderPresentation(job?.adapterId);
  useFocusEffect(useCallback(() => {
    let active = true,reading=false;setJob(undefined);setDraft(null);setError('');setNotice('');
    const load = async () => {
      if(reading)return;reading=true;
      try{const db = getDatabase(); const job = await createJobRepository(db).get(id);
      const draft = await db.getFirstAsync<CreativeDraft>('SELECT * FROM creative_generation_drafts WHERE job_id=?', id);

      if (active&&db===getDatabase()) { setJob(job); setDraft(draft); setError(job ? '' : '未找到此任务，原记录可能已移除'); }}finally{reading=false;}
    };
    void load().catch(() => {if(active)setError('读取任务失败');});
    const timer = setInterval(() => void load().catch(() => undefined), 2500);
    return () => { active = false; clearInterval(timer); };
  }, [id]));
  const image=job?.adapterId==='novelai-image'||draft?.provider_id==='novelai';
  const uncertain=image&&job?.status==='UNKNOWN';
  const complete=job?.status==='SUCCEEDED'||job?.status==='PARTIAL_SUCCEEDED';
  const reason=job?.lastError??job?.error;
  const failure=uncertain||job?.status==='FAILED';
  const status=uncertain?'未收到结果':job?.status==='FAILED'?'生成失败':job?creativeJobLabel(job.status):'';
  const review=!image&&job?.status==='UNKNOWN';
  const back=()=>router.canGoBack()?router.back():router.replace('/(tabs)/tasks');
  const openDraft=()=>{
    if(!draft)return;
    if(returnToWorkbench==='1'&&router.canGoBack()){router.back();return;}
    router.push({pathname:image?'/image-draft/[id]':'/creative-draft/[id]',params:{id:draft.id}});
  };
  const rawPrompt=job?.inputSnapshot?.prompt??job?.inputSnapshot?.input;
  let prompt=typeof rawPrompt==='string'?rawPrompt:'';
  if(draft?.input_json){
    try{const input=JSON.parse(draft.input_json);const value=input.prompt??input.values?.prompt;if(typeof value==='string')prompt=value;}catch{/* Fall back to the job snapshot. */}
  }
  return <CompactWorkbench><SafeAreaView style={s.screen}>
    <View style={t.header}>
      <IconAction label="返回" icon="arrow_back" onPress={back}/>
      <Text style={[t.title,{flex:1}]}>{job?(image?'图片生成':'视频生成'):'生成任务'}</Text>
      <Text accessibilityLiveRegion="polite" style={[t.meta,{color:failure?COLORS.danger:COLORS.primaryActive}]}>{status}</Text>
    </View>
    <ScrollView contentContainerStyle={t.content}>
      {job?<View style={t.group}>
        {failure||review||reason&&!complete?<View style={t.warning}>
          <Text style={t.body}>{image?imageFailureMessage(job.status,reason?.code,reason?.message):review?provider.reviewHint:reason?.message||'任务未完成'}</Text>
          {review&&provider.reviewUrl?<ListAction label={'打开 '+provider.name+' 核查'} onPress={()=>void Linking.openURL(provider.reviewUrl!).catch(()=>setError('无法打开服务商页面'))}/>:null}
          {/CREDENTIAL|AUTH|401|403/.test(reason?.code??'')?<ListAction label="管理创作账号" onPress={()=>router.push({pathname:'/settings-panel',params:{section:'accounts'}})}/>:null}
        </View>:null}
        {draft?.target_asset_id?<CreativeResults key={id} draft={draft} taskDetail onlyJob host="task"/>:null}
        {!image&&job.providerHandle&&!complete&&!failure&&job.status!=='CANCELLED'?<ListAction label={review?'查询原任务状态':'同步任务状态'} disabled={busy} onPress={()=>{
          setBusy(true);void getTaskServices().taskCommandService.requestRefresh({maintenance:'force-next-slice'}).then(()=>setNotice('已请求同步任务状态')).catch(e=>setError(e.message)).finally(()=>setBusy(false));
        }}/>:null}
        {notice?<Text style={t.meta}>{notice}</Text>:null}
        {prompt?<View style={t.section}>
          <Pressable style={t.row} accessibilityRole="button" accessibilityLabel="提示词" accessibilityState={{expanded}} onPress={()=>setExpanded(!expanded)}>
            <Text style={t.heading}>提示词</Text><AppIcon name={expanded?'expand_less':'expand_more'} size={18}/>
          </Pressable>
          <Text style={t.body} selectable numberOfLines={expanded?undefined:3}>{prompt}</Text>
        </View>:null}
        <View style={t.section}>
          <View style={t.row}><Text style={t.heading}>{provider.name}</Text><Text style={t.meta}>{new Date(job.createdAt).toLocaleString()}</Text></View>
          <TaskTiming compact task={{...job,status:uncertain?'FAILED':job.status==='SUCCEEDED'?'SUCCESS':job.status==='PARTIAL_SUCCEEDED'?'PARTIAL_SUCCESS':['FAILED','CANCELLED','UNKNOWN','RUNNING'].includes(job.status)?job.status as 'FAILED'|'CANCELLED'|'UNKNOWN'|'RUNNING':'QUEUED'}}/>
          {!image&&job.providerHandle?.providerJobId?<Text selectable style={t.meta}>任务 ID  {String(job.providerHandle.providerJobId)}</Text>:null}
        </View>
        {projectId&&planId?<ListAction label="返回来源计划" onPress={()=>void returnToProject(router,{projectId,planId}).catch(()=>setError('来源项目读取失败'))}/>:null}
      </View>:!error?<Text style={t.meta}>读取任务…</Text>:null}
      {error?<Text accessibilityRole="alert" style={s.error}>{error}</Text>:null}
    </ScrollView>
    {draft?<View style={t.footer}>
      <Pressable accessibilityRole="button" accessibilityLabel={returnToWorkbench==='1'?'返回创作页':failure?'调整后再生成':'继续创作'} onPress={openDraft} style={t.primary}>
        <AppIcon name="edit" size={17} color={COLORS.onPrimary}/>
        <Text style={t.primaryLabel}>{returnToWorkbench==='1'?'返回创作页':failure?'调整后再生成':'继续创作'}</Text>
      </Pressable>
    </View>:null}
  </SafeAreaView></CompactWorkbench>;
}
const t=StyleSheet.create({
  header:{flexDirection:'row',alignItems:'center',gap:4,paddingLeft:4,paddingRight:16,minHeight:46},
  title:{fontSize:16,fontWeight:'600',color:COLORS.text},
  heading:{fontSize:14,fontWeight:'600',color:COLORS.text},
  content:{width:'100%',maxWidth:740,alignSelf:'center',padding:14,paddingTop:4,paddingBottom:24},
  group:{gap:14},warning:{borderRadius:10,padding:12,backgroundColor:COLORS.surfaceRaised},
  section:{borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:COLORS.border,paddingTop:4},
  row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',minHeight:38},
  body:{fontSize:13,lineHeight:20,color:COLORS.text},
  meta:{fontSize:12,lineHeight:18,color:COLORS.textMuted},
  footer:{paddingHorizontal:14,paddingVertical:8,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:COLORS.border},
  primary:{height:44,width:'100%',maxWidth:712,alignSelf:'center',borderRadius:10,backgroundColor:COLORS.primary,flexDirection:'row',gap:8,alignItems:'center',justifyContent:'center'},
  primaryLabel:{color:COLORS.onPrimary,fontWeight:'600',fontSize:14},
});
