package dev.jjn8805.canvasnotes.widgets

import android.Manifest
import android.app.Activity
import android.app.AlarmManager
import android.app.NotificationManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import android.os.Build
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class PublishArgs {
    lateinit var snapshot: String
}

@InvokeArg
class AckArgs {
    var ids: Array<String> = emptyArray()
}

@InvokeArg
class PinArgs {
    lateinit var kind: String
    /** What the new widget shows: `pageId|blockId` of a list or a note box. Absent = the person picks when it is placed. */
    var choice: String? = null
}

/** The app's side of the widgets: publish what they show, collect what was done on them, offer to add one. */
@TauriPlugin
class HomeWidgetsPlugin(private val activity: Activity) : Plugin(activity) {
    @Command
    fun publish(invoke: Invoke) {
        val args = invoke.parseArgs(PublishArgs::class.java)
        if (args.snapshot.length > 2_000_000) return invoke.reject("The widget snapshot is too large.")
        Store.publish(activity.applicationContext, args.snapshot)
        Widgets.refreshAll(activity.applicationContext)
        Scheduler.schedule(activity.applicationContext) // the snapshot says when to wake next
        invoke.resolve()
    }

    @Command
    fun pending(invoke: Invoke) {
        invoke.resolve(JSObject().put("actions", Store.pending(activity.applicationContext)))
    }

    @Command
    fun ack(invoke: Invoke) {
        val args = invoke.parseArgs(AckArgs::class.java)
        Store.ack(activity.applicationContext, args.ids.toSet())
        Widgets.refreshAll(activity.applicationContext)
        invoke.resolve()
    }

    @Command
    fun status(invoke: Invoke) {
        val c = activity.applicationContext
        val n = Widgets.ids(c, ListWidget::class.java).size + Widgets.ids(c, CaptureWidget::class.java).size + Widgets.ids(c, PageWidget::class.java).size
        val canPin = Build.VERSION.SDK_INT >= 26 && AppWidgetManager.getInstance(c).isRequestPinAppWidgetSupported
        invoke.resolve(notifications(JSObject().put("placed", n).put("canPin", canPin).put("pending", Store.peekPending(c) != null)))
    }

    private fun notifications(o: JSObject): JSObject {
        val c = activity.applicationContext
        val nm = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        return o.put("notifications", nm.areNotificationsEnabled()).put("exact", Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms())
    }

    /** Asks Android to allow notifications (Android 13 and later show their own question; the answer arrives with the next `status`). */
    @Command
    fun permit(invoke: Invoke) {
        if (Build.VERSION.SDK_INT >= 33 && activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            activity.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 4217)
        }
        invoke.resolve(notifications(JSObject()))
    }

    /** Opens the phone's "Alarms & reminders" page for this app, where it can be allowed to ring on the exact minute (Android 12 and later). */
    @Command
    fun exact(invoke: Invoke) {
        if (Build.VERSION.SDK_INT >= 31) {
            val i = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + activity.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            activity.startActivity(i)
        }
        invoke.resolve()
    }

    /** Opens the phone's own settings page for this app's notifications (the place to turn them back on after saying no). */
    @Command
    fun alerts(invoke: Invoke) {
        val i = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        activity.startActivity(i)
        invoke.resolve()
    }

    @Command
    fun pin(invoke: Invoke) {
        val args = invoke.parseArgs(PinArgs::class.java)
        val cls = when (args.kind) {
            "list" -> ListWidget::class.java
            "capture" -> CaptureWidget::class.java
            "page", "note" -> PageWidget::class.java
            else -> return invoke.reject("Unknown widget.")
        }
        val m = AppWidgetManager.getInstance(activity)
        val choice = args.choice?.takeIf { it.length in 3..400 && it.count { c -> c == '|' } == 1 }
        if (choice != null) Store.setPending(activity.applicationContext, choice)
        val asked = Build.VERSION.SDK_INT >= 26 && m.isRequestPinAppWidgetSupported && m.requestPinAppWidget(ComponentName(activity, cls), null, null)
        if (!asked && choice != null) Store.takePending(activity.applicationContext) // no pin dialog: do not leave it waiting for some other widget
        invoke.resolve(JSObject().put("asked", asked))
    }
}
