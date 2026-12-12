package expo.modules.appblocker

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import org.json.JSONArray

internal object RuleNotifications {
  private const val CHANNEL = "wellbeing-alerts"

  fun appLabel(context: Context, pkg: String): String = try {
    context.packageManager.getApplicationLabel(context.packageManager.getApplicationInfo(pkg, 0)).toString()
  } catch (_: PackageManager.NameNotFoundException) { pkg }

  private fun show(context: Context, key: String, title: String, text: String) {
    if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
    val manager = context.getSystemService(NotificationManager::class.java)
    if (!manager.areNotificationsEnabled()) return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Wellbeing alerts", NotificationManager.IMPORTANCE_HIGH))
    }
    val builder = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
      .setContentTitle(title).setContentText(text)
      .setStyle(NotificationCompat.BigTextStyle().bigText(text))
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setAutoCancel(true)
    context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
      builder.setContentIntent(PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
    }
    manager.notify(key, 1, builder.build())
  }

  @Synchronized
  fun updateZones(context: Context, payload: String) {
    val prefs = context.getSharedPreferences("rule_notifications", Context.MODE_PRIVATE)
    val previous = prefs.getStringSet("zones", emptySet()).orEmpty()
    val zones = JSONArray(payload)
    val active = mutableSetOf<String>()
    for (i in 0 until zones.length()) {
      val zone = zones.getJSONObject(i)
      val key = zone.getString("key")
      active.add(key)
      if (key in previous) continue
      val apps = zone.getJSONArray("appIds")
      val labels = (0 until apps.length()).map { appLabel(context, apps.getString(it)) }.joinToString(", ")
      show(context, "zone:$key", "Entered a blocked zone", "${zone.getString("name")}. Blocked apps: $labels.")
    }
    for (key in previous - active) context.getSystemService(NotificationManager::class.java).cancel("zone:$key", 1)
    prefs.edit().putStringSet("zones", active).apply()
  }

  fun timeExpired(context: Context, scope: String, name: String, pkg: String, block: Boolean) {
    val action = if (block) "${appLabel(context, pkg)} is now blocked." else "Usage is being logged."
    show(context, "balance:$scope", "Screen time is up", "$name: your available time has run out. $action")
  }
}
