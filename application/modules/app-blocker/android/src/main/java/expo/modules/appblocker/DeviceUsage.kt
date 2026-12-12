package expo.modules.appblocker

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Process
import java.util.Calendar

internal class DeviceUsage(private val context: Context) {
  @Suppress("DEPRECATION")
  fun hasAccess(): Boolean {
    val appOps = context.getSystemService(AppOpsManager::class.java)
    return appOps.checkOpNoThrow(
      AppOpsManager.OPSTR_GET_USAGE_STATS,
      Process.myUid(),
      context.packageName
    ) == AppOpsManager.MODE_ALLOWED
  }

  fun today(apps: List<Map<String, String>>): List<Map<String, Any>> {
    val now = System.currentTimeMillis()
    val midnight = Calendar.getInstance().apply {
      timeInMillis = now
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    val startOfToday = midnight.timeInMillis
    // Read yesterday's events too so an activity already open at midnight carries forward.
    midnight.add(Calendar.DAY_OF_YEAR, -1)
    val manager = context.getSystemService(UsageStatsManager::class.java)
    val events = checkNotNull(manager.queryEvents(midnight.timeInMillis, now))
    val packageNames = apps.map { it.getValue("packageName") }.toSet()
    val resumed = mutableMapOf<String, MutableSet<String>>()
    val totals = mutableMapOf<String, Long>()
    var interactive = true
    var locked = false
    var previous = startOfToday

    fun countUntil(timestamp: Long) {
      val elapsed = timestamp - previous
      if (elapsed <= 0) return
      if (interactive && !locked) {
        for (packageName in resumed.keys) {
          totals[packageName] = (totals[packageName] ?: 0L) + elapsed
        }
      }
      previous = timestamp
    }

    val event = UsageEvents.Event()
    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      countUntil(event.timeStamp)
      val packageName = event.packageName
      val activity = event.className.orEmpty()
      when (event.eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> if (packageName in packageNames) {
          resumed.getOrPut(packageName) { mutableSetOf() }.add(activity)
        }
        UsageEvents.Event.ACTIVITY_PAUSED, UsageEvents.Event.ACTIVITY_STOPPED -> {
          resumed[packageName]?.let { activities ->
            activities.remove(activity)
            if (activities.isEmpty()) resumed.remove(packageName)
          }
        }
        UsageEvents.Event.SCREEN_INTERACTIVE -> interactive = true
        UsageEvents.Event.SCREEN_NON_INTERACTIVE -> interactive = false
        UsageEvents.Event.KEYGUARD_SHOWN -> locked = true
        UsageEvents.Event.KEYGUARD_HIDDEN -> locked = false
        UsageEvents.Event.DEVICE_SHUTDOWN, UsageEvents.Event.DEVICE_STARTUP -> resumed.clear()
      }
    }
    countUntil(now)

    return apps.mapNotNull { app ->
      val milliseconds = totals[app.getValue("packageName")] ?: 0L
      if (milliseconds == 0L) null else app + ("durationSeconds" to milliseconds / 1000.0)
    }.sortedByDescending { it["durationSeconds"] as Double }
  }
}
