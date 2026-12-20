package com.unofficialmohit.jobbuddy.background

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** JS access to the sending service and to the battery-optimization exemption it needs. */
class BackgroundModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "JobBuddyBackground"

  /** The Close button's text, in the app's language. */
  @ReactMethod
  fun setCloseLabel(label: String, promise: Promise) {
    SendingService.closeText = label
    promise.resolve(true)
  }

  /** True after the user tapped Close on the notification (until the service is started again). */
  @ReactMethod
  fun wasClosed(promise: Promise) {
    promise.resolve(SendingService.closedByUser)
  }

  /** Whether the service (and its notification) is running now. */
  @ReactMethod
  fun isRunning(promise: Promise) {
    promise.resolve(SendingService.running)
  }

  @ReactMethod
  fun start(title: String, text: String, promise: Promise) {
    try {
      val intent = Intent(context, SendingService::class.java)
        .putExtra(SendingService.EXTRA_TITLE, title)
        .putExtra(SendingService.EXTRA_TEXT, text)
      ContextCompat.startForegroundService(context, intent)
      promise.resolve(true)
    } catch (e: Exception) {
      // Android refuses a foreground start from the background; the app starts it again when opened
      promise.reject("start_failed", e.message, e)
    }
  }

  /** New text for the ongoing notification (e.g. today's sent count); false when the service isn't running. */
  @ReactMethod
  fun update(title: String, text: String, promise: Promise) {
    promise.resolve(SendingService.update(context, title, text))
  }

  @ReactMethod
  fun stop(promise: Promise) {
    context.stopService(Intent(context, SendingService::class.java))
    promise.resolve(true)
  }

  @ReactMethod
  fun isIgnoringBatteryOptimizations(promise: Promise) {
    val power = context.getSystemService(PowerManager::class.java)
    promise.resolve(power?.isIgnoringBatteryOptimizations(context.packageName) ?: false)
  }

  @SuppressLint("BatteryLife") // a private app that sends on a schedule; the user decides in the system dialog
  @ReactMethod
  fun requestIgnoreBatteryOptimizations(promise: Promise) {
    val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
      .setData(Uri.parse("package:${context.packageName}"))
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(intent)
    promise.resolve(true)
  }
}
