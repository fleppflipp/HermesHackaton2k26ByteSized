package expo.modules.appblocker

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.view.accessibility.AccessibilityEvent
import android.view.inputmethod.InputMethodManager

/**
 * Watches foreground window changes and displays a blocking overlay over disallowed apps.
 */
class AppBlockerAccessibilityService : AccessibilityService() {
  private var overlayManager: BlockOverlayManager? = null

  override fun onServiceConnected() {
    super.onServiceConnected()
    overlayManager = BlockOverlayManager(this)
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
      return
    }

    val pkg = event.packageName?.toString() ?: return
    if (pkg.isBlank() || shouldIgnorePackage(pkg)) {
      return
    }

    if (!BlockerStore.isBlockingEnabled(this)) {
      overlayManager?.hide()
      return
    }

    if (BlockerStore.isPackageBlocked(this, pkg)) {
      val label = resolveAppLabel(pkg)
      overlayManager?.show(pkg, label)
    } else {
      overlayManager?.hide()
    }
  }

  override fun onInterrupt() {
    overlayManager?.hide()
  }

  override fun onDestroy() {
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

  private fun resolveAppLabel(pkg: String): String {
    return try {
      val appInfo = packageManager.getApplicationInfo(pkg, 0)
      packageManager.getApplicationLabel(appInfo).toString()
    } catch (_: Exception) {
      pkg
    }
  }
}
