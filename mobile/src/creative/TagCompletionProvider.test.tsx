import React from 'react';
import {act,create} from 'react-test-renderer';
import {TextInput,NativeModules,ScrollView,StyleSheet} from 'react-native';
import {TagCompletionProvider,TagCompletionToggle,TagSuggestionBar} from './TagCompletionProvider';
import {WeightedPromptInput} from './WeightedPromptInput';
import {localTags,officialTags} from './tagDictionary';
jest.mock('./tagDictionary',()=>({localTags:jest.fn(async()=>[{name:'blue_hair',source:'local'}]),officialTags:jest.fn(async()=>[]),rankSuggestions:(items:any[])=>items,rememberTag:jest.fn()}));
beforeEach(()=>{jest.useFakeTimers();jest.clearAllMocks();NativeModules.AutoDLMedia={focusedInputCaret:jest.fn(async()=>({y:300,height:20,composing:false}))};});
afterEach(()=>{jest.useRealTimers();delete NativeModules.AutoDLMedia;});
test('inline completion replaces the selected token preserving weight syntax',async()=>{
 let tree:any;const change=jest.fn();
 try{act(()=>{tree=create(<TagCompletionProvider><WeightedPromptInput model="nai-diffusion-5-full" value="1.2::blue ha::" onChangeText={change}/></TagCompletionProvider>);});
 const input=tree.root.findByType(TextInput);
 act(()=>{input.props.onFocus({});input.props.onSelectionChange({nativeEvent:{selection:{start:12,end:12}}});});
 // Correct position is immediately before the closing double colon.
 act(()=>input.props.onSelectionChange({nativeEvent:{selection:{start:12,end:12}}}));
 await act(async()=>{await jest.advanceTimersByTimeAsync(150);});
 const item=tree.root.findAll((n:any)=>n.props.accessibilityLabel==='补全标签 blue_hair'&&n.props.onPress)[0];expect(item).toBeTruthy();
 act(()=>item.props.onPress());expect(change).toHaveBeenCalledWith('1.2::blue hair::');
 }finally{act(()=>tree?.unmount());}
});
test('does not query while the native IME is composing',async()=>{
 NativeModules.AutoDLMedia.focusedInputCaret.mockResolvedValue({composing:true});let tree:any;
 try{act(()=>{tree=create(<TagCompletionProvider><WeightedPromptInput model="nai-diffusion-5-full" value="蓝头"/></TagCompletionProvider>);});const input=tree.root.findByType(TextInput);act(()=>{input.props.onFocus({});input.props.onSelectionChange({nativeEvent:{selection:{start:2,end:2}}});});await act(async()=>{await jest.advanceTimersByTimeAsync(600);});expect(localTags).not.toHaveBeenCalled();expect(officialTags).not.toHaveBeenCalled();}finally{act(()=>tree?.unmount());}
});
test('only the editor toggle controls completion without a redundant close button',async()=>{
 let tree:any;
 try{
  act(()=>{tree=create(<TagCompletionProvider><TagCompletionToggle/><WeightedPromptInput model="nai-diffusion-5-full" value="blue ha"/></TagCompletionProvider>);});
  const button=(label:string)=>tree.root.findAll((n:any)=>n.props.accessibilityLabel===label&&n.props.onPress)[0];
  const input=tree.root.findByType(TextInput);
  act(()=>{input.props.onFocus({});input.props.onSelectionChange({nativeEvent:{selection:{start:7,end:7}}});});
  await act(async()=>{await jest.advanceTimersByTimeAsync(150);});
  expect(button('本次关闭标签补全')).toBeUndefined();
  act(()=>button('标签补全').props.onPress());
  expect(button('标签补全').props.accessibilityState.checked).toBe(false);
  expect(button('补全标签 blue_hair')).toBeUndefined();
  act(()=>button('标签补全').props.onPress());
  await act(async()=>{await jest.advanceTimersByTimeAsync(150);});
  expect(button('补全标签 blue_hair')).toBeTruthy();
 }finally{act(()=>tree?.unmount());}
});


test('all candidates stay in one horizontal row and the eighth can be chosen',async()=>{
 (localTags as jest.Mock).mockResolvedValueOnce(Array.from({length:12},(_,i)=>({name:'blue_'+i,source:'local'})));
 let tree:any;const change=jest.fn();
 try{
  act(()=>{tree=create(<TagCompletionProvider><WeightedPromptInput model="test" value="blue" onChangeText={change}/></TagCompletionProvider>);});
  const input=tree.root.findByType(TextInput);act(()=>{input.props.onFocus({});input.props.onSelectionChange({nativeEvent:{selection:{start:4,end:4}}});});
  await act(async()=>{await jest.advanceTimersByTimeAsync(150);});
  const list=tree.root.findByType(ScrollView);expect(list.props.horizontal).toBe(true);expect(list.props.keyboardShouldPersistTaps).toBe('always');expect(list.props.style.flex).toBe(1);
  const item=tree.root.findAll((n:any)=>n.props.accessibilityLabel==='补全标签 blue_7'&&n.props.onPress)[0];act(()=>item.props.onPress());
  expect(change).toHaveBeenCalledWith('blue 7, ');
  act(()=>input.props.onSelectionChange({nativeEvent:{selection:{start:4,end:4}}}));
  expect(tree.root.findByType(TextInput).props.selection).toEqual({start:8,end:8});
  act(()=>input.props.onSelectionChange({nativeEvent:{selection:{start:8,end:8}}}));
  expect(tree.root.findByType(TextInput).props.selection).toBeUndefined();
 }finally{act(()=>tree?.unmount());}
});


test('Android commits text and UTF-16 selection together and stale native selection events cannot move the accepted caret',async()=>{
 const handle=jest.spyOn(require('react-native'),'findNodeHandle').mockReturnValue(42);
 NativeModules.AutoDLMedia.replaceFocusedPrompt=jest.fn(async()=>true);
 let tree:any;const change=jest.fn(),selected=jest.fn();
 const value='🌌, blue ha extra, sky',caret=value.indexOf(' extra');
 try{
  act(()=>{tree=create(<TagCompletionProvider><WeightedPromptInput model="test" value={value} onChangeText={change} onSelectionChange={selected}/></TagCompletionProvider>);});
  const input=tree.root.findByType(TextInput);act(()=>{input.props.onFocus({});input.props.onSelectionChange({nativeEvent:{selection:{start:caret,end:caret}}});});
  await act(async()=>{await jest.advanceTimersByTimeAsync(150);});
  await act(async()=>tree.root.findAll((n:any)=>n.props.accessibilityLabel==='补全标签 blue_hair'&&n.props.onPress)[0].props.onPress());
  expect(NativeModules.AutoDLMedia.replaceFocusedPrompt).toHaveBeenCalledWith(42,value,caret,caret,'🌌, blue hair, extra, sky',15);
  expect(change).not.toHaveBeenCalled();selected.mockClear();
  act(()=>input.props.onSelectionChange({nativeEvent:{selection:{start:20,end:20}}}));expect(selected).not.toHaveBeenCalled();
  act(()=>{input.props.onChangeText('🌌, blue hair, extra, sky');input.props.onSelectionChange({nativeEvent:{selection:{start:15,end:15}}});});
  expect(change).toHaveBeenCalledTimes(1);expect(selected).toHaveBeenCalledTimes(1);
 }finally{act(()=>tree?.unmount());handle.mockRestore();}
});

test('docked suggestions keep their height through caret movement, selection, empty results and acceptance',async()=>{
 let tree!:ReturnType<typeof create>;
 function Editor({keyboard}:{keyboard:boolean}){
  const [value,setValue]=React.useState('sky, blue ha');
  return <TagCompletionProvider docked>
    <WeightedPromptInput model="test" value={value} onChangeText={setValue}/>
    <TagSuggestionBar visible={keyboard}/>
  </TagCompletionProvider>;
 }
 const dock=()=>tree.root.findByProps({testID:'tag-suggestion-dock'});
 const candidates=()=>tree.root.findAll(n=>n.props.accessibilityLabel==='补全标签 blue_hair'&&n.props.onPress);
 const select=(start:number,end=start)=>act(()=>tree.root.findByType(TextInput).props.onSelectionChange({nativeEvent:{selection:{start,end}}}));
 const settle=()=>act(async()=>{await jest.advanceTimersByTimeAsync(160);});
 try{
  act(()=>{tree=create(<Editor keyboard/>);});
  const original=dock();
  const initialHeight=StyleSheet.flatten(original.props.style).height;
  expect(initialHeight).toBeGreaterThanOrEqual(44);
  const check=()=>{
   expect(dock()).toBe(original);
   expect(StyleSheet.flatten(dock().props.style).height).toBe(initialHeight);
  };
  act(()=>tree.root.findByType(TextInput).props.onFocus({}));
  select(12);
  check();
  await settle();
  expect(candidates().length).toBeGreaterThan(0);
  check();
  select(5,12);
  expect(candidates()).toHaveLength(0);
  check();
  select(4);
  check();
  (localTags as jest.Mock).mockResolvedValueOnce([]);
  select(3);
  await settle();
  expect(candidates()).toHaveLength(0);
  check();
  select(12);
  await settle();
  act(()=>candidates()[0].props.onPress());
  expect(candidates()).toHaveLength(0);
  check();
  select('sky, blue hair, '.length);
  select(3);
  await settle();
  expect(localTags).toHaveBeenLastCalledWith('sky');
  expect(candidates().length).toBeGreaterThan(0);
  check();
  act(()=>tree.update(<Editor keyboard={false}/>));
  expect(tree.root.findAllByProps({testID:'tag-suggestion-dock'})).toHaveLength(0);
 }finally{act(()=>tree?.unmount());}
});

test('browsing preserves category alongside source, filters the same results and applies the selection',async()=>{
 (localTags as jest.Mock).mockResolvedValueOnce([
   {name:'blue_one',source:'local',category:1},
   {name:'blue_two',source:'local',category:3},
 ]);
 (officialTags as jest.Mock).mockResolvedValueOnce([
   {name:'blue_three',source:'official',category:4},{name:'blue_four',source:'official'},
 ]);
 let tree!:ReturnType<typeof create>;
 const change=jest.fn();
 const button=(label:string)=>tree.root.findAll(n=>n.props.accessibilityLabel===label&&n.props.onPress)[0];
 const press=(label:string)=>act(()=>button(label).props.onPress());
 try{
  act(()=>{tree=create(<TagCompletionProvider docked>
    <WeightedPromptInput model="test" value="blue" onChangeText={change}/>
    <TagSuggestionBar visible/>
  </TagCompletionProvider>);});
  const dock=tree.root.findByProps({testID:'tag-suggestion-dock'});
  const input=tree.root.findByType(TextInput);
  act(()=>{input.props.onFocus({});input.props.onSelectionChange({nativeEvent:{selection:{start:4,end:4}}});});
  await act(async()=>{await jest.advanceTimersByTimeAsync(550);});
  expect(button('补全标签 blue_three').props.accessibilityValue.text).toBe('角色 · 官方');
  expect(button('补全标签 blue_four').props.accessibilityValue.text).toBe('官方');
  press('展开标签候选');
  expect(tree.root.findByProps({testID:'tag-suggestion-dock'})).toBe(dock);
  press('筛选官方');
  expect(button('补全标签 blue_one')).toBeUndefined();
  expect(button('补全标签 blue_three')).toBeDefined();
  press('筛选角色');
  expect(button('补全标签 blue_four')).toBeUndefined();
  press('收起标签候选');
  expect(button('补全标签 blue_two')).toBeDefined();
  press('展开标签候选');
  press('筛选画师');
  expect(button('补全标签 blue_three')).toBeUndefined();
  press('补全标签 blue_one');
  expect(change).toHaveBeenCalledWith('blue one, ');
  expect(button('收起标签候选')).toBeUndefined();
  expect(officialTags).toHaveBeenCalledTimes(1);
 }finally{act(()=>tree?.unmount());}
});

test('late results cannot follow the cursor into a different token or a selected range',async()=>{
 let resolve!:(rows:unknown[])=>void;
 (localTags as jest.Mock).mockImplementationOnce(()=>new Promise(done=>{resolve=done;}));
 let tree!:ReturnType<typeof create>;
 try{
  act(()=>{tree=create(<TagCompletionProvider docked>
    <WeightedPromptInput model="test" value="sky, blue"/>
    <TagSuggestionBar visible/>
  </TagCompletionProvider>);});
  const input=tree.root.findByType(TextInput);
  act(()=>{input.props.onFocus({});input.props.onSelectionChange({nativeEvent:{selection:{start:3,end:3}}});});
  await act(async()=>{await jest.advanceTimersByTimeAsync(150);});
  act(()=>input.props.onSelectionChange({nativeEvent:{selection:{start:9,end:9}}}));
  await act(async()=>{await jest.advanceTimersByTimeAsync(150);resolve([{name:'skyline'}]);});
  expect(tree.root.findAllByProps({accessibilityLabel:'补全标签 skyline'})).toHaveLength(0);
  expect(tree.root.findAllByProps({accessibilityLabel:'补全标签 blue_hair'}).length).toBeGreaterThan(0);
  act(()=>input.props.onSelectionChange({nativeEvent:{selection:{start:5,end:9}}}));
  await act(async()=>{await jest.advanceTimersByTimeAsync(500);});
  expect(officialTags).not.toHaveBeenCalled();
  expect(tree.root.findByProps({testID:'tag-suggestion-dock'})).toBeDefined();
 }finally{act(()=>tree?.unmount());}
});
