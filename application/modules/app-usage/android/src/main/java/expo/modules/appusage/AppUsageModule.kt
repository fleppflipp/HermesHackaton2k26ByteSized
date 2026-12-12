package expo.modules.appusage

import android.Manifest
import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Calendar

class AppUsageModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("AppUsage")

    AsyncFunction("hasPermission") {
      val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
      val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
      } else {
        @Suppress("DEPRECATION")
        appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
      }
      // Some devices report MODE_DEFAULT after access is granted; the permission state decides then.
      if (mode == AppOpsManager.MODE_DEFAULT) {
        context.checkSelfPermission(Manifest.permission.PACKAGE_USAGE_STATS) == PackageManager.PERMISSION_GRANTED
      } else {
        mode == AppOpsManager.MODE_ALLOWED
      }
    }

    Function("openPermissionSettings") {
      try {
        context.startActivity(
          Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
      } catch (_: ActivityNotFoundException) {
        // Some Android builds have no usage access screen; open the main settings instead.
        context.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }

    AsyncFunction("getTodayUsage") {
      val end = System.currentTimeMillis()
      val start = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
      }.timeInMillis
      val launcher = defaultLauncherPackage()

      foregroundSessions(start, end)
        .groupBy({ it.packageName }, { it.endMs - it.startMs })
        .mapValues { (_, durations) -> durations.sum() }
        .filter { (packageName, totalTimeMs) -> totalTimeMs > 0 && packageName != launcher }
        .map { (packageName, totalTimeMs) ->
          mapOf(
            "packageName" to packageName,
            "appName" to appName(packageName),
            "totalTimeMs" to totalTimeMs.toDouble()
          )
        }
        .sortedByDescending { it["totalTimeMs"] as Double }
    }

    // Foreground time in [sinceMs, now] as sessions, for uploading usage to the backend.
    // Events are read from earlier so an app opened before `sinceMs` and still open is not missed;
    // sessions are then clipped to the window.
    AsyncFunction("getUsageSessions") { sinceMs: Double ->
      val since = sinceMs.toLong()
      val now = System.currentTimeMillis()
      val excluded = setOf(defaultLauncherPackage(), context.packageName)
      foregroundSessions(since - SESSION_LOOKBACK_MS, now)
        .filter { it.packageName !in excluded && it.endMs > since }
        .map { it.copy(startMs = maxOf(it.startMs, since)) }
        .filter { it.endMs - it.startMs >= 1000 }
        .map {
          mapOf(
            "packageName" to it.packageName,
            "startMs" to it.startMs.toDouble(),
            "endMs" to it.endMs.toDouble()
          )
        }
    }
  }

  private companion object {
    const val SESSION_LOOKBACK_MS = 6 * 60 * 60 * 1000L
  }

  private data class Session(val packageName: String, val startMs: Long, val endMs: Long)

  // Rebuilds foreground sessions from activity and screen events, like Digital Wellbeing.
  // Daily UsageStats buckets are not aligned to local midnight, so they over-count "today".
  private fun foregroundSessions(start: Long, end: Long): List<Session> {
    val usageStats = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val events = usageStats.queryEvents(start, end)
    val event = UsageEvents.Event()
    val sessions = mutableListOf<Session>()
    // Only one app is counted at a time. Resume and pause events do not always pair up (an activity
    // can report two resumes and one pause), so a new resume ends the previous app's session.
    var foregroundPackage: String? = null
    var foregroundClass: String? = null
    var foregroundSince = 0L
    var screenOn = true
    var sawActivityEvent = false

    fun closeForeground(time: Long) {
      val packageName = foregroundPackage ?: return
      sessions.add(Session(packageName, foregroundSince, time))
      foregroundPackage = null
      foregroundClass = null
    }

    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      val packageName = event.packageName
      when (event.eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> {
          sawActivityEvent = true
          // Activities resumed behind a turned-off screen are not usage.
          if (!screenOn) continue
          if (packageName != foregroundPackage) {
            closeForeground(event.timeStamp)
            foregroundPackage = packageName
            foregroundSince = event.timeStamp
          }
          foregroundClass = event.className
        }
        UsageEvents.Event.ACTIVITY_PAUSED -> {
          if (!sawActivityEvent) {
            // The first activity event in the window is a pause, so this app was already open at `start`.
            sessions.add(Session(packageName, start, event.timeStamp))
          } else if (packageName == foregroundPackage && event.className == foregroundClass) {
            closeForeground(event.timeStamp)
          }
          sawActivityEvent = true
        }
        UsageEvents.Event.SCREEN_NON_INTERACTIVE -> {
          closeForeground(event.timeStamp)
          screenOn = false
        }
        UsageEvents.Event.SCREEN_INTERACTIVE -> screenOn = true
        // Apps on screen at shutdown never get a pause event, so close them here.
        UsageEvents.Event.DEVICE_SHUTDOWN -> closeForeground(event.timeStamp)
        // Without a shutdown event (crash, dead battery) the end of the last session is unknown, so drop it.
        UsageEvents.Event.DEVICE_STARTUP -> {
          foregroundPackage = null
          foregroundClass = null
          screenOn = true
        }
      }
    }
    closeForeground(end)
    return sessions
  }

  private fun defaultLauncherPackage(): String? =
    context.packageManager
      .resolveActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY)
      ?.activityInfo
      ?.packageName

  private fun appName(packageName: String): String =
    try {
      val packageManager = context.packageManager
      packageManager.getApplicationLabel(packageManager.getApplicationInfo(packageName, 0)).toString()
    } catch (_: PackageManager.NameNotFoundException) {
      packageName
    }
}
