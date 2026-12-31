package com.unofficialmohit.jobbuddy.look

import android.app.Activity
import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import androidx.annotation.ChecksSdkIntAtLeast
import com.unofficialmohit.jobbuddy.R
import com.unofficialmohit.jobbuddy.about.UpdateFileProvider

/**
 * The parts of the app's colour (Settings, Theme) that Android draws itself: the launcher icon, the start-up screen and
 * the buttons of system dialogs. Each colour has its own launcher entry in the manifest, and one of them is on.
 */
object Look {
  /** Android 12 is the first with a palette made from the wallpaper, and with a start-up screen an app can change. */
  @get:ChecksSdkIntAtLeast(api = Build.VERSION_CODES.S)
  val isAdaptive = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S

  /** what the app's settings say; null until the JavaScript side has started */
  private var chosen: LookColor? = null

  /** The icon says what was chosen last time, for the moment before the JavaScript side has started. */
  private fun color(context: Context) =
    if (isAdaptive) chosen ?: LookColor.entries.firstOrNull { it.isOn(context) } ?: LookColor.DEFAULT else LookColor.DEFAULT

  /** The theme behind the app's screens, which colours system dialogs. */
  fun appTheme(context: Context) = color(context).appTheme

  /** What the splash stands on. */
  fun ground(context: Context) = color(context).ground

  fun choose(name: String, activity: Activity?) {
    chosen = LookColor.named(name)
    activity?.runOnUiThread { activity.setTheme(appTheme(activity)) }
  }

  /**
   * Changes the icon and the start-up screen once the app is out of sight. Android closes an app that is open through a
   * launcher entry at the moment this entry is turned off, so it cannot be done while someone is using it.
   */
  fun onLeave(activity: Activity) {
    val color = chosen ?: return
    if (!isAdaptive || activity.isChangingConfigurations || !reallyLeft(activity)) return
    val state = activity.getSharedPreferences("look", Context.MODE_PRIVATE)
    val phoneColor = if (color == LookColor.PHONE) activity.getColor(R.color.phone_ground) else 0
    val others = LookColor.entries.filter { it != color && it.isOn(activity) }
    if (others.isEmpty() && color.isOn(activity)) {
      if (state.getInt(ICON_COLOR, 0) == phoneColor) return
      // the phone's palette changed: launchers keep a picture of the icon until something about the app changes
      touch(activity)
    } else {
      activity.splashScreen.setSplashScreenTheme(color.startTheme)
      // the new one first, so the app is never without an icon
      color.turnOn(activity)
      others.forEach { it.turnOff(activity) }
    }
    state.edit().putInt(ICON_COLOR, phoneColor).apply()
  }

  /** Not when only the screen went off, or when something the app opened (a file picker) covers it and will report back. */
  private fun reallyLeft(activity: Activity): Boolean {
    if (!activity.getSystemService(PowerManager::class.java).isInteractive) return false
    val top = activity.getSystemService(ActivityManager::class.java).appTasks
      .firstOrNull { it.taskInfo?.taskId == activity.taskId }?.taskInfo?.topActivity
    return top == null || top.packageName == activity.packageName
  }

  /** Switches a part of the app between "on" and "on by default", which changes nothing but tells launchers to look again. */
  private fun touch(context: Context) {
    val part = ComponentName(context, UpdateFileProvider::class.java)
    val packages = context.packageManager
    val on = packages.getComponentEnabledSetting(part) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
    packages.setComponentEnabledSetting(
      part,
      if (on) PackageManager.COMPONENT_ENABLED_STATE_DEFAULT else PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
      PackageManager.DONT_KILL_APP,
    )
  }

  private const val ICON_COLOR = "iconColor"
}
