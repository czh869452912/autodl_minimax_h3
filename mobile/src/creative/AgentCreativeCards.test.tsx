import React from 'react';
import { act, create } from 'react-test-renderer';
import { AgentCreativeCards, AgentActivityProvider } from './AgentCreativeCards';
import { ImagePreview } from '../ui/ImagePreview';
import { readAgentCreativeActivity, type AgentCreativeActivity } from './agentCreativeActivity';
import type { AssetVersion } from './types';

const mockPush=jest.fn();
jest.mock('expo-router',()=>({useRouter:()=>({push:mockPush}),useFocusEffect:(callback:()=>void)=>require('react').useEffect(callback,[callback])}));
jest.mock('../storage/databaseClient',()=>({getDatabase:()=>({getFirstAsync:async()=>({project_id:'project'})})}));
jest.mock('./accountRuntime',()=>({creativeAccounts:jest.fn(),creativeBudget:()=>({availableUnknownRequests:async()=>0})}));
jest.mock('./agentCreativeActivity',()=>({...jest.requireActual('./agentCreativeActivity'),readAgentCreativeActivity:jest.fn()}));
jest.mock('expo-file-system/legacy',()=>({documentDirectory:'file:///documents/'}));
jest.mock('./MediaPreview',()=>({MediaPreview:()=>null}));
jest.mock('./CreativeAccountPanel',()=>({CreativeAccountPanel:()=>null}));
jest.mock('../ui/icons',()=>({AppIcon:()=>null}));
jest.mock('../ui/ImagePreview',()=>({ImagePreview:()=>null}));
jest.mock('./WorkbenchUI',()=>({ParameterSheet:({children}: {children:React.ReactNode})=><>{children}</>}));

const read=readAgentCreativeActivity as jest.MockedFunction<typeof readAgentCreativeActivity>;
const button=(tree:ReturnType<typeof create>,label:string)=>tree.root.findAll(node=>node.props.accessibilityLabel===label && typeof node.props.onPress==='function')[0];
const output:AssetVersion={id:'output',assetId:'asset',versionNo:1,source:'generated',relativePath:'cas/result.png',mime:'image/png',state:'AVAILABLE',recipe:{}};
const draft={id:'draft',project_id:'project',shot_id:null,target_asset_id:'asset',provider_id:'novelai',workflow_id:'image',input_json:'{"prompt":"tennis"}',revision:1,state:'SUBMITTED',job_id:'job'};

beforeEach(()=>{jest.useFakeTimers();jest.clearAllMocks();});
afterEach(()=>{jest.useRealTimers();});

test.each([
 {status:'SUCCEEDED',outputs:[output],adoptedVersionIds:[],label:'审阅生成候选',path:'/image-draft/[id]',params:{id:'draft'}},
 {status:'SUCCEEDED',outputs:[output],adoptedVersionIds:['output'],label:'查看当前采用版本',path:'/creative-asset/[id]',params:{id:'asset',versionId:'output',projectId:'project'}},
 {status:'UNKNOWN',outputs:[],adoptedVersionIds:[],label:'查看生成任务详情',path:'/creative-task/[id]',params:{id:'job'}},
])('routes $label to the existing object without submitting',async({status,outputs,adoptedVersionIds,label,path,params})=>{
 read.mockResolvedValue([{kind:'draft',id:'draft',name:'图片创作',draft,jobId:'job',status,outputs,adoptedVersionIds}]);
 let tree!:ReturnType<typeof create>;
 try{
  await act(async()=>{tree=create(<AgentActivityProvider threadId="thread"><AgentCreativeCards threadId="thread" running={false}/></AgentActivityProvider>);});
  act(()=>tree.root.findByProps({testID:'agent-creative-summary'}).props.onPress());
  expect(button(tree,'核对这份草稿的生成请求')).toBeUndefined();
  act(()=>button(tree,label).props.onPress());
  expect(mockPush).toHaveBeenCalledWith({pathname:path,params});
 }finally{act(()=>tree?.unmount());}
});

test('video candidate opens its exact output identity rather than the remembered draft round',async()=>{
  read.mockResolvedValue([{kind:'draft',id:'draft',name:'视频创作',draft:{...draft,provider_id:'autodl'},jobId:'job',outputs:[{...output,mime:'video/mp4',recipe:{jobId:'job'}}]}]);
  let tree!:ReturnType<typeof create>;
  try {
    await act(async()=>{tree=create(<AgentActivityProvider threadId="thread"><AgentCreativeCards threadId="thread" running={false}/></AgentActivityProvider>);});
    act(()=>tree.root.findByProps({testID:'agent-creative-summary'}).props.onPress());
    act(()=>button(tree,'查看生成成果 1').props.onPress());
    expect(mockPush).toHaveBeenCalledWith({pathname:'/creative-output/[id]',params:{id:'output',assetId:'asset',jobId:'job',draftId:'draft'}});
  } finally { act(()=>tree?.unmount()); }
});

test('polls the actual job and lets the user open its archived original image or task details',async()=>{
  let rows:AgentCreativeActivity[]=[{kind:'draft',id:'draft',name:'图片创作',draft,jobId:'job',status:'QUEUED',outputs:[]}];
  read.mockImplementation(async()=>rows);
  let tree!:ReturnType<typeof create>;
  try{
    await act(async()=>{tree=create(<AgentActivityProvider threadId="thread"><AgentCreativeCards threadId="thread" running={false}/></AgentActivityProvider>);});
    expect(tree.root.findByProps({testID:'agent-creative-summary'}).props.accessibilityLabel).toContain('排队中');
    rows=[{...rows[0],status:'SUCCEEDED',outputs:[output]}];
    await act(async()=>{jest.advanceTimersByTime(2500);});
    expect(tree.root.findByProps({testID:'agent-creative-summary'}).props.accessibilityLabel).toContain('1 个候选可查看');
    act(()=>tree.root.findByProps({testID:'agent-creative-summary'}).props.onPress());
    act(()=>button(tree,'查看生成成果 1').props.onPress());
    expect(tree.root.findByType(ImagePreview).props.uri).toBe('file:///documents/cas/result.png');
    act(()=>tree.root.findByType(ImagePreview).props.onClose());
    act(()=>button(tree,'查看生成任务详情').props.onPress());
    expect(mockPush).toHaveBeenCalledWith({pathname:'/creative-task/[id]',params:{id:'job'}});
    await act(async()=>tree.update(<AgentActivityProvider threadId="another-thread"><AgentCreativeCards threadId="another-thread" running={false}/></AgentActivityProvider>));
    expect(tree.root.findByType(ImagePreview).props.uri).toBeNull();
    expect(button(tree,'查看生成成果 1')).toBeUndefined();
  }finally{act(()=>tree?.unmount());}
});

test('reports failed reads instead of claiming no generation and recovers on the next poll',async()=>{
  read.mockRejectedValueOnce(new Error('db busy')).mockResolvedValue([]);
  let tree!:ReturnType<typeof create>;
  try{
    await act(async()=>{tree=create(<AgentActivityProvider threadId="thread"><AgentCreativeCards threadId="thread" running={false}/></AgentActivityProvider>);});
    expect(tree.root.findByProps({testID:'agent-creative-summary'}).props.accessibilityLabel).toContain('读取失败');
    await act(async()=>{jest.advanceTimersByTime(2500);});
    expect(tree.root.findByProps({testID:'agent-creative-summary'}).props.accessibilityLabel).toContain('尚无生成任务');
  }finally{act(()=>tree?.unmount());}
});

test('shares one poll across run cards and shows results only under the owning run',async()=>{
 read.mockResolvedValue([{kind:'draft',id:'draft',runId:'run-a',name:'图片创作',draft,outputs:[output]}]);
 let tree!:ReturnType<typeof create>;
 try{
  await act(async()=>{tree=create(<AgentActivityProvider threadId="thread"><AgentCreativeCards threadId="thread" running={false} runId="run-a"/><AgentCreativeCards threadId="thread" running={false} runId="run-b"/></AgentActivityProvider>);});
  expect(read).toHaveBeenCalledTimes(1);
  const groups=tree.root.findAllByType(AgentCreativeCards);
  expect(groups[0].findAllByProps({testID:'agent-creative-summary'}).length).toBeGreaterThan(0);
  expect(groups[1].findAllByProps({testID:'agent-creative-summary'})).toHaveLength(0);
  await act(async()=>{jest.advanceTimersByTime(2500);});
  expect(read).toHaveBeenCalledTimes(2);
 }finally{act(()=>tree?.unmount());}
});


test('proposal navigation uses structural identity even when display names change',async()=>{
 read.mockResolvedValue([{id:'proposal-a',kind:'proposal',name:'待处理',projectId:'project',outputs:[]}]);
 let tree!:ReturnType<typeof create>;
 try{
  await act(async()=>{tree=create(<AgentActivityProvider threadId="thread"><AgentCreativeCards threadId="thread" running={false}/></AgentActivityProvider>);});
  act(()=>tree.root.findByProps({testID:'agent-creative-summary'}).props.onPress());act(()=>button(tree,'审阅修改').props.onPress());
  expect(mockPush).toHaveBeenCalledWith({pathname:'/creative-project/[id]',params:expect.objectContaining({id:'project',tab:'activity',proposalId:'proposal-a'})});
 }finally{act(()=>tree?.unmount());}
});

test('an empty draft offers completion first and never exposes the generation request action',async()=>{
 read.mockResolvedValue([{kind:'draft',id:'draft',name:'图片草稿',draft:{...draft,state:'EDITING',job_id:null,input_json:'{"prompt":"","width":832,"height":1216}'},outputs:[]}]);
 let tree!:ReturnType<typeof create>;
 try{
  await act(async()=>{tree=create(<AgentActivityProvider threadId="thread"><AgentCreativeCards threadId="thread" running={false}/></AgentActivityProvider>);});
  act(()=>tree.root.findByProps({testID:'agent-creative-summary'}).props.onPress());
  expect(button(tree,'完善这份草稿')).toBeDefined();
  expect(button(tree,'核对这份草稿的生成请求')).toBeUndefined();
  act(()=>button(tree,'完善这份草稿').props.onPress());
  expect(mockPush).toHaveBeenCalledWith({pathname:'/image-draft/[id]',params:{id:'draft'}});
 }finally{act(()=>tree?.unmount());}
});

test('a resolved proposal stays discoverable under its original identity with a result action',async()=>{
 read.mockResolvedValue([{id:'proposal-old',kind:'proposal',name:'项目：灯塔短片',status:'APPLIED',projectId:'project',outputs:[]}]);
 let tree!:ReturnType<typeof create>;
 try{
  await act(async()=>{tree=create(<AgentActivityProvider threadId="thread"><AgentCreativeCards threadId="thread" running={false}/></AgentActivityProvider>);});
  act(()=>tree.root.findByProps({testID:'agent-creative-summary'}).props.onPress());
  expect(button(tree,'审阅修改')).toBeUndefined();act(()=>button(tree,'查看修改结果').props.onPress());
  expect(mockPush).toHaveBeenCalledWith({pathname:'/creative-project/[id]',params:expect.objectContaining({id:'project',proposalId:'proposal-old',tab:'activity'})});
 }finally{act(()=>tree?.unmount());}
});

jest.mock('./videoRuntime',()=>({prepareCreativeVideo:jest.fn(),confirmCreativeVideo:jest.fn()}));
jest.mock('./novelAiRuntime',()=>({prepareCreativeImage:jest.fn(),confirmCreativeImage:jest.fn()}));
test('confirming an exact draft queues it without another model message',async()=>{

 const {prepareCreativeImage,confirmCreativeImage}=require('./novelAiRuntime');
 const editable={...draft,state:'EDITING',job_id:null};
 read.mockResolvedValue([{kind:'draft',id:'draft',name:'image',draft:editable,outputs:[]}]);
 const db=require('../storage/databaseClient').getDatabase();
 // This test supplies stable database identity and distinguishes scope from plan reads.
 const stableDb={...db,getFirstAsync:async(sql:string)=>sql.includes('creative_plan_steps')?null:{project_id:'project'}};
 const getDb=jest.spyOn(require('../storage/databaseClient'),'getDatabase').mockReturnValue(stableDb);
 prepareCreativeImage.mockResolvedValue({db:stableDb,draft:editable,account:{account_binding_id:'account',credential_generation_id:'generation'},versionIds:['ref'],prepared:{inputSnapshot:{width:832,height:1216},requestInput:{input:'tennis',parameters:{} }}});
 confirmCreativeImage.mockResolvedValue({id:'queued-job'});

 let tree!:ReturnType<typeof create>;try{
  await act(async()=>{tree=create(<AgentActivityProvider threadId="thread"><AgentCreativeCards threadId="thread" running={false}/></AgentActivityProvider>);});
  act(()=>tree.root.findByProps({testID:'agent-creative-summary'}).props.onPress());
  await act(async()=>button(tree,'核对这份草稿的生成请求').props.onPress());
  expect(confirmCreativeImage).not.toHaveBeenCalled();
  expect(button(tree,'确认许可并生成 1 次').props.disabled).toBe(true);
  act(()=>button(tree,'允许本次文字与素材外发').props.onPress());
  expect(button(tree,'确认许可并生成 1 次').props.disabled).toBe(true);
  act(()=>button(tree,'接受未知费用，仅允许本请求一次').props.onPress());
  await act(async()=>{const confirm=button(tree,'确认许可并生成 1 次').props.onPress;confirm();confirm();});
  expect(confirmCreativeImage).toHaveBeenCalledTimes(1);
 }finally{act(()=>tree.unmount());getDb.mockRestore();}
});

test('cancel discards local consent and scope changes reject the reviewed request',async()=>{
 const {prepareCreativeImage,confirmCreativeImage}=require('./novelAiRuntime');
 const editable={...draft,state:'EDITING',job_id:null};
 let project='project';
 const db={getFirstAsync:async(sql:string)=>sql.includes('creative_plan_steps')?null:{project_id:project}};
 const getDb=jest.spyOn(require('../storage/databaseClient'),'getDatabase').mockReturnValue(db);
 prepareCreativeImage.mockResolvedValue({db,draft:editable,account:{account_binding_id:'a',credential_generation_id:'g'},versionIds:[],prepared:{inputSnapshot:{},requestInput:{input:'effective text',parameters:{}}}});
 read.mockResolvedValue([{kind:'draft',id:'draft',name:'image',draft:editable,outputs:[]}]);
 let tree!:ReturnType<typeof create>;
 try{
  await act(async()=>{tree=create(<AgentActivityProvider threadId="thread"><AgentCreativeCards threadId="thread" running={false}/></AgentActivityProvider>);});
  act(()=>tree.root.findByProps({testID:'agent-creative-summary'}).props.onPress());
  await act(async()=>button(tree,'核对这份草稿的生成请求').props.onPress());
  act(()=>button(tree,'允许本次文字与素材外发').props.onPress());
  act(()=>button(tree,'取消，返回本轮创作').props.onPress());
  expect(confirmCreativeImage).not.toHaveBeenCalled();
  await act(async()=>button(tree,'核对这份草稿的生成请求').props.onPress());
  expect(button(tree,'允许本次文字与素材外发').props.accessibilityState.checked).toBe(false);
  act(()=>button(tree,'允许本次文字与素材外发').props.onPress());
  act(()=>button(tree,'接受未知费用，仅允许本请求一次').props.onPress());
  project='other';
  await act(async()=>button(tree,'确认许可并生成 1 次').props.onPress());
  expect(confirmCreativeImage).not.toHaveBeenCalled();
  expect(JSON.stringify(tree.toJSON())).toContain('项目范围已改变');
 }finally{act(()=>tree.unmount());getDb.mockRestore();}
});

test('missing account recovers the same draft through preparation without automatically confirming',async()=>{
 const {prepareCreativeImage,confirmCreativeImage}=require('./novelAiRuntime');
 const editable={...draft,state:'EDITING',job_id:null};
 const db={getFirstAsync:async(sql:string)=>sql.includes('creative_plan_steps')?null:{project_id:'project'}};
 const getDb=jest.spyOn(require('../storage/databaseClient'),'getDatabase').mockReturnValue(db);
 prepareCreativeImage.mockRejectedValueOnce(Error('请先连接 NovelAI 创作账号')).mockResolvedValue({db,draft:editable,account:{account_binding_id:'a',credential_generation_id:'g'},versionIds:[],prepared:{inputSnapshot:{},requestInput:{input:'test',parameters:{}}}});
 read.mockResolvedValue([{kind:'draft',id:'draft',name:'image',draft:editable,outputs:[]}]);
 let tree!:ReturnType<typeof create>;
 try{
  await act(async()=>{tree=create(<AgentActivityProvider threadId="thread"><AgentCreativeCards threadId="thread" running={false}/></AgentActivityProvider>);});
  act(()=>tree.root.findByProps({testID:'agent-creative-summary'}).props.onPress());
  await act(async()=>button(tree,'核对这份草稿的生成请求').props.onPress());
  expect(JSON.stringify(tree.toJSON())).toContain('请先连接 NovelAI');
  expect(confirmCreativeImage).not.toHaveBeenCalled();
  await act(async()=>button(tree,'重新核对原草稿').props.onPress());
  expect(prepareCreativeImage).toHaveBeenLastCalledWith('draft');
  expect(button(tree,'允许本次文字与素材外发').props.accessibilityState.checked).toBe(false);
  expect(confirmCreativeImage).not.toHaveBeenCalled();
 }finally{act(()=>tree.unmount());getDb.mockRestore();}
});
