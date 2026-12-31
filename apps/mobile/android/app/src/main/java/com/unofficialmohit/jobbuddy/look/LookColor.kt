package com.unofficialmohit.jobbuddy.look

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.Resources
import androidx.annotation.ColorRes
import androidx.annotation.StyleRes
import com.unofficialmohit.jobbuddy.R

/** The colours of Settings, Theme, with what Android needs to draw each. The names are those of `ColorChoice` in theme/look.ts. */
enum class LookColor(
  /** its launcher entry in the manifest */
  private val entry: String,
  /** what the splash and the icon stand on */
  @param:ColorRes val ground: Int,
  /** behind the app's screens: colours system dialogs */
  @param:StyleRes val appTheme: Int,
  @param:StyleRes val startTheme: Int,
) {
  /** the default, so also the look of the plain themes and of [FIRST_ENTRY] */
  TEAL("Teal", R.color.look_teal, R.style.AppTheme, Resources.ID_NULL),
  SKY("Sky", R.color.look_sky, R.style.AppTheme_Sky, R.style.LaunchTheme_Sky),
  GREEN("Green", R.color.brand_pine, R.style.AppTheme_Green, R.style.LaunchTheme_Green),
  MINT("Mint", R.color.look_mint, R.style.AppTheme_Mint, R.style.LaunchTheme_Mint),
  LIME("Lime", R.color.look_lime, R.style.AppTheme_Lime, R.style.LaunchTheme_Lime),
  OLIVE("Olive", R.color.look_olive, R.style.AppTheme_Olive, R.style.LaunchTheme_Olive),
  YELLOW("Yellow", R.color.look_yellow, R.style.AppTheme_Yellow, R.style.LaunchTheme_Yellow),
  GOLD("Gold", R.color.look_gold, R.style.AppTheme_Gold, R.style.LaunchTheme_Gold),
  PEACH("Peach", R.color.look_peach, R.style.AppTheme_Peach, R.style.LaunchTheme_Peach),
  ORANGE("Orange", R.color.look_orange, R.style.AppTheme_Orange, R.style.LaunchTheme_Orange),
  BROWN("Brown", R.color.look_brown, R.style.AppTheme_Brown, R.style.LaunchTheme_Brown),
  RED("Red", R.color.look_red, R.style.AppTheme_Red, R.style.LaunchTheme_Red),
  PINK("Pink", R.color.look_pink, R.style.AppTheme_Pink, R.style.LaunchTheme_Pink),
  MAGENTA("Magenta", R.color.look_magenta, R.style.AppTheme_Magenta, R.style.LaunchTheme_Magenta),
  PURPLE("Purple", R.color.look_purple, R.style.AppTheme_Purple, R.style.LaunchTheme_Purple),
  INDIGO("Indigo", R.color.look_indigo, R.style.AppTheme_Indigo, R.style.LaunchTheme_Indigo),
  BLUE("Blue", R.color.look_blue, R.style.AppTheme_Blue, R.style.LaunchTheme_Blue),
  GRAY("Gray", R.color.look_gray, R.style.AppTheme_Gray, R.style.LaunchTheme_Gray),
  PHONE("PhoneColors", R.color.phone_ground, R.style.AppTheme_Phone, R.style.LaunchTheme_Phone);

  private val launchers get() = if (this == DEFAULT) listOf(entry, FIRST_ENTRY) else listOf(entry)

  /** Whether the app has its icon in this colour now. */
  fun isOn(context: Context) = launchers.any {
    when (context.packageManager.getComponentEnabledSetting(component(context, it))) {
      PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
      PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> it == FIRST_ENTRY
      else -> false
    }
  }

  fun turnOn(context: Context) = set(context, entry, PackageManager.COMPONENT_ENABLED_STATE_ENABLED)

  fun turnOff(context: Context) =
    launchers.forEach { set(context, it, PackageManager.COMPONENT_ENABLED_STATE_DISABLED) }

  private fun set(context: Context, launcher: String, state: Int) =
    context.packageManager.setComponentEnabledSetting(component(context, launcher), state, PackageManager.DONT_KILL_APP)

  private fun component(context: Context, launcher: String) =
    ComponentName(context, "com.unofficialmohit.jobbuddy.$launcher")

  companion object {
    val DEFAULT = TEAL

    /** The only entry that is on in the manifest. It was there before the app had colours. */
    private const val FIRST_ENTRY = "MainActivity"

    fun named(name: String) = entries.find { it.name.equals(name, ignoreCase = true) } ?: DEFAULT
  }
}
