#!/usr/bin/env node
/** Conservative launch-readiness audit. Passing Vite/Playwright checks ≠ AIT release ready.
 * This script NEVER deploys, touches secrets, or creates a live user account.
 * Usage: npm run audit:ait            (nonblocking report)
 *        npm run audit:ait:strict     (exit nonzero until every release gate passes)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveBehaviorAnalytics } from './resolve-behavior-analytics.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export function assessLaunch(rootPath=root){
 const exists=p=>fs.existsSync(path.join(rootPath,p));
 const load=p=>exists(p)?fs.readFileSync(path.join(rootPath,p),'utf8'):'';
 const manifest=JSON.parse(load('docs/launch/app-registration.draft.json'));
 const pkg=JSON.parse(load('package.json'));
 const deps={...pkg.dependencies,...pkg.devDependencies};
 const evidence=manifest.releaseEvidence;
 const issues=[];
 const gate=(key,passed,reason,level='blocker')=>{
   if(!passed)issues.push({key,level,reason});
 };
 const short=manifest.product.shortDescription??'';
 const detail=manifest.product.detailDescription??'';
 const englishName=manifest.product.englishDisplayName??'';
 gate('registration_fields',Array.from(short).length<=20 && Array.from(detail).length<=500 &&
  Array.from(englishName).length<=15 && englishName.length>0,
  '부제(20자), 상세 설명(500자), 영문명(15자) 제한 및 누락을 확인하세요.');
 const appName=manifest.product.appNameCandidate??'';
 const shortPass=short.length>0 && [...short].length<=20 && !/[.!。！]$/.test(short);
 const slugPass=/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(appName);
 gate('registration_copy',shortPass && slugPass && manifest.product.displayName==='다정록',
   '20자 이하 앱 설명·고유 appName·앱 이름 초안을 검토하세요.');
 gate('registration_confirmed',evidence.consoleAppRegistered && evidence.verifiedAvailableAppName,
   '콘솔 appName 사용 가능 확인 및 앱 등록 미완료');
 // The Toss registration console explicitly asks for a customer support email.
 // Keep in-app support as the only user-facing contact in the app, but do not
 // represent that decision as satisfying the console field or legal accessibility.
 // This repository is public: the operator's address is passed at build time instead of being committed.
 const supportEmail=manifest.publisher.supportEmail ?? process.env.AIT_SUPPORT_EMAIL ?? '';
 gate('publisher_contacts',Boolean(manifest.publisher.makerDisplayName &&
   manifest.publisher.supportContactOrUrl?.includes('설정 → 문의하기') &&
   /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)),
   '앱인토스 콘솔 고객문의 이메일과 제작자 정보 확인 필요. 임의 이메일을 만들지 않고 앱 내 문의하기는 유지');
 gate('legal_urls',Boolean(manifest.publisher.privacyPolicyUrl && manifest.publisher.termsUrl && manifest.publisher.dataControllerLegalName && evidence.privacyTermsPublished),
   '개인정보처리방침/이용약관 실제 게시 URL 및 개인정보처리자 미확정');
 // A published notice and the server's persisted consent version must refer to the
 // same effective policy. Never let a "draft" server version reach a release.
 const legalEffectiveDate = source => {
   const match = source.match(/(?:^|\n)(?:-\s*)?시행일:\s*\*\*(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\*\*/);
   return match ? match[1] + '-' + match[2].padStart(2,'0') + '-' + match[3].padStart(2,'0') : '';
 };
 const termsEffectiveDate=legalEffectiveDate(load('docs/legal/terms-draft.md'));
 const privacyEffectiveDate=legalEffectiveDate(load('docs/legal/privacy-policy-draft.md'));
 const noticeMatch=load('backend/functions/index.mjs').match(/\bNOTICE_VERSION\s*=\s*['"]([^'"]+)['"]/);
 const noticeVersion=noticeMatch?.[1] ?? '';
 gate('notice_version', Boolean(termsEffectiveDate && termsEffectiveDate===privacyEffectiveDate &&
   (noticeVersion===termsEffectiveDate || noticeVersion.startsWith(termsEffectiveDate+'-')) &&
   !/draft|test|temp/i.test(noticeVersion)),
   '이용약관·개인정보처리방침의 시행일과 서버 NOTICE_VERSION을 같은 실제 공개 버전으로 확정·배포하세요. 기존 draft 버전으로 정식 출시 금지');
 const assets=manifest.assets;
 // Official non-game registration: a square 600x600 PNG logo is required.
 // Screenshots are optional; if submitted, portrait sets contain >=3 images.
 // The widescreen/square thumbnails documented for games are not non-game gates.
 const portraits=Array.isArray(assets.portraitScreenshots) ? assets.portraitScreenshots : [];
 const screenshotSelectionValid = portraits.length===0 || portraits.length>=3;
 gate('marketing_assets',Boolean(assets.appIcon && screenshotSelectionValid),
   '비게임 앱 600×600 불투명 배경 PNG 로고 미준비, 또는 선택 제출 스크린샷 세로 3장 미만');
 gate('ait_sdk',Boolean(evidence.aitSdkInstalledAndBuilt &&
   deps['@apps-in-toss/web-framework'] && deps['@apps-in-toss/devtools'] &&
   exists('apps-in-toss.config.ts') && pkg.scripts['bundle:ait:review']),
   'SDK 3.x apps-in-toss.config.ts / .ait 빌드의 실검수 증거 필요');
 let analyticsBlocker='';
 try {
   const rollout=JSON.parse(load('docs/launch/update-rollout-2026-12-12.json')||'{}');
   resolveBehaviorAnalytics('release',rollout,manifest);
 } catch(error) { analyticsBlocker=error instanceof Error ? error.message : String(error); }
 gate('behavior_analytics_rollout',!analyticsBlocker,analyticsBlocker);
 const app=load('src/screens/App.tsx');
 // A local-only demo still exists for UI QA, but the real release builder forces Firebase with
 // a verified project/API configuration and refuses missing backend settings.
 gate('production_repository',evidence.durableEntriesAndRecoveryTested &&
   exists('src/data/realBackend.ts') && Boolean(pkg.scripts['bundle:ait:release']) &&
   load('scripts/build-ait-review.mjs').includes("VITE_BACKEND !== 'firebase'"),
   '실사용자 기록 복원 검증 및 Firebase 강제 프로덕션 빌드 계약 확인 필요');
 gate('toss_verification',evidence.realTossCodeExchangeVerified,
   '실제 Apps-in-Toss SDK 인증코드 → 서버 mTLS 교환 미검증');
 gate('auth_and_cross_user',evidence.firebaseOrSupabaseAuthAndRulesVerified && evidence.crossUserPrivacyTestsPassed,
   '실 DB 보안 규칙/RLS 및 서로 다른 사용자 교차접근 검증 필요');
 gate('data_controls',evidence.accountDeletionAndExportTested, '계정 탈퇴/전체 기록 삭제/내보내기·복원 미검증');
 const graphics=load('src/graphics/snowflake/flags.ts');
 const css=load('src/styles/tokens.css'),html=load('index.html');
 gate('dark_theme_policy',evidence.nonGameDarkThemePolicyReviewed,
   css.includes('color-scheme: dark') ? '비게임 라이트 모드 기준과 기본 다크 퍼플 테마의 승인·예외 확인 필요' : '테마 검수 근거 필요');
 gate('external_fonts',evidence.externalFontsAndRemoteResourcesReviewed,
   html.includes('https://fonts.googleapis.com') || html.includes('https://cdn.jsdelivr.net') ?
   '외부 CSS/폰트 CDN 로딩 허용 여부·번들 대체·폰트 라이선스 확인 필요' : '외부 리소스 정책 검증 필요');
 gate('native_navigation',evidence.nativeNavigationIntegrated,
   '현재 자체 AppBar/뒤로만 있으며 공식 Toss NavigationBar와 backEvent 미연결');
 // Who reviewed matters: an operator self-review is valid for this solo service but is NOT legal counsel.
 // The gate passes only after the operator confirms the exact policy version that is published.
 const review=manifest.legalReview??{};
 const reviewMethods=['operator_self','external_counsel'];
 const reviewOk=evidence.consentAndRetentionLegallyReviewed===true && reviewMethods.includes(review.method) &&
   review.confirmedByOperator===true && /^\d{4}-\d{2}-\d{2}$/.test(review.confirmedAt??'') &&
   review.documentVersion===privacyEffectiveDate &&
   (review.method!=='external_counsel' || (typeof review.counselRef==='string' && review.counselRef.trim().length>0));
 gate('legal_review',reviewOk,
   '개인정보처리방침·약관 개정안을 운영자가 직접 확인하고 legalReview(method, confirmedByOperator, confirmedAt, documentVersion=현재 시행일)를 기록하세요. 운영자 자체 검토는 외부 법률 자문이 아닙니다');
 if(reviewOk && review.method==='operator_self')
   gate('legal_review_scope',false,'법률 검토 방식: 운영자 자체 검토(외부 전문 법률 자문 아님). 미해결 쟁점은 legalReview.openQuestionsRef 참조','warning');
 gate('artwork_production',evidence.currentReleaseArtworkApproved &&
   !graphics.includes('Production default: OFF'), '월간 눈꽃은 현재 리뷰 플래그 중심이고 출시 빌드/완성 목표 미확정');
 gate('future_months',!load('src/graphics/artworkRegistry.ts').includes("release: 'planned'") && evidence.currentReleaseArtworkApproved,
   '달력 월별 출시 일정과 실제 제작된 작품을 일치시키세요', 'warning');
 gate('native_and_a11y',evidence.mobileTossSandboxQATested && evidence.accessibilityNavigationQAVerified,
   '토스 실기기 네비게이션/키보드/텍스트 확대/스크린리더 미검증');
 gate('production_configuration',evidence.productionFlagsAndNoDemoDataVerified,
   'VITE_DEMO_DATE/연구용 URL 파라미터/디버그 플래그 비활성화 및 번들 검수 필요');
 gate('support',evidence.supportChannelReady, '토스 고객센터와 앱 내 지원 경로 준비 필요');
 return {status:issues.some(x=>x.level==='blocker')?'NOT_READY':'REVIEW_REQUIRED',
  app:manifest.product.displayName,appNameCandidate:appName,blockerCount:issues.filter(x=>x.level==='blocker').length,
  issues,info:'Static audit + operator attestations; never a live Toss/DB security guarantee.'};
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const result=assessLaunch();
 if(process.argv.includes('--json'))console.log(JSON.stringify(result,null,2));
 else{
  console.log('AIT release readiness:',result.status,'/ blockers',result.blockerCount);
  for(const issue of result.issues)console.log(' -',issue.level.toUpperCase(),issue.key+':',issue.reason);
  console.log(result.info);
 }
 if(process.argv.includes('--strict') && result.blockerCount)process.exitCode=1;
}
