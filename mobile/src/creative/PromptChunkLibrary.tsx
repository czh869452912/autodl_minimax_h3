import {useEffect,useState} from 'react';
import {BackHandler,Keyboard,Pressable,Text,TextInput,View,StyleSheet} from 'react-native';
import {readPromptChunks,savePromptChunks} from './promptChunkStore';
import {expandPromptChunks,insertChunk,type ChunkRange,type PromptChunk} from './promptChunks';
import {TextAction,IconAction,SegmentedChoices} from './WorkbenchUI';
import {creativeUI as s} from './creativeUI';
import {COLORS} from '../ui/theme';
import {isNovelAiMedium,type NovelAiDraftInput as Input} from './novelAiProtocol';

export type ChunkTarget={key:string;range?:ChunkRange;value?:string;character?:Input['characters'][number]};
type Props={input:Input;update:(patch:Partial<Input>)=>void;editable:boolean;setTab:(tab:string)=>void;
 active?:boolean;origin?:ChunkTarget;onEditing?:(editing:boolean)=>void;onReturn?:(key:string,caret:number)=>void};
const colors=['#186f5d','#3159a5','#894091','#935616','#a63646'];
const empty={name:'',text:'',group:'',color:''};
const recent:string[]=[];
export function PromptChunkLibrary({input,update,editable,setTab,active=true,origin,onEditing,onReturn}:Props){
 const [saved,setSaved]=useState<PromptChunk[]>([]),[ready,setReady]=useState(false),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[query,setQuery]=useState(''),[filter,setFilter]=useState('all');
 const [draft,setDraft]=useState<typeof empty>(),[editing,setEditing]=useState<string>();
 const [detail,setDetail]=useState<string>(),[target,setTarget]=useState<string>(),[selecting,setSelecting]=useState(false);
 const [closed,setClosed]=useState<string[]>([]);
 useEffect(()=>{let live=true;readPromptChunks().then(rows=>{if(live){setSaved(rows);setReady(true);}}).catch(()=>{if(live)setError('片段库读取失败，请关闭后重试');});return()=>{live=false;};},[]);
 useEffect(()=>{if(!active){setTarget(undefined);setSelecting(false);setDetail(undefined);}},[active]);
 useEffect(()=>{onEditing?.(active&&!!draft);return()=>onEditing?.(false);},[active,!!draft,onEditing]);
 const cancel=()=>{Keyboard.dismiss();setDraft(undefined);setEditing(undefined);setError('');};
 useEffect(()=>{
   if(!active||(!detail&&!draft&&!selecting))return;
   const sub=BackHandler.addEventListener('hardwareBackPress',()=>{
     if(!busy){if(draft)cancel();else if(detail)setDetail(undefined);else setSelecting(false);}
     return true;
   });return()=>sub.remove();
 },[active,detail,!!draft,selecting,busy]);
 const snapshots=new Map(input.chunks.map(c=>[c.name,c]));
 const all:PromptChunk[]=[...saved.map(c=>({...c,text:snapshots.get(c.name)?.text??c.text})),...input.chunks.filter(c=>!saved.some(v=>v.name===c.name))];
 const key=target??origin?.key??'prompt';
 const options=[{id:'prompt',label:'正向'},{id:'negative',label:'负面'},...input.characters.flatMap((_,i)=>[{id:i+':prompt',label:'角色 '+(i+1)+' 正向'},{id:i+':negative',label:'角色 '+(i+1)+' 负面'}])];
 const persist=async(rows:PromptChunk[])=>{
   if(!ready||busy)return false;
   setBusy(true);setError('');
   try{await savePromptChunks(rows);setSaved(rows);return true;}
   catch{setError('片段保存失败，输入已保留');return false;}finally{setBusy(false);}
 };
 const insert=(c:PromptChunk,plain=false)=>{
   try{
     const index=key.includes(':')?Number(key.split(':')[0]):-1;
     const field=key.endsWith('negative')?'negative':'prompt';
     const char=input.characters[index];
     if(field==='negative'&&isNovelAiMedium(input))throw new Error('Medium 使用固定负面词，请切换到 High 或选择正向');
     const value=index<0?input[field]:char?.[field];
     const previous=target===undefined&&origin?.key===key?origin:undefined;
     if(value==null||previous?.value!=null&&previous.value!==value||previous?.character&&previous.character!==char)
       throw new Error('目标已变化，请重新选择插入位置');
     const next=insertChunk(value,previous?.range,c.name,all,input.chunks,plain);
     update(index<0?{chunks:next.chunks,[field]:next.text}:{chunks:next.chunks,characters:input.characters.map((v,i)=>i===index?{...v,[field]:next.text}:v)});
     recent.splice(0,recent.length,c.name,...recent.filter(v=>v!==c.name).slice(0,9));
     setError('');setDetail(undefined);
     if(onReturn)onReturn(key,next.caret);else setTab(field);
   }catch(e){setError((e as Error).message);}
 };
 const move=(row:PromptChunk,delta:number)=>{
   const group=saved.filter(v=>v.group===row.group);
   const adjacent=group[group.indexOf(row)+delta];
   if(!adjacent)return;
   const rows=saved.slice(),i=rows.indexOf(row),j=rows.indexOf(adjacent);
   [rows[i],rows[j]]=[rows[j],rows[i]];
   return persist(rows);
 };
 const save=async()=>{
   if(!draft||!draft.name.trim()||!draft.text.trim())return;
   try{
     const name=draft.name.trim();
     if(/[!\r\n]/.test(name))throw new Error('名称不能包含感叹号或换行');
     if(name!==editing&&all.some(c=>c.name===name))throw new Error('片段名称已存在，请编辑原片段或换一个名称');
     const chunk={name,text:draft.text,...draft.group.trim()?{group:draft.group.trim()}:{},...draft.color?{color:draft.color}:{}};
     const rows=editing?saved.map(c=>c.name===editing?chunk:c):[chunk,...saved];
     if(rows.length>50)throw new Error('本机片段库最多50个');
     for(const row of rows)expandPromptChunks('!macro:'+row.name+'!',rows);
     if(await persist(rows)){cancel();setFilter('all');setQuery('');setClosed([]);setDetail(undefined);}
   }catch(e){setError((e as Error).message);}
 };
 const remove=(name:string)=>{
   const rows=saved.filter(c=>c.name!==name);
   try{for(const row of rows)expandPromptChunks('!macro:'+row.name+'!',rows);}
   catch{setError('其他已保存片段仍引用此片段，请先修改引用');return;}
   return persist(rows).then(done=>{if(done)setDetail(undefined);});
 };
 const warning=error?<Text accessibilityRole="alert" style={s.error}>{error}</Text>:null;
 if(draft)return <View style={{gap:9}}>
   <View style={s.row}><TextAction label="取消" disabled={busy} onPress={cancel}/><Text style={s.title}>{editing?'编辑片段':'新建片段'}</Text>
     <TextAction label="保存到本机片段库" disabled={!editable||!ready||busy||!draft.name.trim()||!draft.text.trim()} onPress={save}/></View>
   {warning}
   <TextInput accessibilityLabel="片段名称" placeholder="名称" maxLength={80} editable={!editing&&!busy} style={s.input} value={draft.name} onChangeText={name=>setDraft({...draft,name})}/>
   <TextInput accessibilityLabel="片段内容" placeholder="输入可复用的提示词" maxLength={10000} multiline editable={!busy} style={[s.input,{minHeight:100,textAlignVertical:'top'}]} value={draft.text} onChangeText={text=>setDraft({...draft,text})}/>
   <TextAction label="从当前正向提示词填入" disabled={busy} onPress={()=>setDraft({...draft,text:input.prompt})}/>
   <TextInput accessibilityLabel="片段分组" placeholder="分组（可选）" maxLength={32} editable={!busy} style={s.input} value={draft.group} onChangeText={group=>setDraft({...draft,group})}/>
   <View style={c.wrap}>{colors.map((color,i)=><Pressable key={color} accessibilityLabel={['松绿','蓝色','紫色','棕色','红色'][i]} accessibilityRole="button" accessibilityState={{selected:(draft.color||colors[0])===color}} style={[c.color,{backgroundColor:color}]} onPress={()=>setDraft({...draft,color})}><Text style={{color:'#fff'}}>{(draft.color||colors[0])===color?'✓':''}</Text></Pressable>)}</View>
   <Text style={s.muted}>保存在本机。已有草稿继续使用插入时的版本。</Text>
 </View>;
 const selected=all.find(v=>v.name===detail);
 const local=saved.find(v=>v.name===detail);
 const groups=new Map<string,PromptChunk[]>();
 const source:PromptChunk[]=filter==='recent'?recent.flatMap(name=>all.filter(v=>v.name===name)):filter==='draft'?input.chunks:all;
 for(const item of source){
   if(!(item.name+' '+item.text+' '+(item.group??'')).toLowerCase().includes(query.trim().toLowerCase()))continue;
   const group=filter==='recent'?'最近使用':saved.find(v=>v.name===item.name)?.group||'未分组';
   if(!groups.has(group))groups.set(group,[]);
   groups.get(group)!.push(item);
 }
 return <View style={{gap:10}}>
   <View style={s.row}>
     <TextInput accessibilityLabel="搜索提示词片段" placeholder="搜索片段、分组或内容" value={query} onChangeText={setQuery} style={[s.input,{flex:1,minWidth:0}]}/>
     <IconAction label="新建片段" icon="add" disabled={!editable||busy||!ready} onPress={()=>{setError('');setDraft(empty);}}/>
   </View>
   <SegmentedChoices singleRow label="片段范围" options={[{id:'all',label:'全部'},{id:'recent',label:'最近使用'},{id:'draft',label:'草稿保留'}]} value={filter} onChange={setFilter}/>
   <TextAction label={'插入到 · '+(options.find(v=>v.id===key)?.label??'重新选择')} icon={selecting?'expand_less':'expand_more'} onPress={()=>setSelecting(!selecting)}/>
   {selecting?<SegmentedChoices label="片段插入位置" options={options} value={key} onChange={next=>{setTarget(next);setSelecting(false);setError('');}}/>:null}
   {warning}
   {selected?<View style={s.card}>
     <View style={s.row}><Text style={s.title}>{selected.name}</Text><IconAction icon="close" label="关闭预览" onPress={()=>setDetail(undefined)}/></View>
     <Text selectable style={s.body}>{selected.text}</Text>
     {local&&local.text!==selected.text?<Text style={s.muted}>当前草稿保留旧版。编辑只影响本机库。</Text>:null}
     <View style={c.wrap}>
       <TextAction label="插入纯文本" disabled={!editable} onPress={()=>insert(selected,true)}/>
       {local?<><TextAction label={'编辑'+local.name} disabled={!editable||busy} onPress={()=>{setEditing(local.name);setDraft({...empty,...local});}}/>
         <TextAction label="组内前移" disabled={busy||!editable||!saved.slice(0,saved.indexOf(local)).some(v=>v.group===local.group)} onPress={()=>move(local,-1)}/>
         <TextAction label="组内后移" disabled={busy||!editable||!saved.slice(saved.indexOf(local)+1).some(v=>v.group===local.group)} onPress={()=>move(local,1)}/>
         <TextAction label={'从本机库移除'+local.name} disabled={!editable||busy} onPress={()=>remove(local.name)}/></>:null}
     </View>
   </View>:null}
   {!groups.size&&ready?<Text style={s.muted}>{all.length?'这里还没有匹配的片段':'点右上角 ＋ 保存常用提示词，输入 @ 可快速引用。'}</Text>:null}
   {[...groups].map(([group,items])=><View key={group} style={{gap:4}}>
     <TextAction label={group+' · '+items.length} icon={closed.includes(group)?'expand_more':'expand_less'} onPress={()=>setClosed(old=>old.includes(group)?old.filter(v=>v!==group):[...old,group])}/>
     {!closed.includes(group)?<View style={c.wrap}>{items.map(item=>{
       const color=saved.find(v=>v.name===item.name)?.color||COLORS.primary;
       return <View key={item.name} style={c.pill}>
         <Pressable accessibilityRole="button" accessibilityLabel={'插入'+item.name} disabled={!editable||busy} onPress={()=>insert(item)} onLongPress={()=>setDetail(item.name)} style={c.name}>
           <Text numberOfLines={1} style={{color,fontSize:13,fontWeight:'600'}}>{item.name}</Text>
         </Pressable>
         <IconAction label={'管理'+item.name} icon="more_horiz" onPress={()=>setDetail(item.name)}/>
       </View>;
     })}</View>:null}
   </View>)}
 </View>;
}
const c=StyleSheet.create({
 wrap:{flexDirection:'row',flexWrap:'wrap',gap:8},
 pill:{maxWidth:'100%',borderRadius:10,backgroundColor:COLORS.surfaceRaised,flexDirection:'row',alignItems:'center'},
 name:{paddingLeft:12,minHeight:40,justifyContent:'center',flexShrink:1},
 color:{height:36,width:36,alignItems:'center',justifyContent:'center',borderRadius:18},
});
