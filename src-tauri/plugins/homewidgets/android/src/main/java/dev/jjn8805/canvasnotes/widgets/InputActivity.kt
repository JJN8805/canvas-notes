package dev.jjn8805.canvasnotes.widgets

import android.os.Bundle
import android.view.View
import android.widget.ArrayAdapter
import android.widget.CheckBox
import android.widget.EditText
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity

/**
 * A small box over the home screen to type a note or a to-do, without opening the app. For a new note it also asks (all optional) for a
 * title, whether each line is a to-do item, and which page it goes to (the Inbox unless chosen; the last choice is remembered).
 */
class InputActivity : AppCompatActivity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val list = intent.getStringExtra("list").orEmpty()
        setContentView(R.layout.cnw_input)
        val name = if (list.isEmpty()) null else Store.list(this, list)?.optString("title")
        findViewById<TextView>(R.id.cnw_input_title).text =
            if (name == null) getString(R.string.widget_capture_title) else getString(R.string.widget_add_to, name)
        val head = findViewById<EditText>(R.id.cnw_input_head)
        val field = findViewById<EditText>(R.id.cnw_input_field)
        val asList = findViewById<CheckBox>(R.id.cnw_input_checklist)
        val dest = findViewById<Spinner>(R.id.cnw_input_dest)
        val pages = Store.pagesToChoose(this)
        if (list.isNotEmpty()) {
            // Adding one item to a list: nothing more to choose.
            head.visibility = View.GONE
            asList.visibility = View.GONE
            dest.visibility = View.GONE
        } else {
            dest.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, listOf(getString(R.string.widget_inbox)) + pages.map { it.second })
            val last = Store.lastDestination(this)
            pages.indexOfFirst { it.first == last }.let { if (it >= 0) dest.setSelection(it + 1) }
            asList.setOnCheckedChangeListener { _, on -> head.visibility = if (on) View.GONE else View.VISIBLE }
        }
        field.requestFocus()
        findViewById<View>(R.id.cnw_input_cancel).setOnClickListener { finish() }
        findViewById<View>(R.id.cnw_input_save).setOnClickListener {
            val text = field.text.toString().trim()
            if (text.isNotEmpty()) {
                val ok = if (list.isEmpty()) {
                    val page = pages.getOrNull(dest.selectedItemPosition - 1)?.first.orEmpty()
                    Store.rememberDestination(this, page)
                    Store.capture(this, text, if (asList.isChecked) "" else head.text.toString(), page, asList.isChecked)
                } else Store.add(this, list, text.replace('\n', ' '))
                if (!ok) {
                    Toast.makeText(this, R.string.widget_queue_full, Toast.LENGTH_LONG).show()
                    return@setOnClickListener
                }
                Widgets.refreshAll(this)
                Toast.makeText(this, R.string.widget_saved, Toast.LENGTH_SHORT).show()
            }
            finish()
        }
    }
}
