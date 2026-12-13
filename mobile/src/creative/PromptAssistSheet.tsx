import { ConversationInput, ConversationSend } from '../conversation/ConversationInput';
import { ConversationList } from '../conversation/ConversationList';
import { ConversationMessage } from '../conversation/ConversationMessage';
import { AssistantTurn } from '../conversation/AssistantTurn';
import { RecordRow } from '../ui/RecordRow';
import { createId } from '../ids';
import { endPromptRun, type PromptRun } from '../agent/runState';
import type {ComponentProps,ReactNode} from 'react';
import {readDiscussions,writeDiscussions,newDiscussion,readDiscussionComposer,writeDiscussionComposer,deleteDiscussionFiles,describeDiscussion,type DiscussionIndex} from './promptDiscussions';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Keyboard, ScrollView, Text, TextInput, View } from 'react-native';
import {DraftSummary,PromptShortcuts,TagChanges} from './PromptAssistControls';
import { useFocusEffect,useRouter } from 'expo-router';
import { IconAction, TextAction } from './WorkbenchUI';
import { COLORS } from '../ui/theme';
import { creativeUI as s } from './creativeUI';
import { assistantConfigured,promptContextKey, proposalPatch, streamPromptAssistant, type AssistMessage, type PromptContext, type PromptPatch, type PromptProposal } from './promptAssistant';
import { readPromptSession, writePromptSession } from './promptAssistantSession';
import type { NovelAiDraftInput } from './novelAiProtocol';

function SuggestionField({label,value,onChange,onApply,disabled,original}:{original?:string;label:string;value:string;onChange:(value:string)=>void;onApply?:()=>void;disabled:boolean}){
  const [compare,setCompare]=useState(false);
  const [expanded,setExpanded]=useState(false),[editing,setEditing]=useState(false);
  return <View style={{gap:4}}><View style={s.row}><Text style={{flex:1,fontSize:12,fontWeight:'600',color:COLORS.text}}>{label}</Text>
    <TextAction label={editing?`完成编辑${label}`:`编辑${label}`} disabled={disabled} onPress={()=>setEditing(!editing)}/>
    {onApply?<TextAction label={`采用${label}`} disabled={disabled} onPress={onApply}/>:null}</View>
    {!editing&&original!==undefined&&original!==value?<View>
      <TextAction label={compare?'收起对照':'对照原文'} onPress={()=>setCompare(!compare)}/>
      {compare?<><Text selectable style={s.muted}>{original||'（留空）'}</Text><TagChanges original={original} value={value}/></>:null}
    </View>:null}
    {editing?<TextInput accessibilityLabel={`建议${label}`} value={value} editable={!disabled} onChangeText={onChange} multiline scrollEnabled maxLength={10000} style={[s.input,{minHeight:80,maxHeight:180,fontSize:13,lineHeight:20}]}/>
      :<Text selectable numberOfLines={expanded?undefined:4} style={{fontSize:13,lineHeight:20,color:COLORS.text}}>{value||'（留空）'}</Text>}
    {!editing&&(value.length>120||value.split('\n').length>4)?<TextAction label={expanded?`收起${label}`:`展开完整${label}`} onPress={()=>setExpanded(!expanded)}/>:null}
  </View>;
}

export function PromptDiscussion({prompt,kind,onApply,onApplyPatch,onClose,sessionId,image,workflow,workflowTitle,disabled=false,discussionHeader,discussionList,onMessages}:{prompt:string;kind:'image'|'video';onApply:(value:string)=>void;onApplyPatch?:(patch:PromptPatch)=>void;onClose:()=>void;sessionId:string;image?:NovelAiDraftInput;workflow?:string;workflowTitle?:string;disabled?:boolean;discussionHeader?:ReactNode;discussionList?:ReactNode;onMessages?:(messages:AssistMessage[])=>void}) {
  const router=useRouter(),controller=useRef<AbortController|null>(null),mounted=useRef(true),scroll=useRef<FlatList<AssistMessage>>(null),follow=useRef(true);
  const context:PromptContext={prompt,kind,image,workflow},contextKey=useMemo(()=>promptContextKey({prompt,kind,image,workflow}),[prompt,kind,image,workflow]);
  const current=useRef(context);current.current=context;
  const [configured,setConfigured]=useState<boolean>();
  const input=useRef<TextInput>(null);
  useFocusEffect(useCallback(()=>{
    let live=true;
    void assistantConfigured().then(ok=>{if(live)setConfigured(ok);}).catch(()=>{if(live)setConfigured(false);});
    return ()=>{live=false;};
  },[]));
  const configure=()=>{Keyboard.dismiss();router.push({pathname:'/settings-panel',params:{section:'assistant',requestId:createId(),surface:sessionId}});};
  const composer=useRef({text:'',offset:0}),composerReady=useRef(false);
  useEffect(()=>{let active=true;void readDiscussionComposer(sessionId).then(value=>{if(active&&!composerReady.current){composer.current=value;composerReady.current=true;setInstruction(value.text);follow.current=value.offset===0;setAway(value.offset>0);requestAnimationFrame(()=>scroll.current?.scrollToOffset({offset:value.offset,animated:false}));}}).catch(()=>{if(active)composerReady.current=true;});return()=>{active=false;if(composerReady.current)void writeDiscussionComposer(sessionId,composer.current).catch(()=>undefined);};},[sessionId]);
  const [away,setAway]=useState(false),userScrolling=useRef(false);
  const inspectProcess=useCallback(()=>{follow.current=false;setAway(true);},[]);
  const [messages,setMessages]=useState<AssistMessage[]>([]),history=useRef<AssistMessage[]>([]);
  const [ready,setReady]=useState(false),[instruction,setInstruction]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[storageError,setStorageError]=useState('');
  useEffect(()=>{if(!composerReady.current)return;const timer=setTimeout(()=>{void writeDiscussionComposer(sessionId,composer.current).catch(()=>{if(mounted.current)setStorageError('输入草稿尚未保存，请关闭前重试。');});},400);return()=>clearTimeout(timer);},[instruction,sessionId]);
  const [proposalId,setProposalId]=useState<string>();
  const [proposal,setProposal]=useState<PromptProposal>(),[base,setBase]=useState(''),[before,setBefore]=useState<PromptContext>();
  const [undo,setUndo]=useState<{patch:PromptPatch;expected:string}>(),[notice,setNotice]=useState('');
  useEffect(()=>{
    mounted.current=true;let active=true;setReady(false);
    void readPromptSession(sessionId).then(rows=>{if(active){history.current=rows;setMessages(rows);onMessages?.(rows);setReady(true);}}).catch(()=>{if(active)setStorageError('讨论记录读取失败，请关闭后重试，避免覆盖原记录。');});
    return()=>{active=false;mounted.current=false;controller.current?.abort();};
  },[sessionId]);
  const persist=(rows:AssistMessage[])=>{if(mounted.current)onMessages?.(rows);history.current=rows.map(row=>row.id?row:{...row,id:createId()});if(mounted.current)setMessages(history.current);void writePromptSession(sessionId,history.current).catch(()=>{if(mounted.current)setStorageError('讨论尚未保存到设备，请重试保存。');});};
  function changeInstruction(text:string){
    composerReady.current=true;
    composer.current.text=text;
    setInstruction(text);
  }
  const append=(value:string)=>{
    const text=composer.current.text;
    const next=text?text+'，'+value:value;
    if(next.length>4000){setError('要求过长，请先精简内容');return;}
    changeInstruction(next);
    input.current?.focus();
  };
  const send=async(value=instruction)=>{
    if(!configured||controller.current || !value.trim() || !ready)return;
    const request=new AbortController();controller.current=request;setBusy(true);setError('');setNotice('');setProposal(undefined);setProposalId(undefined);follow.current=true;setAway(false);
    const snapshot=current.current,key=promptContextKey(snapshot);
    const userId=createId(),replyId=createId();
    const rows=[...history.current,{id:userId,role:'user' as const,content:value.trim()}];
    let run:PromptRun={id:createId(),userMessageId:userId,messageIds:[replyId],status:'running',startedAt:Date.now(),tools:[]};
    const checkpoint=(content:string)=>{
      if(mounted.current&&controller.current===request)persist([...rows,{id:replyId,role:'assistant',content,run}]);
    };
    checkpoint('');changeInstruction('');Keyboard.dismiss();
    let partial='',lastSaved=0;
    try{
      const result=await streamPromptAssistant(snapshot,rows,request.signal,text=>{partial=text;if(mounted.current&&controller.current===request&&!request.signal.aborted){setMessages([...rows,{id:replyId,role:'assistant',content:text,run}]);if(Date.now()-lastSaved>750){lastSaved=Date.now();checkpoint(text);}};},()=>undefined,tool=>{run={...run,tools:run.tools.some(t=>t.id===tool.id)?run.tools.map(t=>t.id===tool.id?tool:t):[...run.tools,tool]};checkpoint(partial);},activity=>{run={...run,activities:run.activities?.some(a=>a.id===activity.id)?run.activities.map(a=>a.id===activity.id?activity:a):[...(run.activities??[]),activity]};});
      if(request.signal.aborted){run=endPromptRun(run,'cancelled',Date.now());checkpoint(partial);return;}
      run=endPromptRun(run,'completed',Date.now());
      if(follow.current)setAway(false);
      const next=[...rows,{id:replyId,role:'assistant' as const,...result,base:key,run}];
      if(mounted.current&&controller.current===request){persist(next);setProposalId(replyId);setProposal(result.proposal);setBase(key);setBefore(snapshot);}
    }catch(e){run=endPromptRun(run,request.signal.aborted?'cancelled':'failed',Date.now(),request.signal.aborted?undefined:e instanceof Error?e.message:'获取建议失败');checkpoint(partial);if(mounted.current&&controller.current===request){if(request.signal.aborted)setNotice('已停止，可继续补充要求。');else if(!composer.current.text){changeInstruction(value);}}}
    finally{const owns=controller.current===request;if(owns)controller.current=null;if(mounted.current&&owns){setBusy(false);if(request.signal.aborted){setNotice('已停止，可继续补充要求。');}}}
  };
  const applyPatch=(patch:PromptPatch)=>{if(onApplyPatch)onApplyPatch(patch);else if(patch.prompt!==undefined)onApply(patch.prompt);};
  const apply=(part:PromptProposal)=>{
    if(!before || contextKey!==base || disabled||busy)return;
    setError('');
    try{
      const patch=proposalPatch(part,current.current);
      const previous:PromptPatch={};for(const key of Object.keys(patch) as Array<keyof PromptPatch>){if(key==='prompt')previous.prompt=prompt;else if(key==='negative')previous.negative=image?.negative;else previous.characters=image?.characters;}
      const next:PromptContext={...context,prompt:patch.prompt??prompt,image:image?{...image,...patch}:undefined};
      const remaining=proposal&&part!==proposal?{...proposal}:undefined;
      if(remaining){
        if(part.prompt!==undefined)delete remaining.prompt;
        if(part.negative!==undefined)delete remaining.negative;
        if(part.characters)remaining.characters=remaining.characters?.map(c=>{
          const taken=part.characters?.find(v=>v.index===c.index);
          const result={...c};
          if(taken?.prompt!==undefined)delete result.prompt;
          if(taken?.negative!==undefined)delete result.negative;
          return result;
        }).filter(c=>c.prompt!==undefined||c.negative!==undefined);
      }
      if(remaining&&(remaining.prompt!==undefined||remaining.negative!==undefined||remaining.characters?.length||remaining.addCharacters?.length))setProposal(remaining);
      else{setProposal(undefined);setProposalId(undefined);}
      const nextKey=promptContextKey(next);
      setUndo({patch:previous,expected:nextKey});applyPatch(patch);setBase(nextKey);setBefore(next);setNotice('');
      persist([...history.current,{role:'user',event:'applied',content:'已采用建议到当前草稿'}]);
    }catch(e){setError(e instanceof Error?e.message:'无法采用建议');}
  };
  function originalValue(part:PromptProposal){
    const character=part.characters?.[0];
    if(character)return before?.image?.characters[character.index]?.[character.prompt!==undefined?'prompt':'negative'];
    return part.prompt!==undefined?before?.prompt:before?.image?.negative;
  }
  const field=(label:string,value:string,change:(value:string)=>void,part:PromptProposal)=><SuggestionField key={label} original={originalValue(part)} label={label} value={value} onChange={change} disabled={disabled||busy||base!==contextKey} onApply={()=>apply(part)}/>;
  const proposalCard = proposal?<View style={{padding:10,gap:10,borderRadius:12,borderWidth:1,borderColor:COLORS.border}}><Text style={{fontSize:13,fontWeight:'600',color:COLORS.text}}>{proposal.summary}</Text>
        {proposal.prompt!==undefined?field('描述',proposal.prompt,prompt=>setProposal({...proposal,prompt}),{summary:proposal.summary,prompt:proposal.prompt}):null}
        {proposal.negative!==undefined?field('负面词',proposal.negative,negative=>setProposal({...proposal,negative}),{summary:proposal.summary,negative:proposal.negative}):null}
        {proposal.characters?.map((character,index)=><View key={character.index} style={{gap:6}}>{(['prompt','negative'] as const).map(key=>character[key]!==undefined?field(`角色 ${character.index+1}${key==='prompt'?'描述':'负面'}`,character[key]!,value=>setProposal({...proposal,characters:proposal.characters!.map((c,i)=>i===index?{...c,[key]:value}:c)}),{summary:proposal.summary,characters:[{index:character.index,[key]:character[key]}]}):null)}</View>)}
        {proposal.addCharacters?.map((character,index)=><View key={`new-${index}`} style={{gap:4}}>{(['prompt','negative'] as const).map(key=>character[key]!==undefined?<SuggestionField key={key} label={`新增角色 ${index+1}${key==='prompt'?'描述':'负面'}`} value={character[key]!} disabled={busy} onChange={value=>setProposal({...proposal,addCharacters:proposal.addCharacters!.map((c,i)=>i===index?{...c,[key]:value}:c)})}/>:null)}</View>)}
        {base!==contextKey?<Text style={s.muted}>草稿已变化，请基于当前内容重新讨论后采用。</Text>:null}
      </View>:null;
  return <View style={{flex:1,minHeight:0,backgroundColor:COLORS.surface}}>
    <View style={{paddingHorizontal:10,paddingBottom:2,borderBottomWidth:0.5,borderBottomColor:COLORS.border}}>
      <View style={{flexDirection:'row',alignItems:'center'}}><View style={{flex:1,minWidth:0}}>{discussionHeader??<Text style={{fontSize:14,fontWeight:'700',color:COLORS.text}}>AI 提示词助手</Text>}</View><IconAction label="助手模型设置" icon="settings" onPress={configure}/><IconAction label="关闭提示词协作" icon="close" onPress={onClose}/></View>
    </View>
    {discussionList??<ConversationList listRef={scroll} data={messages} keyExtractor={item=>item.id!} keyboardShouldPersistTaps="handled" keyboardDismissMode="none" onScroll={event=>{const {contentOffset,contentSize,layoutMeasurement}=event.nativeEvent;composer.current.offset=contentOffset.y;if(userScrolling.current){follow.current=contentSize.height-contentOffset.y-layoutMeasurement.height<60;setAway(!follow.current);}}} onScrollBeginDrag={()=>{userScrolling.current=true;}} onScrollEndDrag={()=>{userScrolling.current=false;}} onMomentumScrollBegin={()=>{userScrolling.current=true;}} onMomentumScrollEnd={()=>{userScrolling.current=false;}} scrollEventThrottle={100} onContentSizeChange={()=>{if(follow.current)scroll.current?.scrollToEnd({animated:false});}} contentContainerStyle={{padding:12,gap:12}}
      ListHeaderComponent={<DraftSummary prompt={prompt} image={image} workflow={workflowTitle}/>}
      renderItem={({item:message})=>{
        if(message.event)return <Text style={s.muted}>{message.content}</Text>;
        const result=<>
          {message.proposal && proposalId!==message.id?<TextAction label="查看修改建议" disabled={busy} onPress={()=>{setProposalId(message.id);setProposal(message.proposal);setBase(message.base??'');setBefore(message.base===contextKey?current.current:undefined);follow.current=false;}}/>:null}
          {proposalId===message.id?proposalCard:null}
        </>;
        return message.run ? <AssistantTurn run={message.run} text={message.content} onInspect={inspectProcess}>{result}</AssistantTurn>
          : <ConversationMessage role={message.role} text={message.content}>{result}</ConversationMessage>;
      }}
      ListFooterComponent={<View style={{gap:8}}>
      {notice?<Text accessibilityLiveRegion="polite" style={s.muted}>{notice}</Text>:null}
      {error?<Text accessibilityRole="alert" style={s.error}>{error}</Text>:null}
      {storageError?<><Text accessibilityRole="alert" style={s.error}>{storageError}</Text>{ready?<TextAction label="重试保存讨论" onPress={()=>void writePromptSession(sessionId,history.current).then(()=>setStorageError('')).catch(()=>setStorageError('保存失败，请重试。'))}/>:null}</>:null}
</View>}
    />}
    {!discussionList && away&&messages.length>2?<TextAction label={busy?'查看最新进展 ↓':'回到最新消息 ↓'} onPress={()=>{userScrolling.current=false;follow.current=true;setAway(false);scroll.current?.scrollToEnd({animated:true});}}/>:null}
    {!discussionList?<View style={{gap:4,borderTopWidth:0.5,borderTopColor:COLORS.border,paddingTop:5}}>
      {configured===false?<View style={{flexDirection:'row',alignItems:'center',paddingHorizontal:12}}>
        <Text style={{flex:1,fontSize:12,color:COLORS.textMuted}}>配置助手模型后即可发送</Text>
        <TextAction label="配置助手" icon="settings" onPress={configure}/>
      </View>:null}
      {proposal||undo?<View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingHorizontal:12}}>
        {undo?<TextAction label="撤销上次采用" icon="undo" disabled={disabled||busy||undo.expected!==contextKey} onPress={()=>{
          applyPatch(undo.patch);setProposal(undefined);setProposalId(undefined);setUndo(undefined);setNotice('');
          persist([...history.current,{role:'user',event:'undone',content:'已撤销上次采用'}]);
        }}/>:<View/>}
        {proposal?<TextAction label="采用全部修改" icon="check" disabled={disabled||busy||base!==contextKey} onPress={()=>apply(proposal)}/>:null}
      </View>:<PromptShortcuts image={kind==='image'} append={append}/>}
      <View style={{paddingHorizontal:8,paddingBottom:6,gap:6,flexDirection:'row',alignItems:'flex-end'}}>
        <ConversationInput inputRef={input} accessibilityLabel="提示词修改方向" placeholder={messages.length?'继续描述修改方向…':'描述想法或修改要求…'} value={instruction} onChangeText={changeInstruction} maxLength={4000}
          style={{fontSize:14,backgroundColor:COLORS.surfaceRaised,borderRadius:12}}/>
        <ConversationSend running={busy} disabled={!configured||!ready||!instruction.trim()} onSend={()=>void send()} onStop={()=>controller.current?.abort()}/>
      </View>
    </View>:null}
  </View>;
}

export function PromptAssistSheet(props:ComponentProps<typeof PromptDiscussion> & {workspaceId?:string}){
  const scope=props.workspaceId??props.sessionId;
  return <DiscussionWorkspace key={scope} {...props} scope={scope}/>;
}
function DiscussionWorkspace(props:ComponentProps<typeof PromptDiscussion> & {scope:string}){
  const [index,setIndex]=useState<DiscussionIndex>(),[list,setList]=useState(false),[error,setError]=useState(''),[saving,setSaving]=useState(false),[search,setSearch]=useState(''),[renaming,setRenaming]=useState<string>(),[rename,setRename]=useState('');
  const latest=useRef<DiscussionIndex|undefined>(undefined),lock=useRef(false);
  useEffect(()=>{let active=true;void readDiscussions(props.scope,props.sessionId).then(async value=>{
    const items=await Promise.all(value.items.map(async item=>{if(item.preview!==undefined||item.id===value.active)return item;try{return describeDiscussion(item,await readPromptSession(item.id));}catch{return item;}}));
    if(active){latest.current={...value,items};setIndex(latest.current);}
  }).catch(()=>{if(active)setError('讨论列表读取失败，请关闭后重试。');});return()=>{active=false;};},[props.scope]);
  const choose=async(next:DiscussionIndex)=>{if(lock.current)return false;lock.current=true;setSaving(true);try{await writeDiscussions(props.scope,next);latest.current=next;setIndex(next);setList(false);setRenaming(undefined);setError('');return true;}catch{setError('讨论切换未保存，请重试。');return false;}finally{lock.current=false;setSaving(false);}};
  const summarize=useCallback((messages:AssistMessage[])=>{
    const value=latest.current;if(!value||lock.current)return;
    const items=value.items.map(item=>item.id===value.active?describeDiscussion(item,messages):item);
    const next={...value,items};if(JSON.stringify(next)===JSON.stringify(value))return;
    latest.current=next;setIndex(next);void writeDiscussions(props.scope,next).catch(()=>setError('讨论摘要未保存，请稍后重试。'));
  },[props.scope]);
  return <View style={{flex:1,minHeight:0,backgroundColor:COLORS.surface}}>
    {error?<Text accessibilityRole="alert" style={s.error}>{error}</Text>:null}
    {index?<PromptDiscussion key={index.active} {...props} sessionId={index.active} onMessages={summarize}
      discussionHeader={<View style={{flexDirection:'row',alignItems:'center',gap:2}}>
        <Text numberOfLines={1} style={{flex:1,fontSize:14,fontWeight:'700',color:COLORS.text}}>{list?'讨论历史':'AI 提示词助手'}</Text>
        <IconAction label={list?'返回当前讨论':'讨论历史'} icon={list?'arrow_back':'list_alt'} disabled={saving} onPress={()=>{Keyboard.dismiss();setList(!list);}}/>
        <IconAction label="新建讨论" icon="add" disabled={saving} onPress={()=>{Keyboard.dismiss();void choose(newDiscussion(latest.current!));}}/>
      </View>}
      discussionList={list?<ScrollView style={{flex:1}} keyboardShouldPersistTaps="handled">
        <TextInput accessibilityLabel="搜索讨论" placeholder="搜索主题和答复" value={search} onChangeText={setSearch} style={[s.input,{margin:12}]}/>
        {index.items.filter(item=>`${item.title} ${item.preview??''}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(item=><View key={item.id} style={{paddingHorizontal:12}}>
          <RecordRow title={item.title} detail={item.preview===item.title?'已生成建议':item.preview??'尚未发送消息'} meta={`${item.turns??0} 轮讨论 · ${new Date(item.createdAt).toLocaleDateString('zh-CN')}`} selected={item.id===index.active} disabled={saving} onPress={()=>void choose({...latest.current!,active:item.id})}
            trailing={<IconAction icon="more_horiz" label={`管理讨论：${item.title}`} disabled={saving} onPress={()=>Alert.alert('管理讨论',item.title,[{text:'取消',style:'cancel'},{text:'重命名',onPress:()=>{setRename(item.title);setRenaming(item.id);}},{text:'删除',style:'destructive',onPress:()=>{const value=latest.current!,items=value.items.filter(i=>i.id!==item.id);void choose(items.length?{items,active:value.active===item.id?items[0].id:value.active}:newDiscussion({items:[],active:''})).then(success=>success?deleteDiscussionFiles(item.id):undefined).catch(()=>setError('删除记录未完成，请重试'));}}])}/>}/>
          {renaming===item.id?<View style={{gap:4}}><TextInput accessibilityLabel="讨论名称" value={rename} onChangeText={setRename} maxLength={60} style={s.input}/><View style={s.row}><TextAction label="保存名称" disabled={!rename.trim()||saving} onPress={()=>void choose({...latest.current!,items:latest.current!.items.map(i=>i.id===item.id?{...i,title:rename.trim(),customTitle:true}:i)}).then(success=>{if(success)setRenaming(undefined);})}/><TextAction label="取消重命名" onPress={()=>setRenaming(undefined)}/></View></View>:null}
        </View>)}
      </ScrollView>:null}/>:<View style={{padding:12}}><Text style={s.muted}>{error?'讨论暂不可用':'正在读取讨论…'}</Text><TextAction label="关闭提示词协作" onPress={props.onClose}/></View>}
  </View>;
}
