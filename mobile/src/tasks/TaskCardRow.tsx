import {TaskOutputThumbnail} from './TaskOutputThumbnail';
import { TaskRecoveryNotice } from './TaskRecoveryNotice';
import { userFacingError } from '../media/mediaValidation';
import { memo, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, LayoutAnimation, AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../ui/icons';
import { COLORS, SPACING } from '../ui/theme';
import { exportStatusLabel } from '../gallery/presentation';
import { formatDownloadStatus, formatTaskCreatedAt, formatTaskStatus, getTaskTiming } from './presentation';
import type { TaskCard } from './taskCard';
import { DownloadNetworkHelp } from './DownloadNetworkHelp';
export const TaskCardRow = memo(function TaskCardRow({ compact=false, item, busy, archived, onArchive, onReplace, onSettings, onRefresh, onDownload, onExport, onRemove, onOpen, onCancel, onCancelMedia }: {
 compact?:boolean; onSettings?(): void; onRefresh?(): void;
 archived?: boolean; onArchive?(id: string, archived: boolean): void; onReplace?(id: string): void;
 onCancel?(id: string): void; onCancelMedia?(id: string, kind: 'ARTIFACT_DOWNLOAD' | 'EXPORT'): void;
 item: TaskCard; busy: boolean; onDownload(item: TaskCard): void; onExport(item: TaskCard): void; onRemove(id: string): void; onOpen(id: string): void;
}) { const [expanded,setExpanded]=useState(false); const [reducedMotion,setReducedMotion]=useState(true); useEffect(()=>{let active=true;void AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(active)setReducedMotion(v);});const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',setReducedMotion);return()=>{active=false;sub.remove();};},[]); const toggle=()=>{if(!reducedMotion)LayoutAnimation.configureNext({duration:180,update:{type:LayoutAnimation.Types.easeInEaseOut},create:{type:LayoutAnimation.Types.easeInEaseOut,property:LayoutAnimation.Properties.opacity},delete:{type:LayoutAnimation.Types.easeInEaseOut,property:LayoutAnimation.Properties.opacity}});setExpanded(v=>!v);}; const imageTask = item.adapterId === 'novelai-image'; const exportLabel = item.compatibilityState && item.compatibilityState !== 'SUCCEEDED' && item.exportState === 'EXPORTED' ? '原件已保存到相册' : exportStatusLabel(item); const terminalSuccess = item.status === 'SUCCESS' || item.status === 'PARTIAL_SUCCESS';
  const mediaFailure = terminalSuccess && !imageTask
    ? item.downloadState === 'DOWNLOAD_FAILED' ? '下载失败' : item.exportState === 'EXPORT_FAILED' ? '保存失败' : undefined
    : undefined;
  const imageUnknown = imageTask && item.status==='UNKNOWN';
  const generationLabel = imageUnknown?'未收到结果':item.status === 'SUCCESS' ? '生成完成' : formatTaskStatus(item.status);
  const statusLabel = mediaFailure
    ? item.status === 'PARTIAL_SUCCESS' ? `${generationLabel} · ${mediaFailure}` : mediaFailure
    : generationLabel;
  const statusStyle = imageUnknown || mediaFailure || item.status === 'FAILED' ? styles.failure
    : item.status === 'SUCCESS' ? styles.success : item.status === 'RUNNING' ? styles.running : undefined;
  const compatibilityFailed = item.downloadState === 'DOWNLOAD_FAILED' && Boolean(item.downloadError?.startsWith('ARTIFACT_COMPATIBILITY_')); const needsExport = (item.downloadState === 'DOWNLOADED' || compatibilityFailed) && item.exportState !== 'EXPORTED'; const exportActionLabel = compatibilityFailed ? '保存原件到系统相册' : item.exportState === 'EXPORT_FAILED' ? '重试保存到系统相册' : '保存到系统相册'; const mediaBusy = busy || item.downloadState === 'ENQUEUED' || item.downloadState === 'DOWNLOADING' || item.exportState === 'QUEUED' || item.exportState === 'EXPORTING'; const removeDisabled = mediaBusy || ['QUEUED','RUNNING','UNKNOWN'].includes(item.status); const summary=compact?<View style={styles.summary}>
    <View style={styles.summaryTop}><Text style={styles.kind}>{imageTask?'图片生成':'视频生成'} · {formatTaskCreatedAt(item.createdAt)}</Text><Text style={[styles.status,statusStyle]}>{statusLabel}</Text></View>
    <View style={styles.summaryMain}><Pressable accessibilityRole="button" accessibilityLabel={terminalSuccess?'查看创作结果':'查看任务详情'} onPress={()=>onOpen(item.id)} style={styles.resultLink}>
      <TaskOutputThumbnail id={item.id} updatedAt={item.updatedAt} thumbnailUrl={item.thumbnailUrl} video={!imageTask}/><View style={{flex:1,gap:4}}><Text style={styles.summaryPrompt} numberOfLines={2}>{item.prompt||'未命名创作'}</Text><Text numberOfLines={1} style={styles.kind}>{imageTask?'图片':[item.resolution,item.duration?item.duration+' 秒':''].filter(Boolean).join(' · ')}{!imageTask&&item.exportState==='EXPORTED'?' · 已存相册':''}</Text><TaskTiming task={imageUnknown?{...item,status:'FAILED'}:item} compact/></View>
    </Pressable><View><Pressable accessibilityRole="button" accessibilityState={{expanded}} accessibilityLabel={expanded?'收起任务操作':'展开任务操作'} onPress={toggle} style={styles.more}><AppIcon name={expanded?'close':'more_horiz'} size={20}/></Pressable>
    {mediaFailure?<Pressable accessibilityRole="button" accessibilityLabel="处理失败任务" disabled={mediaBusy} onPress={()=>item.downloadState==='DOWNLOAD_FAILED'?onOpen(item.id):onExport(item)} style={styles.more}><AppIcon name="refresh" size={20} color={COLORS.danger}/></Pressable>:null}</View></View>
    {item.downloadState==='DOWNLOADING'?<View accessibilityRole="progressbar" accessibilityLabel="下载进度" accessibilityValue={{min:0,max:100,now:Math.round(Math.max(0,Math.min(1,item.downloadProgress??0))*100)}} style={styles.progress}><View style={{height:3,backgroundColor:COLORS.primary,width:`${Math.max(0,Math.min(1,item.downloadProgress??0))*100}%`}}/></View>:null}
    {item.downloadState==='DOWNLOADING'||item.exportState==='EXPORTING'||item.exportState==='QUEUED'?<Text style={styles.kind}>{item.downloadState==='DOWNLOADING'?formatDownloadStatus(item.downloadState,item.downloadProgress):'正在保存到相册'}</Text>:null}
  </View>:null;
 return <View style={compact?styles.compactCard:styles.card}>{summary}{!compact||expanded?<View style={compact?styles.expandedBody:undefined}>{!compact?<><View style={styles.header}><Text numberOfLines={1} style={styles.id}>{'任务 · ' + item.id.slice(-8)}</Text><Text style={[styles.status, statusStyle]}>{statusLabel}</Text></View><Text numberOfLines={2} style={styles.prompt}>{item.prompt || '暂无 Prompt'}</Text><Text style={styles.meta}>{imageTask ? '图片' : `${item.resolution} · ${item.duration}s`}</Text><TaskTiming task={imageUnknown?{...item,status:'FAILED'}:item} /></>:null}{imageTask && terminalSuccess ? compact?null:<View style={styles.downloadRow}><Text style={styles.downloadText}>图片会自动保存为素材版本，可在创作结果中预览和保存。</Text><Pressable accessibilityRole="button" accessibilityLabel="查看创作结果" onPress={() => onOpen(item.id)} style={({ pressed }) => [styles.action, pressed && styles.pressed]}><Text style={styles.actionText}>查看创作结果</Text></Pressable></View> : item.downloadState && terminalSuccess ? <View style={[styles.downloadRow,compact&&{marginTop:0,borderTopWidth:0,paddingTop:10}]}><Text style={styles.downloadText}>{item.downloadState === 'DOWNLOADED' ? (exportLabel || '已下载到应用') : item.downloadState === 'DOWNLOAD_FAILED' ? [userFacingError(item.downloadError) || '下载失败', compatibilityFailed && item.exportState === 'EXPORTED' ? '原件已保存到系统相册' : ''].filter(Boolean).join('；') : formatDownloadStatus(item.downloadState, item.downloadProgress)}</Text>{item.downloadState !== 'DOWNLOADED' && item.downloadError !== 'ARTIFACT_MEDIA_UNSUPPORTED' && <Pressable accessibilityRole="button" accessibilityLabel={item.downloadState === 'DOWNLOAD_FAILED' ? '重试下载' : '下载视频'} accessibilityState={{ disabled: mediaBusy, busy: mediaBusy }} disabled={mediaBusy} onPress={() => void onDownload(item)} style={({ pressed }) => [styles.action, pressed && styles.pressed, mediaBusy && styles.disabled]}><AppIcon name={item.downloadState === 'DOWNLOAD_FAILED' ? 'refresh' : 'download'} size={17} color={COLORS.primaryActive} />{(item.downloadState === 'DOWNLOADING' || item.downloadState === 'ENQUEUED') ? <ActivityIndicator size="small" /> : null}<Text style={styles.actionText}>{item.downloadState === 'DOWNLOAD_FAILED' ? '重试' : item.downloadState === 'DOWNLOADING' ? '下载中' : item.downloadState === 'ENQUEUED' ? '等待下载' : '下载'}</Text></Pressable>}{needsExport && <Pressable accessibilityRole="button" accessibilityLabel={exportActionLabel} accessibilityState={{ disabled: mediaBusy, busy: mediaBusy }} disabled={mediaBusy} onPress={() => void onExport(item)} style={({ pressed }) => [styles.action, pressed && styles.pressed, mediaBusy && styles.disabled]}><AppIcon name={item.exportState === 'EXPORT_FAILED' ? 'refresh' : 'download'} size={17} color={COLORS.primaryActive} /><Text style={styles.actionText}>{compatibilityFailed ? '保存原件' : item.exportState === 'EXPORT_FAILED' ? '重试保存' : '保存到相册'}</Text></Pressable>}</View> : null}{!compact && item.downloadState === 'DOWNLOADING' && item.downloadProgress != null && Number.isFinite(item.downloadProgress) ? <View accessibilityRole="progressbar" accessibilityLabel="下载进度" accessibilityValue={{ min: 0, max: 100, now: Math.round(Math.max(0, Math.min(1, item.downloadProgress)) * 100) }} style={{ height: 6, marginTop: 8, borderRadius: 3, backgroundColor: COLORS.border }}><View style={{ height: 6, borderRadius: 3, backgroundColor: COLORS.primaryActive, width: `${Math.max(0, Math.min(1, item.downloadProgress)) * 100}%` }} /></View> : null}{item.canCancel && onCancel ? <Pressable accessibilityLabel="取消本地排队" accessibilityRole="button" disabled={busy} style={({ pressed }) => [styles.secondaryAction, pressed && styles.pressed, busy && styles.disabled]} onPress={() => Alert.alert('取消本地排队？', '仅尚未提交到服务端的任务可以取消。', [{ text: '保留' }, { text: '确认取消', onPress: () => onCancel(item.id) }])}><Text style={styles.secondaryText}>取消本地排队</Text></Pressable> : item.status === 'QUEUED' || item.status === 'RUNNING' ? <Text style={styles.meta}>提交已开始或服务端已受理，当前无法取消生成</Text> : null}
{item.syncError && !['QUEUED', 'RUNNING', 'UNKNOWN'].includes(item.status) ? <Text style={styles.syncError}>{userFacingError(item.syncError)}</Text> : null}<TaskRecoveryNotice item={item} busy={busy} onSettings={onSettings} onRefresh={onRefresh} onReplace={onReplace} />
{onArchive ? <Pressable accessibilityRole="button" accessibilityLabel={archived ? '恢复任务' : '归档任务'} disabled={busy} accessibilityState={{ disabled: busy }} style={({ pressed }) => [styles.secondaryAction, pressed && styles.pressed, busy && styles.disabled]} onPress={() => archived ? onArchive(item.id, false) : Alert.alert('归档任务？', '任务将移到已归档，后台继续追踪和收取结果；可随时恢复。', [{ text: '取消' }, { text: '归档', onPress: () => onArchive(item.id, true) }])}><Text style={styles.actionText}>{archived ? '恢复任务' : '归档任务'}</Text></Pressable> : null}
{item.downloadState === 'DOWNLOAD_FAILED' ? <DownloadNetworkHelp error={item.downloadError} /> : null}{onCancelMedia && (item.downloadState === 'ENQUEUED' || item.downloadState === 'DOWNLOADING' || item.exportState === 'QUEUED') ? <Pressable accessibilityRole="button" disabled={busy} style={({ pressed }) => [styles.secondaryAction, pressed && styles.pressed, busy && styles.disabled]} onPress={() => onCancelMedia(item.id, item.downloadState === 'ENQUEUED' || item.downloadState === 'DOWNLOADING' ? 'ARTIFACT_DOWNLOAD' : 'EXPORT')}><Text style={styles.secondaryText}>{item.downloadState === 'ENQUEUED' || item.downloadState === 'DOWNLOADING' ? '取消下载' : '取消待保存'}</Text></Pressable> : null}<View style={[styles.footer,compact&&{marginTop:0,borderTopWidth:0,paddingTop:10}]}>{!compact?<Pressable accessibilityRole="button" accessibilityLabel="查看任务详情" onPress={() => onOpen(item.id)} style={({ pressed }) => [styles.details, pressed && styles.pressed]}><Text style={styles.actionText}>{imageTask&&terminalSuccess?'查看结果 ›':'查看详情 ›'}</Text></Pressable>:null}<Pressable accessibilityRole="button" accessibilityLabel="移除任务记录" accessibilityState={{ disabled: removeDisabled }} disabled={removeDisabled} onPress={() => Alert.alert('移除任务', '从任务列表移除此记录。关联的创作草稿、成果与消费记录会保留；未关联创作的任务会清理应用内副本。系统相册内容会保留。', [{ text: '取消' }, { text: '移除', style: 'destructive', onPress: () => void onRemove(item.id) }])} style={({ pressed }) => [styles.remove, pressed && styles.pressed, removeDisabled && styles.disabled]}><Text style={styles.removeText}>移除记录</Text></Pressable></View></View>:null}</View>; });
export const TaskTiming = memo(function TaskTiming({ task,compact=false }: { task: Parameters<typeof getTaskTiming>[0];compact?:boolean }) {
  const active = task.status === 'QUEUED' || task.status === 'RUNNING' || task.status === 'UNKNOWN';
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  const timing = useMemo(() => getTaskTiming(task, now), [task, now]);
  return <View style={[styles.timing,compact&&{marginTop:0,columnGap:10,rowGap:2}]}>{!compact?<Text style={styles.timingText}>创建 {formatTaskCreatedAt(task.createdAt)}</Text>:null}<Text style={styles.timingText}>排队 {timing.queued}</Text><Text style={styles.timingText}>执行 {timing.running}</Text></View>;
});


const styles = StyleSheet.create({
  summary:{padding:12,gap:8},
  summaryTop:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'},
  summaryMain:{flexDirection:'row',alignItems:'center',gap:4},
  resultLink:{flex:1,flexDirection:'row',alignItems:'center',gap:10},
  summaryPrompt:{fontSize:14,lineHeight:20,fontWeight:'500',color:COLORS.text},
  kind:{fontSize:11,lineHeight:16,color:COLORS.textMuted},
  more:{width:44,height:44,alignItems:'center',justifyContent:'center'},
  progress:{height:3,backgroundColor:COLORS.border,borderRadius:2,overflow:'hidden'},
  compactCard:{backgroundColor:COLORS.surface,borderRadius:10,borderWidth:0.5,borderColor:COLORS.border,overflow:'hidden'},
  expandedBody:{paddingHorizontal:12,paddingBottom:12},
  card: { backgroundColor: COLORS.surface, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, padding: SPACING.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.md },
  id: { color: COLORS.textMuted, fontSize: 12, flex: 1, fontFamily: 'monospace' },
  status: { flexShrink: 1, color: COLORS.warning, fontSize: 12, fontWeight: '700', backgroundColor: COLORS.surfaceRaised, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, overflow: 'hidden' },
  running: { color: COLORS.primaryActive, backgroundColor: COLORS.primarySoft },
  success: { color: COLORS.success, backgroundColor: COLORS.successSoft },
  failure: { color: COLORS.danger, backgroundColor: COLORS.dangerSoft },
  footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: COLORS.border },
  details: { minHeight: 48, paddingHorizontal: 14, borderRadius: 12, backgroundColor: COLORS.primarySoft, justifyContent: 'center' },
  prompt: { color: COLORS.text, marginTop: 11, fontSize: 14, lineHeight: 22 },
  meta: { color: COLORS.textSubtle, marginTop: 8, fontSize: 12, lineHeight: 19 },
  timing: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6, marginTop: 8 },
  timingText: { color: COLORS.textMuted, fontSize: 12, lineHeight: 18 },
  syncError: { color: COLORS.danger, marginTop: 10, fontSize: 13, lineHeight: 20 },
  downloadRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 13, paddingTop: 12, borderTopWidth: 1, borderTopColor: COLORS.border },
  downloadText: { color: COLORS.textMuted, fontSize: 12, lineHeight: 19, flexGrow: 1, flexShrink: 1, flexBasis: '100%' },
  action: { minHeight: 48, minWidth: 48, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: COLORS.primaryActive, backgroundColor: COLORS.primarySoft },
  actionText: { color: COLORS.primaryActive, fontSize: 12, fontWeight: '700' },
  secondaryAction: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', marginTop: 12, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.background },
  secondaryText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '600' },
  remove: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-end', paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border },
  removeText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '600' },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.45 },
});
