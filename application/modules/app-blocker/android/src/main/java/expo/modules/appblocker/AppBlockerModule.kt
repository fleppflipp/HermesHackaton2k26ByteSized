package expo.modules.appblocker

import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.view.accessibility.AccessibilityManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AppBlockerModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) {
      "React context is not available"
    }

  override fun definition() = ModuleDefinition {
    Name("AppBlocker")

    AsyncFunction("isAccessibilityServiceEnabled") {
      checkAccessibilityEnabled()
    }

    AsyncFunction("openAccessibilitySettings") {
      val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
    }

    AsyncFunction("getInstalledApps") {
      queryLaunchableApps()
    }

    AsyncFunction("getTodayUsage") {
      val usage = DeviceUsage(context)
      if (usage.hasAccess()) usage.today(queryLaunchableApps()) else null
    }

    AsyncFunction("openUsageAccessSettings") {
      val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      context.startActivity(intent)
    }

    AsyncFunction("getBlockedApps") {
      BlockerStore.getBlockedPackages(context).sorted()
    }

    AsyncFunction("setBlockedApps") { packages: List<String> ->
      BlockerStore.setBlockedPackages(context, packages)
    }

    AsyncFunction("setRuleBlockedApps") { packages: List<String> ->
      BlockerStore.setRuleBlockedPackages(context, packages)
    }

    AsyncFunction("setBalanceBlockedApps") { packages: List<String> ->
      BlockerStore.setBalancePackages(context, packages)
    }

    AsyncFunction("setBalanceBudgets") { payload: String ->
      BlockerStore.setBalanceBudgets(context, payload)
    }

    AsyncFunction("setLocationZones") { payload: String ->
      RuleNotifications.updateZones(context, payload)
    }

    AsyncFunction("prepareBalanceUsage") { scope: String, appIds: List<String> ->
      val usage = DeviceUsage(context)
      if (usage.hasAccess()) usage.prepareBalanceUsage(scope, appIds) else null
    }

    AsyncFunction("ackBalanceUsage") { scope: String, eventId: String ->
      DeviceUsage(context).ackBalanceUsage(scope, eventId)
    }

    AsyncFunction("isBlockingEnabled") {
      BlockerStore.isBlockingEnabled(context)
    }

    AsyncFunction("setBlockingEnabled") { enabled: Boolean ->
      BlockerStore.setBlockingEnabled(context, enabled)
    }
  }

  private fun checkAccessibilityEnabled(): Boolean {
    val expectedPackage = context.packageName
    val expectedClass = AppBlockerAccessibilityService::class.java.name

    val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
    val enabledServices = am?.getEnabledAccessibilityServiceList(
      AccessibilityServiceInfo.FEEDBACK_ALL_MASK
    )
    if (enabledServices != null) {
      val matched = enabledServices.any { info ->
        val si = info.resolveInfo?.serviceInfo
        si?.packageName == expectedPackage && si.name == expectedClass
      }
      if (matched) return true
    }

    val settingValue = Settings.Secure.getString(
      context.contentResolver,
      Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
    ) ?: return false

    val fullComponent = "$expectedPackage/$expectedClass"
    val shortComponent = "$expectedPackage/.${AppBlockerAccessibilityService::class.java.simpleName}"
    return settingValue.split(':').any { entry ->
      entry.equals(fullComponent, ignoreCase = true) ||
        entry.equals(shortComponent, ignoreCase = true)
    }
  }

  private fun queryLaunchableApps(): List<Map<String, String>> {
    val pm = context.packageManager
    val launcherIntent = Intent(Intent.ACTION_MAIN).apply {
      addCategory(Intent.CATEGORY_LAUNCHER)
    }

    val resolveInfos = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      pm.queryIntentActivities(launcherIntent, PackageManager.ResolveInfoFlags.of(0L))
    } else {
      @Suppress("DEPRECATION")
      pm.queryIntentActivities(launcherIntent, 0)
    }

    val ownPackage = context.packageName
    val seenPackages = HashSet<String>()
    val apps = mutableListOf<Map<String, String>>()

    for (info in resolveInfos) {
      val pkg = info.activityInfo?.packageName ?: continue
      if (pkg == ownPackage || !seenPackages.add(pkg)) {
        continue
      }
      val label = info.loadLabel(pm)?.toString()?.takeIf { it.isNotBlank() } ?: pkg
      apps.add(mapOf("packageName" to pkg, "appName" to label))
    }

    return apps.sortedBy { it["appName"]?.lowercase() ?: "" }
  }
}
