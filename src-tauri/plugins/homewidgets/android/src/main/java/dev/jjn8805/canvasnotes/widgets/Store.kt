package dev.jjn8805.canvasnotes.widgets

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID

/**
 * What the widgets know and what was done on them. Two small files in the app's private, never-backed-up folder:
 * `snapshot.json` (written by the app: lists and pages) and `actions.json` (taps and typed notes waiting for the app).
 * A change made on a widget is queued **and** applied to the snapshot at once, so the widget shows it while the app is closed;
 * the app applies the queue to the real notes next time it runs, then acknowledges it.
 */
object Store {
    private const val MAX_ACTIONS = 500
    const val MAX_TEXT = 4000
    private val lock = Any()

    private fun dir(c: Context) = File(c.noBackupFilesDir, "widgets").apply { mkdirs() }

    private fun read(f: File): String? = if (f.exists()) f.readText() else null

    private fun write(f: File, text: String) {
        val tmp = File(f.parentFile, f.name + ".tmp")
        tmp.writeText(text)
        if (!tmp.renameTo(f)) {
            f.writeText(text)
            tmp.delete()
        }
    }

    private fun json(text: String?): JSONObject? = try { text?.let { JSONObject(it) } } catch (e: Exception) { null }

    private fun actions(c: Context): JSONArray = try { JSONArray(read(File(dir(c), "actions.json")) ?: "[]") } catch (e: Exception) { JSONArray() }

    fun snapshot(c: Context): JSONObject = synchronized(lock) { json(read(File(dir(c), "snapshot.json"))) ?: JSONObject() }

    /** The app's fresh snapshot. Anything still queued is laid over it, so it does not vanish before the app has applied it. */
    fun publish(c: Context, text: String) = synchronized(lock) {
        val s = json(text) ?: return@synchronized
        val q = actions(c)
        for (i in 0 until q.length()) apply(s, q.getJSONObject(i))
        write(File(dir(c), "snapshot.json"), s.toString())
        // The first snapshot starts the clock: reminders from before it are never shown late.
        if (through(c) == 0L) setThrough(c, System.currentTimeMillis())
    }

    /* ---- reminders and resets: when the phone has to wake up (the app works the times out; see lib/repeat.ts) ---- */

    private fun alarms(c: Context): JSONObject = json(read(File(dir(c), "alarms.json"))) ?: JSONObject()
    private fun saveAlarms(c: Context, o: JSONObject) = write(File(dir(c), "alarms.json"), o.toString())

    /** Everything up to this moment (epoch ms) has been handled: reminders shown, lists cleared. 0 = nothing yet. */
    fun through(c: Context): Long = synchronized(lock) { alarms(c).optLong("through", 0L) }
    fun setThrough(c: Context, t: Long) = synchronized(lock) { saveAlarms(c, alarms(c).put("through", t)) }

    /** A reminder put off for a while from its notification. It is kept apart from the snapshot, which the app rewrites. */
    fun snooze(c: Context, ref: String, text: String, from: String, at: Long) = synchronized(lock) {
        val a = alarms(c)
        val list = a.optJSONArray("snoozes") ?: JSONArray()
        val kept = JSONArray()
        for (i in 0 until list.length()) { val o = list.getJSONObject(i); if (o.optString("ref") != ref && o.optLong("at") > System.currentTimeMillis() - 86_400_000L) kept.put(o) }
        kept.put(JSONObject().put("id", "$ref@$at").put("ref", ref).put("text", text.take(300)).put("from", from.take(300)).put("at", at))
        saveAlarms(c, a.put("snoozes", kept))
    }

    private fun events(c: Context, key: String, from: Long, to: Long): List<JSONObject> {
        val arr = (if (key == "snoozes") alarms(c).optJSONArray(key) else snapshot(c).optJSONArray(key)) ?: return emptyList()
        val out = ArrayList<JSONObject>()
        for (i in 0 until arr.length()) { val o = arr.getJSONObject(i); val at = o.optLong("at"); if (at > from && at <= to) out.add(o) }
        return out.sortedBy { it.optLong("at") }
    }

    /** Reminders (and put-off ones) and list clears that fall in (from, to]. */
    fun dueReminders(c: Context, from: Long, to: Long): List<JSONObject> = synchronized(lock) { (events(c, "reminders", from, to) + events(c, "snoozes", from, to)).sortedBy { it.optLong("at") } }
    fun dueResets(c: Context, from: Long, to: Long): List<JSONObject> = synchronized(lock) { events(c, "resets", from, to) }

    /** The next moment anything is due after `t`, or null. */
    fun nextAfter(c: Context, t: Long): Long? = synchronized(lock) {
        val all = events(c, "reminders", t, Long.MAX_VALUE) + events(c, "resets", t, Long.MAX_VALUE) + events(c, "snoozes", t, Long.MAX_VALUE)
        all.minOfOrNull { it.optLong("at") }
    }

    /** A list that cleared: every item on it shows unticked (the app does the same to the real notes when it next runs). */
    fun clearList(c: Context, list: String) = synchronized(lock) {
        val s = snapshot(c)
        val lists = s.optJSONArray("lists") ?: return@synchronized
        for (i in 0 until lists.length()) {
            val l = lists.getJSONObject(i)
            if (l.optString("id") != list) continue
            val items = l.optJSONArray("items") ?: continue
            for (k in 0 until items.length()) items.getJSONObject(k).put("done", false)
        }
        write(File(dir(c), "snapshot.json"), s.toString())
    }

    /** Whether the item is ticked on the widgets now (an unknown item counts as not ticked, so its reminder still shows). */
    fun isDone(c: Context, ref: String): Boolean = synchronized(lock) {
        val item = ref.substringAfterLast('|')
        val lists = snapshot(c).optJSONArray("lists") ?: return@synchronized false
        for (i in 0 until lists.length()) {
            val items = lists.getJSONObject(i).optJSONArray("items") ?: continue
            for (k in 0 until items.length()) { val it = items.getJSONObject(k); if (it.optString("ref").substringAfterLast('|') == item) return@synchronized it.optBoolean("done") }
        }
        false
    }

    fun pending(c: Context): String = synchronized(lock) { actions(c).toString() }

    fun waiting(c: Context): Int = synchronized(lock) {
        val q = actions(c)
        var n = 0
        for (i in 0 until q.length()) if (q.getJSONObject(i).optString("type") != "open") n++
        n
    }

    fun ack(c: Context, ids: Set<String>) = synchronized(lock) {
        val q = actions(c)
        val left = JSONArray()
        for (i in 0 until q.length()) {
            val a = q.getJSONObject(i)
            if (!ids.contains(a.optString("id"))) left.put(a)
        }
        write(File(dir(c), "actions.json"), left.toString())
    }

    private fun queue(c: Context, a: JSONObject) = synchronized(lock) {
        a.put("id", UUID.randomUUID().toString()).put("at", System.currentTimeMillis())
        val q = actions(c)
        // The oldest are never dropped to make room: a full queue refuses new work instead, so nothing typed disappears silently.
        if (q.length() >= MAX_ACTIONS) return@synchronized false
        q.put(a)
        write(File(dir(c), "actions.json"), q.toString())
        val s = snapshot(c)
        apply(s, a)
        write(File(dir(c), "snapshot.json"), s.toString())
        true
    }

    fun toggle(c: Context, ref: String, done: Boolean) = queue(c, JSONObject().put("type", "toggle").put("ref", ref).put("done", done))
    fun add(c: Context, list: String, text: String) = queue(c, JSONObject().put("type", "add").put("list", list).put("text", text.take(MAX_TEXT)))
    /** A new note for the app to make: optionally with a title, on a chosen page (`page` is an id from the snapshot; empty = the Inbox), or one item per line. */
    fun capture(c: Context, text: String, title: String = "", page: String = "", checklist: Boolean = false) =
        queue(c, JSONObject().put("type", "capture").put("text", text.take(MAX_TEXT)).apply {
            if (title.isNotBlank()) put("title", title.trim().take(200))
            if (page.isNotEmpty()) put("page", page)
            if (checklist) put("checklist", true)
        })

    /** The pages a note can be sent to, newest first: (id, title). */
    fun pagesToChoose(c: Context): List<Pair<String, String>> {
        val pages = snapshot(c).optJSONArray("pages") ?: return emptyList()
        return (0 until pages.length()).map { pages.getJSONObject(it) }.map { it.optString("id") to it.optString("title") }
    }
    fun open(c: Context, page: String) = queue(c, JSONObject().put("type", "open").put("page", page))

    /** Shows an action in the snapshot (what the app will do with it). */
    private fun apply(s: JSONObject, a: JSONObject) {
        val lists = s.optJSONArray("lists") ?: return
        when (a.optString("type")) {
            "toggle" -> {
                val item = a.optString("ref").substringAfterLast('|')
                for (i in 0 until lists.length()) {
                    val items = lists.getJSONObject(i).optJSONArray("items") ?: continue
                    for (k in 0 until items.length()) {
                        val it = items.getJSONObject(k)
                        if (it.optString("ref").substringAfterLast('|') == item) it.put("done", a.optBoolean("done"))
                    }
                }
            }
            "add" -> {
                val list = a.optString("list")
                val itemId = "w" + a.optString("id").replace("-", "")
                for (i in 0 until lists.length()) {
                    val l = lists.getJSONObject(i)
                    if (l.optString("id") != list) continue
                    val items = l.optJSONArray("items") ?: JSONArray().also { l.put("items", it) }
                    val ref = (if (list == "today") "inbox|inbox" else list) + "|" + itemId
                    var there = false
                    for (k in 0 until items.length()) if (items.getJSONObject(k).optString("ref").endsWith("|$itemId")) there = true
                    if (!there) items.put(JSONObject().put("ref", ref).put("text", a.optString("text")).put("done", false))
                }
            }
        }
    }

    fun list(c: Context, id: String): JSONObject? {
        val lists = snapshot(c).optJSONArray("lists") ?: return null
        for (i in 0 until lists.length()) if (lists.getJSONObject(i).optString("id") == id) return lists.getJSONObject(i)
        return null
    }

    /** One note box a person chose to show as a widget (`pageId|blockId`): the app publishes its words under `notes`. */
    fun note(c: Context, id: String): JSONObject? {
        val notes = snapshot(c).optJSONArray("notes") ?: return null
        for (i in 0 until notes.length()) if (notes.getJSONObject(i).optString("id") == id) return notes.getJSONObject(i)
        return null
    }

    fun page(c: Context, id: String): JSONObject? {
        val pages = snapshot(c).optJSONArray("pages") ?: return null
        for (i in 0 until pages.length()) if (pages.getJSONObject(i).optString("id") == id) return pages.getJSONObject(i)
        return null
    }

    /**
     * "The next widget placed shows this" for a widget made from a box in the app. It is used once, only for ten minutes (long enough to
     * add it by hand from the launcher's widget list when the phone does not offer to pin one), and only by a widget of the matching
     * kind (see `ChooseActivity`), so a widget added later for something else still asks what it should show.
     */
    fun setPending(c: Context, value: String) = prefs(c).edit().putString("pending", value).putLong("pending_at", System.currentTimeMillis()).apply()
    fun peekPending(c: Context): String? {
        val p = prefs(c)
        val v = p.getString("pending", null)
        return if (v != null && System.currentTimeMillis() - p.getLong("pending_at", 0) < 600_000) v else null
    }
    fun clearPending(c: Context) = prefs(c).edit().remove("pending").remove("pending_at").apply()
    fun takePending(c: Context): String? = peekPending(c).also { clearPending(c) }

    fun lastDestination(c: Context): String = prefs(c).getString("capture_dest", "") ?: ""
    fun rememberDestination(c: Context, page: String) = prefs(c).edit().putString("capture_dest", page).apply()

    /* Which list or page each placed widget shows. */
    private fun prefs(c: Context) = c.getSharedPreferences("cn_widgets", Context.MODE_PRIVATE)
    fun choose(c: Context, widget: Int, value: String) = prefs(c).edit().putString("w$widget", value).apply()
    fun chosen(c: Context, widget: Int): String? = prefs(c).getString("w$widget", null)
    fun forget(c: Context, widget: Int) = prefs(c).edit().remove("w$widget").apply()
}
