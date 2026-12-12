package expo.modules.proofrecorder

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.MediaRecorder
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.io.File

private const val CHANNEL = "proof_screen_recording"
private const val STOP = "expo.modules.proofrecorder.STOP"
private const val MAX_DURATION_MS = 600_000L

class ScreenRecordingService : Service() {
  companion object {
    // All service and bridge calls run on the main thread. The consent token is single-use.
    private var activeSession: String? = null

    private fun result(context: Context) = context.getSharedPreferences(CHANNEL, MODE_PRIVATE)

    fun start(activity: Activity, session: String, consent: Intent) {
      check(current(activity) == null)
      val bounds = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        activity.windowManager.maximumWindowMetrics.bounds
      } else null
      val intent = Intent(activity, ScreenRecordingService::class.java)
        .putExtra("consent", consent)
        .putExtra("width", bounds?.width() ?: activity.resources.displayMetrics.widthPixels)
        .putExtra("height", bounds?.height() ?: activity.resources.displayMetrics.heightPixels)
      ContextCompat.startForegroundService(activity, intent)
      activeSession = session
    }

    fun stop(context: Context) {
      if (activeSession != null) {
        context.startService(Intent(context, ScreenRecordingService::class.java).setAction(STOP))
      }
    }

    fun current(context: Context): Map<String, String>? {
      activeSession?.let { return mapOf("sessionId" to it, "status" to "recording") }
      val saved = result(context)
      val session = saved.getString("sessionId", null) ?: return null
      val file = saved.getString("file", null)?.let { File(context.cacheDir, it) }
      return if (file != null && file.isFile) {
        mapOf("sessionId" to session, "status" to "ready", "uri" to Uri.fromFile(file).toString())
      } else {
        mapOf("sessionId" to session, "status" to "error", "error" to "No usable screen recording. Try again.")
      }
    }

    fun clear(context: Context) {
      check(activeSession == null) { "Stop screen recording before clearing it." }
      result(context).edit().clear().apply()
    }
  }

  private val handler = Handler(Looper.getMainLooper())
  private val callback = object : MediaProjection.Callback() {
    override fun onStop() = finishRecording()
  }
  private var projection: MediaProjection? = null
  private var display: VirtualDisplay? = null
  private var recorder: MediaRecorder? = null
  private var output: File? = null
  private var started = false

  override fun onBind(intent: Intent?) = null

  @Suppress("DEPRECATION")
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == STOP || activeSession == null) {
      finishRecording()
      stopSelf()
      return START_NOT_STICKY
    }
    try {
      startForeground(1729, notification())
      val consent = requireNotNull(requireNotNull(intent).getParcelableExtra<Intent>("consent"))
      val manager = requireNotNull(getSystemService(MediaProjectionManager::class.java))
      projection = requireNotNull(manager.getMediaProjection(Activity.RESULT_OK, consent))
      projection?.registerCallback(callback, handler)
      handler.postDelayed({
        try {
          record(intent.getIntExtra("width", 0), intent.getIntExtra("height", 0))
        } catch (_: Exception) {
          finishRecording()
        }
      }, 3000)
    } catch (_: Exception) {
      finishRecording()
    }
    return START_NOT_STICKY
  }

  private fun notification(): Notification {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(CHANNEL, "Screen recording", NotificationManager.IMPORTANCE_LOW)
      requireNotNull(getSystemService(NotificationManager::class.java)).createNotificationChannel(channel)
    }
    val stop = PendingIntent.getService(
      this, 0, Intent(this, ScreenRecordingService::class.java).setAction(STOP),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )
    val builder = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(android.R.drawable.presence_video_online)
      .setContentTitle("Prezent screen recording")
      .setContentText("Stop recording, then return to Prezent to preview.")
      .setOngoing(true)
      .setUsesChronometer(true)
      .addAction(android.R.drawable.ic_media_pause, "Stop recording", stop)
    packageManager.getLaunchIntentForPackage(packageName)?.let {
      builder.setContentIntent(PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE))
    }
    return builder.build()
  }

  @Suppress("DEPRECATION")
  private fun record(width: Int, height: Int) {
    val scale = minOf(1.0, 1280.0 / maxOf(width, height))
    // Align the output dimensions to AVC macroblocks.
    val w = (width * scale / 16).toInt() * 16
    val h = (height * scale / 16).toInt() * 16
    val file = File.createTempFile("proof-screen-", ".mp4", cacheDir)
    output = file
    val video = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) MediaRecorder(this) else MediaRecorder()
    recorder = video
    video.apply {
      setVideoSource(MediaRecorder.VideoSource.SURFACE)
      setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
      setVideoEncoder(MediaRecorder.VideoEncoder.H264)
      setVideoSize(w, h)
      setVideoFrameRate(24)
      setVideoEncodingBitRate(2_000_000)
      setOutputFile(file.absolutePath)
      setOnErrorListener { _, _, _ -> finishRecording() }
      prepare()
    }
    display = requireNotNull(requireNotNull(projection).createVirtualDisplay(
      "Prezent", w, h, resources.configuration.densityDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
      video.surface, null, handler
    ))
    video.start()
    started = true
    handler.postDelayed({ finishRecording() }, MAX_DURATION_MS)
  }

  private fun finishRecording() {
    val session = activeSession ?: return
    activeSession = null
    handler.removeCallbacksAndMessages(null)
    val success = started && runCatching { recorder?.stop() }.isSuccess
    runCatching { display?.release() }
    runCatching { recorder?.release() }
    runCatching { projection?.unregisterCallback(callback) }
    runCatching { projection?.stop() }
    val saved = result(this).edit().clear().putString("sessionId", session)
    if (success) saved.putString("file", output?.name) else output?.delete()
    saved.apply()
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  override fun onDestroy() {
    finishRecording()
    super.onDestroy()
  }
}
