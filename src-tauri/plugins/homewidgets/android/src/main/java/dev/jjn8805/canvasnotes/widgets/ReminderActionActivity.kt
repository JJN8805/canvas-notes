package dev.jjn8805.canvasnotes.widgets

import android.app.Activity
import android.os.Bundle

/**
 * What the two buttons of a reminder notification start (an activity, not a broadcast, for the reason given in ToggleActivity). It has no
 * screen: Done ticks the item (queued for the app, shown on the widgets at once), Snooze shows the reminder again in ten minutes.
 */
class ReminderActionActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val ref = intent.getStringExtra("ref").orEmpty()
        if (ref.length in 5..400 && ref.count { it == '|' } == 2) {
            when (intent.getStringExtra("action")) {
                "done" -> Store.toggle(this, ref, true)
                "snooze" -> Store.snooze(this, ref, intent.getStringExtra("text").orEmpty(), intent.getStringExtra("from").orEmpty(), System.currentTimeMillis() + Scheduler.SNOOZE_MS)
            }
            Scheduler.cancelNotification(this, ref)
            Widgets.refreshAll(this)
            Scheduler.schedule(applicationContext)
        }
        finish()
        overridePendingTransition(0, 0)
    }
}
