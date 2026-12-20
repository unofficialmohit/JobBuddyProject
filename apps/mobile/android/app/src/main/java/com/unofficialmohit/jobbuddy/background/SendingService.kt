package com.unofficialmohit.jobbuddy.background

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import com.unofficialmohit.jobbuddy.MainActivity
import com.unofficialmohit.jobbuddy.R

/**
 * Keeps the app's process (and the API running inside it) alive while emails are scheduled, so Android does not
 * stop sending when the screen is off. It only shows a quiet, ongoing notification; it does no work itself.
 *
 * The notification goes away only two ways: the app stops the service when nothing is waiting to send, or the user
 * taps its Close button. Android 14+ lets users swipe even ongoing notifications away; a swipe brings it back after
 * a moment, since the service (and sending) is still running.
 */
class SendingService : Service() {
  private val handler = Handler(Looper.getMainLooper())

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_CLOSE -> {
        // the user's Close: stop until the app starts it again (new emails approved, or the app reopened)
        closedByUser = true
        running = false
        handler.removeCallbacksAndMessages(null)
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
        return START_NOT_STICKY
      }
      ACTION_SWIPED -> {
        // swiped away while still running: post it again shortly
        handler.removeCallbacksAndMessages(null)
        handler.postDelayed({ if (running) update(this, lastTitle, lastText) }, RESTORE_DELAY_MS)
        return START_STICKY
      }
    }
    val title = intent?.getStringExtra(EXTRA_TITLE) ?: lastTitle
    val text = intent?.getStringExtra(EXTRA_TEXT) ?: lastText
    closedByUser = false
    running = true
    ServiceCompat.startForeground(
      this,
      NOTIFICATION_ID,
      notification(this, title, text),
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0,
    )
    return START_STICKY
  }

  override fun onDestroy() {
    running = false
    handler.removeCallbacksAndMessages(null)
    super.onDestroy()
  }

  companion object {
    const val CHANNEL_ID = "sending"
    const val NOTIFICATION_ID = 4000
    const val EXTRA_TITLE = "title"
    const val EXTRA_TEXT = "text"
    const val ACTION_CLOSE = "com.unofficialmohit.jobbuddy.sending.CLOSE"
    const val ACTION_SWIPED = "com.unofficialmohit.jobbuddy.sending.SWIPED"
    private const val RESTORE_DELAY_MS = 2_500L

    /** the notification's latest text, reused when it is posted again after a swipe */
    @Volatile private var lastTitle = "JobBuddy"
    @Volatile private var lastText = ""

    /** true after the user tapped Close, until the app starts the service again */
    @Volatile
    var closedByUser = false
      private set

    @Volatile
    var running = false
      private set

    fun notification(context: Context, title: String, text: String): Notification {
      lastTitle = title
      lastText = text
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL_ID) == null) {
        manager.createNotificationChannel(
          NotificationChannel(CHANNEL_ID, "Sending", NotificationManager.IMPORTANCE_LOW).apply {
            description = "Shown while JobBuddy sends scheduled emails"
            setShowBadge(false)
          },
        )
      }
      val open = PendingIntent.getActivity(
        context,
        0,
        Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_IMMUTABLE,
      )
      return NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(R.mipmap.ic_launcher)
        .setContentTitle(title)
        .setContentText(text)
        .setStyle(NotificationCompat.BigTextStyle().bigText(text))
        .setContentIntent(open)
        .setDeleteIntent(serviceIntent(context, ACTION_SWIPED, 1))
        .addAction(0, closeText, serviceIntent(context, ACTION_CLOSE, 2))
        .setOngoing(true)
        .setSilent(true)
        .setOnlyAlertOnce(true)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .build()
    }

    private fun serviceIntent(context: Context, action: String, code: Int): PendingIntent =
      PendingIntent.getService(
        context,
        code,
        Intent(context, SendingService::class.java).setAction(action),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
      )

    /** set from JS in the app's language; English until then */
    @Volatile var closeText = "Close"

    /**
     * Replaces the text of the running service's notification. Posting with the same id updates it in place, which
     * Android allows from the background (unlike starting the service again). Does nothing when the service is off.
     */
    @android.annotation.SuppressLint("MissingPermission") // checked with areNotificationsEnabled
    fun update(context: Context, title: String, text: String): Boolean {
      if (!running) return false
      val manager = NotificationManagerCompat.from(context)
      if (!manager.areNotificationsEnabled()) return false
      manager.notify(NOTIFICATION_ID, notification(context, title, text))
      return true
    }
  }
}
