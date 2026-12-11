package expo.modules.appblocker

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Manages the full-screen TYPE_ACCESSIBILITY_OVERLAY shown on top of blocked apps.
 */
internal class BlockOverlayManager(private val service: AccessibilityService) {
  private val mainHandler = Handler(Looper.getMainLooper())
  private val windowManager =
    service.getSystemService(Context.WINDOW_SERVICE) as WindowManager

  private var overlayView: View? = null
  private var currentPackage: String? = null
  private var messageView: TextView? = null

  fun show(packageName: String, appLabel: String) {
    mainHandler.post {
      if (overlayView != null) {
        if (currentPackage != packageName) {
          currentPackage = packageName
          messageView?.text = "$appLabel is blocked right now."
        }
        return@post
      }

      val view = buildOverlayView(appLabel)
      val params = WindowManager.LayoutParams(
        WindowManager.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
        PixelFormat.TRANSLUCENT
      ).apply {
        gravity = Gravity.CENTER
      }

      try {
        windowManager.addView(view, params)
        overlayView = view
        currentPackage = packageName
      } catch (_: Exception) {
        overlayView = null
        currentPackage = null
      }
    }
  }

  fun hide() {
    mainHandler.post {
      val view = overlayView ?: return@post
      try {
        windowManager.removeViewImmediate(view)
      } catch (_: Exception) {
        // View may already be detached by the system.
      } finally {
        overlayView = null
        currentPackage = null
        messageView = null
      }
    }
  }

  private fun dismissToHome() {
    hide()
    service.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME)
  }

  private fun dp(value: Int): Int {
    return TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      service.resources.displayMetrics
    ).toInt()
  }

  private fun buildOverlayView(appLabel: String): View {
    val root = FrameLayout(service).apply {
      setBackgroundColor(Color.parseColor("#EE0F172A"))
      isFocusable = true
      isFocusableInTouchMode = true
      setOnKeyListener { _, keyCode, event ->
        if (keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP) {
          dismissToHome()
          true
        } else {
          false
        }
      }
    }

    val cardBackground = GradientDrawable().apply {
      setColor(Color.parseColor("#1E293B"))
      cornerRadius = dp(16).toFloat()
    }

    val card = LinearLayout(service).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      background = cardBackground
      setPadding(dp(24), dp(28), dp(24), dp(24))
    }

    val title = TextView(service).apply {
      text = "App Blocked"
      setTextColor(Color.WHITE)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
    }

    val subtitle = TextView(service).apply {
      text = "$appLabel is blocked right now."
      setTextColor(Color.parseColor("#CBD5E1"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      gravity = Gravity.CENTER
      setPadding(0, dp(10), 0, dp(24))
    }
    messageView = subtitle

    val buttonBackground = GradientDrawable().apply {
      setColor(Color.parseColor("#3B82F6"))
      cornerRadius = dp(10).toFloat()
    }

    val homeButton = Button(service).apply {
      text = "Go Home"
      setTextColor(Color.WHITE)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      isAllCaps = false
      background = buttonBackground
      setPadding(dp(24), dp(12), dp(24), dp(12))
      setOnClickListener { dismissToHome() }
    }

    card.addView(title)
    card.addView(subtitle)
    card.addView(homeButton)

    val cardParams = FrameLayout.LayoutParams(
      FrameLayout.LayoutParams.MATCH_PARENT,
      FrameLayout.LayoutParams.WRAP_CONTENT
    ).apply {
      gravity = Gravity.CENTER
      leftMargin = dp(24)
      rightMargin = dp(24)
    }

    root.addView(card, cardParams)
    root.requestFocus()
    return root
  }
}
