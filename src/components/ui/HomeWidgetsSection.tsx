import { addHomeWidget, ensureNotifications, openExactAlarmSettings, openNotificationSettings, useHomeWidgets, type WidgetKind } from '../../store/homeWidgets';
import { useFeature } from '../../store/features';
import { Icon, type IconName } from './Icon';

const WIDGETS: { kind: WidgetKind; icon: IconName; label: string; about: string }[] = [
  { kind: 'list', icon: 'checklist', label: 'To-do list', about: 'Tick things off and add new ones.' },
  { kind: 'capture', icon: 'edit', label: 'Quick note', about: 'Type a note for your Inbox.' },
  { kind: 'page', icon: 'pages', label: 'Page', about: 'Read one page at a glance.' },
];

/** Settings → General on an Android phone: put a widget on the home screen. */
export function HomeWidgetsSection() {
  const available = useHomeWidgets((s) => s.available);
  const notifications = useHomeWidgets((s) => s.notifications);
  const exact = useHomeWidgets((s) => s.exact);
  const on = useFeature('widgets');
  if (!available || !on) return null;
  return (
    <section className="hw-section" aria-label="Home screen widgets">
      <h3>Home screen widgets</h3>
      <p>They work while Canvas Notes is closed. What you do on them joins your notes the next time you open the app.</p>
      <div className="hw-list">
        {WIDGETS.map((w) => (
          <button key={w.kind} className="hw-add" onClick={() => void addHomeWidget(w.kind)}>
            <Icon name={w.icon} size={22} />
            <span>
              <strong>Add {w.label.toLowerCase()}</strong>
              <small>{w.about}</small>
            </span>
          </button>
        ))}
      </div>
      <h3>Reminders</h3>
      <p>
        A bell on a to-do item shows a notification at the time you choose, even with the app closed, with <strong>Done</strong> and <strong>Snooze</strong> buttons. The phone is told about the next two weeks each time you open the app.
      </p>
      {notifications ? (
        exact ? (
          <p className="hw-tip">Notifications are allowed, and reminders ring on the minute.</p>
        ) : (
          <div className="hw-list">
            <p className="hw-tip">Notifications are allowed, but Android may show a reminder a few minutes late.</p>
            <button className="hw-add" onClick={() => void openExactAlarmSettings()}>
              <Icon name="today" size={22} />
              <span>
                <strong>Ring on the exact minute</strong>
                <small>Turn on “Alarms &amp; reminders” for Canvas Notes.</small>
              </span>
            </button>
          </div>
        )
      ) : (
        <div className="hw-list">
          <button className="hw-add" onClick={() => void ensureNotifications()}>
            <Icon name="bell" size={22} />
            <span>
              <strong>Allow notifications</strong>
              <small>Reminders cannot show until you do.</small>
            </span>
          </button>
          <button className="hw-add" onClick={() => void openNotificationSettings()}>
            <Icon name="settings" size={22} />
            <span>
              <strong>Open the phone’s notification settings</strong>
              <small>If Android no longer asks, turn Canvas Notes on there.</small>
            </span>
          </button>
        </div>
      )}
      <p className="hw-tip">If a button does nothing, long-press an empty spot on your home screen, choose Widgets, then Canvas Notes. Some phones also ask you to allow Canvas Notes to add home screen shortcuts (in the phone's app permissions).</p>
    </section>
  );
}
