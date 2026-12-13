import {insertMention,missingMention,remapMentions} from './videoMentions';

test('replaces an @ prefix or selection and keeps surrounding text intact',()=>{
  expect(insertMention('看@im移动',{start:4,end:4},'@image1')).toEqual({prompt:'看@image1 移动',caret:9});
  expect(insertMention('看这里移动',{start:1,end:3},'@audio0').prompt).toBe('看@audio0 移动');
});
test('references follow media identity through reordering and removal',()=>{
  const text='@image0 和 @image1 配合 @audio0';
  expect(remapMentions(text,'image',['a','b'],['b','a'])).toBe('@image1 和 @image0 配合 @audio0');
  expect(remapMentions(text,'image',['a','b'],['b'])).toBe('和 @image0 配合 @audio0');
  expect(remapMentions('@image0 ','image',['a'],[])).toBe('');
  expect(remapMentions('看 @image0\n继续','image',['a'],[])).toBe('看 \n继续');
  expect(insertMention('看@ 镜头',{start:2,end:2},'@image0').prompt).toBe('看@image0 镜头');
  expect(remapMentions(text,'image',['a','b'],['c','b'],'a')).toBe(text);
  expect(missingMention(text,2,1)).toBeUndefined();
  expect(missingMention(text,2,0)).toBe('@audio0');
  expect(missingMention('使用@image42',3,0)).toBe('@image42');
});
