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
