package dev.jjn8805.canvasnotes.widgets

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** The alarm, and the moments the phone forgets its alarms (restart, app update, clock or time zone change): handle what is due, set the next. */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val c = context.applicationContext
        val pending = goAsync()
        Thread {
            try { Scheduler.fire(c) } finally { pending.finish() }
        }.start()
    }
}
