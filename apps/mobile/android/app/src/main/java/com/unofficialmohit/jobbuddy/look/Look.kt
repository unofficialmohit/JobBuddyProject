package com.unofficialmohit.jobbuddy.look

import android.app.Activity
import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.Resources
import android.os.Build
import android.os.PowerManager
import androidx.annotation.ChecksSdkIntAtLeast
import com.unofficialmohit.jobbuddy.R
import com.unofficialmohit.jobbuddy.about.UpdateFileProvider

/**
 * The parts of "phone colours" (Settings, Theme) that Android draws itself: the launcher icon, the start-up screen and
 * the buttons of system dialogs. The launcher icon is one of two entries in the manifest; one of them is always off.
 */
object Look {
  /** Android 12 is the first with a palette made from the wallpaper. */
  @get:ChecksSdkIntAtLeast(api = Build.VERSION_CODES.S)
  val hasPhoneColors = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S

  /** what the app's settings say; null until the JavaScript side has started */
  private var chosen: Boolean? = null

  private fun greenIcon(context: Context) = ComponentName(context, "com.unofficialmohit.jobbuddy.MainActivity")
  private fun phoneIcon(context: Context) = ComponentName(context, "com.unofficialmohit.jobbuddy.PhoneColors")

  private fun phoneIconOn(context: Context) =
    context.packageManager.getComponentEnabledSetting(phoneIcon(context)) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED

  /** The icon says what was chosen last time, for the moment before the JavaScript side has started. */
  private fun phone(context: Context) = hasPhoneColors && (chosen ?: phoneIconOn(context))

  /** The theme behind the app's screens, which colours system dialogs. */
  fun appTheme(context: Context) = if (phone(context)) R.style.AppTheme_Phone else R.style.AppTheme

  /** What the splash stands on. */
  fun ground(context: Context) = if (phone(context)) R.color.phone_ground else R.color.brand_pine

  fun choose(phone: Boolean, activity: Activity?) {
    chosen = phone && hasPhoneColors
    activity?.runOnUiThread { activity.setTheme(appTheme(activity)) }
  }

  /**
   * Changes the icon and the start-up screen once the app is out of sight. Android closes an app that is open through a
   * launcher entry at the moment this entry is turned off, so it cannot be done while someone is using it.
   */
  fun onLeave(activity: Activity) {
    val phone = chosen ?: return
    if (!hasPhoneColors || activity.isChangingConfigurations || !reallyLeft(activity)) return
    val state = activity.getSharedPreferences("look", Context.MODE_PRIVATE)
    val color = if (phone) activity.getColor(R.color.phone_ground) else 0
    if (phone == phoneIconOn(activity)) {
      if (state.getInt(ICON_COLOR, 0) == color) return
      // the phone's palette changed: launchers keep a picture of the icon until something about the app changes
      touch(activity)
    } else {
      activity.splashScreen.setSplashScreenTheme(if (phone) R.style.LaunchTheme_Phone else Resources.ID_NULL)
      val (on, off) = if (phone) phoneIcon(activity) to greenIcon(activity) else greenIcon(activity) to phoneIcon(activity)
      // the new one first, so the app is never without an icon
      set(activity, on, PackageManager.COMPONENT_ENABLED_STATE_ENABLED)
      set(activity, off, PackageManager.COMPONENT_ENABLED_STATE_DISABLED)
    }
    state.edit().putInt(ICON_COLOR, color).apply()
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
    val on = context.packageManager.getComponentEnabledSetting(part) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
    set(
      context,
      part,
      if (on) PackageManager.COMPONENT_ENABLED_STATE_DEFAULT else PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
    )
  }

  private fun set(context: Context, part: ComponentName, state: Int) =
    context.packageManager.setComponentEnabledSetting(part, state, PackageManager.DONT_KILL_APP)

  private const val ICON_COLOR = "iconColor"
}
