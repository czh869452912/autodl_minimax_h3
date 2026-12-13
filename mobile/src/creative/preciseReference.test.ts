import {defaultNovelAiDraft,novelAiSourceIds,prepareNovelAiRequest,type PreciseReference} from './novelAiProtocol';
import {estimateAnlas} from './anlasEstimate';
import {parseNovelAiUsage} from './novelAiUsage';

const refs:PreciseReference[]=[
  {versionId:'a',type:'character',sameOutfit:true,strength:0.4},
  {versionId:'b',type:'character&style',sameOutfit:false,strength:5},
  {versionId:'a',type:'costume',sameOutfit:false,strength:1},
  {versionId:'c',type:'style',sameOutfit:false,strength:2},
];
const input={...defaultNovelAiDraft,prompt:'city',preciseReferences:refs};
const opus=parseNovelAiUsage({active:true,tier:3,usage:{percent:100,isNegative:false}},1000);
test('V5 precise references preserve request ordering while binding each source once',()=>{
  expect(novelAiSourceIds(input)).toEqual(['a','b','c']);
  const precise=['A','B','A','C'];
  const {requestJson,snapshot}=prepareNovelAiRequest(input,()=>0,{precise});
  const {parameters:p}=JSON.parse(requestJson);
  expect(p.director_reference_images).toEqual(precise);
  expect(p.director_reference_strength_values).toEqual([0.4,5,1,2]);
  expect(p.director_reference_descriptions.map((d:any)=>d.caption.base_caption)).toEqual(['character_mainoutfit','character&style_anyoutfit','costume','style']);
  expect(snapshot.preciseReferences).toEqual(refs);
  expect(JSON.stringify(snapshot)).not.toContain('director_reference_images');
});
test('do not allow missing media, inpainting, a V4 model or excessive strength',()=>{
  expect(()=>prepareNovelAiRequest(input)).toThrow('精确参考');
  expect(()=>prepareNovelAiRequest({...input,action:'infill'})).toThrow('重绘');
  expect(()=>prepareNovelAiRequest({...input,model:'nai-diffusion-4-5-full'})).toThrow('V5');
  expect(()=>prepareNovelAiRequest({...input,preciseReferences:[{...refs[0],strength:6}]})).toThrow();
});
test.each([1,4])('charge references even when one output uses the Opus allowance (%i images)',samples=>{
  const plain=estimateAnlas({...defaultNovelAiDraft,samples},opus,1000);
  if(plain.status!=='estimate')throw new Error(plain.reason);
  expect(estimateAnlas({...input,samples},opus,1000)).toMatchObject({amount:plain.amount+20*samples,paidWithoutAllowance:plain.paidWithoutAllowance+20*samples});
});
