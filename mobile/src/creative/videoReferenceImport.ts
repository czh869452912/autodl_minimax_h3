import * as FileSystem from 'expo-file-system/legacy';
import { NativeModules } from 'react-native';
import { importCreativeFile } from './fileImport';
import { importCreativeImage } from './runtime';

export type VideoReferenceKind = 'image' | 'audio';
type ReferenceFile = { uri: string; name: string; mimeType?: string; size?: number };

const audioFormats: Record<string, string> = {
  mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac', m4a: 'audio/mp4',
  ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', aac: 'audio/aac',
};
const imageFormats: Record<string, string> = {
  jpeg: 'image/jpeg', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  bmp: 'image/bmp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif', avif: 'image/avif',
};
const aliases: Record<string, string> = {
  'audio/mp3': 'audio/mpeg', 'audio/x-mp3': 'audio/mpeg',
  'audio/x-wav': 'audio/wav', 'audio/wave': 'audio/wav', 'audio/vnd.wave': 'audio/wav',
  'audio/x-flac': 'audio/flac', 'application/x-flac': 'audio/flac',
  'audio/x-m4a': 'audio/mp4', 'audio/m4a': 'audio/mp4',
  'application/ogg': 'audio/ogg', 'audio/x-ogg': 'audio/ogg', 'audio/opus': 'audio/ogg',
  'audio/x-aac': 'audio/aac', 'image/jpg': 'image/jpeg', 'image/x-ms-bmp': 'image/bmp',
};
const imageOutputs = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const audioOutputs = { 'audio/flac': 'flac', 'audio/wav': 'wav', 'audio/mp4': 'm4a' };

function referenceMime(kind: VideoReferenceKind, file: ReferenceFile): string {
  const formats = kind === 'image' ? imageFormats : audioFormats;
  const reported = file.mimeType?.split(';')[0].trim().toLowerCase() ?? '';
  const mime = aliases[reported] ?? reported;
  if (Object.values(formats).includes(mime)) return mime;
  const extension = /\.([a-z0-9]+)$/i.exec(file.name)?.[1].toLowerCase() ?? '';
  if ((!mime || mime === 'application/octet-stream' || mime === `${kind}/*`) && Object.prototype.hasOwnProperty.call(formats, extension)) return formats[extension];
  throw new Error('文件格式不受支持');
}

export async function importVideoReference(kind: VideoReferenceKind, file: ReferenceFile, acceptedMimes: readonly string[], projectId?: string) {
  const mimeType = referenceMime(kind, file);
  const save = (asset: ReferenceFile & { mimeType: string }) => kind === 'image'
    ? importCreativeImage({ ...asset, size: asset.size ?? 0 }, projectId)
    : importCreativeFile(asset, projectId);
  if (acceptedMimes.includes(mimeType)) return save({ ...file, mimeType });

  const outputs: Record<string, string> = kind === 'image' ? imageOutputs : audioOutputs;
  const outputMime = Object.keys(outputs).find(mime => acceptedMimes.includes(mime));
  if (!outputMime) throw new Error('文件格式不受当前工作流支持');
  const convert = NativeModules.AutoDLMedia?.convertVideoReference;
  if (!convert) throw new Error('当前安装版本不支持参考素材转换');
  const uri: string = await convert(file.uri, outputMime);
  try {
    const name = `${file.name.replace(/\.[^.]+$/, '')}.${outputs[outputMime]}`;
    return await save({ uri, name, mimeType: outputMime });
  } finally {
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
  }
}
