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
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import com.unofficialmohit.jobbuddy.MainActivity
import com.unofficialmohit.jobbuddy.R

/**
 * Keeps the app's process (and the API running inside it) alive while emails are scheduled, so Android does not
 * stop sending when the screen is off. It only shows a quiet, ongoing notification; it does no work itself.
 */
class SendingService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val title = intent?.getStringExtra(EXTRA_TITLE) ?: "JobBuddy"
    val text = intent?.getStringExtra(EXTRA_TEXT) ?: ""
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
    super.onDestroy()
  }

  companion object {
    const val CHANNEL_ID = "sending"
    const val NOTIFICATION_ID = 4000
    const val EXTRA_TITLE = "title"
    const val EXTRA_TEXT = "text"

    @Volatile
    var running = false
      private set

    fun notification(context: Context, title: String, text: String): Notification {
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
        .setOngoing(true)
        .setSilent(true)
        .setOnlyAlertOnce(true)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .build()
    }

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
