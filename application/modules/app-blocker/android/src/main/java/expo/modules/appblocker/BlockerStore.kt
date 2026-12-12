package expo.modules.appblocker

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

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
  fun setBalanceBudgets(context: Context, payload: String) {
    val budgets = JSONArray(payload)
    val usage = DeviceUsage(context)
    val notified = prefs(context).getStringSet("budget_notified", emptySet()).orEmpty().toMutableSet()
    val scopes = mutableSetOf<String>()
    for (i in 0 until budgets.length()) {
      val budget = budgets.getJSONObject(i)
      val scope = budget.getString("scope")
      scopes.add(scope)
      val checkpoint = usage.checkpoint(scope)
      budget.put("checkpointMs", checkpoint).put("updatedAtMs", System.currentTimeMillis())
      val apps = budget.getJSONArray("appIds")
      val ids = (0 until apps.length()).map { apps.getString(it) }.toSet()
      if (usage.hasAccess() && budget.getDouble("balanceSeconds") > usage.spentSince(checkpoint, ids)) notified.remove(scope)
    }
    notified.retainAll(scopes)
    prefs(context).edit().putString("balance_budgets", budgets.toString()).putStringSet("budget_notified", notified).apply()
  }

  @Synchronized
  fun exhaustedBudgets(context: Context, pkg: String): List<JSONObject> {
    val usage = DeviceUsage(context)
    if (!usage.hasAccess()) return emptyList()
    val budgets = JSONArray(prefs(context).getString("balance_budgets", "[]"))
    return (0 until budgets.length()).map { budgets.getJSONObject(it) }.filter { budget ->
      val apps = budget.getJSONArray("appIds")
      val ids = (0 until apps.length()).map { apps.getString(it) }.toSet()
      pkg in ids && System.currentTimeMillis() - budget.getLong("updatedAtMs") < 86400000L &&
        budget.getDouble("balanceSeconds") <= usage.spentSince(budget.getLong("checkpointMs"), ids)
    }
  }

  @Synchronized
  fun markBudgetNotified(context: Context, scope: String): Boolean {
    val notified = prefs(context).getStringSet("budget_notified", emptySet()).orEmpty().toMutableSet()
    if (!notified.add(scope)) return false
    prefs(context).edit().putStringSet("budget_notified", notified).apply()
    return true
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
