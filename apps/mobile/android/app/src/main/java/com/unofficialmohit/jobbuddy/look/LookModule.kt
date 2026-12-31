package com.unofficialmohit.jobbuddy.look

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableArray

/** The phone's own colours for the app's theme, and which colour the icon and the start-up screen take. */
class LookModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "JobBuddyLook"

  /**
   * The phone's main colour in 11 steps from light to dark (`STEPS` in packages/shared/src/look/tones.ts), or null before Android 12.
   * Synchronous, because the first screen is already drawn in these colours.
   */
  @ReactMethod(isBlockingSynchronousMethod = true)
  fun palette(): WritableArray? {
    if (!Look.isAdaptive) return null
    val source = context.currentActivity ?: context
    return Arguments.createArray().apply {
      for (step in STEPS) pushString("#%06x".format(source.getColor(step) and 0xffffff))
    }
  }

  @ReactMethod
  fun choose(color: String) = Look.choose(color, context.currentActivity)

  private companion object {
    val STEPS = intArrayOf(
      android.R.color.system_accent1_10,
      android.R.color.system_accent1_50,
      android.R.color.system_accent1_100,
      android.R.color.system_accent1_200,
      android.R.color.system_accent1_300,
      android.R.color.system_accent1_400,
      android.R.color.system_accent1_500,
      android.R.color.system_accent1_600,
      android.R.color.system_accent1_700,
      android.R.color.system_accent1_800,
      android.R.color.system_accent1_900,
    )
  }
}
