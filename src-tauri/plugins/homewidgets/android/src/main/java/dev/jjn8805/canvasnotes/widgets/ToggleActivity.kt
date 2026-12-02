package dev.jjn8805.canvasnotes.widgets

import android.app.Activity
import android.os.Bundle

/**
 * What a tap on a to-do row opens. It has no screen: it records the tick, redraws the widgets and closes at once. It is an activity, not a
 * broadcast, because Android (and some phone makers' "clean up" after swiping the app away) refuses to deliver broadcasts to an app that was
 * force-stopped, which would leave the widget dead until the app is opened again; starting an activity always works.
 */
class ToggleActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val ref = intent.getStringExtra("ref").orEmpty()
        // Only "page|box|item" refs the widget itself wrote are accepted.
        if (ref.length in 5..400 && ref.count { it == '|' } == 2) {
            Store.toggle(this, ref, intent.getBooleanExtra("done", false))
            Widgets.refreshAll(this)
        }
        finish()
        overridePendingTransition(0, 0)
    }
}
