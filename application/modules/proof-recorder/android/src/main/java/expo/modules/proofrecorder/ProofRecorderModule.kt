package expo.modules.proofrecorder

import android.app.Activity
import android.content.Context
import android.media.projection.MediaProjectionManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val PROJECTION_REQUEST = 34752

class ProofRecorderModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext).applicationContext

  private var pending: Pair<String, Promise>? = null

  override fun definition() = ModuleDefinition {
    Name("ProofRecorder")

    AsyncFunction("startScreenRecording") { sessionId: String, promise: Promise ->
      check(pending == null && ScreenRecordingService.current(context) == null) {
        "Finish the previous screen recording first."
      }
      val activity = requireNotNull(appContext.currentActivity)
      val projection = requireNotNull(activity.getSystemService(MediaProjectionManager::class.java))
      activity.startActivityForResult(projection.createScreenCaptureIntent(), PROJECTION_REQUEST)
      pending = sessionId to promise
    }.runOnQueue(Queues.MAIN)

    OnActivityResult { activity, result ->
      if (result.requestCode != PROJECTION_REQUEST) return@OnActivityResult
      val (sessionId, promise) = pending ?: return@OnActivityResult
      pending = null
      val consent = result.data
      if (result.resultCode != Activity.RESULT_OK || consent == null) {
        promise.resolve(false)
      } else {
        try {
          ScreenRecordingService.start(activity, sessionId, consent)
          promise.resolve(true)
        } catch (e: Exception) {
          promise.reject("SCREEN_START_FAILED", "Could not start screen recording.", e)
        }
      }
    }

    AsyncFunction("getScreenRecording") {
      ScreenRecordingService.current(context)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stopScreenRecording") {
      ScreenRecordingService.stop(context)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("clearScreenRecording") {
      ScreenRecordingService.clear(context)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("createTimelapse") { uri: String, type: String, promise: Promise ->
      VideoProcessor.export(context, uri, type == "screen_recording", promise)
    }

    AsyncFunction("getExportProgress") {
      VideoProcessor.progress()
    }.runOnQueue(Queues.MAIN)
  }
}
