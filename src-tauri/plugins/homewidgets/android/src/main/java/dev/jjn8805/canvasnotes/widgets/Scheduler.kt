package dev.jjn8805.canvasnotes.widgets

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * The phone's own wake-ups: reminders on to-do items and the moment a repeating list clears, with the app closed. The app works the
 * times out (lib/repeat.ts) and puts them in the snapshot; this only wakes for the next one, handles everything that has come due,
 * and sets the next. One alarm at a time keeps it far below Android's limit and makes a reboot or a time change harmless.
 */
object Scheduler {
    const val ACTION = "dev.jjn8805.canvasnotes.widgets.ALARM"
    private const val CHANNEL = "cn_reminders"
    /** A reminder the phone slept through (switched off, say) is still shown if it is no older than this; older ones are dropped. */
    private const val LATE_MS = 12L * 60 * 60 * 1000
    const val SNOOZE_MS = 10L * 60 * 1000

    private fun intent(c: Context): PendingIntent =
        PendingIntent.getBroadcast(c, 0, Intent(c, ReminderReceiver::class.java).setAction(ACTION), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    /** Sets (or cancels) the one alarm for the next thing that is due. */
    fun schedule(c: Context) {
        val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pi = intent(c)
        val next = Store.nextAfter(c, System.currentTimeMillis())
        if (next == null) { am.cancel(pi); return }
        // Exactly on time when Android lets this app; otherwise as close as it allows (it can slip by minutes in deep sleep).
        if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi)
        else am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi)
    }

    /** Handles everything that came due since the last time (clears first, so a reminder at the same moment sees the fresh list), then schedules the next. */
    fun fire(c: Context) {
        val now = System.currentTimeMillis()
        val from = Store.through(c).let { if (it == 0L) now else it }
        val resets = Store.dueResets(c, from, now)
        val reminders = Store.dueReminders(c, from, now)
        Store.setThrough(c, now)
        for (r in resets) Store.clearList(c, r.optString("list"))
        if (resets.isNotEmpty()) Widgets.refreshAll(c)
        for (r in reminders) {
            if (now - r.optLong("at") > LATE_MS) continue
            if (Store.isDone(c, r.optString("ref"))) continue
            notify(c, r.optString("ref"), r.optString("text"), r.optString("from"))
        }
        schedule(c)
    }

    private fun channel(c: Context) {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(CHANNEL) == null) nm.createNotificationChannel(NotificationChannel(CHANNEL, c.getString(R.string.cnw_channel), NotificationManager.IMPORTANCE_HIGH))
    }

    fun idFor(ref: String) = ref.hashCode()

    @Suppress("DEPRECATION")
    private fun notify(c: Context, ref: String, text: String, from: String) {
        val nm = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (!nm.areNotificationsEnabled()) return
        channel(c)
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(c, CHANNEL) else Notification.Builder(c).setPriority(Notification.PRIORITY_HIGH)
        val action = { name: String, label: Int ->
            Notification.Action.Builder(0, c.getString(label), Widgets.activity(c, Intent(c, ReminderActionActivity::class.java)
                .putExtra("action", name).putExtra("ref", ref).putExtra("text", text).putExtra("from", from), "rem/$name/${idFor(ref)}")).build()
        }
        b.setSmallIcon(R.drawable.cnw_notify)
            .setContentTitle(text)
            .setContentText(from)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setContentIntent(Widgets.open(c, ref.substringBefore('|'), "rem/${idFor(ref)}"))
            .addAction(action("done", R.string.cnw_done))
            .addAction(action("snooze", R.string.cnw_snooze))
        nm.notify(idFor(ref), b.build())
    }

    fun cancelNotification(c: Context, ref: String) = (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(idFor(ref))
}
