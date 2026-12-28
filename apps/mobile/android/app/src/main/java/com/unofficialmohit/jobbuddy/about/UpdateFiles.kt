package com.unofficialmohit.jobbuddy.about

import android.content.Context
import androidx.core.content.FileProvider
import java.io.File
import kotlin.concurrent.thread

/**
 * Lets Android's installer read the update the app downloaded, and other apps a PDF shared with them (its own class,
 * so no library's provider clashes).
 */
class UpdateFileProvider : FileProvider()

/** Deletes downloaded updates from before the installed build: each is over 100 MB and done with. */
fun removeInstalledUpdates(context: Context) {
  thread(name = "old-updates") {
    runCatching {
      val installedAt = context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime
      File(context.cacheDir, "updates").listFiles()?.filter { it.lastModified() < installedAt }?.forEach { it.delete() }
    }
  }
}
