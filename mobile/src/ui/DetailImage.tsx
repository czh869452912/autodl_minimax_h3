import {useState} from 'react';
import {Image,PixelRatio,Platform,requireNativeComponent,UIManager,type NativeSyntheticEvent,type ViewProps} from 'react-native';

type Size={width:number;height:number};
type Result=Size&{uri:string};
type Props=ViewProps&{sourceUri:string;zoom:number;panX:number;panY:number;onDetailSize:(event:NativeSyntheticEvent<Result>)=>void};
const NativeDetail=Platform.OS==='android'&&UIManager.getViewManagerConfig('AutoDLDetailImage')
 ?requireNativeComponent<Props>('AutoDLDetailImage'):undefined;

export function DetailImage({uri,transform,onSize,label,testID}:{uri:string;transform:{scale:number;x:number;y:number};onSize?:(s:Size)=>void;label?:string;testID?:string}){
 const [failed,setFailed]=useState<string>();
 const {scale,x,y}=transform;
 if(NativeDetail&&uri.startsWith('file:')&&failed!==uri)return <NativeDetail
   key={uri} sourceUri={uri} style={{width:'100%',height:'100%'}} accessibilityLabel={label} testID={testID}
   zoom={scale} panX={x} panY={y} onDetailSize={({nativeEvent:v})=>{
     if(v.uri!==uri)return;
     if(v.width>0&&v.height>0)onSize?.({width:v.width,height:v.height});else setFailed(uri);
   }}/>;
 return <Image source={{uri}} accessibilityLabel={label} testID={testID} fadeDuration={0} resizeMode="contain"
   onLoad={e=>onSize?.(e.nativeEvent.source)}
   style={{width:'100%',height:'100%',transform:[{translateX:x},{translateY:y},{scale}]}}/>;
}
export function fitPixels(image:Size,viewport:Size,density=PixelRatio.get()){
 if(!image.width||!image.height||!viewport.width||!viewport.height)return 0;
 return density*Math.min(viewport.width/image.width,viewport.height/image.height);
}
export const detailAvailable=!!NativeDetail;
