import { readPromptRuns, endPromptRun } from '../agent/runState';
import * as FileSystem from 'expo-file-system/legacy';
import CryptoJS from 'crypto-js';
import { proposalSchema, type AssistMessage } from './promptAssistant';
const folder=()=>`${FileSystem.documentDirectory}prompt-assistant/`;
const path=(id:string)=>`${folder()}${CryptoJS.SHA256(id).toString()}.json`;
const queues=new Map<string,Promise<void>>();
export async function readPromptSession(id:string):Promise<AssistMessage[]> {
  await queues.get(id)?.catch(()=>undefined);
  const file=path(id);if(!(await FileSystem.getInfoAsync(file)).exists)return [];
  const data=JSON.parse(await FileSystem.readAsStringAsync(file));
  if(!Array.isArray(data))throw new Error('提示词讨论记录无法读取');
  const messages:AssistMessage[]=[];
  for(const [index,m] of data.entries()){
    if(!['user','assistant'].includes(m?.role)||typeof m.content!=='string')continue;
    const mid=typeof m.id==='string'?m.id:`legacy-${CryptoJS.SHA256(id).toString().slice(0,12)}-${index}`;
    // Older clients serialized full patches as synthetic user turns.
    const legacy=!m.format&&m.role==='user';
    if(m.event==='applied'||m.event==='undone'||(legacy&&(/^已采用修改：\{/.test(m.content)||m.content==='已撤销上次采用，请以当前草稿为准。'))){
      const undone=m.event==='undone'||(legacy&&m.content.startsWith('已撤销'));
      messages.push({id:mid,role:'user',event:undone?'undone':'applied',content:undone?'已撤销上次采用':'已采用建议到当前草稿'});
      continue;
    }
    if(m.content.length>30000)continue;
    const entry:AssistMessage={id:mid,role:m.role,content:m.content};
    const run=readPromptRuns({h3Runs:[m.run]})[0];
    if(run&&run.tools.every(t=>t&&typeof t.startedAt==='number'))entry.run=endPromptRun(run,'interrupted',run.tools.reduce((last,t)=>Math.max(last,t.endedAt??t.startedAt),run.startedAt));
    const suggestion=proposalSchema.safeParse(m.proposal);
    if(m.role==='assistant'&&suggestion.success&&(!run||run.status==='completed')){
      entry.proposal=suggestion.data;
      // Legacy context strings lacked reference identity. Keep them readable but require a new proposal.
      if(typeof m.base==='string'&&m.base.startsWith('v2:'))entry.base=m.base;
    }
    messages.push(entry);
  }
  return messages;
}
export function writePromptSession(id:string,messages:AssistMessage[]) {
  const payload=JSON.stringify(messages.map(m=>({...m,format:2})));
  const next=(queues.get(id)??Promise.resolve()).catch(()=>undefined).then(async()=>{
    await FileSystem.makeDirectoryAsync(folder(),{intermediates:true});
    await FileSystem.writeAsStringAsync(`${path(id)}.tmp`,payload);
    await FileSystem.moveAsync({from:`${path(id)}.tmp`,to:path(id)});
  });
  queues.set(id,next);void next.finally(()=>{if(queues.get(id)===next)queues.delete(id);}).catch(()=>undefined);return next;
}
