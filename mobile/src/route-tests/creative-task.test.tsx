import React from 'react';
import { act, create } from 'react-test-renderer';
import { Alert, Text } from 'react-native';

let mockProvider='novelai',mockReviewed=false;
const mockAcknowledge=jest.fn(async()=>{mockReviewed=true;});
const mockBack=jest.fn();
jest.mock('expo-router',()=>({useLocalSearchParams:()=>({id:'original',returnToWorkbench:'1'}),useRouter:()=>({back:mockBack,canGoBack:()=>true}),useFocusEffect:(fn:()=>void)=>require('react').useEffect(fn,[fn])}));
const mockDb={getFirstAsync:async()=>({id:'draft',provider_id:mockProvider,target_asset_id:'asset',job_id:'original'})};
jest.mock('../storage/databaseClient',()=>({getDatabase:()=>mockDb}));
jest.mock('../jobs/repository',()=>({createJobRepository:()=>({get:async()=>({id:'original',status:'UNKNOWN',adapterId:mockProvider==='novelai'?'novelai-image':'autodl-comfyui',inputSnapshot:{prompt:'scene'},createdAt:1})})}));
jest.mock('../creative/taskRecovery',()=>({unknownTaskReviewed:async()=>mockReviewed,acknowledgeUnknownTask:(...args:unknown[])=>(mockAcknowledge as any)(...args)}));
jest.mock('../creative/CreativeResults',()=>({CreativeResults:()=>null,creativeJobLabel:(status:string)=>status}));
jest.mock('../tasks/taskServices',()=>({getTaskServices:jest.fn()}));
jest.mock('react-native-safe-area-context',()=>({SafeAreaView:require('react-native').View}));
import CreativeTask from '../../app/creative-task/[id]';
import { CreativeResults } from '../creative/CreativeResults';

test.each(['novelai','autodl'])('%s unknown task exposes provider-specific review and returns to the existing canvas',async provider=>{
  mockProvider=provider;mockReviewed=false;jest.clearAllMocks();
  const alert=jest.spyOn(Alert,'alert').mockImplementation(()=>undefined);
  let tree!:ReturnType<typeof create>;
  const button=(label:string)=>tree.root.findAll(n=>n.props.accessibilityLabel===label&&typeof n.props.onPress==='function')[0];
  try{
    await act(async()=>{tree=create(<CreativeTask/>);});
    expect(tree.root.findByType(CreativeResults).props.onlyJob).toBe(true);
    expect(tree.root.findByType(CreativeResults).props.draft.job_id).toBe('original');
    expect(button('返回创作页')).toBeDefined();
    expect(button('打开 NovelAI 核查')).toBeUndefined();
    if(provider==='novelai'){
      expect(JSON.stringify(tree.toJSON())).toContain('可能已消耗 Anlas');
      expect(JSON.stringify(tree.toJSON())).not.toContain('核查');
    }else expect(button('打开 AutoDL 核查')).toBeDefined();
    expect(mockAcknowledge).not.toHaveBeenCalled();
    expect(button('已核查，解除本次等待')).toBeUndefined();
    act(()=>button('返回创作页').props.onPress());
    expect(mockBack).toHaveBeenCalledTimes(1);
  }finally{act(()=>tree?.unmount());jest.restoreAllMocks();}
});
