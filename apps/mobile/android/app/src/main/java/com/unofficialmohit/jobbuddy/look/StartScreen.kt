package com.unofficialmohit.jobbuddy.look

import android.app.Activity
import android.os.SystemClock
import android.view.ViewGroup
import android.view.ViewTreeObserver

/**
 * Android takes its start-up screen away once the app draws anything, and an app that is still loading its JavaScript
 * draws an empty window. So nothing is drawn before the app's own splash is there. It looks the same, and nobody sees
 * the change.
 */
object StartScreen {
  /** ms; then whatever there is may be seen, such as a message of the developer tools */
  private const val LONGEST = 4000L

  /** Call it once the activity has its content. */
  fun keepUntilSplash(activity: Activity) {
    val content = activity.findViewById<ViewGroup>(android.R.id.content)
    val since = SystemClock.uptimeMillis()
    content.viewTreeObserver.addOnPreDrawListener(object : ViewTreeObserver.OnPreDrawListener {
      override fun onPreDraw(): Boolean {
        val app = content.getChildAt(0) as? ViewGroup
        val empty = app == null || app.childCount == 0
        if (empty && SystemClock.uptimeMillis() - since < LONGEST) return false
        content.viewTreeObserver.removeOnPreDrawListener(this)
        return true
      }
    })
    // Android would fade its logo out first, and ours, which lies under it, would seem to blink
    if (Look.isAdaptive) activity.splashScreen.setOnExitAnimationListener { it.remove() }
  }
}
