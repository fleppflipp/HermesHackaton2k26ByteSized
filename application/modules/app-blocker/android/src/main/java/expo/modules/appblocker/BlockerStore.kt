package expo.modules.appblocker

import android.content.Context
import android.content.SharedPreferences

/**
 * Persistent storage for the app blocker's enabled state and blocked package lists.
 * Manual blocks (Blocker tab) and rule blocks (backend sync) are stored separately so neither overwrites the other.
 */
internal object BlockerStore {
  private const val PREFS_NAME = "app_blocker_prefs"
  private const val KEY_BLOCKED_PACKAGES = "blocked_packages"
  private const val KEY_RULE_BLOCKED_PACKAGES = "rule_blocked_packages"
  private const val KEY_BLOCKING_ENABLED = "blocking_enabled"
  private const val KEY_BALANCE_PACKAGES = "balance_packages"
  private const val KEY_BALANCE_UPDATED = "balance_updated"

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
  fun setRuleBlockedPackages(context: Context, packages: Collection<String>) {
    prefs(context)
      .edit()
      .putStringSet(KEY_RULE_BLOCKED_PACKAGES, packages.toSet())
      .apply()
  }

  @Synchronized
  fun isPackageBlocked(context: Context, packageName: String): Boolean {
    // The master switch only covers manual blocks; group rule and balance blocks always apply.
    return (isBlockingEnabled(context) && getBlockedPackages(context).contains(packageName)) ||
      prefs(context).getStringSet(KEY_RULE_BLOCKED_PACKAGES, emptySet())?.contains(packageName) == true ||
      (System.currentTimeMillis() - prefs(context).getLong(KEY_BALANCE_UPDATED, 0) < 86400000L &&
        prefs(context).getStringSet(KEY_BALANCE_PACKAGES, emptySet())?.contains(packageName) == true)
  }

  fun setBalancePackages(context: Context, packages: Collection<String>) {
    prefs(context).edit().putStringSet(KEY_BALANCE_PACKAGES, packages.toSet())
      .putLong(KEY_BALANCE_UPDATED, System.currentTimeMillis()).apply()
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
