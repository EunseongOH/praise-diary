#!/usr/bin/env node
/** Production-equivalent build preflight, not a release approval.
 * Does not change the strict auditor or waive any full launch blocker.
 * The actual binary, source, URLs and secrets are checked during packaging.
 */
import { assessLaunch } from './audit-ait-launch.mjs';

export const BUILD_PREREQUISITES = Object.freeze([
  'registration_fields', 'registration_copy', 'registration_confirmed',
  'legal_urls', 'notice_version', 'marketing_assets', 'ait_sdk',
  'production_repository', 'toss_verification', 'external_fonts',
]);
export function assessCandidate(report = assessLaunch()) {
  const failed = report.issues.filter(issue => issue.level === 'blocker'
    && BUILD_PREREQUISITES.includes(issue.key));
  return { okayToBuild: failed.length === 0, failed, releaseBlockers: report.blockerCount,
    releaseStatus: report.status, purpose: 'BUILD_FOR_PRIVATE_DEVICE_QA_ONLY' };
}
if (process.argv[1]?.endsWith('audit-ait-candidate.mjs')) {
  const status = assessCandidate();
  console.log('AIT production-equivalent candidate:', status.okayToBuild ? 'PREFLIGHT_PASS' : 'BLOCKED');
  for (const issue of status.failed) console.error(' - BLOCKER', issue.key + ':', issue.reason);
  console.log('Full-release audit:', status.releaseStatus, status.releaseBlockers, 'remaining blockers.');
  console.log('Candidate PREFLIGHT_PASS does NOT authorize a Toss review submission or public launch.');
  if (!status.okayToBuild) process.exitCode = 1;
}
