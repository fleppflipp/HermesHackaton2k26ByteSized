package expo.modules.appblocker

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.app.KeyguardManager
import android.os.Handler
import android.os.HandlerThread
import android.os.PowerManager
import android.view.accessibility.AccessibilityEvent
import android.view.inputmethod.InputMethodManager

/**
 * Watches foreground window changes and displays a blocking overlay over disallowed apps.
 */
class AppBlockerAccessibilityService : AccessibilityService() {
  private var overlayManager: BlockOverlayManager? = null
  private var monitorThread: HandlerThread? = null
  private var monitor: Handler? = null
  @Volatile private var foregroundPackage: String? = null
  private val tick = object : Runnable {
    override fun run() {
      checkCurrentApp()
      monitor?.postDelayed(this, 1000)
    }
  }

  override fun onServiceConnected() {
    super.onServiceConnected()
    overlayManager = BlockOverlayManager(this)
    monitorThread = HandlerThread("PrezentRuleMonitor").also { it.start() }
    monitor = Handler(requireNotNull(monitorThread).looper)
    monitor?.post(tick)
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
      return
    }

    val pkg = event.packageName?.toString() ?: return
    if (pkg == packageName && event.className?.toString() == "$packageName.MainActivity") {
      foregroundPackage = null
      overlayManager?.hide()
      return
    }
    if (pkg.isBlank() || shouldIgnorePackage(pkg)) {
      return
    }

    foregroundPackage = pkg
    monitor?.post { checkCurrentApp() }
  }

  private fun checkCurrentApp() {
    val pkg = foregroundPackage ?: return
    if (!getSystemService(PowerManager::class.java).isInteractive || getSystemService(KeyguardManager::class.java).isKeyguardLocked) {
      overlayManager?.hide()
      return
    }
    val exhausted = BlockerStore.exhaustedBudgets(this, pkg)
    if (foregroundPackage != pkg) return
    var expiredNow = false
    for (budget in exhausted) {
      val block = budget.getString("effect") == "block"
      if (BlockerStore.markBudgetNotified(this, budget.getString("scope"))) {
        RuleNotifications.timeExpired(this, budget.getString("scope"), budget.getString("name"), pkg, block)
        expiredNow = expiredNow || block
      }
    }
    if (expiredNow) {
      // Stop charging for an app hidden behind a blocking overlay: actually leave it.
      performGlobalAction(GLOBAL_ACTION_HOME)
      foregroundPackage = null
      overlayManager?.hide()
    } else if (BlockerStore.isPackageBlocked(this, pkg) || exhausted.any { it.getString("effect") == "block" }) {
      overlayManager?.show(pkg, RuleNotifications.appLabel(this, pkg))
    } else {
      overlayManager?.hide()
    }
  }

  override fun onInterrupt() {
    foregroundPackage = null
    overlayManager?.hide()
  }

  override fun onDestroy() {
    monitor?.removeCallbacksAndMessages(null)
    monitorThread?.quitSafely()
    monitor = null
    monitorThread = null
    overlayManager?.hide()
    overlayManager = null
    super.onDestroy()
  }

  private fun shouldIgnorePackage(pkg: String): Boolean {
    if (pkg == applicationContext.packageName || pkg == "com.android.systemui") {
      return true
    }

    val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
    val isKeyboard = imm?.enabledInputMethodList?.any { it.packageName == pkg } == true
    return isKeyboard
  }

}
