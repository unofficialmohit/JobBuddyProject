package com.unofficialmohit.jobbuddy.about

import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.unofficialmohit.jobbuddy.BuildConfig
import java.io.File
import java.security.MessageDigest
import kotlin.concurrent.thread

/** What this build is, and handing the app's own files on: an update to Android's installer, a PDF to another app. */
class AppInfoModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "JobBuddyAppInfo"

  @ReactMethod
  fun info(promise: Promise) {
    val app = context.packageManager.getPackageInfo(context.packageName, 0)
    promise.resolve(Arguments.createMap().apply {
      putString("version", app.versionName)
      putString("build", PackageInfoCompat.getLongVersionCode(app).toString())
      putDouble("builtAt", BuildConfig.BUILT_AT.toDouble())
      putString("commit", BuildConfig.GIT_COMMIT)
      putBoolean("debug", BuildConfig.DEBUG)
      putDouble("installedAt", app.lastUpdateTime.toDouble())
      putString("model", "${Build.MANUFACTURER} ${Build.MODEL}")
      putString("abi", Build.SUPPORTED_ABIS.first())
      putString("apkPath", context.applicationInfo.sourceDir)
    })
  }

  /** On its own thread: an APK is tens of megabytes, and the other native modules must not wait for it. */
  @ReactMethod
  fun sha256(path: String, promise: Promise) {
    thread(name = "sha256") {
      try {
        val digest = MessageDigest.getInstance("SHA-256")
        File(path).inputStream().use { input ->
          val buffer = ByteArray(1 shl 16)
          while (true) {
            val read = input.read(buffer)
            if (read < 0) break
            digest.update(buffer, 0, read)
          }
        }
        promise.resolve(digest.digest().joinToString("") { "%02x".format(it) })
      } catch (e: Exception) {
        promise.reject("hash_failed", e.message, e)
      }
    }
  }

  /** Opens Android's installer, which asks the user first (and, once, to allow installs from this app). */
  @ReactMethod
  fun install(path: String, promise: Promise) {
    try {
      val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", File(path))
      val intent = Intent(Intent.ACTION_VIEW)
        .setDataAndType(uri, "application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      // straight to Android's own installer: with a file manager or app store installed it would ask which app to use
      context.packageManager.queryIntentActivities(intent, PackageManager.MATCH_SYSTEM_ONLY).firstOrNull()
        ?.let { intent.setPackage(it.activityInfo.packageName) }
      context.startActivity(intent)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("install_failed", e.message, e)
    }
  }

  /** Opens Android's share sheet for a file in one of the folders of update_paths.xml. */
  @ReactMethod
  fun shareFile(path: String, mimeType: String, promise: Promise) {
    try {
      val file = File(path)
      val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", file)
      val send = Intent(Intent.ACTION_SEND)
        .setType(mimeType)
        .putExtra(Intent.EXTRA_STREAM, uri)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      // the clip carries the read permission through the share sheet to the chosen app
      send.clipData = ClipData.newRawUri(file.name, uri)
      context.startActivity(Intent.createChooser(send, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("share_failed", e.message, e)
    }
  }
}
