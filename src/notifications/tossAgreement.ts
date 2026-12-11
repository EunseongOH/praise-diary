import { requestNotificationAgreement } from '@apps-in-toss/web-framework';

export type DiaryReminderAgreement = 'newAgreement' | 'alreadyAgreed' | 'agreementRejected' | 'unavailable' | 'error';

/**
 * User-initiated bridge. This does NOT schedule a reminder and does NOT save consent.
 * Only call after a server-backed reminder settings endpoint and Toss-approved template are ready.
 * Never infer OS push delivery from an agreed result.
 */
export function requestDiaryReminderAgreement(templateCode: string): Promise<DiaryReminderAgreement> {
  if (import.meta.env.VITE_REMINDER_SENDING_ENABLED !== '1' || !templateCode.trim()) {
    return Promise.resolve('unavailable');
  }
  return new Promise(resolve => {
    let done = false;
    let cleanup: () => void = () => {};
    const finish = (result: DiaryReminderAgreement) => {
      if (done) return;
      done = true;
      // SDK may resolve synchronously. Delay cleanup until requestNotificationAgreement returned.
      queueMicrotask(() => { try { cleanup(); } catch { /* SDK cleanup is best-effort */ } });
      resolve(result);
    };
    try {
      cleanup = requestNotificationAgreement({
        options: { templateCode },
        onEvent: ({ type }) => {
          if (type === 'newAgreement' || type === 'alreadyAgreed' || type === 'agreementRejected') finish(type);
          else finish('error');
        },
        onError: () => finish('error'),
      });
      if (done) { try { cleanup(); } catch { /* already released */ } }
    } catch {
      finish('unavailable');
    }
  });
}
