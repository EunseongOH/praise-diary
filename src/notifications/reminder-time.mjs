/** User-facing Korea-time reminder slots. No per-user cron jobs are needed. */
export const RECOMMENDED_REMINDERS = Object.freeze([18 * 60 + 30, 20 * 60 + 30]);
export const SLOT_MINUTES = 30;
export const SLOTS_PER_DAY = 48;
export function validReminderMinute(value) {
  return Number.isInteger(value) && value >= 0 && value < 24 * 60 && value % SLOT_MINUTES === 0;
}
export function reminderTimeText(value) {
  if (!validReminderMinute(value)) throw new RangeError('Invalid reminder time slot');
  const hour = Math.floor(value / 60), minute = value % 60;
  return `${hour < 12 ? '오전' : '오후'} ${hour % 12 || 12}:${String(minute).padStart(2, '0')}`;
}
export function reminderSlotKey(value) {
  if (!validReminderMinute(value)) throw new RangeError('Invalid reminder time slot');
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}
