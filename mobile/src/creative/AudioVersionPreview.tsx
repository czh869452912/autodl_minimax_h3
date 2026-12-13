import {useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,View} from 'react-native';
import {useFocusEffect} from 'expo-router';
import {useAudioPlayer,useAudioPlayerStatus} from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import {creativeFiles} from './runtime';
import type {AssetVersion} from './types';
import {ListAction} from '../ui/ListPageUI';
import {COLORS} from '../ui/theme';
import {AppIcon} from '../ui/icons';

// The inline player is mounted only by an explicit tap on a video reference.
type InlineRequest={index:number;cancel:()=>void};
function AudioPlayback({uri,request}:{uri:string;request?:InlineRequest}){
  const requested=useRef(!!request);
  const player=useAudioPlayer(uri),status=useAudioPlayerStatus(player),[error,setError]=useState('');
  useFocusEffect(useCallback(()=>()=>{
    // The audio hook may release its native shared object before focus cleanup on unmount.
    try{player.pause();}catch{/* Already released: playback has stopped with the player. */}
  },[player]));
  useEffect(()=>{
    if(!requested.current||!status.isLoaded)return;
    requested.current=false;
    try{player.play();}catch{setError('播放失败');}
  },[player,status.isLoaded]);
  const toggle=()=>{void(async()=>{
    setError('');if(status.playing){player.pause();return;}
    if(status.didJustFinish||(status.duration>0&&status.currentTime>=status.duration))await player.seekTo(0);
    player.play();
  })().catch(()=>setError('无法播放，请保存原件后使用其他播放器打开。'));};
  if(request){
    if(error||status.error||!status.isLoaded)return <PendingAudio request={request} failed={!!(error||status.error)}/>;
    const progress=status.duration>0?Math.min(1,status.currentTime/status.duration):0;
    return <Pressable style={styles.control} accessibilityRole="button" accessibilityLabel={(status.playing?'暂停音频 ':'试听音频 ')+request.index}
      accessibilityValue={{text:Math.floor(status.currentTime)+' / '+Math.round(status.duration)+' 秒'}} onPress={toggle}>
      <AppIcon name={status.playing?'pause':'play_arrow'} color={COLORS.primary} size={24}/>
      <View style={styles.track}><View style={{width:`${progress*100}%`,height:2,backgroundColor:COLORS.primary}}/></View>
    </Pressable>;
  }
  return <View style={{gap:8}}><Text style={{color:COLORS.textMuted}}>{Math.floor(status.currentTime??0)} / {Math.round(status.duration??0)} 秒</Text>
    <ListAction label={status.playing?'暂停试听':'播放音频'} secondary disabled={!status.isLoaded} onPress={toggle}/>
    {!status.isLoaded?<Text style={{color:COLORS.textMuted}}>正在加载；若无法解码，可保存原件后打开。</Text>:null}
    {error||status.error?<Text accessibilityRole="alert" style={{color:COLORS.danger}}>{error||'音频解码失败，可保存原件后打开。'}</Text>:null}
  </View>;
}
function PendingAudio({request,failed}:{request:InlineRequest;failed:boolean}){
  return <Pressable style={styles.control} accessibilityRole="button" accessibilityLabel={failed?'试听失败，关闭提示':'取消加载音频'} onPress={request.cancel}>
    {failed?<Text style={{fontSize:11,color:COLORS.danger}}>失败</Text>:<ActivityIndicator size="small" color={COLORS.primary}/>}
  </Pressable>;
}
const styles=StyleSheet.create({
  control:{flex:1,alignSelf:'stretch',justifyContent:'center',alignItems:'center'},
  track:{position:'absolute',left:5,right:5,height:2,bottom:3,backgroundColor:COLORS.border},
});
export function AudioVersionPreview({version,request}:{version:AssetVersion;request?:InlineRequest}){
  const [ready,setReady]=useState(false),[error,setError]=useState('');
  useEffect(()=>{let live=true;setReady(false);setError('');void creativeFiles().verify(version.id).then(result=>{
    if(!live)return;if(result?.state==='AVAILABLE')setReady(true);else setError('音频原件不可用，请恢复文件。');
  }).catch(()=>{if(live)setError('音频原件校验失败');});return()=>{live=false;};},[version.id,version.blobSha256]);
  if(request&&(!ready||!version.relativePath))return <PendingAudio request={request} failed={!!error||!version.relativePath}/>;
  return ready&&version.relativePath?<AudioPlayback request={request} key={version.id} uri={`${FileSystem.documentDirectory}${version.relativePath}`}/>:<Text style={{color:COLORS.textMuted}}>{error||'正在校验音频原件…'}</Text>;
}
