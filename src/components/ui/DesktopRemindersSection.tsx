import { useEffect } from 'react';
import { checkPermission, sendTestNotification, setDesktopReminders, useDesktopReminders } from '../../store/desktopReminders';

/** Settings → General on a computer: whether a reminder set with a to-do item's bell shows as a notification while Canvas Notes is running. */
export function DesktopRemindersSection() {
  const { available, enabled, permission } = useDesktopReminders();
  useEffect(() => {
    if (available) void checkPermission(false);
  }, [available]);
  if (!available) return null;
  return (
    <section className="hw-section" aria-label="Reminders on this computer">
      <h3>Reminders on this computer</h3>
      <p>
        A bell on a to-do item shows a notification at the time you choose, as long as Canvas Notes is running (it can sit in the tray). With the window in front, it appears as a message with a <strong>Done</strong> button instead. Your phone rings for the same reminders, whether or not the app is open there.
      </p>
      <label className="dr-switch">
        <input type="checkbox" checked={enabled} onChange={(e) => setDesktopReminders(e.target.checked)} />
        <span>Show reminders on this computer</span>
      </label>
      {enabled && permission === 'denied' && <p className="hw-tip">The system is not allowing notifications from Canvas Notes. Turn them on in your computer’s notification settings, then try the test below.</p>}
      {enabled && (
        <div className="hw-list">
          <button className="btn" onClick={() => void sendTestNotification()}>
            Send a test notification
          </button>
        </div>
      )}
    </section>
  );
}
