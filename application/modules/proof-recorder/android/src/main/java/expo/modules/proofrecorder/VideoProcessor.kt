package expo.modules.proofrecorder

import android.content.Context
import android.media.MediaMetadataRetriever
import android.media.MediaCodecInfo
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.FrameDropEffect
import androidx.media3.effect.Presentation
import androidx.media3.effect.SpeedChangeEffect
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import expo.modules.kotlin.Promise
import java.io.File

@androidx.annotation.OptIn(UnstableApi::class)
internal object VideoProcessor {
  private var active: Transformer? = null

  fun progress(): Int? {
    val holder = ProgressHolder()
    return if (active?.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) holder.progress else null
  }

  fun export(context: Context, uri: String, screen: Boolean, promise: Promise) {
    val input = Uri.parse(uri)
    val metadata = MediaMetadataRetriever()
    val duration: Long
    val shortSide: Int
    val sourceBitrate: Int
    val hasAudio: Boolean
    try {
      metadata.setDataSource(context, input)
      duration = requireNotNull(metadata.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull())
      val width = metadata.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 1280
      val height = metadata.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 720
      shortSide = maxOf(2, (minOf(width, height) * minOf(1.0, 1280.0 / maxOf(width, height)) / 2).toInt() * 2)
      sourceBitrate = metadata.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE)?.toIntOrNull() ?: 1_000_000
      hasAudio = metadata.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes"
    } catch (e: Exception) {
      promise.reject("VIDEO_UNREADABLE", "Could not read the recorded video.", e)
      return
    } finally {
      metadata.release()
    }
    if (duration < 1000) {
      promise.reject("VIDEO_TOO_SHORT", "Record for at least one second.", null)
      return
    }

    val target = 30_000L
    val finalDuration = minOf(duration, target)
    fun complete(resultUri: String, actualDuration: Long) {
      promise.resolve(mapOf(
        "uri" to resultUri,
        "durationSeconds" to actualDuration / 1000.0,
        "originalDurationSeconds" to duration / 1000.0,
        "speedMultiplier" to maxOf(1.0, duration.toDouble() / actualDuration)
      ))
    }
    val source = input.path?.let { File(it) }
    if (duration <= target && !hasAudio && source?.isFile == true && source.length() <= 4_194_304L) {
      complete(uri, duration)
      return
    }
    val speed = maxOf(1f, duration.toFloat() / finalDuration)
    val provider = object : SpeedProvider {
      override fun getSpeed(timeUs: Long) = speed
      override fun getNextSpeedChangeTimeUs(timeUs: Long) = C.TIME_UNSET
    }
    // Media3 1.9 ignores setFrameRate for encoded video. Drop frames *after* retiming
    // this silent stream to keep a long capture from producing hundreds of fps.
    fun effects(retry: Boolean) = listOf(
      SpeedChangeEffect(provider),
      FrameDropEffect.createDefaultFrameDropEffect(12f),
      Presentation.createForShortSide(minOf(shortSide, if (retry) 320 else 540))
    )
    fun edited(retry: Boolean) = EditedMediaItem.Builder(MediaItem.fromUri(input))
      .setRemoveAudio(true)
      .setEffects(Effects(emptyList(), effects(retry)))
      .build()
    val output = File.createTempFile("proof-video-", ".mp4", context.cacheDir)
    fun fail(e: Exception) {
      active = null
      output.delete()
      android.util.Log.w("ProofRecorder", "Video export failed: " +
        (if (e is ExportException) e.errorCode.toString() else e.javaClass.simpleName))
      val message = when {
        e.message == "Export exceeds 4 MB." -> "The compressed recording is still larger than 4 MB. Record a shorter clip."
        e.message == "Unexpected export duration." -> "The video encoder produced an invalid duration. Try recording again."
        e is java.io.IOException -> "Could not write the video file. Check available storage and retry."
        else -> "Your device could not encode this recording. Try again or choose an existing MP4."
      }
      promise.reject("TIMELAPSE_FAILED", message, e)
    }

    Handler(Looper.getMainLooper()).post {
      if (active != null) {
        output.delete()
        promise.reject("TIMELAPSE_BUSY", "A recording is already being processed.", null)
        return@post
      }
      fun start(retry: Boolean) {
       try {
        val encoder = DefaultEncoderFactory.Builder(context)
          .setRequestedVideoEncoderSettings(VideoEncoderSettings.Builder()
            .setBitrateMode(if (retry) MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_VBR else MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_CBR)
            .setBitrate(if (retry) 250_000 else minOf(if (screen) 450_000 else 600_000, maxOf(100_000, sourceBitrate / 2)))
            .build())
          .build()
        val transformer = Transformer.Builder(context)
          .setVideoMimeType(MimeTypes.VIDEO_H264)
          .setEncoderFactory(encoder)
          .addListener(object : Transformer.Listener {
            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
              active = null
              try {
                val exported = MediaMetadataRetriever()
                val actualDuration = try {
                  exported.setDataSource(output.absolutePath)
                  requireNotNull(exported.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull())
                } finally {
                  exported.release()
                }
                check(actualDuration in 1000L..31_000L) { "Unexpected export duration." }
                if (output.length() > 4_194_304L && !retry) {
                  output.delete()
                  start(true)
                  return
                }
                check(output.length() in 1L..4_194_304L) { "Export exceeds 4 MB." }
                complete(Uri.fromFile(output).toString(), actualDuration)
              } catch (e: Exception) {
                fail(e)
              }
            }

            override fun onError(composition: Composition, exportResult: ExportResult, exception: ExportException) {
              active = null
              if (!retry) {
                output.delete()
                start(true)
              } else fail(exception)
            }
          })
          .build()
        active = transformer
        transformer.start(edited(retry), output.absolutePath)
      } catch (e: Exception) {
        if (!retry) {
          active = null
          output.delete()
          start(true)
        } else fail(e)
       }
      }
      start(false)
    }
  }
}
