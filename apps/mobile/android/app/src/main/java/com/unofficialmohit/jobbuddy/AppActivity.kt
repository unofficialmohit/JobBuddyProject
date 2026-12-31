package com.unofficialmohit.jobbuddy

import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.unofficialmohit.jobbuddy.look.Look
import com.unofficialmohit.jobbuddy.look.StartScreen

/** The app's one screen. The launcher opens it through one of the entries in the manifest, which differ in their icon. */
class AppActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun onCreate(savedInstanceState: Bundle?) {
    // Leave the launch theme; the JS splash keeps the same screen until the app is ready.
    setTheme(Look.appTheme(this))
    super.onCreate(null)
    // Seen if the JavaScript side takes very long: the splash's colour, not the theme's grey.
    window.setBackgroundDrawableResource(Look.ground(this))
    StartScreen.keepUntilSplash(this)
  }

  override fun onStop() {
    super.onStop()
    Look.onLeave(this)
  }

  override fun getMainComponentName(): String = "JobBuddy"

  /**
   * Returns the instance of the [ReactActivityDelegate].
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName)
}
