import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RECOMMENDED_REMINDERS, validReminderMinute, reminderTimeText, reminderSlotKey } from '../src/notifications/reminder-time.mjs';
test('two recommendation slots and every 30-minute custom slot', () => {
 assert.deepEqual([...RECOMMENDED_REMINDERS], [1110, 1230]);
 assert.equal(Array.from({length: 1440}, (_, i) => validReminderMinute(i)).filter(Boolean).length, 48);
 for (const v of [-30, 1440, 19, 19.5, '60', Infinity, NaN, null]) assert.equal(validReminderMinute(v), false);
 assert.equal(reminderTimeText(1110), '오후 6:30');
 assert.equal(reminderTimeText(1230), '오후 8:30');
 assert.equal(reminderTimeText(0), '오전 12:00');
 assert.equal(reminderSlotKey(1230), '20:30');
 assert.throws(() => reminderSlotKey(1231), RangeError);
});
test('reminder settings screen can never silently grant or save agreement', () => {
 const s = readFileSync('src/screens/ReminderSettingsScreen.tsx', 'utf8');
 assert.match(s, /미리보기에서는 실제 알림이 신청되지 않아요/);
 assert.match(s, /알림 시간은 30분 단위로 설정할 수 있어요\./);
 assert.doesNotMatch(s, /하루를 마무리할 무렵|저녁의 여유로운 시간/);
 assert.match(s, /currentEnabled\?'시간 변경하기':'알림 받기'/);
 assert.match(s, /onConfirm\?/);
 assert.match(s, /disabled=\{saving\}/);
});
