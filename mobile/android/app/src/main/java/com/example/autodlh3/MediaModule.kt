package com.example.autodlh3

import android.content.Intent
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import androidx.core.content.FileProvider
import com.arthenica.ffmpegkit.FFmpegKit
import com.arthenica.ffmpegkit.ReturnCode
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReadableMap
import okhttp3.OkHttpClient

internal class MediaWorkExecutors(
  private val mediaExecutor: ExecutorService = Executors.newFixedThreadPool(2),
  private val cancellationExecutor: ExecutorService = Executors.newSingleThreadExecutor(),
) {
  private val generationExecutor = Executors.newFixedThreadPool(2)
  private val receiptExecutor = Executors.newSingleThreadExecutor()
  private val suggestionExecutor = Executors.newSingleThreadExecutor()
  fun executeGeneration(work: () -> Unit) = generationExecutor.execute(work)
  fun executeReceipt(work: () -> Unit) = receiptExecutor.execute(work)
  fun executeSuggestion(work: () -> Unit) = suggestionExecutor.execute(work)
  fun executeMedia(work: () -> Unit) = mediaExecutor.execute(work)
  fun executeCancellation(work: () -> Unit) = cancellationExecutor.execute(work)

  fun shutdown() {
    generationExecutor.shutdownNow()
    receiptExecutor.shutdownNow()
    suggestionExecutor.shutdownNow()
    mediaExecutor.shutdownNow()
    cancellationExecutor.shutdownNow()
  }
}

class MediaModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  @ReactMethod
  fun inspectLocalMedia(source: String, hash: String, kind: String, promise: Promise) {
    executors.executeMedia { try { promise.resolve(MediaInspection(context).inspect(source,hash,kind)) } catch(e: Exception) { promise.reject("MEDIA_INSPECTION_FAILED",e.message,e) } }
  }
  @ReactMethod
  fun packageTimeline(request: String, promise: Promise) {
    executors.executeMedia { try { promise.resolve(TimelinePackage(context).create(request)) } catch(e: Exception) { promise.reject("TIMELINE_PACKAGE_FAILED",e.message,e) } }
  }
  private val timelineRenderer = TimelineRenderer(context)
  @ReactMethod
  fun renderTimeline(request: String, promise: Promise) {
    executors.executeMedia { try { promise.resolve(timelineRenderer.render(request)) } catch(e: Exception) { promise.reject("TIMELINE_RENDER_FAILED",e.message,e) } }
  }
  @ReactMethod
  fun cancelTimeline(id: String, promise: Promise) { executors.executeCancellation { promise.resolve(timelineRenderer.cancel(id)) } }
  private val previewCache = PreviewDiskCache(File(context.cacheDir, "creative-previews"))

  @ReactMethod
  fun createImageThumbnail(source: String, key: String, promise: Promise) {
    executors.executeMedia {
      try { promise.resolve(imageThumbnail(context, source, key, previewCache)) }
      catch (_: Exception) { promise.reject("THUMBNAIL_FAILED", "缩略图暂不可用，原件不受影响") }
    }
  }
  @ReactMethod
  fun replaceFocusedPrompt(tag: Double, expected: String, start: Int, end: Int, replacement: String, caret: Int, promise: Promise) {
    context.runOnUiQueueThread {
      try {
        val input = com.facebook.react.uimanager.UIManagerHelper.getUIManagerForReactTag(context, tag.toInt())?.resolveView(tag.toInt()) as? android.widget.EditText
        if (input == null || !input.hasFocus() || input.text.toString() != expected || input.selectionStart != start || input.selectionEnd != end ||
          android.view.inputmethod.BaseInputConnection.getComposingSpanStart(input.text) >= 0 || caret !in 0..replacement.length) {
          promise.resolve(false); return@runOnUiQueueThread
        }
        // Commit text and caret together; TextWatcher emits the normal RN change event.
        input.beginBatchEdit()
        try {
          input.text.replace(0, input.text.length, replacement)
          input.setSelection(caret.coerceAtMost(input.text.length))
        } finally { input.endBatchEdit() }
        promise.resolve(true)
      } catch (_: Exception) { promise.reject("PROMPT_COMPLETION_FAILED", "无法插入标签，请重新选择") }
    }
  }
  /** Return the actual selection line in window dp, including internal text scrolling. */
  @ReactMethod
  fun focusedInputCaret(tag: Double, promise: Promise) {
    context.runOnUiQueueThread {
      val input = try {
        com.facebook.react.uimanager.UIManagerHelper.getUIManagerForReactTag(context, tag.toInt())?.resolveView(tag.toInt()) as? android.widget.EditText
      } catch (_: Exception) { null }
      val layout = input?.layout
      if (input == null || !input.hasFocus() || layout == null || input.selectionEnd < 0) { promise.resolve(null); return@runOnUiQueueThread }
      val line = layout.getLineForOffset(input.selectionEnd.coerceAtMost(input.text.length))
      val location = IntArray(2); input.getLocationInWindow(location)
      val density = context.resources.displayMetrics.density
      promise.resolve(Arguments.createMap().apply {
        putInt("target", input.id)
        putInt("selectionStart", input.selectionStart)
        putInt("selectionEnd", input.selectionEnd)
        putBoolean("composing", android.view.inputmethod.BaseInputConnection.getComposingSpanStart(input.text) >= 0)
        putDouble("x", (location[0] + input.totalPaddingLeft).toDouble() / density)
        putDouble("y", (location[1] + input.totalPaddingTop + layout.getLineTop(line) - input.scrollY).toDouble() / density)
        putDouble("width", 1.0)
        putDouble("height", (layout.getLineBottom(line) - layout.getLineTop(line)).toDouble() / density)
      })
    }
  }
  private val executors = MediaWorkExecutors()
  private val publisher = MediaStorePublisher(context.contentResolver)
  private val creativePublisher = CreativeImagePublisher(
    AndroidMediaStoreGateway(context.contentResolver, android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI),
    sourceOpener = { source ->
      val uri = Uri.parse(source)
      require(uri.scheme == "file") { "Expected private image file" }
      File(requireNotNull(uri.path)).inputStream()
    },
  )
  private val creativeVideoPublisher = CreativeImagePublisher(AndroidMediaStoreGateway(context.contentResolver), "Movies/AutoDL-H3/") { source ->
    val uri=Uri.parse(source);require(uri.scheme=="file");File(requireNotNull(uri.path)).inputStream()
  }
  private val creativeFilePublisher by lazy { CreativeImagePublisher(AndroidMediaStoreGateway(context.contentResolver,android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI), "Download/AutoDL-H3/") { source ->
    val uri=Uri.parse(source);require(uri.scheme=="file");File(requireNotNull(uri.path)).inputStream()
  } }
  private fun creativePublisherFor(mime:String):CreativeImagePublisher {
    check(android.os.Build.VERSION.SDK_INT>=29){"Creative export requires Android 10 or newer"}
    return if(mime.startsWith("image/"))creativePublisher else if(mime.startsWith("video/"))creativeVideoPublisher else creativeFilePublisher
  }
  private val pdfPreview = CreativePdfPreview(context)
  private val integrity = MediaIntegrity(context)
  private val novelAi = NovelAiTransport(File(context.filesDir, "creative-responses"))
  @ReactMethod
  fun prepareNovelAiReference(source: String, promise: Promise) {
    executors.executeMedia {
      try { promise.resolve(NovelAiImagePreparation(context.filesDir).reference(source)) }
      catch (error: Exception) { promise.reject("NOVELAI_REFERENCE_FAILED", "无法处理精确参考图，请检查原件。", error) }
    }
  }
  @ReactMethod
  fun prepareNovelAiImage(source: String, width: Double, height: Double, mask: Boolean, strokes: String, promise: Promise) {
    if (!width.isFinite() || !height.isFinite() || width % 1.0 != 0.0 || height % 1.0 != 0.0 || width !in 64.0..49152.0 || height !in 64.0..49152.0) {
      promise.reject("NOVELAI_IMAGE_DIMENSIONS_INVALID", "NOVELAI_IMAGE_DIMENSIONS_INVALID"); return
    }
    executors.executeMedia {
      try { promise.resolve(NovelAiImagePreparation(context.filesDir).prepare(source, width.toInt(), height.toInt(), mask, strokes)) }
      catch (error: Exception) { promise.reject("NOVELAI_IMAGE_PREPARATION_FAILED", "底图或蒙版无法读取，请重新选择。", error) }
    }
  }
  private val compatibility = VideoCompatibility(context)
  private val transferPolicy = ArtifactTransferPolicy()
  private val dohPrototype = if (BuildConfig.DEBUG && BuildConfig.ARTIFACT_DOH_PROTOTYPE) DohTransferPrototype(
    File(context.filesDir, "cas/parts"), { source, checkCancelled -> integrity.sha256(source, checkCancelled) },
    { context.getSystemService(android.net.ConnectivityManager::class.java).activeNetwork?.let { ArtifactNetworkBinding(it.networkHandle.toString(), it.socketFactory) } },
  ) else null
  private val artifactTransfer = ArtifactTransfer(
    partsDir = File(context.filesDir, "cas/parts"),
    httpClient = OkHttpClient(),
    validator = transferPolicy::validate,
    dns = { host, _ -> transferPolicy.resolvePublic(host) },
    durableSha256 = { source, checkCancelled -> integrity.sha256(source, checkCancelled) },
  )
  @ReactMethod
  fun renderCreativePdf(source:String,sha256:String,pageIndex:Double,promise:Promise) {
    if(!pageIndex.isFinite()||pageIndex<0||pageIndex>Int.MAX_VALUE||pageIndex%1.0!=0.0){promise.reject("PDF_PAGE_INVALID","PDF_PAGE_INVALID");return}
    executors.executeMedia {
      try {
        val page=pdfPreview.render(source,sha256,pageIndex.toInt())
        promise.resolve(Arguments.createMap().apply { putString("uri",page.uri);putInt("pageCount",page.pageCount);putInt("width",page.width);putInt("height",page.height) })
      } catch(error:Exception){promise.reject("PDF_PREVIEW_FAILED","无法预览此 PDF，请保存原件后打开。",error)}
    }
  }
  override fun getName() = "AutoDLMedia"

  @ReactMethod
  fun editorLongPress() {
    com.facebook.react.bridge.UiThreadUtil.runOnUiThread {
      context.currentActivity?.window?.decorView?.performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS)
    }
  }

  override fun invalidate() {
    dohPrototype?.close()
    compatibility.close()
    executors.shutdown()
    super.invalidate()
  }

  @ReactMethod
  fun prepareCompatibleVideo(options: ReadableMap, promise: Promise) {
    val work = try {
      val attempt = options.getDouble("operationAttempt")
      val maxBytes = options.getDouble("maxBytes")
      if (!attempt.isFinite() || attempt < 0 || attempt > Int.MAX_VALUE || attempt % 1.0 != 0.0 ||
        !maxBytes.isFinite() || maxBytes <= 0 || maxBytes > 1024L * 1024 * 1024 || maxBytes % 1.0 != 0.0) {
        throw VideoCompatibilityException("MEDIA_COMPATIBILITY_REQUEST_INVALID")
      }
      compatibility.register(CompatibleVideoRequest(
        options.getString("sourceUri").orEmpty(), options.getString("sourceSha256").orEmpty(),
        options.getString("operationId").orEmpty(), attempt.toInt(), maxBytes.toLong(),
      ))
    } catch (error: Exception) {
      val code = (error as? VideoCompatibilityException)?.diagnosticCode ?: "MEDIA_COMPATIBILITY_REQUEST_INVALID"
      promise.reject(code, code)
      return
    }
    executors.executeMedia {
      try {
        val result = compatibility.prepare(work)
        promise.resolve(Arguments.createMap().apply {
          putString("partUri", result.partUri)
          putString("mime", result.mime)
          putDouble("byteSize", result.byteSize.toDouble())
          putString("sha256", result.sha256)
        })
      } catch (error: Exception) {
        val code = (error as? VideoCompatibilityException)?.diagnosticCode ?: "MEDIA_COMPATIBILITY_FAILED"
        promise.reject(code, code, Arguments.createMap().apply {
          (error as? VideoCompatibilityException)?.let {
            putString("stage", it.stage)
            putString("detail", it.detail)
          }
        })
      }
    }
  }

  @ReactMethod
  fun cancelCompatibleVideo(operationId: String, operationAttempt: Double, promise: Promise) {
    if (!operationAttempt.isFinite() || operationAttempt < 0 || operationAttempt > Int.MAX_VALUE || operationAttempt % 1.0 != 0.0) {
      promise.reject("MEDIA_COMPATIBILITY_REQUEST_INVALID", "MEDIA_COMPATIBILITY_REQUEST_INVALID")
      return
    }
    executors.executeCancellation { promise.resolve(compatibility.cancel(operationId, operationAttempt.toInt())) }
  }

  private fun transferRequest(options: ReadableMap): ArtifactTransferRequest = try {
    fun text(name: String): String = options.getString(name)?.takeIf { it.isNotBlank() }
      ?: throw ArtifactTransferException("ARTIFACT_TRANSFER_REQUEST_INVALID", false)
    fun stringSet(name: String): Set<String> = options.getArray(name)?.toArrayList()?.map { value ->
      value as? String ?: throw ArtifactTransferException("ARTIFACT_TRANSFER_REQUEST_INVALID", false)
    }?.toSet() ?: throw ArtifactTransferException("ARTIFACT_TRANSFER_REQUEST_INVALID", false)
    fun positiveLong(name: String): Long {
      val value = options.getDouble(name)
      if (!value.isFinite() || value <= 0 || value > Long.MAX_VALUE || value % 1.0 != 0.0) {
        throw ArtifactTransferException("ARTIFACT_TRANSFER_REQUEST_INVALID", false)
      }
      return value.toLong()
    }
    val operationAttempt = options.getDouble("operationAttempt")
    if (!operationAttempt.isFinite() || operationAttempt < 0 || operationAttempt > Int.MAX_VALUE || operationAttempt % 1.0 != 0.0) {
      throw ArtifactTransferException("ARTIFACT_TRANSFER_REQUEST_INVALID", false)
    }
    ArtifactTransferRequest(
      url = text("url"),
      allowedHosts = stringSet("allowedHosts"),
      allowProviderSuppliedPublicHosts = options.getBoolean("allowProviderSuppliedPublicHosts"),
      acceptedMimes = stringSet("acceptedMimes"),
      maxBytes = positiveLong("maxBytes"),
      connectTimeoutMs = positiveLong("connectTimeoutMs"),
      idleTimeoutMs = positiveLong("idleTimeoutMs"),
      expectedSha256 = if (options.hasKey("expectedSha256") && !options.isNull("expectedSha256")) options.getString("expectedSha256") else null,
      operationId = text("operationId").trim(),
      operationAttempt = operationAttempt.toInt(),
    )
  } catch (error: ArtifactTransferException) {
    throw error
  } catch (error: Exception) {
    throw ArtifactTransferException("ARTIFACT_TRANSFER_REQUEST_INVALID", false, error)
  }

  @ReactMethod
  fun transferArtifact(options: ReadableMap, promise: Promise) {
    executors.executeMedia {
      try {
        val request = transferRequest(options)
        val result = dohPrototype?.transfer(request) ?: artifactTransfer.transfer(request)
        promise.resolve(Arguments.createMap().apply {
          putString("partUri", result.partUri)
          putString("finalUrl", result.finalUrl)
          putString("mime", result.mime)
          putDouble("byteSize", result.byteSize.toDouble())
          putString("sha256", result.sha256)
        })
      } catch (error: ArtifactTransferException) {
        // Only bounded policy diagnostics cross the bridge; resolver messages
        // and stack traces can contain signed URLs or local network details.
        promise.reject(error.diagnosticCode, error.diagnosticCode, Arguments.createMap().apply {
          error.reason?.let { putString("reason", it) }
        })
      } catch (error: Exception) {
        promise.reject("ARTIFACT_TRANSFER_FAILED", error.message, error)
      }
    }
  }

  @ReactMethod
  fun cancelArtifactTransfer(operationId: String, operationAttempt: Double, promise: Promise) {
    executors.executeCancellation {
      if (operationId.isBlank() || !operationAttempt.isFinite() || operationAttempt < 0 ||
        operationAttempt > Int.MAX_VALUE || operationAttempt % 1.0 != 0.0
      ) {
        promise.reject("ARTIFACT_TRANSFER_REQUEST_INVALID", "operation identity is invalid")
      } else {
        promise.resolve(dohPrototype?.cancel(operationId.trim(), operationAttempt.toInt()) ?: artifactTransfer.cancel(operationId.trim(), operationAttempt.toInt()))
      }
    }
  }

  @ReactMethod
  fun openExternalVideo(source: String, promise: Promise) {
    com.facebook.react.bridge.UiThreadUtil.runOnUiThread {
      try {
        val parsed = Uri.parse(source)
        val uri = when (parsed.scheme) {
          "content" -> parsed
          "file" -> FileProvider.getUriForFile(context, "${context.packageName}.media", File(requireNotNull(parsed.path)))
          else -> throw IllegalArgumentException()
        }
        context.startActivity(Intent(Intent.ACTION_VIEW).apply {
          setDataAndType(uri, "video/*")
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        })
        promise.resolve(true)
      } catch (_: Exception) { promise.reject("MEDIA_EXTERNAL_UNAVAILABLE", "没有可用的外部播放器，或原件已不可访问") }
    }
  }

  @ReactMethod
  fun shareVideo(source: String, promise: Promise) {
    com.facebook.react.bridge.UiThreadUtil.runOnUiThread {
      try {
        val parsed = Uri.parse(source)
        val uri = when (parsed.scheme) {
          "content" -> parsed
          "file" -> FileProvider.getUriForFile(context, "${context.packageName}.media", File(requireNotNull(parsed.path)))
          else -> throw IllegalArgumentException()
        }
        val send = Intent(Intent.ACTION_SEND).apply {
          type = "video/*"
          putExtra(Intent.EXTRA_STREAM, uri)
          clipData = android.content.ClipData.newRawUri("视频", uri)
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(send, "分享视频").apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION) })
        promise.resolve(true)
      } catch (_: Exception) { promise.reject("MEDIA_SHARE_UNAVAILABLE", "分享失败，请确认本地视频可访问") }
    }
  }

  @ReactMethod
  fun extractPoster(source: String, key: String, promise: Promise) {
    if (source.isBlank()) { promise.reject("INVALID_SOURCE", "视频地址为空"); return }
    executors.executeMedia {
      var part: File? = null
      try {
        val uri = Uri.parse(source)
        require(uri.scheme in setOf("file", "content"))
        // Legacy task records persist poster URIs; keep those files durable.
        val cache = if (key.startsWith("creative-preview:")) previewCache else PreviewDiskCache(File(context.filesDir, "posters"), Long.MAX_VALUE, Int.MAX_VALUE)
        val file = cache.file(source, key, "jpg")
        if (validPreview(file)) {
          file.setLastModified(System.currentTimeMillis())
          promise.resolve(file.toURI().toString())
          return@executeMedia
        }
        part = File(file.parentFile, "${file.name}-${java.util.UUID.randomUUID()}.part")
        val fd = if (uri.scheme == "content") context.contentResolver.openFileDescriptor(uri, "r") else null
        try {
          val input = if (uri.scheme == "content") "/proc/self/fd/${requireNotNull(fd).fd}" else requireNotNull(uri.path)
          // Decode the original in software. Do not trust a non-null system bitmap as proof
          // of correct pixels (some platform decoders return a garbled High 10 frame).
          val result = FFmpegKit.executeWithArguments(arrayOf("-v", "error", "-nostdin", "-xerror",
            "-hwaccel", "none", "-threads", "2", "-protocol_whitelist", "file", "-i", input,
            "-map", "0:v:0", "-frames:v", "1", "-an", "-vf",
            "scale=640:640:force_original_aspect_ratio=decrease,format=yuvj420p", "-f", "image2", "-c:v", "mjpeg", "-y", part.absolutePath))
          check(ReturnCode.isSuccess(result.returnCode) && part.length() > 0)
          val bitmap = android.graphics.BitmapFactory.decodeFile(part.absolutePath) ?: error("poster invalid")
          bitmap.recycle()
          check(part.renameTo(file))
          cache.trim(file)
          promise.resolve(file.toURI().toString())
        } finally { fd?.close() }
      } catch (_: Exception) { promise.reject("POSTER_FAILED", "无法读取视频封面，原件仍可播放") }
      finally { part?.delete() }
    }
  }

  @ReactMethod
  fun exportVideo(source: String, mediaId: String, displayName: String, promise: Promise) {
    executors.executeMedia {
      try {
        val result = publisher.publish(source, mediaId, displayName)
        promise.resolve(Arguments.createMap().apply {
          putString("uri", result.uri.toString())
          putString("displayName", result.displayName)
          putString("relativePath", "Movies/AutoDL-H3/")
          putBoolean("alreadyExisted", result.alreadyExisted)
        })
      } catch (error: Exception) {
        promise.reject("EXPORT_FAILED", error.message ?: "保存到系统相册失败", error)
      }
    }
  }

  @ReactMethod
  fun exportCreativeImage(source: String, key: String, mime: String, hash: String, promise: Promise) {
    executors.executeMedia {
      try { promise.resolve(creativePublisherFor(mime).publish(source, key, mime, hash)) }
      catch (error: Exception) { promise.reject("CREATIVE_EXPORT_FAILED", "文件保存结果需核对", error) }
    }
  }

  @ReactMethod
  fun lookupCreativeImage(key: String, mime: String, hash: String, promise: Promise) {
    executors.executeMedia {
      try { promise.resolve(creativePublisherFor(mime).lookup(key, mime, hash)) }
      catch (error: Exception) { promise.reject("CREATIVE_LOOKUP_FAILED", "无法核对文件保存结果", error) }
    }
  }

  @ReactMethod
  fun convertVideoReference(source: String, mime: String, promise: Promise) {
    executors.executeMedia {
      try {
        promise.resolve(VideoReferenceConverter(context).convert(source, mime))
      } catch (error: Exception) {
        val message = if (error is IllegalArgumentException) error.message else null
        promise.reject("VIDEO_REFERENCE_CONVERSION_FAILED", message ?: "无法转换参考素材，请检查文件是否完整")
      }
    }
  }

  @ReactMethod
  fun readCreativePngMetadata(source: String, promise: Promise) {
    executors.executeMedia {
      try {
        val uri=Uri.parse(source);require(uri.scheme in listOf("file","content"))
        val metadata=CreativeImageMetadata.read { if(uri.scheme=="file")File(requireNotNull(uri.path)).inputStream() else requireNotNull(context.contentResolver.openInputStream(uri)) }
        promise.resolve(Arguments.createMap().apply{metadata.forEach{(key,value)->putString(key,value)}})
      }catch(error:Exception){promise.reject("CREATIVE_METADATA_UNAVAILABLE","无法可靠读取图片元数据")}
    }
  }

  @ReactMethod
  fun readCreativeImageInfo(source: String, promise: Promise) {
    executors.executeMedia {
      try {
        val info=CreativeImageInfo(context.filesDir).inspect(source)
        promise.resolve(Arguments.createMap().apply {
          putInt("width",info.width);putInt("height",info.height);putDouble("bytes",info.file.length().toDouble());putString("mime",info.mime)
          putBoolean("metadataError",info.metadataError)
          putMap("metadata",Arguments.createMap().apply { info.metadata.forEach { (key,value)->putString(key,value) } })
        })
      }catch(_:Exception){promise.reject("CREATIVE_METADATA_UNAVAILABLE","无法读取图片信息，请确认原件完整且不超过 25MB / 1600 万像素")}
    }
  }

  @ReactMethod
  fun prepareNovelAiUpscale(source: String, promise: Promise) {
    executors.executeMedia {
      try {
        val (image,width,height)=CreativeImageInfo(context.filesDir).upscale(source)
        promise.resolve(Arguments.createMap().apply { putString("image",image);putInt("width",width);putInt("height",height) })
      }catch(_:Exception){promise.reject("NOVELAI_UPSCALE_SOURCE_INVALID","超分原图不可用，需为本地图片、最多 3,145,728 像素和 25MB")}
    }
  }

  @ReactMethod
  fun upscaleNovelAi(key: String, requestJson: String, hash: String, token: String, promise: Promise) {
    executors.executeGeneration {
      try { promise.resolve(Uri.fromFile(novelAi.generate(key,requestJson,hash,token,true)).toString()) }
      catch(error:Exception){
        val code=error.message?.takeIf { it.matches(Regex("NOVELAI_HTTP_[0-9]{3}")) }
        promise.reject(code?:"NOVELAI_UPSCALE_UNCONFIRMED",if(code!=null)"NovelAI 超分请求被拒绝（HTTP ${code.takeLast(3)}），不会自动重发" else "超分结果未确认，请先核查原任务；不会自动重发")
      }
    }
  }

  @ReactMethod
  fun generateNovelAi(key: String, requestJson: String, hash: String, token: String, promise: Promise) {
    executors.executeGeneration {
      try { promise.resolve(Uri.fromFile(novelAi.generate(key, requestJson, hash, token)).toString()) }
      catch (error: Exception) {
        val code = error.message?.takeIf { it.matches(Regex("NOVELAI_HTTP_[0-9]{3}")) }
        promise.reject(code ?: "NOVELAI_GENERATION_UNCONFIRMED", if (code != null) "NovelAI 服务拒绝请求（HTTP ${code.takeLast(3)}），请检查参数、账号与额度；不会自动重发" else "生成结果未确认，请先核对任务；不会自动重发")
      }
    }
  }

  @ReactMethod
  fun suggestNovelAiTags(model: String, prompt: String, token: String, promise: Promise) {
    executors.executeSuggestion {
      try { promise.resolve(NovelAiTagSuggestions().search(model, prompt, token)) }
      catch (_: Exception) { promise.reject("NOVELAI_TAGS_UNAVAILABLE", "标签查询失败") }
    }
  }

  @ReactMethod
  fun lookupNovelAi(key: String, hash: String, promise: Promise) {
    executors.executeReceipt {
      try { promise.resolve(novelAi.lookup(key, hash)?.let { Uri.fromFile(it).toString() }) }
      catch (error: Exception) { promise.reject("NOVELAI_RESPONSE_UNAVAILABLE", "保存的生成回执不可用") }
    }
  }

  @ReactMethod
  fun sha256File(source: String, promise: Promise) {
    if (source.isBlank()) { promise.reject("MEDIA_SOURCE_INVALID", "媒体 URI 为空"); return }
    executors.executeMedia {
      try { promise.resolve(integrity.sha256(source)) }
      catch (error: Exception) { promise.reject("MEDIA_INTEGRITY_FAILED", error.message, error) }
    }
  }

  @ReactMethod
  fun probeVideo(source: String, promise: Promise) = probe(source, promise, true)

  @ReactMethod
  fun probeVideoStructure(source: String, promise: Promise) = probe(source, promise, false)

  private fun probe(source: String, promise: Promise, checkDeviceDecode: Boolean) {
    if (source.isBlank()) { promise.reject("MEDIA_SOURCE_INVALID", "媒体 URI 为空"); return }
    executors.executeMedia {
      try {
        val result = integrity.probeVideo(source, checkDeviceDecode)
        promise.resolve(Arguments.createMap().apply {
          putDouble("durationMs", result.durationMs.toDouble())
          putInt("videoTrackCount", result.videoTrackCount)
          putInt("decodedFrames", result.decodedFrames)
          putDouble("sampleCount", result.sampleCount.toDouble())
        })
      } catch (error: Exception) {
        val diagnostic = (error as? MediaIntegrityException)?.diagnosticCode ?: "MEDIA_PROBE_FAILED"
        val code = when (diagnostic) {
          "MEDIA_CODEC_UNSUPPORTED", "MEDIA_DECODE_FAILED" -> diagnostic
          "MEDIA_NAL_INVALID", "MEDIA_SAMPLE_INVALID", "MEDIA_NO_VIDEO_TRACK", "MEDIA_DURATION_INVALID" -> "MEDIA_INVALID"
          else -> "MEDIA_PROBE_FAILED"
        }
        promise.reject(code, diagnostic, error, Arguments.createMap().apply { putString("diagnosticCode", diagnostic) })
      }
    }
  }
}
