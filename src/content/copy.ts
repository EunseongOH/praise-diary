import type { DraftErrorCode } from '../data/access/contract';
import type { MonthTheme } from '../data/types';

/** 기능 명세 v1.6의 사용자용 카피를 한곳에서 관리한다. */
export const COPY = {
  appName: '다정록',
  tabs: { home: '홈', rediscover: '꺼내보기', collection: '도감' },
  home: {
    newEntry: '오늘의 칭찬 남기기',
    anotherEntry: '칭찬 하나 더 남기기',
    myEntries: '내가 남긴 칭찬 보기',
    noEntries: '오늘의 나에게 남기고 싶은 칭찬이 있나요?',
  },
  write: {
    title: '칭찬 남기기', today: '오늘', yesterday: '어제',
    promptHeading: '무엇을 칭찬할지 고민된다면',
    shuffle: '다른 질문 보기', titleOptional: '제목도 붙이기 (선택)',
    bodyHint: '오늘의 나에게 칭찬 한마디를 남겨보세요.',
    bodyHintPast: '그날의 나에게 칭찬 한마디를 남겨보세요.',
    dateRange: (first: string) => `${first}부터 오늘까지 날짜를 선택할 수 있어요.`,
    /** Approved wording: do not change. Shown only while the date calendar shows a closed month. */
    pastMonth: '지난달에 대한 칭찬은 기록은 남지만, 작품에는 반영되지 않아요.',
    /** After saving a diary whose month had closed. Together: "12월 31일의 칭찬으로 기록했어요. 마감된 작품에는 반영되지 않아요." */
    savedClosed: (day: string) => `${day}의 칭찬으로 기록했어요.`,
    notInArtwork: '마감된 작품에는 반영되지 않아요.',
    dateUnknown: '지금은 새 일기를 저장할 수 없어요. 작성한 내용은 그대로 있어요.',
    save: '칭찬 남기기', edit: '수정 완료',
    changeDay: (date: string) => `${date}의 일기로 기록돼요.`,
  },
  draft: {
    new: { title: '작성하던 칭찬이 있어요', description: (until: string) => `작성하던 내용은 ${until}까지 이어 쓸 수 있어요.`, confirmLabel: '이어서 작성하기', cancelLabel: '새로 작성하기' },
    edit: { title: '수정하던 칭찬이 있어요', description: (until: string) => `이 일기를 수정하다 남긴 내용이 있어요. ${until}까지 이어 쓸 수 있어요.`, confirmLabel: '수정 이어하기', cancelLabel: '새로 수정하기' },
    stale: { title: '이 일기의 내용이 바뀌었어요', description: (until: string) => `수정하던 내용은 ${until}까지 그대로 보관돼요. 최신 내용을 먼저 확인해 주세요.`, confirmLabel: '최신 내용 보기', cancelLabel: '새로 수정하기' },
    keptOther: '다른 기기에서 작성하던 내용도 그대로 보관하고 있어요.',
    entryMissing: '이 일기는 다른 기기에서 삭제됐어요.',
    entryChanged: '다른 기기에서 이 일기를 수정했어요. 최신 내용을 확인한 뒤 다시 삭제해 주세요.',
    saveFailed: {
      unavailable: '기록을 저장하지 못했어요. 내용을 확인하고 다시 시도해 주세요.',
      invalid: '저장하지 못했어요. 제목은 500자, 본문은 12,000자까지 쓸 수 있어요.',
      date_not_allowed: '이 날짜로는 저장할 수 없어요. 작성한 내용은 그대로 있으니 날짜를 확인해 주세요.',
      revision_changed: '다른 기기에서 이 일기를 수정했어요. 작성한 내용은 그대로 두었어요.',
      entry_missing: '다른 기기에서 이 일기를 삭제했어요. 작성한 내용은 그대로 두었어요.',
      committed: '다른 기기에서 이미 저장한 일기예요. 작성한 내용은 그대로 두었어요.',
      epoch_changed: '모든 일기를 삭제했거나 계정 상태가 바뀌어 저장할 수 없어요.',
      rate_limited: '요청이 많아 잠시 쉬고 있어요. 작성한 내용은 그대로 있으니 잠시 후 다시 저장해 주세요.',
      notice_required: '서비스 안내가 바뀌었어요. 작성한 내용은 그대로 있으니 앱을 다시 열어 안내를 확인해 주세요.',
    } as Partial<Record<DraftErrorCode, string>>,
  },
  rediscover: {
    locked: '하루하루 나에게 다정한 말을 모아두어요.\n문득 하나를 꺼내 읽는 날,\n잊고 있던 좋은 순간들이\n다시 나에게 힘이 되어 줄지도 몰라요.',
    lockedCta: '칭찬 하나 남기러 가기',
    prompt: '오늘은 어떤 쪽지를 꺼내게 될까요?',
    draw: '칭찬 하나 꺼내보기',
    empty: '지금은 꺼내볼 칭찬이 없어요.',
  },
  collection: {
    title: '도감', subtitle: '내가 남긴 칭찬들이 자란 모습',
    locked: '아직 공개되지 않았어요.',
    suggest: '이런 그래픽은 어때요? 의견 남기기',
    monthEntries: '이달의 칭찬 보기',
    recordsOnly: '작품에 담긴 칭찬이 없어요',
  },
  settings: {
    title: '설정', boundary: '하루가 바뀌는 시간',
    boundaryHelp: '늦게 잠드는 편이라면 하루가 끝나는 시간을 늦출 수 있어요.',
    boundarySaved: '앞으로 쓰는 일기부터 적용돼요. 이미 남긴 기록의 날짜는 그대로예요.',
    reduceMotion: '작품 움직임 줄이기',
    notification: '칭찬일기 알림', notificationNotReady: '준비 중이에요',
  },
  notification: {
    heading: '하루를 돌아볼 시간을 정해둘까요?',
    description: '원하는 시간에 칭찬일기를 떠올릴 수 있도록 알려드려요. 이미 칭찬을 남긴 날에는 보내지 않아요.',
    enable: '알림 시간 정하기', defer: '나중에',
    notEnabled: '알림은 켜지지 않았어요.',
  },
  deletion: {
    all: '모든 칭찬일기 삭제',
    typePhrase: '모든 기록 삭제',
    impact: '작성한 모든 칭찬일기와 그 글자로 만든 월별 그래픽이 사라져요. 삭제한 기록은 되돌릴 수 없어요.',
    lastStep: '정말 모두 삭제할까요?',
    keep: '취소', confirm: '삭제하기',
  },
  /** Only with the real server. The demo deletes at once. */
  trash: {
    title: '최근 삭제한 기록',
    deleteNote: '삭제한 일기는 7일 동안 기록 관리의 최근 삭제한 기록에서 되살릴 수 있어요. 덧붙인 마음도 함께 보관돼요.',
    deleted: '일기를 삭제했어요. 7일 안에 되살릴 수 있어요.',
    help: '삭제한 날부터 7일이 지나면 덧붙인 마음과 함께 완전히 사라져요.',
    empty: '최근 삭제한 기록이 없어요.',
    loadFailed: '최근 삭제한 기록을 불러오지 못했어요.',
    restore: '되살리기', purge: '바로 지우기',
    restored: '일기를 되살렸어요.',
    purgeTitle: '이 일기를 바로 지울까요?',
    purgeBody: '덧붙인 마음도 함께 지워지고, 다시 되살릴 수 없어요.',
    purged: '일기를 완전히 지웠어요.',
    expired: '보관 기간이 지나 되살릴 수 없어요.',
    failed: '처리하지 못했어요. 다시 시도해 주세요.',
    daysLeft: (days: number) => days <= 1 ? '오늘 안에 사라져요' : `${days}일 뒤 사라져요`,
  },
  withdraw: {
    action: '탈퇴하기',
    reasonTitle: '다정록을 떠나시는 이유를 알려주세요.',
    reasonBody: '남겨주신 의견은 더 나은 다정록을 만드는 데 참고할게요.',
    reasons: {
      rarely_used: '다정록을 자주 사용하지 않아요',
      hard_to_keep: '칭찬일기를 꾸준히 쓰기 어려워요',
      inconvenient: '앱 사용이 불편하거나 오류가 있어요',
      missing_features: '원하는 기능이 부족해요',
      privacy: '개인정보나 보안이 걱정돼요',
      other: '기타',
      no_answer: '답변하고 싶지 않아요',
    },
    otherLabel: '떠나시는 이유',
    otherPlaceholder: '이유를 자유롭게 알려주세요.',
    next: '다음',
    skip: '사유를 남기지 않고 계속하기',
    confirmTitle: '탈퇴하기 전에 확인해 주세요',
    confirmBody: '탈퇴하면 작성한 칭찬일기와 덧붙인 마음, 보관 중인 초안과 작품이 삭제돼요. 삭제한 기록은 다시 가입해도 복구할 수 없어요.',
    typePhrase: '다정록 탈퇴',
    typeLabel: '탈퇴 확인 문구',
    typeHelp: "탈퇴를 진행하려면 '다정록 탈퇴'를 그대로 입력해 주세요.",
    keep: '계속 이용하기',
    working: '탈퇴하는 중이에요',
    failed: '탈퇴하지 못했어요. 기록은 그대로 있어요. 다시 시도해 주세요.',
    unknown: '탈퇴가 끝났는지 확인하지 못했어요. 앱을 다시 열면 결과를 알려드려요.',
    done: '탈퇴했어요.',
    doneBody: '다정록에 남긴 기록을 모두 지웠어요. 그동안 고마웠어요.',
    close: '닫기',
  },
  /** After a withdrawal, the same Toss account opens the app again. */
  rejoin: {
    title: '다정록을 다시 시작할까요?',
    body: '이 토스 계정은 다정록에서 탈퇴했어요. 다시 시작하면 빈 기록으로 새로 시작하고, 탈퇴 전 기록은 복구되지 않아요.',
    start: '새로 시작하기',
    failed: '시작하지 못했어요. 잠시 후 다시 시도해 주세요.',
  },
  /** Before the first save, and again after the notice changes. */
  notice: {
    title: '내 칭찬을 안전하게 보관할게요.',
    body: '다정록은 작성한 칭찬일기와 덧붙인 마음을 저장하고, 나만의 월별 작품을 만드는 데 사용해요.',
    terms: '이용약관 보기',
    privacy: '개인정보 처리방침 보기',
    first: '확인하고 첫 칭찬 저장하기',
    again: '확인하고 저장하기',
    /** Shown when an earlier version was confirmed. */
    changed: '안내 내용이 바뀌어 다시 확인해 주세요.',
    failed: '확인 내용을 저장하지 못했어요. 작성한 글은 그대로 있어요.',
  },
  /** Loading per screen (real server only). Never shown as "no diaries". */
  loading: {
    busy: '기록을 불러오고 있어요.',
    failed: '기록을 불러오지 못했어요.',
    retry: '다시 불러오기',
  },
  /** Archive search. Never a number of results: a page is not all of them. */
  search: {
    busy: '검색 중이에요.',
    empty: '찾는 칭찬이 없어요.',
    /** Read by screen readers when results appear (never a count). */
    found: '찾은 칭찬을 보여 드려요.',
    emptyHelp: '검색어나 선택한 조건을 바꿔 보세요.',
    failed: '검색할 수 없어요.',
    failedHelp: '인터넷 연결을 확인한 뒤 다시 시도해 주세요.',
    limitHelp: '잠시 후 다시 검색해 주세요.',
    tooLong: '검색어는 200자까지 입력할 수 있어요.',
    retry: '다시 검색하기',
  },
} as const;

/** 받침에 맞는 조사: withParticle('물망초', '과', '와') → 물망초와. ㄹ 받침은 '로'를 쓴다. */
export function withParticle(word: string, closed: string, open: string): string {
  const last = (word.codePointAt(word.length - 1)! - 0xac00) % 28;
  return word + (last === 0 || (closed === '으로' && last === 8) ? open : closed);
}

/** Months that offer several artworks: how each one grows, and what the first praise draws. Confirmed copy 2026-12-25. */
export const ARTWORK_INTRO: Readonly<Record<string, { grows: string; first: string }>> = {
  'forget-me-not': { grows: '칭찬을 남기는 날마다 줄기가 자라고 꽃이 피어요.', first: '첫 칭찬을 남기면 줄기가 올라와요.' },
  'moon-rabbit': { grows: '칭찬을 남기는 날마다 초승달이 보름달로 차올라요.', first: '첫 칭찬을 남기면 초승달이 떠요.' },
};
export const CHOICE = {
  title: (month: string) => `${Number(month.slice(5))}월의 작품을 골라 주세요`,
  body: '이번 달에 남기는 칭찬이 이 작품으로 자라요.',
  once: '한 번 고르면 바꿀 수 없어요.',
  start: (title: string) => `${withParticle(title, '으로', '로')} 시작하기`,
  later: '나중에 고르기',
  ask: (title: string) => `${withParticle(title, '으로', '로')} 시작할까요?`,
  lookMore: '더 둘러보기',
  go: '시작하기',
  saving: '고른 작품을 저장하고 있어요.',
  failed: '고른 작품을 저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.',
  retry: '다시 시도하기',
  kept: (title: string) => `다른 기기에서 이미 고른 ${withParticle(title, '으로', '로')} 이어갈게요.`,
  together: (month: string, title: string) => `${Number(month.slice(5))}월은 ${withParticle(title, '과', '와')} 함께해요.`,
  homeTitle: (month: string) => `${Number(month.slice(5))}월의 작품`,
  notYet: (month: string) => `아직 ${Number(month.slice(5))}월의 작품을 고르지 않았어요.`,
  choose: '작품 고르기',
  tile: '아직 작품을 고르지 않았어요',
  beforeSave: { title: '어떤 작품에 칭찬을 담을까요?', body: '고른 작품에 이 칭찬부터 담겨요.', save: (title: string) => `${title}에 담아 저장하기`, back: '계속 쓰기', without: '작품은 나중에 고르고 저장하기' },
} as const;

export function savedMessage(theme: MonthTheme | undefined, mode: 'growth' | 'addition' | 'complete') {
  if (!theme) return '칭찬을 남겼어요.';
  if (theme.kind !== 'snowflake' && theme.kind !== 'sheep') return mode === 'complete' ? `${withParticle(theme.title, '이', '가')} 완성됐어요!`
    : mode === 'addition' ? `${theme.title}에 칭찬이 하나 더 담겼어요.` : `${withParticle(theme.title, '이', '가')} 조금 더 자랐어요.`;
  const snow = theme.kind === 'snowflake';
  if (mode === 'complete') return snow ? '12월의 눈꽃이 활짝 피어났어요!' : '붉은 양과 해가 완성됐어요!';
  if (mode === 'addition') return snow ? '눈꽃에 칭찬이 하나 더 쌓였어요.' : '붉은 양에게 칭찬이 하나 더 쌓였어요.';
  return snow ? '눈꽃이 조금 더 피어났어요.' : '붉은 양이 조금 더 자랐어요.';
}

/** While a monthly artwork is being prepared (renderer loading; the save replay getting ready). */
export function artworkPreparing(theme: MonthTheme | undefined, afterSave = false): string {
  if (theme?.kind === 'sheep') return afterSave ? '지난 칭찬들이 모여 붉은 양과 해를 그릴 준비를 하고 있어요.' : '붉은 양과 해를 준비하고 있어요.';
  if (theme?.kind === 'snowflake') return afterSave ? '지난 칭찬들이 모여 눈꽃을 피울 준비를 하고 있어요.' : '눈꽃을 준비하고 있어요.';
  if (theme && ARTWORK_INTRO[theme.kind]) return afterSave ? `지난 칭찬들이 모여 ${withParticle(theme.title, '을', '를')} 그릴 준비를 하고 있어요.` : `${withParticle(theme.title, '을', '를')} 준비하고 있어요.`;
  return afterSave ? '지난 칭찬들이 모여 작품을 그릴 준비를 하고 있어요.' : '작품을 준비하고 있어요.';
}

export function deleteImpact(theme: MonthTheme | undefined, lastOnDate: boolean, inArtwork = true): string {
  if (!inArtwork) return '작품에 담기지 않은 일기라 작품은 그대로예요.';
  if (!lastOnDate) return '이 일기를 삭제하면 그래픽에서 해당 글자가 사라져요.';
  if (theme?.kind === 'snowflake') return '12월의 눈꽃이 조금 녹아요.';
  if (theme?.kind === 'sheep') return '1월의 붉은 양이 조금 작아져요.';
  if (theme?.kind === 'forget-me-not') return '2월의 물망초가 조금 작아져요.';
  if (theme?.kind === 'moon-rabbit') return '2월의 달이 조금 기울어요.';
  return '이 날짜의 작성일 수가 줄어들어요.';
}
