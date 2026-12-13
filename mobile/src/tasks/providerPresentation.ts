/** Display guidance only; execution and account binding stay in the provider registry. */
export function taskProviderPresentation(adapterId?: string) {
  if (adapterId === 'novelai-image') return {
    name: 'NovelAI', reviewUrl: undefined,
    reviewHint: '未收到生成结果，本次可能已消耗 Anlas。',
  };
  // Imported historical video records may predate adapter IDs.
  if (!adapterId || adapterId === 'autodl-comfyui') return {
    name: 'AutoDL', reviewUrl: 'https://autodl.art',
    reviewHint: '请在 AutoDL 任务记录中按提交时间和描述核查。',
  };
  return { name: '服务商', reviewUrl: undefined, reviewHint: '请按提交时间和描述在原服务商核查生成结果和消费记录。' };
}

export function imageFailureMessage(status:string,code?:string,message?:string){
  if(status==='UNKNOWN')return '未收到生成结果，本次可能已消耗 Anlas。';
  const detail=[code,message].filter(Boolean).join(' ');
  if(/401|403|CREDENTIAL|AUTH/.test(detail))return '账号验证失败，请检查 NovelAI 账号。';
  if(/402|INSUFFICIENT/.test(detail))return '可用额度不足，请检查 Anlas 余额。';
  if(/429|RATE_LIMIT/.test(detail))return '请求过于频繁，请稍后再试。';
  if(/400|422/.test(detail))return '生成参数不受支持，请调整后再试。';
  return message&&/[\u4e00-\u9fff]/.test(message)&&!message.includes('核查')?message:'生成失败，请稍后再试。';
}
