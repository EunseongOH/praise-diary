/** Only explicit, reviewed release configuration may enable custom behavior analytics.
 * A public link, sandbox, candidate, shell env or successful CI is not rollout approval.
 * References are operator attestations, not an independent legal/production guarantee.
 */
export function resolveBehaviorAnalytics(mode, rollout, registration) {
  if (mode !== 'release') return '';
  const config = rollout?.behaviorAnalytics;
  if (!config || typeof config.requested !== 'boolean') throw Error('release: missing analytics rollout decision');
  if (!config.requested) return '';
  const refs=['privacyNoticePublishedRef','platformProcessingReviewRef','lawfulBasisAndConsentReviewRef','verificationPlanRef'];
  const missing=refs.filter(key=>typeof config[key]!=='string'||!config[key].trim());
  if(config.approved!==true||registration?.releaseEvidence?.privacyTermsPublished!==true||
     registration?.releaseEvidence?.consentAndRetentionLegallyReviewed!==true||missing.length)
    throw Error('release: requested analytics rollout is not approved; finish published notice, platform handling, legal review and verification plan before packaging ('+missing.join(', ')+')');
  return '1';
}

/** Reminder settings UI in the public release. Separate from automatic sending, which the server controls
 * (REMINDER_SENDING_ENABLED + Firestore ops/reminderDispatch). Approval refs are operator attestations:
 * the approved Toss template, the operator's real-device smoke result and the published privacy notice. */
export function resolveReminderFeature(mode, rollout, registration) {
  if (mode === 'reminder-qa') return '1';
  if (mode !== 'release') return '';
  const config = rollout?.reminderFeature;
  if (!config || typeof config.requested !== 'boolean') throw Error('release: missing reminder rollout decision');
  if (!config.requested) return '';
  const refs=['templateApprovalRef','deviceSmokeRef','privacyNoticePublishedRef'];
  const missing=refs.filter(key=>typeof config[key]!=='string'||!config[key].trim());
  if(config.approved!==true||registration?.releaseEvidence?.privacyTermsPublished!==true||missing.length)
    throw Error('release: requested reminder rollout is not approved; finish template approval, device smoke and published notice before packaging ('+missing.join(', ')+')');
  return '1';
}
