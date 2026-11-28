package com.example.autodlh3

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import com.arthenica.ffmpegkit.FFmpegKit
import com.arthenica.ffmpegkit.ReturnCode
import java.io.File
import kotlin.math.sqrt

class VideoReferenceConverter(private val context: Context) {
  fun convert(source: String, mime: String): String {
    val audio = mime.startsWith("audio/")
    val maxBytes = if (audio) 50L * 1024 * 1024 else 20L * 1024 * 1024
    val uri = Uri.parse(source)
    require(uri.scheme == "file") { "参考素材必须已保存在本地" }
    val input = File(requireNotNull(uri.path)).canonicalFile
    require(listOf(context.cacheDir, context.filesDir).any { input.path.startsWith(it.canonicalPath + File.separator) })
    require(input.isFile && input.length() in 1..maxBytes) { "文件不可用或超过 ${maxBytes / (1024 * 1024)}MB" }
    val output = File.createTempFile("video-reference-", ".part", context.cacheDir)
    try {
      if (audio) convertAudio(input, output, mime, maxBytes) else convertImage(input, output, mime)
      require(output.length() in 1..maxBytes) { "转换结果为空或超过 ${maxBytes / (1024 * 1024)}MB" }
      return Uri.fromFile(output).toString()
    } catch (error: Exception) {
      output.delete()
      throw error
    }
  }

  private fun convertAudio(input: File, output: File, mime: String, maxBytes: Long) {
    val (format, codec) = when (mime) {
      "audio/flac" -> "flac" to "flac"
      "audio/wav" -> "wav" to "pcm_s16le"
      "audio/mp4" -> "ipod" to "aac"
      else -> error("音频输出格式不受支持")
    }
    val result = FFmpegKit.executeWithArguments(arrayOf(
      "-v", "error", "-nostdin", "-xerror", "-protocol_whitelist", "file",
      "-format_whitelist", "mov,mp3,wav,flac,ogg,aac",
      "-i", input.absolutePath, "-map", "0:a:0", "-map_metadata", "-1", "-map_chapters", "-1",
      "-c:a", codec, "-f", format, "-fs", (maxBytes + 1).toString(), "-y", output.absolutePath
    ))
    require(ReturnCode.isSuccess(result.returnCode)) { "无法解码此音频" }
  }

  private fun convertImage(input: File, output: File, mime: String) {
    val format = when (mime) {
      "image/png" -> Bitmap.CompressFormat.PNG
      "image/jpeg" -> Bitmap.CompressFormat.JPEG
      "image/webp" -> if (Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSLESS
        else @Suppress("DEPRECATION") Bitmap.CompressFormat.WEBP
      else -> error("图片输出格式不受支持")
    }
    val maxPixels = 16L * 1024 * 1024
    val bitmap = if (Build.VERSION.SDK_INT >= 28) {
      ImageDecoder.decodeBitmap(ImageDecoder.createSource(input)) { decoder, info, _ ->
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        val (width, height) = info.size.let { it.width to it.height }
        val pixels = width.toLong() * height
        if (pixels > maxPixels) {
          val scale = sqrt(maxPixels.toDouble() / pixels)
          decoder.setTargetSize((width * scale).toInt().coerceAtLeast(1), (height * scale).toInt().coerceAtLeast(1))
        }
      }
    } else {
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeFile(input.path, bounds)
      var sampleSize = 1
      while (bounds.outWidth.toLong() * bounds.outHeight / sampleSize / sampleSize > maxPixels) sampleSize *= 2
      BitmapFactory.decodeFile(input.path, BitmapFactory.Options().apply { inSampleSize = sampleSize })
    } ?: error("无法解码此图片")
    try {
      output.outputStream().use { require(bitmap.compress(format, 95, it)) { "图片转换失败" } }
    } finally {
      bitmap.recycle()
    }
  }
}
