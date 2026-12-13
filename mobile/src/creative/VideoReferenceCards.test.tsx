import React from 'react';
import {act,create} from 'react-test-renderer';
import {VideoComposer} from './VideoComposer';
import {VideoReferenceCards} from './VideoReferenceCards';
import {Text} from 'react-native';
import {AudioVersionPreview} from './AudioVersionPreview';
jest.mock('./AudioVersionPreview',()=>({AudioVersionPreview:()=>null}));
const rows=['a','b'].map(version_id=>({version_id,relative_path:version_id+'.mp3',mime:'audio/mpeg',byte_size:1000,state:'AVAILABLE',blob_sha256:version_id}));
test('only one selected audio is mounted; leaving editor stops it; direct removal affects only the chosen reference',()=>{
 let tree!:ReturnType<typeof create>;const replace=jest.fn();
 const render=(active=true)=><VideoReferenceCards active={active} kind="audio" rows={rows} minimum={0} maximum={3} editable onAdd={()=>{}} onPreview={()=>{}} onReplace={replace}/>;
 try{
  act(()=>{tree=create(render());});
  const button=(label:string)=>tree.root.findAll(n=>n.props.accessibilityLabel===label&&n.props.onPress)[0];
  expect(tree.root.findAllByType(AudioVersionPreview)).toHaveLength(0);
  act(()=>button('试听音频 1').props.onPress());
  expect(tree.root.findByType(AudioVersionPreview).props.version.id).toBe('a');
  act(()=>button('试听音频 2').props.onPress());
  expect(tree.root.findAllByType(AudioVersionPreview)).toHaveLength(1);
  expect(tree.root.findByType(AudioVersionPreview).props.version.id).toBe('b');
  act(()=>tree.update(render(false)));
  expect(tree.root.findAllByType(AudioVersionPreview)).toHaveLength(0);
  act(()=>tree.update(render()));
  expect(button('管理参考音频 2')).toBeUndefined();
  act(()=>button('移除参考音频 2').props.onPress());
  expect(replace).toHaveBeenCalledWith(['a']);
 }finally{act(()=>tree?.unmount());}
});

test.each(['image','audio'] as const)('%s exposes replace, remove and ordering without opening a menu',kind=>{
 let tree!:ReturnType<typeof create>;
 const swap=jest.fn(),replace=jest.fn(),preview=jest.fn();
 const label=kind==='image'?'参考图':'参考音频';
 try{
  act(()=>{tree=create(<VideoReferenceCards kind={kind} rows={rows} minimum={0} maximum={3} editable onAdd={()=>{}} onPreview={preview} onReplace={replace} onSwap={swap}/>);});
  const button=(name:string)=>tree.root.findAll(n=>n.props.accessibilityLabel===name&&n.props.onPress)[0];
  act(()=>button('替换'+label+' 2').props.onPress());
  expect(swap).toHaveBeenCalledWith('b');
  expect(preview).not.toHaveBeenCalled();
  act(()=>button('向后移动'+label+' 1').props.onPress());
  expect(replace).toHaveBeenCalledWith(['b','a']);
  act(()=>button('移除'+label+' 1').props.onPress());
  expect(replace).toHaveBeenLastCalledWith(['b']);
  if(kind==='image'){
    act(()=>button('预览参考图 1').props.onPress());
    expect(preview).toHaveBeenCalledTimes(1);
  }
 }finally{act(()=>tree?.unmount());}
});

test('composer uses separate icon targets and keeps only playback and citation when typing',()=>{
 const swap=jest.fn(),remove=jest.fn(),preview=jest.fn();
 const media=rows.map((row,i)=>({...row,slot:i?'audio':'image',ordinal:0}));
 const render=(keyboard:boolean)=><VideoComposer rows={media} h3 editable active canChangeMedia swap={swap} remove={remove}
   keyboard={keyboard} compact={false} media hasPrompt text="" onChange={jest.fn()} onPreview={preview}
   manage={jest.fn()} expand={jest.fn()} assist={jest.fn()}/>;
 let tree!:ReturnType<typeof create>;
 try{
   act(()=>{tree=create(render(false));});
   const button=(label:string)=>tree.root.findAll(n=>n.props.accessibilityLabel===label&&n.props.onPress)[0];
   expect(tree.root.findAllByType(Text).some(n=>['替换','移除'].includes(n.props.children))).toBe(false);
   act(()=>button('替换参考图 1').props.onPress());
   expect(swap).toHaveBeenCalledWith('image','a');
   act(()=>button('移除参考音频 1').props.onPress());
   expect(remove).toHaveBeenCalledWith('audio','b');
   expect(preview).not.toHaveBeenCalled();
   act(()=>tree.update(render(true)));
   expect(button('移除参考图 1')).toBeUndefined();
   expect(button('替换参考音频 1')).toBeUndefined();
   expect(button('试听音频 1')).toBeDefined();
   expect(button('插入 @audio0')).toBeDefined();
   expect(button('插入 @image0')).toBeDefined();
 }finally{act(()=>tree?.unmount());}
});
