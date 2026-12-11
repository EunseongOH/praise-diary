export declare const RECOMMENDED_REMINDERS: readonly [1110, 1230];
export declare const SLOT_MINUTES: 30;
export declare const SLOTS_PER_DAY: 48;
export declare function validReminderMinute(value: unknown): value is number;
export declare function reminderTimeText(value: number): string;
export declare function reminderSlotKey(value: number): string;
