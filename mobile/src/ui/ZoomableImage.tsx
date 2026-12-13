import {Image,View,NativeModules} from 'react-native';
import {GestureDetector,GestureHandlerRootView} from 'react-native-gesture-handler';
import {ImageOverlayAction} from './ImageOverlayAction';
import {DetailImage,detailAvailable} from './DetailImage';
import {COLORS} from './theme';
import {useImageGestures} from './useImageGestures';

export function ZoomableImage({uri,identity,label,onOpen,onLongPress,onPrevious,onNext,originalUri,showOriginal=false}:{uri:string;identity:string;label:string;onOpen:()=>void;onPrevious?:()=>void;onNext?:()=>void;onLongPress?:()=>void;originalUri?:string;showOriginal?:boolean}){
  const zoom=useImageGestures({identity,onTap:onOpen,onLongPress:()=>{if(onLongPress){NativeModules.AutoDLMedia?.editorLongPress?.();onLongPress();}},
    onSwipeEnd:(dx,dy,v)=>{if(Math.abs(dx)>Math.abs(dy)&&(Math.abs(dx)>65||Math.abs(dx)>20&&Math.abs(v)>450))(dx>0?onPrevious:onNext)?.();}
  }),{scale,x,y}=zoom.transform;
  return <GestureHandlerRootView style={{flex:1,minHeight:0}}>
    <GestureDetector gesture={zoom.gesture}><View collapsable={false} onLayout={zoom.onLayout} style={{flex:1,overflow:'hidden'}}>
      {detailAvailable?<View pointerEvents="none" style={{flex:1}}>
        <DetailImage uri={uri} label={label} transform={zoom.transform} onSize={zoom.onSize}/>
        {originalUri&&showOriginal?<View testID="result-original-overlay" style={{position:'absolute',inset:0,backgroundColor:COLORS.surfaceRaised}}><DetailImage uri={originalUri} transform={zoom.transform}/></View>:null}
      </View>:<View pointerEvents="none" style={{flex:1,transform:[{translateX:x},{translateY:y},{scale}]}}>
        <Image fadeDuration={0} accessibilityLabel={label} source={{uri}} resizeMode="contain" style={{flex:1,width:'100%'}}/>
        {originalUri?<Image fadeDuration={0} testID="result-original-overlay" accessible={false} source={{uri:originalUri}} resizeMode="contain" style={{position:'absolute',inset:0,backgroundColor:COLORS.surfaceRaised,opacity:showOriginal?1:0}}/>:null}
      </View>}
    </View></GestureDetector>
    <View style={{position:'absolute',right:8,top:8,flexDirection:'row',gap:6}}>
      {scale>1?<ImageOverlayAction label="还原预览缩放" icon="refresh" onPress={()=>zoom.update(1)}/>:null}
      <ImageOverlayAction label="全屏查看图片" dark icon="open_in_full" onPress={onOpen}/>
    </View>
  </GestureHandlerRootView>;
}
