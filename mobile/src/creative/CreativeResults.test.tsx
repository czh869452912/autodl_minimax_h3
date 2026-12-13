import React from 'react';
import { act, create } from 'react-test-renderer';
import { CreativeResults } from './CreativeResults';
import type { AssetVersion } from './types';
import type { CreativeDraft } from './drafts';
import {defaultNovelAiDraft} from './novelAiProtocol';
import {NativeModules,StyleSheet} from 'react-native';
import {ImagePreview} from '../ui/ImagePreview';
import { createEnhanceInput } from './novelAiEnhancement';
const mockDeliveries=jest.fn(async()=>[] as Array<{status:string;generation:number}>);
let mockKeyboardVisible=false;
jest.mock('../ui/useKeyboardVisible',()=>({useKeyboardVisible:()=>mockKeyboardVisible}));
const mockDismissTo=jest.fn();
const mockPush = jest.fn(), mockReplace = jest.fn(), mockExecute = jest.fn();
const mockSourceDraft=jest.fn();
const mockReadStatus=jest.fn(async()=>({status:mockStatus}));
const mockReadVersions=jest.fn(async(ids:string[])=>mockVersions.filter(v=>ids.includes(v.id)));
const mockHistoryPage=jest.fn(async({assetIds,jobId,after,before,limit=40}:any)=>{
 const all=mockVersions.filter(v=>assetIds.includes(v.assetId)&&(!jobId||v.recipe.jobId===jobId)).sort((a,b)=>(b.createdAt??0)-(a.createdAt??0)||b.versionNo-a.versionNo);
 const rows=(after?all.slice(all.findIndex(v=>v.id===after.id)+1):before?all.slice(0,all.findIndex(v=>v.id===before.id)).reverse():all).slice(0,limit);
 return {ids:rows.map(v=>v.id),stamp:JSON.stringify(rows)};
});
let mockStatus = 'SUCCEEDED', mockVersions: AssetVersion[] = [];
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, dismissTo:mockDismissTo, replace: mockReplace }), useFocusEffect: (fn: () => void) => require('react').useEffect(fn, [fn]) }));
jest.mock('./runtime', () => ({ creativeService: () => ({ project:async()=>({id:'project'}),shots:async()=>[{id:'shot',revision:7}], submittedDraftForJob:mockSourceDraft,deliveries:mockDeliveries, resultHistoryPage:mockHistoryPage, versionsByIds:mockReadVersions, execute: mockExecute }), creativeFiles:()=>({verify:async()=>({state:'AVAILABLE'})}), exportCreativeVersion: jest.fn() }));
jest.mock('../storage/databaseClient', () => ({ getDatabase: () => ({ getFirstAsync: ()=>mockReadStatus() }) }));
jest.mock('./MediaPreview', () => ({ MediaPreview: () => null }));
jest.mock('../media/VideoPlayer', () => ({ VideoPlayer: () => null }));
const draft: CreativeDraft = { id: 'draft', project_id: 'project', shot_id: 'shot', target_asset_id: 'asset', provider_id: 'novelai', workflow_id: 'image', input_json: '{}', revision: 1, state: 'SUBMITTED', job_id: 'job' };
const findButton = (tree: ReturnType<typeof create>, label: string) => tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
beforeEach(() => {
  mockKeyboardVisible=false;
  jest.clearAllMocks();mockDeliveries.mockReset().mockResolvedValue([]); mockReadStatus.mockReset().mockImplementation(async()=>({status:mockStatus}));mockStatus = 'SUCCEEDED';
  mockVersions = [2, 1].map(n => ({ id: `version-${n}`, assetId: 'asset', versionNo: n, source: 'generated', state: 'AVAILABLE', relativePath: `${n}.png`, mime: 'image/png', recipe: { jobId: 'job',input:defaultNovelAiDraft } }));
  mockExecute.mockResolvedValue({ status: 'completed', value: { draftId: 'next' } });
});

test('task results exclude other jobs from preview, history and neighbor navigation', async () => {
  mockVersions.push({...mockVersions[0],id:'foreign',versionNo:99,recipe:{jobId:'other'}});
  let tree!:ReturnType<typeof create>;
  try {
    await act(async()=>{tree=create(<CreativeResults draft={draft} onlyJob taskDetail/>);});
    expect(findButton(tree,'查看版本 99')).toBeUndefined();
    expect(findButton(tree,'查看版本 1')).toBeDefined();
    expect(findButton(tree,'查看版本 2')).toBeDefined();
    expect(mockHistoryPage.mock.calls.every(([scope])=>scope.jobId==='job')).toBe(true);
    await act(async()=>tree.update(<CreativeResults draft={draft} onlyJob taskDetail initialVersionId="foreign"/>));
    expect(tree.root.findAllByProps({accessibilityLabel:'当前图片，版本 99'})).toHaveLength(0);
  } finally { act(()=>tree?.unmount()); }
});

test('an explicit result outside the first page loads by ID and updates within the same job', async () => {
  mockVersions = Array.from({length:45},(_,i)=>({...mockVersions[0],id:`v${i}`,versionNo:i+1,createdAt:i,relativePath:`${i}.png`}));
  let tree!:ReturnType<typeof create>;
  try {
    await act(async()=>{tree=create(<CreativeResults draft={draft} onlyJob initialVersionId="v0"/>);});
    expect(tree.root.findAllByProps({accessibilityLabel:'当前图片，版本 1'}).length).toBeGreaterThan(0);
    await act(async()=>tree.update(<CreativeResults draft={draft} onlyJob initialVersionId="v1"/>));
    expect(tree.root.findAllByProps({accessibilityLabel:'当前图片，版本 2'}).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({accessibilityLabel:'当前图片，版本 1'})).toHaveLength(0);
  } finally { act(()=>tree?.unmount()); }
});

test('holding the floating compare control reveals the original without opening fullscreen or moving the stage',async()=>{
  mockVersions[0].recipe.input={...defaultNovelAiDraft,sourceVersionId:'version-1'};
  let tree!:ReturnType<typeof create>;
  try{
    await act(async()=>{tree=create(<CreativeResults draft={draft} canvas/>);});
    const control=()=>tree.root.findAll(n=>n.props.accessibilityLabel==='按住查看原图'&&n.props.onPressIn)[0];
    const overlay=()=>tree.root.findByProps({testID:'result-original-overlay'});
    const stage=tree.root.findByProps({testID:'result-image-stage'}).props.style;
    expect(StyleSheet.flatten(tree.root.findByProps({testID:'result-compare-overlay'}).props.style).position).toBe('absolute');
    expect(overlay().props.style.opacity).toBe(0);
    act(()=>control().props.onPressIn());
    expect(overlay().props.style.opacity).toBe(1);
    expect(overlay().props.source.uri).toContain('1.png');
    expect(tree.root.findAllByType(ImagePreview)).toHaveLength(0);
    expect(tree.root.findByProps({testID:'result-image-stage'}).props.style).toEqual(stage);
    act(()=>control().props.onPressOut());
    expect(overlay().props.style.opacity).toBe(0);
    act(()=>control().props.onPressIn());
    await act(async()=>tree.update(<CreativeResults draft={draft} canvas initialVersionId="version-1"/>));
    expect(tree.root.findAllByProps({testID:'result-original-overlay'})).toHaveLength(0);
    await act(async()=>tree.update(<CreativeResults draft={draft} canvas initialVersionId="version-2"/>));
    expect(overlay().props.style.opacity).toBe(0);
  }finally{act(()=>tree?.unmount());}
});

test('slow result reads do not overlap or let a delayed old status overwrite completion',async()=>{
  jest.useFakeTimers();
  let release!:(status:{status:string})=>void,tree!:ReturnType<typeof create>;
  const observed=jest.fn();
  mockReadStatus.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
  try{
    await act(async()=>{tree=create(<CreativeResults draft={draft} onJobStatus={observed}/>);});
    await act(async()=>jest.advanceTimersByTime(7500));
    expect(mockReadStatus).toHaveBeenCalledTimes(1);
    await act(async()=>release({status:'RUNNING'}));
    expect(observed).toHaveBeenLastCalledWith('RUNNING');
    await act(async()=>jest.advanceTimersByTime(2500));
    expect(observed).toHaveBeenLastCalledWith('SUCCEEDED');
  }finally{act(()=>tree?.unmount());jest.useRealTimers();}
});

test('a successful retry clears the result-read error',async()=>{
  jest.useFakeTimers();let tree!:ReturnType<typeof create>;
  mockReadStatus.mockRejectedValueOnce(new Error('SQLITE_BUSY'));
  try{
    await act(async()=>{tree=create(<CreativeResults draft={draft}/>);});
    expect(JSON.stringify(tree.toJSON())).toContain('结果读取失败');
    await act(async()=>jest.advanceTimersByTime(2500));
    expect(JSON.stringify(tree.toJSON())).not.toContain('结果读取失败');
  }finally{act(()=>tree?.unmount());jest.useRealTimers();}
});

test('results across switched video workflows show the newest generation before an older higher per-asset version',async()=>{
  mockVersions=[{...mockVersions[0],id:'older',versionNo:9,createdAt:100,recipe:{jobId:'old'}},{...mockVersions[1],id:'newest',assetId:'second',versionNo:1,createdAt:200,recipe:{jobId:'new'}}];
  let tree!:ReturnType<typeof create>;
  try{
    await act(async()=>{tree=create(<CreativeResults draft={{...draft,job_id:null,provider_id:'autodl'}} relatedAssetIds={['second']} />);});
    const buttons=tree.root.findAll(n=>n.props.accessibilityLabel?.startsWith?.('查看版本 ') && typeof n.props.onPress==='function');
    expect(buttons.map(n=>n.props.accessibilityLabel)).toEqual(['查看版本 1','查看版本 9']);
    expect(buttons[0].props.accessibilityState.selected).toBe(true);
  }finally{act(()=>tree?.unmount());}
});

test('Enhance opens an editable draft from the selected original file size without submitting generation', async () => {
  NativeModules.AutoDLMedia = { readCreativeImageInfo: jest.fn(async()=>({width:640,height:640})) };
  let tree!:ReturnType<typeof create>;
  try {
    await act(async()=>{tree=create(<CreativeResults draft={draft} />);});
    act(()=>findButton(tree,'查看版本 1').props.onPress());
    act(()=>findButton(tree,'增强 / 放大').props.onPress());
    expect(mockExecute).not.toHaveBeenCalled();
    await act(async()=>findButton(tree,'细节增强 · Enhance，调整倍率与变化强度，重新绘制细节').props.onPress());
    expect(NativeModules.AutoDLMedia.readCreativeImageInfo).toHaveBeenCalledWith(expect.stringContaining('1.png'));
    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(mockExecute).toHaveBeenCalledWith({name:'draft.createImage',payload:{fromVersionId:'version-1',projectId:'project',shotId:'shot',input:expect.objectContaining({enhancement:{scale:'max',sourceWidth:640,sourceHeight:640},width:640,height:640,sourceVersionId:'version-1',samples:1,strength:0.5,noise:0,seed:null})}},expect.any(String));
    expect(mockReplace).toHaveBeenCalledWith({pathname:'/image-draft/[id]',params:{id:'next'}});
  } finally {act(()=>tree?.unmount());delete NativeModules.AutoDLMedia;}
});

test('continuing edits restores the chosen version and preserves project and shot without growing the route stack', async () => {
  let tree!: ReturnType<typeof create>;
  try {
    await act(async () => { tree = create(<CreativeResults draft={draft} />); });
    expect(mockExecute).not.toHaveBeenCalled();
    act(() => findButton(tree, '查看版本 1').props.onPress());
    await act(async () => findButton(tree, '调整画面').props.onPress());
    expect(mockExecute).toHaveBeenCalledWith({ name: 'draft.createImage', payload: { fromVersionId: 'version-1', projectId: 'project', shotId: 'shot' } }, expect.any(String));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/image-draft/[id]', params: { id: 'next' } });
    expect(mockPush).not.toHaveBeenCalled();
  } finally { act(() => tree?.unmount()); }
});

test('image to video carries the chosen version into a draft without starting generation', async () => {
  let tree!: ReturnType<typeof create>;
  try {
    await act(async () => { tree = create(<CreativeResults draft={draft} />); });
    expect(findButton(tree,'制作视频')).toBeUndefined();
    act(()=>findButton(tree,'更多成果操作').props.onPress());
    await act(async () => findButton(tree, '制作视频').props.onPress());
    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(mockExecute).toHaveBeenCalledWith({ name: 'draft.createVideo', payload: { versionId: 'version-2', projectId: 'project', shotId: 'shot' } }, expect.any(String));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/creative-draft/[id]', params: { id: 'next' } });
  } finally { act(() => tree?.unmount()); }
});

test('unknown results offer original-job investigation and never resubmit a request', async () => {
  mockStatus = 'UNKNOWN'; mockVersions = [];
  let tree!: ReturnType<typeof create>;
  try {
    await act(async () => { tree = create(<CreativeResults draft={draft} />); });
    act(() => findButton(tree, '查看本次任务').props.onPress());
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/creative-task/[id]', params: { id: 'job', returnToWorkbench:'1' } });
    expect(mockExecute).not.toHaveBeenCalled();
    expect(JSON.stringify(tree.toJSON())).toContain('未收到生成结果');
    act(() => findButton(tree, '任务与草稿操作').props.onPress());
    expect(findButton(tree, '复制为新草稿（不立即生成）')).toBeDefined();
    expect(findButton(tree, '本次生成参数')).toBeDefined();
    expect(mockExecute).not.toHaveBeenCalled();
  } finally { act(() => tree?.unmount()); }
});

test('adjusting an enhanced result restores ordinary generation rather than silently enhancing again', async () => {
  mockVersions[0].recipe.input = createEnhanceInput(defaultNovelAiDraft, 'original', 640, 640);
  let tree!: ReturnType<typeof create>;
  try {
    await act(async () => { tree = create(<CreativeResults draft={draft} />); });
    await act(async () => findButton(tree,'调整画面').props.onPress());
    expect(mockExecute).toHaveBeenCalledWith({name:'draft.createImage',payload:expect.objectContaining({fromVersionId:'version-2',input:expect.objectContaining({action:'generate',enhance:false,enhancement:null,sourceVersionId:null})})},expect.any(String));
  } finally {act(()=>tree?.unmount());}
});

test('an editing draft can preview previous versions without a second set of result actions competing with generation', async () => {
  let tree!: ReturnType<typeof create>;
  try {
    await act(async () => { tree = create(<CreativeResults draft={{...draft,state:'EDITING',job_id:null}} />); });
    expect(findButton(tree,'全屏查看图片')).toBeDefined();
    expect(findButton(tree,'增强 / 放大')).toBeUndefined();
    expect(findButton(tree,'用于此镜头')).toBeUndefined();
    expect(findButton(tree,'更多成果操作')).toBeUndefined();
  } finally {act(()=>tree?.unmount());}
});

test('canvas tools use the selected version in place and a new job selects its own result', async () => {
  const enhance = jest.fn(), current = jest.fn(), status = jest.fn();
  let tree!: ReturnType<typeof create>;
  try {
    await act(async () => { tree = create(<CreativeResults draft={draft} canvas onEnhance={enhance} onCurrentVersion={current} onJobStatus={status} historySignal={1} />); });
    act(() => findButton(tree, '预览历史版本 1').props.onPress());
    act(() => findButton(tree, '增强图片').props.onPress());
    expect(enhance).toHaveBeenCalledWith(mockVersions[1]);
    expect(mockExecute).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(findButton(tree, '增强 / 放大')).toBeUndefined();
    expect(status).toHaveBeenLastCalledWith('SUCCEEDED');
    mockVersions = [{ ...mockVersions[0], id: 'new', versionNo: 3, recipe: { jobId: 'new-job' } }, ...mockVersions];
    await act(async () => { tree.update(<CreativeResults draft={{...draft,job_id:'new-job'}} canvas onEnhance={enhance} onCurrentVersion={current} onJobStatus={status} historySignal={1} />); });
    expect(current).toHaveBeenLastCalledWith(mockVersions[0]);
    expect(findButton(tree, '预览历史版本 1')).toBeDefined();
  } finally { act(() => tree?.unmount()); }
});

test('history scroll lock does not freeze the result of a new generation', async () => {
  const current=jest.fn();let tree!:ReturnType<typeof create>;
  try {
    await act(async()=>{tree=create(<CreativeResults draft={draft} canvas onCurrentVersion={current} historySignal={1}/>);});
    act(()=>findButton(tree,'自动滚动到最新结果 · 点击锁定历史滚动').props.onPress());
    act(()=>findButton(tree,'预览历史版本 1').props.onPress());
    mockVersions=[{...mockVersions[0],id:'new',versionNo:3,recipe:{jobId:'new-job'}},...mockVersions];
    await act(async()=>tree.update(<CreativeResults draft={{...draft,job_id:'new-job'}} canvas onCurrentVersion={current} historySignal={2}/>));
    expect(current).toHaveBeenLastCalledWith(expect.objectContaining({id:'new'}));
    act(()=>findButton(tree,'已锁定历史滚动 · 点击恢复自动滚动').props.onPress());
    expect(current).toHaveBeenLastCalledWith(expect.objectContaining({id:'new'}));
  } finally {act(()=>tree?.unmount());}
});

test('canvas seed reuse uses actual output seed including zero without generating',async()=>{
  mockVersions[0].recipe.output={seed:0};const reuse=jest.fn();let tree!:ReturnType<typeof create>;
  try{
    await act(async()=>{tree=create(<CreativeResults draft={draft} canvas onReuse={reuse}/>);});
    act(()=>findButton(tree,'复用 Seed').props.onPress());
    expect(reuse).toHaveBeenCalledWith({seed:0});expect(mockExecute).not.toHaveBeenCalled();
  }finally{act(()=>tree?.unmount());}
});

test('video task detail provides measurable playback bounds inside the scrolling results',async()=>{
 mockVersions=[{...mockVersions[0],mime:'video/mp4',relativePath:'movie.mp4'}];let tree!:ReturnType<typeof create>;
 try{await act(async()=>{tree=create(<CreativeResults draft={{...draft,provider_id:'autodl'}} taskDetail/>);});
  expect(StyleSheet.flatten(tree.root.findByProps({testID:'result-video-stage'}).props.style).height).toBeGreaterThanOrEqual(220);
  expect(tree.root.findByType(require('../media/VideoPlayer').VideoPlayer).props.source).toContain('movie.mp4');
 }finally{act(()=>tree?.unmount());}
});


test('video discovers a delayed automatic save and never shows a large save action',async()=>{
 jest.useFakeTimers();let tree!:ReturnType<typeof create>;
 mockVersions=[{...mockVersions[0],mime:'video/mp4',relativePath:'video.mp4'}];
 try{
  await act(async()=>{tree=create(<CreativeResults draft={{...draft,provider_id:'autodl',shot_id:null}} dock/>);});
  expect(findButton(tree,'保存到相册')).toBeUndefined();
  expect(findButton(tree,'保存视频到系统相册')).toBeDefined();
  mockDeliveries.mockResolvedValue([{status:'PUBLISHING',generation:1}]);
  await act(async()=>jest.advanceTimersByTime(2000));
  expect(findButton(tree,'正在保存到系统相册').props.disabled).toBe(true);
  mockDeliveries.mockResolvedValue([{status:'EXPORTED',generation:1}]);
  await act(async()=>jest.advanceTimersByTime(2000));
  expect(findButton(tree,'已保存到系统相册').props.disabled).toBe(true);
  expect(findButton(tree,'保存视频到系统相册')).toBeUndefined();
 }finally{act(()=>tree?.unmount());jest.useRealTimers();}
});


test('unchanged history does not reload recipes, but file-state changes refresh it',async()=>{
  jest.useFakeTimers();let tree!:ReturnType<typeof create>;
  try{
    await act(async()=>{tree=create(<CreativeResults draft={draft}/>);});
    const reads=mockReadVersions.mock.calls.length;
    await act(async()=>jest.advanceTimersByTime(2500));
    expect(mockReadVersions).toHaveBeenCalledTimes(reads);
    mockVersions=[{...mockVersions[0],state:'MISSING'},mockVersions[1]];
    await act(async()=>jest.advanceTimersByTime(2500));
    expect(mockReadVersions.mock.calls.length).toBeGreaterThan(reads);
  }finally{act(()=>tree?.unmount());jest.useRealTimers();}
});


test('adopting a video explicitly selects the candidate and returns to its original shot',async()=>{
  mockVersions=[{...mockVersions[0],mime:'video/mp4',relativePath:'video.mp4'}];
  let tree!:ReturnType<typeof create>;
  try{
    await act(async()=>{tree=create(<CreativeResults draft={{...draft,provider_id:'autodl'}}/>);});
    expect(mockExecute).not.toHaveBeenCalled();
    await act(async()=>findButton(tree,'用于此镜头').props.onPress());
    expect(mockExecute).toHaveBeenCalledWith({name:'shot.selectOutput',payload:{id:'shot',expectedRevision:7,slot:'selected_video',versionId:'version-2'}},expect.any(String));
    await act(async()=>findButton(tree,'返回此镜头').props.onPress());
    expect(mockDismissTo).toHaveBeenCalledWith({pathname:'/creative-project/[id]',params:expect.objectContaining({id:'project',tab:'shots',shotId:'shot'})});
  }finally{act(()=>tree?.unmount());}
});


test('editing a task result preserves its source while editing inside a workbench replaces the editor',async()=>{
 let tree!:ReturnType<typeof create>;
 try{
  await act(async()=>{tree=create(<CreativeResults draft={draft} host="task" taskDetail onlyJob/>);});
  await act(async()=>findButton(tree,'更多成果操作').props.onPress());
  await act(async()=>findButton(tree,'以此图生成').props.onPress());
  expect(mockPush).toHaveBeenCalledWith({pathname:'/image-draft/[id]',params:{id:'next'}});expect(mockReplace).not.toHaveBeenCalled();
  await act(async()=>tree.update(<CreativeResults draft={draft}/>));
  await act(async()=>findButton(tree,'更多成果操作').props.onPress());
  await act(async()=>findButton(tree,'以此图生成').props.onPress());
  expect(mockReplace).toHaveBeenCalledWith({pathname:'/image-draft/[id]',params:{id:'next'}});
 }finally{act(()=>tree?.unmount());}
});


test('video canvas fits remaining height and exposes video actions without the scrolling detail layout',async()=>{
 mockVersions=[{...mockVersions[0],mime:'video/mp4',relativePath:'movie.mp4'}];const edit=jest.fn();let tree!:ReturnType<typeof create>;
 try{
  await act(async()=>{tree=create(<CreativeResults draft={{...draft,provider_id:'autodl'}} canvas onlyJob onEditVideo={edit}/>);});
  const stage=StyleSheet.flatten(tree.root.findByProps({testID:'result-video-stage'}).props.style);
  expect(stage.flex).toBe(1);expect(stage.minHeight).toBe(0);expect(stage.height).toBeUndefined();
  expect(findButton(tree,'保存视频到系统相册')).toBeDefined();expect(findButton(tree,'保存图片到系统相册')).toBeUndefined();
  act(()=>findButton(tree,'调整后再生成').props.onPress());expect(edit).toHaveBeenCalledTimes(1);
 }finally{act(()=>tree?.unmount());}
});

test('image canvas keeps history hidden until its explicit history control opens it',async()=>{
 let tree!:ReturnType<typeof create>;
 try{
  await act(async()=>{tree=create(<CreativeResults draft={draft} canvas historyVisible={false}/>);});
  expect(findButton(tree,'预览历史版本 1')).toBeUndefined();
  expect(tree.root.findAll(n=>n.props.accessibilityLabel==='生成历史搜索')).toHaveLength(0);
  await act(async()=>tree.update(<CreativeResults draft={draft} canvas historyVisible/>));
  expect(tree.root.findByProps({testID:'image-filmstrip'}).props.horizontal).toBe(true);
  expect(findButton(tree,'全部历史')).toBeDefined();
 }finally{act(()=>tree?.unmount());}
});

test('history browser keeps a stable grid and query across keyboard transitions',async()=>{
  const selected=jest.fn();let tree!:ReturnType<typeof create>;
  const render=()=> <CreativeResults draft={draft} canvas historyVisible onCurrentVersion={selected}/>;
  try{
    await act(async()=>{tree=create(render());});
    act(()=>findButton(tree,'全部历史').props.onPress());
    const search=()=>tree.root.findAll(n=>n.props.accessibilityLabel==='搜索生成历史'&&typeof n.props.onChangeText==='function')[0];
    act(()=>search().props.onChangeText('12345'));
    const version=selected.mock.calls.at(-1)?.[0]?.id;
    mockKeyboardVisible=true;
    await act(async()=>tree.update(render()));
    expect(search().props.value).toBe('12345');
    expect(StyleSheet.flatten(tree.root.findByProps({testID:'history-preview-region'}).props.style).display).not.toBe('none');
    expect(findButton(tree,'关闭生成历史')).toBeDefined();
    expect(selected.mock.calls.at(-1)?.[0]?.id).toBe(version);
    mockKeyboardVisible=false;
    await act(async()=>tree.update(render()));
    expect(search().props.value).toBe('12345');
    expect(StyleSheet.flatten(tree.root.findByProps({testID:'history-preview-region'}).props.style).display).not.toBe('none');
  }finally{act(()=>tree?.unmount());}
});

test('the Seed row keeps the same height when a reusable Seed appears',async()=>{
 let tree!:ReturnType<typeof create>;
 try{
   mockVersions[0].recipe.output={seed:0};
   await act(async()=>{tree=create(<CreativeResults draft={draft} canvas historyVisible onReuse={()=>undefined}/>);});
   const seedHeight=()=>StyleSheet.flatten(tree.root.findByProps({testID:'image-seed-row'}).props.style).height;
   const height=seedHeight();
   expect(height).toBeGreaterThanOrEqual(28);
   expect(findButton(tree,'复用 Seed')).toBeDefined();
   await act(async()=>findButton(tree,'预览历史版本 1').props.onPress());
   expect(findButton(tree,'复用 Seed')).toBeUndefined();
   expect(seedHeight()).toBe(height);
   expect(tree.root.findByProps({testID:'image-filmstrip'}).props.horizontal).toBe(true);
 }finally{act(()=>tree?.unmount());}
});

test('workbench copies the selected historical job, not the latest task',async()=>{
 let tree!:ReturnType<typeof create>;
 try{
   mockVersions[1].recipe.jobId='old-job';
   mockSourceDraft.mockResolvedValue({...draft,job_id:'old-job',id:'old-draft'});
   await act(async()=>{tree=create(<CreativeResults draft={draft} canvas initialVersionId="version-1"/>);});
   await act(async()=>findButton(tree,'更多成果操作').props.onPress());
   expect(mockSourceDraft).toHaveBeenCalledWith('old-job');
   expect(findButton(tree,'版本历史 · 2')).toBeUndefined();
   await act(async()=>findButton(tree,'复制为新草稿').props.onPress());
   expect(mockExecute).toHaveBeenCalledWith({name:'draft.copySubmitted',payload:{id:'old-draft'}},expect.any(String));
   expect(mockPush).toHaveBeenCalledWith({pathname:'/image-draft/[id]',params:{id:'next'}});
 }finally{act(()=>tree?.unmount());}
});

test('task hides save after successful export and never links back to itself',async()=>{
 mockDeliveries.mockResolvedValue([{status:'EXPORTED',generation:1}]);
 let tree!:ReturnType<typeof create>;
 try{
  await act(async()=>{tree=create(<CreativeResults draft={draft} host="task" taskDetail onlyJob/>);});
  expect(findButton(tree,'保存到相册')).toBeUndefined();
  expect(findButton(tree,'保存图片到系统相册')).toBeUndefined();
  expect(JSON.stringify(tree.toJSON())).toContain('已存入系统相册');
  mockDeliveries.mockResolvedValue([]);
  await act(async()=>{findButton(tree,'查看版本 1').props.onPress();});
  expect(findButton(tree,'保存到相册')).toBeDefined();
  expect(JSON.stringify(tree.toJSON())).not.toContain('已存入系统相册');
  expect(findButton(tree,'查看本轮任务')).toBeUndefined();
 }finally{act(()=>tree?.unmount());}
});

test('submission keeps the selected preview mounted until the new image is available',async()=>{
 jest.useFakeTimers();const current=jest.fn();let tree!:ReturnType<typeof create>;
 const render=(id:string)=><CreativeResults draft={{...draft,job_id:id}} canvas onCurrentVersion={current} historySignal={1}/>;
 try{
  await act(async()=>{tree=create(render('job'));});
  act(()=>findButton(tree,'预览历史版本 1').props.onPress());
  const stage=tree.root.findByProps({testID:'result-image-stage'});
  current.mockClear();
  mockStatus='RUNNING';
  await act(async()=>tree.update(render('next')));
  expect(tree.root.findByProps({testID:'result-image-stage'})).toBe(stage);
  expect(current).not.toHaveBeenCalled();
  mockVersions=[{...mockVersions[0],id:'fresh',versionNo:3,recipe:{jobId:'next'}},...mockVersions];
  await act(async()=>jest.advanceTimersByTime(2500));
  expect(current.mock.calls.map(([row])=>row?.id)).toEqual(['fresh']);
 }finally{act(()=>tree?.unmount());jest.useRealTimers();}
});
