package expo.modules.appblocker

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Process
import java.util.Calendar
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

internal class DeviceUsage(private val context: Context) {
  private val balancePrefs get() = context.getSharedPreferences("balance_usage", Context.MODE_PRIVATE)

  fun checkpoint(scope: String): Long = balancePrefs.getLong("checkpoint:$scope", System.currentTimeMillis())

  // Look back to recover an app that was already open at the checkpoint. Count only after it.
  private fun sessions(from: Long, end: Long): List<Triple<String, Long, Int>> {
    val events = context.getSystemService(UsageStatsManager::class.java).queryEvents(maxOf(0L, from - 86400000L), end)
      ?: return emptyList()
    val result = mutableListOf<Triple<String, Long, Int>>()
    val event = UsageEvents.Event()
    var active: String? = null
    var activeClass: String? = null
    var started = from
    fun close(at: Long) {
      val pkg = active
      val start = maxOf(from, started)
      val seconds = ((at - start) / 1000).toInt()
      if (pkg != null && seconds > 0) result.add(Triple(pkg, start, seconds))
      active = null
      activeClass = null
    }
    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      when (event.eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> {
          if (event.packageName != active) {
            close(event.timeStamp)
            active = event.packageName
            started = event.timeStamp
          }
          activeClass = event.className
        }
        // Moving between screens of one app logs "A paused, B resumed, A stopped", so only the
        // foreground activity's pause ends the session; stop events arrive late and are ignored.
        UsageEvents.Event.ACTIVITY_PAUSED ->
          if (event.packageName == active && event.className == activeClass) close(event.timeStamp)
        UsageEvents.Event.SCREEN_NON_INTERACTIVE, UsageEvents.Event.KEYGUARD_SHOWN,
        UsageEvents.Event.DEVICE_SHUTDOWN, UsageEvents.Event.DEVICE_STARTUP -> close(event.timeStamp)
      }
    }
    close(end)
    return result
  }

  fun spentSince(checkpoint: Long, appIds: Set<String>): Int =
    sessions(checkpoint, System.currentTimeMillis()).filter { it.first in appIds }.sumOf { it.third }

  @Synchronized
  fun prepareBalanceUsage(scope: String, appIds: List<String>): List<Map<String, Any>> {
    val now = System.currentTimeMillis()
    val checkpoint = balancePrefs.getLong("checkpoint:$scope", now)
    val end = minOf(now, checkpoint + 86400000L)
    val queue = JSONArray(balancePrefs.getString("queue:$scope", "[]"))
    for ((pkg, started, seconds) in sessions(checkpoint, end)) {
      if (pkg in appIds) queue.put(JSONObject().put("eventId", UUID.randomUUID().toString()).put("appId", pkg)
        .put("startedAtMs", started).put("durationSeconds", seconds))
    }
    check(balancePrefs.edit().putString("queue:$scope", queue.toString()).putLong("checkpoint:$scope", end).commit())
    return (0 until queue.length()).map { i ->
      val item = queue.getJSONObject(i)
      mapOf("eventId" to item.getString("eventId"), "appId" to item.getString("appId"),
        "startedAtMs" to item.getLong("startedAtMs").toDouble(), "durationSeconds" to item.getInt("durationSeconds"))
    }
  }

  @Synchronized
  fun ackBalanceUsage(scope: String, eventId: String) {
    val queue = JSONArray(balancePrefs.getString("queue:$scope", "[]"))
    val remaining = JSONArray()
    for (i in 0 until queue.length()) if (queue.getJSONObject(i).getString("eventId") != eventId) remaining.put(queue.getJSONObject(i))
    check(balancePrefs.edit().putString("queue:$scope", remaining.toString()).commit())
  }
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
