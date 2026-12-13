import {PreciseReferences} from './PreciseReferences';
import {applyMask,baseImage,imageIssue,imageMode} from './imageReferenceState';
import {ImageReferencePanel} from './ImageReferencePanel';
import {DenseToolControls, WorkspaceDensity} from '../ui/WorkspaceDensity';
import {generationReadiness} from './generationReadiness';
import {creativeAccounts} from './accountRuntime';
import {createId} from '../ids';
import {useKeyboardVisible} from '../ui/useKeyboardVisible';
import {NOVELAI_UPSCALE_MAX_INPUT_PIXELS} from './novelAiUpscale';
import {estimateAnlas} from './anlasEstimate';
import type {NovelAiUsage} from './novelAiUsage';
import {TagSuggestionBar,TagCompletionProvider} from './TagCompletionProvider';
import { KeyboardSurface, KeyboardAwareScrollView as ScrollView } from '../ui/KeyboardSurface';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Image, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { useRouter, useFocusEffect } from 'expo-router';
import { useNavigation, usePreventRemove } from 'expo-router/react-navigation';
import { SafeAreaView } from 'react-native-safe-area-context';
import { creativeService, importCreativeImage } from './runtime';
import { defaultNovelAiDraft, novelAiDraftInput, novelAiModelName, type NovelAiDraftInput } from './novelAiProtocol';
import { prepareCreativeImage, confirmCreativeImage } from './novelAiRuntime';
import { prepareImageEnhancement, createImageProcessingDraft } from './imageProcessing';
import { persistImageWorkbenchInput } from './imageWorkbenchSession';
import { rememberWorkbenchDraft, workbenchResultDraft } from './workbenchSessions';
import { PromptAssistSheet } from './PromptAssistSheet';
import { WorkbenchScope } from './WorkbenchScope';
import { creativeError } from './creativeError';
import { useDraftSync } from './useDraftSync';
import { useWorkbenchJobPending } from './useWorkbenchJobPending';
import { CreativeResults } from './CreativeResults';
import { CreativeAssetPicker } from './CreativeAssetPicker';
import { NovelAiPromptEditor } from './NovelAiPromptEditor';
import { NovelAiSettings } from './NovelAiSettings';
import { NovelAiUsageBar } from './NovelAiUsageBar';
import {ImageEditorDrawer} from './ImageEditorDrawer';
import {NovelAiImageImport} from './NovelAiImageImport';
import type {NativeImageAsset} from '../native/imagePicker';
import { imageWorkbenchLayout } from './imageWorkbenchLayout';
import { MaskCanvas } from './NovelAiMaskEditor';
import { NovelAiEnhancePanel } from './NovelAiEnhancePanel';
import type { CreativeDraft } from './drafts';
import type { AssetVersion } from './types';
import { pickImagesFromGallery } from '../native/imagePicker';
import { COLORS } from '../ui/theme';
import { CompactWorkbench, IconAction, ParameterSheet, SectionHeading, SegmentedChoices, TextAction, useWorkbenchLeave } from './WorkbenchUI';
import { creativeUI as s } from './creativeUI';

const normalInput=(input:NovelAiDraftInput):NovelAiDraftInput=>input.enhancement || input.enhance
  ? {...input,action:'generate',enhance:false,enhancement:null,sourceVersionId:null,maskVersionId:null,maskStrokes:[]}:input;

export function ImageDraftScreen({id,embedded=false}:{id:string;embedded?:boolean}) { return <TagCompletionProvider docked><CompactWorkbench><ImageCanvas initialId={id} embedded={embedded} /></CompactWorkbench></TagCompletionProvider>; }

function ImageCanvas({initialId,embedded}:{initialId:string;embedded:boolean}) {
  const [connected,setConnected]=useState<boolean>();
  useFocusEffect(useCallback(()=>{let active=true;void creativeAccounts().list().then(rows=>{if(active)setConnected(rows.some(row=>row.provider_id==='novelai'));}).catch(()=>{if(active)setConnected(false);});return()=>{active=false;};},[]));
  const [pricingUsage,setPricingUsage]=useState<NovelAiUsage>();
  const [pricingClock,setPricingClock]=useState(Date.now());
  useEffect(()=>{const timer=setInterval(()=>setPricingClock(Date.now()),15000);return()=>clearInterval(timer);},[]);
  const window=useWindowDimensions();
  const keyboardVisible=useKeyboardVisible();
  const [bounds,setBounds]=useState({width:window.width,height:window.height*0.65});
  const layout=imageWorkbenchLayout(bounds.width,bounds.height,window.fontScale);
  const [historyOpen,setHistoryOpen]=useState(false);
  const [canvasHeight,setCanvasHeight]=useState<number>();
  const [importing,setImporting]=useState<NativeImageAsset>();
  const router=useRouter(),navigation=useNavigation();
  const [id,setId]=useState(initialId),[draft,setDraft]=useState<CreativeDraft>(),[input,setInput]=useState<NovelAiDraftInput>(),[baseline,setBaseline]=useState('');
  const [busy,setBusy]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(''),[jobStatus,setJobStatus]=useState('');
  const [editor,setEditor]=useState<string>(),[settings,setSettings]=useState(false),[picking,setPicking]=useState<'source'|'mask'|'precise'>();
  const [painting,setPainting]=useState<{id:string;uri:string}>();
  const [chunkEditing,setChunkEditing]=useState(false);
  const [toolbarY,setToolbarY]=useState(0);
  const [saveFailed,setSaveFailed]=useState(false);
  useEffect(()=>{
    if(!error||saveFailed)return;
    const timer=setTimeout(()=>setError(''),5200);
    return ()=>clearTimeout(timer);
  },[error,saveFailed]);
  const [currentVersion,setCurrentVersion]=useState<AssetVersion>();
  const [resultDraft,setResultDraft]=useState<CreativeDraft>(),[assist,setAssist]=useState(false),[undoInput,setUndoInput]=useState<Partial<NovelAiDraftInput>>();
  useEffect(()=>{if(!undoInput)return;const timer=setTimeout(()=>setUndoInput(undefined),10_000);return()=>clearTimeout(timer);},[undoInput]);
  const [focusPrompt,setFocusPrompt]=useState(false);
  useEffect(()=>{if(!editor)setFocusPrompt(false);},[editor]);
  const [processing,setProcessing]=useState<'enhance'|'upscale'>(),[enhanceInput,setEnhanceInput]=useState<NovelAiDraftInput>(),[processingSource,setProcessingSource]=useState<AssetVersion>();
  const [refsRevision,setRefsRevision]=useState<string>();
  const [refs,setRefs]=useState<Array<{version_id:string;relative_path:string;state:string}>>([]);
  const lock=useRef(false),latest=useRef(input);latest.current=input;
  const dirty=Boolean(input && baseline && JSON.stringify(input)!==baseline);
  const pending=useWorkbenchJobPending((resultDraft??draft)?.job_id,jobStatus);
  const ready=generationReadiness({provider:'NovelAI',busy,pending,unknown:jobStatus==='UNKNOWN',connected,missingPrompt:processing!=='upscale'&&!(processing==='enhance'?enhanceInput:input)?.prompt.trim(),usagePending:!pricingUsage});
  const editable=Boolean(draft && !busy);
  const exitTool=useCallback(()=>{
    Keyboard.dismiss();setProcessing(undefined);setProcessingSource(undefined);setEnhanceInput(undefined);setUndoInput(undefined);
    if(draft?.state==='EDITING'){
      const stored=JSON.parse(draft.input_json);
      if(stored.enhancement || stored.enhance || stored.operation==='upscale')setBaseline(draft.input_json);
    }
  },[draft?.id,draft?.state,draft?.input_json]);
  const closePanel=useCallback(()=>{
    if(picking){setPicking(undefined);return true;}
    if(assist){Keyboard.dismiss();setAssist(false);return true;}
    if(historyOpen){Keyboard.dismiss();setHistoryOpen(false);return true;}
    if(importing){setImporting(undefined);return true;}
    if(settings){Keyboard.dismiss();setSettings(false);return true;}
    if(editor){Keyboard.dismiss();setEditor(undefined);return true;}
    if(processing){exitTool();return true;}
    return false;
  },[picking,assist,historyOpen,editor,settings,processing,exitTool,importing]);
  useFocusEffect(useCallback(()=>{const sub=BackHandler.addEventListener('hardwareBackPress',closePanel);return()=>sub.remove();},[closePanel]));
  usePreventRemove(dirty || busy || saving || Boolean(settings || processing || editor || historyOpen || assist),({data})=>{
    if(closePanel())return;
    if(lock.current){Alert.alert('操作进行中','请等待保存或提交完成。');return;}
    Alert.alert('修改尚未保存','是否放弃本次未保存修改？',[{text:'继续编辑',style:'cancel'},{text:'放弃并离开',style:'destructive',onPress:()=>navigation.dispatch(data.action)}]);
  });
  const adopt=useCallback((row:CreativeDraft)=>{setId(row.id);setDraft(row);void rememberWorkbenchDraft(row).catch(()=>undefined);},[]);
  const load=async(canApply=()=>true)=>{
    const row=await creativeService().draft(id);if(!row)throw new Error('草稿不存在');
    const raw=JSON.parse(row.input_json),parsed=novelAiDraftInput.safeParse(raw);
    const output=await workbenchResultDraft(row);
    const source=(raw.operation==='upscale' || parsed.success && parsed.data.enhancement) && row.target_asset_id?(await creativeService().versions(row.target_asset_id)).find(v=>v.id===raw.sourceVersionId):undefined;
    const sourceInput=novelAiDraftInput.safeParse(source?.recipe.input);
    if(canApply()) {
      adopt(row);setResultDraft(output);
      const next=parsed.success?normalInput(parsed.data):sourceInput.success?normalInput(sourceInput.data):latest.current??defaultNovelAiDraft;
      setInput(next);setBaseline(JSON.stringify(next));
      if(row.state==='EDITING' && parsed.success && parsed.data.enhancement){setEnhanceInput(parsed.data);setProcessingSource(source);setProcessing('enhance');}
      if(row.state==='EDITING' && raw.operation==='upscale'){if(!source)throw new Error('放大原图不存在，请从素材重新打开');setProcessingSource(source);setProcessing('upscale');}
    }
  };
  const {conflict,reload,assertCurrent}=useDraftSync(id,draft,dirty,busy || saving,load,setError);
  useEffect(()=>{let active=true;if(draft)void creativeService().draftInputs(id).then(rows=>{if(active){setRefs(rows);setRefsRevision(draft.id+'/'+draft.revision);}}).catch(()=>{if(active)setError('底图读取失败，请重新打开草稿');});return()=>{active=false;};},[id,draft?.revision]);
  const save=async()=>{
    if(lock.current || conflict || !draft || !latest.current)return false;
    if(!dirty)return true;
    lock.current=true;setSaving(true);setError('');
    const snapshot=latest.current;
    try{await assertCurrent();await persistImageWorkbenchInput(draft,snapshot,adopt,currentVersion?.id);setBaseline(JSON.stringify(snapshot));setSaveFailed(false);return true;}
    catch(e){setSaveFailed(true);setError(creativeError(e,'保存失败'));return false;}finally{lock.current=false;setSaving(false);}
  };
  useWorkbenchLeave(async()=>!lock.current && !conflict && (!dirty || await save()));
  useEffect(()=>{if(!dirty || busy || saving || error || conflict)return;const timer=setTimeout(()=>void save(),600);return()=>clearTimeout(timer);},[input,draft,dirty,busy,saving,error,conflict]);
  const update=(patch:Partial<NovelAiDraftInput>)=>{setInput(old=>old?{...old,...patch}:old);setError('');};
  const activeInput=processing==='enhance' && enhanceInput?enhanceInput:input;
  const updateActive=(patch:Partial<NovelAiDraftInput>)=>{
    if(processing==='enhance')setEnhanceInput(old=>old?{...old,...patch}:old);
    else update(patch);
  };
  const closeProcessing=exitTool;
  const closeSettings=()=>{Keyboard.dismiss();setSettings(false);};
  const openAssist=()=>{Keyboard.dismiss();setHistoryOpen(false);setSettings(false);setFocusPrompt(false);setUndoInput(undefined);setAssist(true);};
  const openEditor=(tab:string)=>{setHistoryOpen(false);setAssist(false);setSettings(false);setEditor(tab);};
  const changeHistory=useCallback((open:boolean)=>{Keyboard.dismiss();if(open){setAssist(false);setSettings(false);setEditor(undefined);}setHistoryOpen(open);},[]);
  const showVersion=useCallback((version:AssetVersion|undefined)=>{
    setCurrentVersion(version);
    const sourceId=processingSource?.id??enhanceInput?.sourceVersionId;
    // A source invalidated outside the locked viewer must never become a stale submission.
    if(processing&&sourceId&&version&&version.id!==sourceId)exitTool();
  },[processing,processingSource?.id,enhanceInput?.sourceVersionId,exitTool]);
  const [upscaleSize,setUpscaleSize]=useState<{id:string;width:number;height:number}>();
  useEffect(()=>{
    if(processing!=='upscale'||!processingSource?.relativePath)return;
    let active=true;
    const id=processingSource.id;
    Image.getSize(FileSystem.documentDirectory+processingSource.relativePath,
      (width,height)=>{if(active)setUpscaleSize({id,width,height});},
      ()=>{if(active)setUpscaleSize({id,width:0,height:0});});
    return ()=>{active=false;};
  },[processing,processingSource?.id,processingSource?.relativePath]);
  const size=processing==='upscale'&&upscaleSize?.id===processingSource?.id?upscaleSize:undefined;
  const upscaleIssue=processing!=='upscale'?undefined:!size?'正在读取原图尺寸…':!size.width||!size.height?'无法读取原图，请重新选择图片':
    size.width*size.height>NOVELAI_UPSCALE_MAX_INPUT_PIXELS?'原图超过 3,145,728 像素，请选择较小的版本':undefined;
  // Reserve a real viewport for the scroll container before the canvas takes the remaining space.
  const panelHeight=processing==='enhance'?200:upscaleIssue&&size?.width?102:74;
  const toolHeight=Math.min(Math.max(100,bounds.height*0.7),panelHeight+Math.ceil(Math.max(0,(window.fontScale||1)-1)*96));
  const showTool=!!processing&&!settings&&!editor&&!assist&&!historyOpen;
  const reuse=(patch:Partial<NovelAiDraftInput>)=>{if(!input)return;closeProcessing();setUndoInput(input);update(patch);};
  const openProcessing=useCallback(async(version:AssetVersion,operation:'enhance'|'upscale')=>{
    if(lock.current)return;lock.current=true;setBusy(true);setError('');
    try{
      Keyboard.dismiss();
      if(operation==='enhance'){
        if(processingSource?.id!==version.id||!enhanceInput)setEnhanceInput(await prepareImageEnhancement(version));
      }else setUpscaleSize(undefined);
      setAssist(false);setUndoInput(undefined);setProcessingSource(version);setProcessing(operation);setSettings(false);setEditor(undefined);setHistoryOpen(false);}
    catch(e){setError(creativeError(e,'无法打开图片工具'));}finally{lock.current=false;setBusy(false);}
  },[processingSource?.id,enhanceInput]);
  const typingPrompt=keyboardVisible&&!historyOpen&&!assist&&!settings&&
    (editor==='prompt'||editor==='negative'||editor==='characters');
  const block=activeInput&&!processing?imageIssue(activeInput,key=>{
    const file=refs.find(r=>r.version_id===key);
    return file?file.state!=='AVAILABLE':!dirty&&!saving&&!!draft&&refsRevision===draft.id+'/'+draft.revision;
  }):undefined;
  const repair=!!block&&!busy&&!pending;
  const buttonLabel=repair?block:processing==='enhance'?'增强图片':processing==='upscale'?'放大 2×':`生成 ${input?.samples??1} 张图片`;
  const disabled=!!upscaleIssue||!!conflict||saving||(!repair&&!ready.canSubmit);
  const cost=activeInput?estimateAnlas(activeInput,pricingUsage,Math.max(pricingClock,Date.now()),processing):undefined;
  const submit=async()=>{
    if(lock.current||pending||conflict||upscaleIssue)return;
    if(block){
      Keyboard.dismiss();openEditor('references');
      if(block==='切换重绘模型')setSettings(true);
      if(block==='补画蒙版'&&sourceUri&&input?.sourceVersionId)setPainting({id:input.sourceVersionId,uri:sourceUri});
      return;
    }
    if(!draft || !latest.current || !ready.canSubmit)return;
    Keyboard.dismiss();
    lock.current=true;setBusy(true);setError('');
    let requestId:string|undefined;
    try {
      await assertCurrent();
      const snapshot=latest.current;
      let requestDraft:CreativeDraft;
      if(processing==='upscale') {
        if(!processingSource)throw new Error('请重新选择要放大的图片');
        const raw=JSON.parse(draft.input_json);
        if(draft.state==='EDITING' && raw.operation==='upscale' && raw.sourceVersionId===processingSource.id)requestDraft=draft;
        else {
          const result=await createImageProcessingDraft(processingSource,'upscale',{projectId:draft.project_id??undefined,shotId:draft.shot_id??undefined});
          if(result.status!=='completed')throw new Error('无法准备放大请求');
          const row=await creativeService().draft(result.value.draftId);if(!row)throw new Error('放大草稿读取失败');requestDraft=row;adopt(row);
        }
      } else {
        const requestInput=processing==='enhance'?enhanceInput:snapshot;
        if(!requestInput)throw new Error('增强参数未准备好');
        requestDraft=await persistImageWorkbenchInput(draft,requestInput,adopt,currentVersion?.id);
      }
      // Clicking the manual action authorizes this one prepared request; no modal or reusable grant.
      requestId=requestDraft.id;
      const preview=await prepareCreativeImage(requestDraft.id);
      await confirmCreativeImage(preview);
      const submitted=await creativeService().draft(requestDraft.id);
      if(submitted){
        setResultDraft(submitted);setJobStatus('QUEUED');setProcessing(undefined);setProcessingSource(undefined);setEnhanceInput(undefined);setSettings(false);
        if(processing)await persistImageWorkbenchInput(submitted,snapshot,adopt,currentVersion?.id);
        else adopt(submitted);
      }
      setEditor(undefined);setHistoryOpen(false);setBaseline(JSON.stringify(snapshot));setJobStatus('QUEUED');setProcessing(undefined);setEnhanceInput(undefined);setSettings(false);
    } catch(e){
      setError(creativeError(e,'提交失败'));
      if(requestId)try{const row=await creativeService().draft(requestId);if(row?.state==='SUBMITTED'){adopt(row);setResultDraft(row);setJobStatus('UNKNOWN');setProcessing(undefined);setProcessingSource(undefined);setEnhanceInput(undefined);}}catch{/* Poll the original draft when storage recovers. */}
    }
    finally{lock.current=false;setBusy(false);}
  };
  const replace=(patch:Partial<NovelAiDraftInput>)=>{
    if(!input)return;
    setUndoInput(Object.fromEntries(Object.keys(patch).map(k=>[k,input[k as keyof NovelAiDraftInput]])) as Partial<NovelAiDraftInput>);update(patch);
  };
  const choose=(versionId:string,kind:'source'|'mask'|'precise')=>{
    if(!input)return;
    if(kind==='precise')replace({preciseReferences:[...input.preciseReferences??[],{versionId,type:'character&style',sameOutfit:true,strength:1}]});
    else if(kind==='source')replace(baseImage(versionId));
    else if(input.sourceVersionId)replace(applyMask(input,input.sourceVersionId,[],versionId));
  };
  const importImage=async(kind:'source'|'mask'|'precise'|'metadata')=>{
    if(lock.current||!editable)return;
    lock.current=true;setBusy(true);
    try{
      const [image]=await pickImagesFromGallery(1);
      if(!image)return;
      if(kind==='metadata'){setImporting(image);return;}
      const result=await importCreativeImage(image,draft?.project_id??undefined);
      if(result.status!=='completed')throw new Error('图片导入失败，请重新选择');
      choose(result.value.versionId,kind);
    }catch(e){setError(creativeError(e,'图片导入失败'));}finally{lock.current=false;setBusy(false);}
  };
  const uriFor=(id?:string|null)=>{
    const file=refs.find(r=>r.version_id===id);
    return file?.state==='AVAILABLE'&&file.relative_path?FileSystem.documentDirectory+file.relative_path:undefined;
  };
  const sourceUri=input?.action!=='generate'?uriFor(input?.sourceVersionId):undefined;
  const references=input?<ImageReferencePanel input={input} sourceUri={sourceUri} maskUri={uriFor(input.maskVersionId)}
    change={update} replace={replace} editable={editable&&!saving}
    settings={()=>setSettings(true)} gallery={kind=>void importImage(kind)} library={mask=>setPicking(mask?'mask':'source')}
    current={currentVersion?.state==='AVAILABLE'&&currentVersion.id!==input.sourceVersionId?()=>choose(currentVersion.id,'source'):undefined}
    paint={()=>{if(sourceUri&&input.sourceVersionId)setPainting({id:input.sourceVersionId,uri:sourceUri});}}>
    <PreciseReferences input={input} files={refs} editable={editable&&!saving} onLibrary={()=>setPicking('precise')} onGallery={()=>void importImage('precise')} onChange={preciseReferences=>replace({preciseReferences})}/>
  </ImageReferencePanel>:null;
  return <WorkspaceDensity.Provider value><DenseToolControls.Provider value><SafeAreaView edges={embedded?[]:['top','bottom','left','right']} style={s.screen}><KeyboardSurface style={{flex:1}}>
    {!embedded?<View style={c.header}><IconAction label="返回" icon="arrow_back" disabled={busy || saving} onPress={()=>{if(!closePanel())router.canGoBack()?router.back():router.replace('/(tabs)/create');}} /><Text style={c.headerTitle}>图片创作</Text><Text numberOfLines={1} style={c.caption}>{activeInput?novelAiModelName(activeInput.model):'读取中…'}</Text><IconAction label="创作账号" icon="key" onPress={()=>router.push({pathname:'/settings-panel',params:{section:'accounts',requestId:createId(),surface:'image-draft',draftId:id}})} /></View>:null}
    {conflict?<View style={c.notice}><Text style={s.error}>草稿已在其他入口更新，本页输入已保留。</Text><TextAction label="载入最新草稿" disabled={busy || saving} onPress={()=>Alert.alert('载入最新草稿','这会放弃本页尚未保存的修改。',[{text:'保留本页',style:'cancel'},{text:'载入最新',onPress:()=>void reload().catch(e=>setError(creativeError(e)))}])} /></View>:null}
    <WorkbenchScope draft={draft} />
    <View style={keyboardVisible?{display:'none'}:undefined}><NovelAiUsageBar onUsage={setPricingUsage} inline refreshKey={`${(resultDraft??draft)?.job_id??''}:${['SUCCEEDED','PARTIAL_SUCCEEDED','FAILED','CANCELLED','UNKNOWN'].includes(jobStatus)?jobStatus:''}`} /></View>
    <View onLayout={event=>{setBounds(event.nativeEvent.layout);if(!Keyboard.isVisible()&&!TextInput.State.currentlyFocusedInput())setCanvasHeight(event.nativeEvent.layout.height);}} style={{flex:1,minHeight:0,overflow:'hidden',flexDirection:processing&&layout.sideBySide?'row':'column'}}>
      <View testID="image-workbench-canvas" style={assist&&!layout.sideBySide&&!keyboardVisible?{height:bounds.height*0.40}:showTool?{position:'absolute',left:0,top:0,right:layout.sideBySide?layout.panelWidth:0,bottom:layout.sideBySide?0:toolHeight}:historyOpen||processing?{flex:1,minHeight:0,minWidth:0}:{height:canvasHeight??bounds.height,minWidth:0,paddingBottom:60}}>{draft?<CreativeResults draft={resultDraft??draft} activeTool={processing} pinnedVersion={processing?processingSource:undefined} initialVersionId={processing&&!processingSource?enhanceInput?.sourceVersionId??undefined:undefined} canvas disabled={busy || saving || pending} onCurrentVersion={showVersion} onJobStatus={setJobStatus} onEnhance={version=>void openProcessing(version,'enhance')} onUpscale={version=>void openProcessing(version,'upscale')} onPrecise={editable&&input?.model.startsWith('nai-diffusion-5')&&input.action!=='infill'?version=>{closeProcessing();choose(version.id,'precise');openEditor('references');}:undefined} onReuse={editable?reuse:undefined} onUseImage={editable?((version,action)=>{
        if(action==='infill'){
          if(input?.model==='nai-diffusion-5-curated'){setError('局部重绘需要切换到 V5 Full');return;}
          if(version.relativePath)setPainting({id:version.id,uri:FileSystem.documentDirectory+version.relativePath});
          return;
        }
        closeProcessing();choose(version.id,'source');openEditor('references');
      }):undefined} historyVisible={historyOpen} onHistoryVisibilityChange={changeHistory} />:null}</View>
      {activeInput && !historyOpen && (!processing||editor||settings||assist)?<ImageEditorDrawer halfRatio={assist?0.60:0.70} fill={settings||keyboardVisible||assist&&layout.sideBySide} expanded={Boolean(settings||editor||assist)} height={bounds.height} wide={layout.sideBySide} onExpand={()=>{if(!settings&&!editor&&!assist)openEditor('prompt');}} onCollapse={()=>{Keyboard.dismiss();if(!assist)setEditor(undefined);setSettings(false);setAssist(false);}} summary={<View style={c.promptRow}><TextInput accessibilityLabel="图片提示词" placeholder="描述画面…" placeholderTextColor={COLORS.textMuted} value={activeInput.prompt} onChangeText={prompt=>updateActive({prompt})} editable={editable} onFocus={()=>{setFocusPrompt(true);openEditor('prompt');}} style={[c.prompt,{height:40,minHeight:32}]} /><IconAction label="提示词助手" icon="smart_toy" disabled={!editable} onPress={openAssist}/></View>}>
        {assist?<PromptAssistSheet sessionId={processing==='enhance'?`enhance:${initialId}:${activeInput.sourceVersionId}`:`image:${initialId}`} workspaceId={processing==='enhance'?`enhance:${initialId}:${activeInput.sourceVersionId}`:`image:${draft?.target_asset_id??initialId}`} image={activeInput} prompt={activeInput.prompt} kind="image" disabled={!editable} onApply={prompt=>updateActive({prompt})} onApplyPatch={updateActive} onClose={()=>{Keyboard.dismiss();setAssist(false);}}/>:null}
        {settings?<NovelAiSettings inline input={input!} update={update} editable={editable} onClose={closeSettings} />:null}
        {!settings&&editor?<View style={assist?{display:'none'}:{flex:1,minHeight:0}}><NovelAiPromptEditor onEditingChunk={setChunkEditing} referenceIssue={block} focusPrompt={focusPrompt} onAssist={openAssist} inline input={activeInput} update={updateActive} editable={editable} tab={editor??'prompt'} setTab={next=>{Keyboard.dismiss();setFocusPrompt(false);setEditor(next);}} onClose={()=>{Keyboard.dismiss();setEditor(undefined);}} references={processing==='enhance'?<Text style={s.muted}>使用当前增强原图</Text>:references} /></View>:null}
      </ImageEditorDrawer>:null}
      {showTool?<ScrollView keyboardShouldPersistTaps="handled" testID="image-processing-panel"
        style={[c.toolPanel,layout.sideBySide?{width:layout.panelWidth,top:0,borderLeftWidth:StyleSheet.hairlineWidth}:{left:0,height:toolHeight}]}>
        {processing==='enhance' && enhanceInput?<NovelAiEnhancePanel versionNo={processingSource?.versionNo} input={enhanceInput} editable={!busy && !pending} update={updateActive} onClose={closeProcessing} />:
          <View style={{paddingHorizontal:14,paddingBottom:6}}>
            <View style={s.row}>
              <Text style={{color:COLORS.text,fontSize:14,fontWeight:'600'}}>清晰放大 · v{processingSource?.versionNo}</Text>
              <Text style={[c.caption,{flex:1,textAlign:'right'}]}>保留原图，新增版本</Text>
              <IconAction label="关闭放大" icon="close" onPress={closeProcessing} disabled={busy}/>
            </View>
            {size?.width?<Text style={{fontSize:13,color:COLORS.textMuted,fontVariant:['tabular-nums']}}>{size.width} × {size.height}  →  <Text style={{fontWeight:'600',color:COLORS.text}}>{size.width*2} × {size.height*2}</Text></Text>:null}
            {upscaleIssue?<Text accessibilityLiveRegion="polite" style={c.caption}>{upscaleIssue}</Text>:null}
          </View>}
      </ScrollView>:null}
    </View>
    {painting&&input?<MaskCanvas uri={painting.uri} input={input}
      initial={painting.id===input.sourceVersionId&&input.action==='infill'?input.maskStrokes:[]}
      close={()=>setPainting(undefined)} apply={strokes=>{
        closeProcessing();replace(applyMask(input,painting.id,strokes,null));setPainting(undefined);openEditor('references');
      }}/>:null}
    {input && !historyOpen?<View onLayout={e=>setToolbarY(e.nativeEvent.layout.y)} style={[assist||chunkEditing&&editor==='chunks'&&!settings?{display:'none'}:undefined,c.composer,{width:'100%',maxWidth:760,alignSelf:'center'}]}>



      <View style={c.generateRow}>{processing==='upscale'?<TextAction label="取消" disabled={busy} onPress={closeProcessing}/>:<>{undoInput?<IconAction label="撤销修改" icon="undo" disabled={busy||saving||pending} onPress={()=>{if(processing==='enhance')setEnhanceInput(old=>old?{...old,...undoInput}:old);else update(undoInput);setUndoInput(undefined);setError('');}}/>:null}{!processing?<IconAction label="生成设置" icon="tune" selected={settings} onPress={()=>{Keyboard.dismiss();setHistoryOpen(false);setAssist(false);setSettings(!settings);}} />:null}<IconAction label="展开画面编辑" icon="edit" selected={Boolean(editor)} onPress={()=>settings?openEditor(editor??'prompt'):editor?setEditor(undefined):openEditor('prompt')} /></>}<Pressable accessibilityRole="button" accessibilityLabel={buttonLabel}
        accessibilityState={{disabled}} accessibilityHint={repair?'打开参考图修复缺项':!ready.canSubmit?ready.label:cost?.status==='unknown'?cost.reason:undefined}
        disabled={disabled} onPress={()=>void submit()} style={({pressed})=>[c.generate,(disabled&&!saving)&&{backgroundColor:COLORS.textMuted},pressed&&{opacity:0.9}]}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={c.generateText}>{busy?'处理中…':pending?(jobStatus==='UNKNOWN'?'请核查原任务':'生成中…'):repair?block:processing?buttonLabel:`${imageMode(input)?imageMode(input)+' · ':''}生成 ${input.samples} 张图片`}</Text>
        {!repair&&!busy&&!pending&&!upscaleIssue?<Text numberOfLines={1} style={c.price}>{cost?.status==='estimate'?cost.amount+' Anlas':processing?'Anlas 未知':'— Anlas'}</Text>:null}
      </Pressable>{processing?<IconAction label="换图" icon="history" disabled={busy} onPress={()=>{exitTool();changeHistory(true);}}/>:<IconAction label="生成历史" icon="history"  selected={historyOpen} onPress={()=>changeHistory(!historyOpen)} />}</View>
    </View>:null}
    {error?<View style={[c.feedback,{top:Math.max(0,toolbarY-62)}]}>
      <Text accessibilityRole="alert" style={{flex:1,fontSize:12,color:COLORS.text}}>{error}</Text>
      {saveFailed&&dirty?<TextAction label="重试保存草稿" disabled={busy||saving} onPress={()=>void save()}/>:<IconAction label="关闭提示" icon="close" onPress={()=>setError('')}/>}
    </View>:null}
    <TagSuggestionBar visible={typingPrompt}/>
    {importing&&input?<NovelAiImageImport image={importing} input={input} onClose={()=>setImporting(undefined)} onApply={patch=>{setUndoInput(input);update(patch);openEditor('prompt');}} onUseImage={async()=>{const result=await importCreativeImage(importing,draft?.project_id??undefined);if(result.status!=='completed')throw new Error('图片导入未完成');choose(result.value.versionId,'source');openEditor('references');}}/>:null}
    {picking?<CreativeAssetPicker kind="image" purpose={picking==='precise'?'reference':picking==='mask'?'mask':'source'} target="当前图片创作" projectId={draft?.project_id??undefined} onClose={()=>setPicking(undefined)} onChoose={async version=>choose(version.id,picking)} />:null}

  </KeyboardSurface></SafeAreaView></DenseToolControls.Provider></WorkspaceDensity.Provider>;
}

const c=StyleSheet.create({
  header:{flexDirection:'row',alignItems:'center',paddingHorizontal:6,minHeight:34,gap:6,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:COLORS.border},
  headerTitle:{fontSize:15,fontWeight:'600',color:COLORS.text,flex:1},
  caption:{fontSize:12,lineHeight:18,color:COLORS.textMuted},
  notice:{paddingHorizontal:12,paddingVertical:6},
  composer:{borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:COLORS.border,backgroundColor:COLORS.surface,paddingHorizontal:10,paddingTop:4,paddingBottom:3,gap:2},
  promptRow:{flexDirection:'row',alignItems:'center',paddingLeft:8,backgroundColor:COLORS.background,borderRadius:10},
  prompt:{flex:1,height:52,minHeight:52,maxHeight:52,textAlignVertical:'center',fontSize:13,lineHeight:18,color:COLORS.text,paddingVertical:8,paddingHorizontal:4},
  generateRow:{flexDirection:'row',alignItems:'center',gap:6},
  price:{fontSize:11,fontWeight:'600',includeFontPadding:false,textAlign:'center',color:COLORS.onPrimary,backgroundColor:COLORS.primaryActive,borderRadius:6,paddingHorizontal:6,paddingVertical:3},
  generate:{flex:1,flexDirection:'row',gap:4,minHeight:40,alignItems:'center',alignContent:'center',justifyContent:'center',backgroundColor:COLORS.primary,borderRadius:10,paddingHorizontal:10,paddingVertical:4},
  generateText:{flexShrink:1,fontSize:14,fontWeight:'700',includeFontPadding:false,textAlign:'center',color:COLORS.onPrimary},
  feedback:{position:'absolute',left:10,right:10,zIndex:30,elevation:6,backgroundColor:COLORS.surfaceRaised,paddingHorizontal:12,minHeight:44,borderRadius:12,flexDirection:'row',alignItems:'center',gap:6},
  toolPanel:{position:'absolute',bottom:0,right:0,flexGrow:0,flexShrink:0,borderTopWidth:StyleSheet.hairlineWidth,borderColor:COLORS.border,backgroundColor:COLORS.surface},
});
