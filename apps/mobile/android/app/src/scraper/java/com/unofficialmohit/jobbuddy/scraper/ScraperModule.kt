package com.unofficialmohit.jobbuddy.scraper

import com.chaquo.python.Python
import com.chaquo.python.android.AndroidPlatform
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/** Runs the Python scraper worker (apps/scraper) inside the app and tells JS when it answers. Local builds only. */
class ScraperModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "JobBuddyScraper"

  @ReactMethod
  fun start(port: Int, token: String, promise: Promise) {
    thread(name = "jobbuddy-scraper-start") {
      try {
        synchronized(lock) {
          if (!Python.isStarted()) Python.start(AndroidPlatform(context.applicationContext))
          if (startedPort != port) {
            // jobbuddy_scraper.server.start returns after launching its own background thread
            Python.getInstance().getModule("jobbuddy_scraper.server").callAttr("start", port, token)
            startedPort = port
          }
        }
        if (waitForHealth(port)) promise.resolve(true) else promise.reject("scraper_timeout", "The scraper did not answer in time.")
      } catch (e: Throwable) {
        promise.reject("scraper_failed", e.message, e)
      }
    }
  }

  private fun waitForHealth(port: Int): Boolean {
    val deadline = System.currentTimeMillis() + 10_000
    while (System.currentTimeMillis() < deadline) {
      try {
        val conn = URL("http://127.0.0.1:$port/v1/health").openConnection() as HttpURLConnection
        conn.connectTimeout = 1000
        conn.readTimeout = 1000
        val ok = conn.responseCode == 200
        conn.disconnect()
        if (ok) return true
      } catch (_: Exception) {
        // not listening yet
      }
      Thread.sleep(250)
    }
    return false
  }

  private companion object {
    val lock = Any()
    var startedPort: Int? = null
  }
}
