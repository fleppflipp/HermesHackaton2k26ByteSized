package expo.modules.appblocker

import android.content.Context
import android.content.SharedPreferences

/**
 * Persistent storage for the app blocker's enabled state and blocked package list.
 */
internal object BlockerStore {
  private const val PREFS_NAME = "app_blocker_prefs"
  private const val KEY_BLOCKED_PACKAGES = "blocked_packages"
  private const val KEY_BLOCKING_ENABLED = "blocking_enabled"

  private fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  @Synchronized
  fun getBlockedPackages(context: Context): Set<String> {
    val stored = prefs(context).getStringSet(KEY_BLOCKED_PACKAGES, emptySet())
    return stored?.toSet() ?: emptySet()
  }

  @Synchronized
  fun setBlockedPackages(context: Context, packages: Collection<String>) {
    prefs(context)
      .edit()
      .putStringSet(KEY_BLOCKED_PACKAGES, packages.toSet())
      .apply()
  }

  @Synchronized
  fun isPackageBlocked(context: Context, packageName: String): Boolean {
    return getBlockedPackages(context).contains(packageName)
  }

  @Synchronized
  fun isBlockingEnabled(context: Context): Boolean {
    return prefs(context).getBoolean(KEY_BLOCKING_ENABLED, true)
  }

  @Synchronized
  fun setBlockingEnabled(context: Context, enabled: Boolean) {
    prefs(context)
      .edit()
      .putBoolean(KEY_BLOCKING_ENABLED, enabled)
      .apply()
  }
}
