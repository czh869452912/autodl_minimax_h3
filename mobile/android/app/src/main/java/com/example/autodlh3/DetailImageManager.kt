package com.example.autodlh3

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapRegionDecoder
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.View
import com.facebook.react.bridge.Arguments
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.Event
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.*

class DetailImageManager : SimpleViewManager<DetailImageView>() {
  override fun getName() = "AutoDLDetailImage"
  override fun createViewInstance(context: ThemedReactContext) = DetailImageView(context)
  @ReactProp(name="sourceUri") fun source(v:DetailImageView, uri:String?) { v.source = uri }
  @ReactProp(name="zoom", defaultFloat=1f) fun zoom(v:DetailImageView, n:Float) { v.zoom = n }
  @ReactProp(name="panX") fun x(v:DetailImageView, n:Float) { v.panX = n }
  @ReactProp(name="panY") fun y(v:DetailImageView, n:Float) { v.panY = n }
  override fun onAfterUpdateTransaction(view: DetailImageView) { super.onAfterUpdateTransaction(view); view.commit() }
  override fun onDropViewInstance(view:DetailImageView) { view.release(); super.onDropViewInstance(view) }
  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> =
    mutableMapOf("topDetailSize" to mapOf("registrationName" to "onDetailSize"))
}

/** The decoder is owned by one worker. Only the overview and one visible crop stay resident. */
class DetailImageView(private val react:ThemedReactContext) : View(react) {
  companion object {
    private val worker = Executors.newSingleThreadExecutor()
    private val ui = Handler(Looper.getMainLooper())
  }
  var source:String?=null
  var zoom=1f
  var panX=0f
  var panY=0f
  private var bound:String?=null
  @Volatile private var generation=0
  @Volatile private var request=0
  private var decoder:BitmapRegionDecoder?=null
  private var iw=0
  private var ih=0
  private var baseSample=1
  private var base:Bitmap?=null
  private var detail:Bitmap?=null
  private var region=Rect()
  private var level=0
  private val paint=Paint(Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG)
  private val refine=Runnable { loadVisible() }

  fun release(){
    generation++; request++; removeCallbacks(refine)
    base=null; detail=null; bound=null; iw=0; ih=0
    worker.execute { decoder?.recycle(); decoder=null }
    invalidate()
  }
  override fun onDetachedFromWindow(){ release();super.onDetachedFromWindow() }
  override fun onAttachedToWindow(){ super.onAttachedToWindow();commit() }
  override fun onSizeChanged(w:Int,h:Int,oldw:Int,oldh:Int){ super.onSizeChanged(w,h,oldw,oldh); schedule() }

  private fun report(uri:String) {
    val payload=Arguments.createMap().apply {putString("uri",uri);putInt("width",iw);putInt("height",ih)}
    UIManagerHelper.getEventDispatcher(react)?.dispatchEvent(object:Event<Nothing>(UIManagerHelper.getSurfaceId(react),id){
      override fun getEventName()="topDetailSize"
      override fun getEventData()=payload
    })
  }
  private fun decode(d:BitmapRegionDecoder,rect:Rect,sample:Int):Bitmap? =
    d.decodeRegion(rect, BitmapFactory.Options().apply {inSampleSize=sample;inPreferredConfig=Bitmap.Config.ARGB_8888})

  @Suppress("DEPRECATION")
  fun commit(){
    if(!isAttachedToWindow)return
    if(source==bound){schedule();return}
    release()
    val uri=source?:return
    bound=uri
    val ticket=generation
    worker.execute {
      if(ticket!=generation)return@execute
      try {
        val file=File(requireNotNull(Uri.parse(uri).path)).canonicalFile
        require(file.startsWith(react.filesDir.canonicalFile)||file.startsWith(react.cacheDir.canonicalFile))
        val d=requireNotNull(BitmapRegionDecoder.newInstance(file.path,false))
        decoder=d
        val w=d.width;val h=d.height
        var sample=1
        if(w.toLong()*h>4_500_000L||max(w,h)>4096){
          while(w.toLong()*h/sample/sample>1_500_000L||max(w,h)/sample>3072)sample*=2
        }
        val bitmap=requireNotNull(decode(d,Rect(0,0,w,h),sample))
        ui.post {
          if(ticket==generation){
            iw=w;ih=h;baseSample=sample;base=bitmap
            report(uri);schedule()
          }else bitmap.recycle()
        }
      } catch(_:Exception){ui.post {if(ticket==generation)report(uri)}}
        catch(_:OutOfMemoryError){ui.post {if(ticket==generation)report(uri)}}
    }
  }
  private fun schedule(){
    invalidate()
    request++
    removeCallbacks(refine)
    if(baseSample>1&&base!=null)postDelayed(refine,75)
  }
  // React measures in rounded dp. Snap actual-size viewing to the physical pixel grid.
  private fun scale():Float {
    val ratio=min(width.toFloat()/iw,height.toFloat()/ih)*zoom
    return if(abs(ratio-1f)<0.0001f)1f else ratio
  }
  private fun coordinate(s:Float,value:Float)=if(s==1f)round(value) else value
  private fun left(s:Float)=coordinate(s,(width-iw*s)*0.5f+panX*resources.displayMetrics.density)
  private fun top(s:Float)=coordinate(s,(height-ih*s)*0.5f+panY*resources.displayMetrics.density)

  private fun loadVisible(){
    if(base==null||width<=0||height<=0)return
    val s=scale()
    if(!(s>0f))return
    val x=left(s);val y=top(s)
    val visible=Rect(max(0,floor(-x/s).toInt()),max(0,floor(-y/s).toInt()),
      min(iw,ceil((width-x)/s).toInt()),min(ih,ceil((height-y)/s).toInt()))
    if(visible.isEmpty)return
    var sample=1
    while(sample*2*s<=1f)sample*=2
    val box=Rect(visible)
    box.inset(-ceil(48/s).toInt(),-ceil(48/s).toInt())
    box.intersect(0,0,iw,ih)
    while(box.width().toLong()*box.height()/sample/sample>6_400_000L||max(box.width(),box.height())/sample>4096)sample*=2
    if(sample>=baseSample){detail=null;invalidate();return}
    if(detail!=null&&level==sample&&region.contains(visible))return
    val ticket=request
    worker.execute {
      if(ticket!=request)return@execute
      val d=decoder?:return@execute
      val bitmap=try{decode(d,box,sample)}catch(_:Exception){null}catch(_:OutOfMemoryError){null}?:return@execute
      ui.post {
        if(ticket==request){region=box;level=sample;detail=bitmap;invalidate()}
        else bitmap.recycle()
      }
    }
  }
  override fun onDraw(canvas:Canvas){
    val overview=base?:return
    val s=scale()
    val x=left(s);val y=top(s)
    val full=RectF(x,y,x+iw*s,y+ih*s)
    val patch=detail
    if(patch==null){canvas.drawBitmap(overview,null,full,paint);return}
    val rect=RectF(x+region.left*s,y+region.top*s,x+region.right*s,y+region.bottom*s)
    canvas.save()
    canvas.clipOutRect(rect)
    canvas.drawBitmap(overview,null,full,paint)
    canvas.restore()
    canvas.drawBitmap(patch,null,rect,paint)
  }
}
