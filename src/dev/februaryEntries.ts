import type { DiaryEntry } from '../data/types';
import { FEBRUARY_PREVIEW_BODIES } from '../data/brandPreviewFixtures';

/** Fictional diaries only (a public repository), 2027-02-01 … 28. Review builds: `?journey=february&days=N`. */
export const FEBRUARY_REVIEW_ENTRIES: DiaryEntry[] = /* @__PURE__ */ [...FEBRUARY_PREVIEW_BODIES,
  '새벽에 눈이 떠져 따뜻한 물을 마셨다. 고요가 좋았다.',
  '버스를 놓쳤지만 걸으며 노래를 들었다. 괜찮은 아침이었다.',
  '서랍을 정리하다 옛 편지를 찾았다. 소중히 다시 접어 두었다.',
  '거절을 잘했다. 미안해하지 않고 부드럽게 말했다.',
  '엄마가 좋아하는 노래를 같이 들었다. 오래 기억하고 싶다.',
  '실수한 나를 다그치지 않았다. 다시 하면 된다고 말해 주었다.',
  '매화가 핀 것을 보았다. 봄이 가까이 왔다.',
  '도시락을 쌌다. 계란말이가 예쁘게 말렸다.',
  '먼저 사과했다. 마음이 한결 가벼웠다.',
  '모르는 길로 퇴근했다. 새로운 빵집을 찾았다.',
  '운동을 십 분만 했다. 십 분이라도 한 내가 좋다.',
  '친구의 좋은 소식을 진심으로 축하했다.',
  '이월의 마지막 날. 한 달 동안 피운 꽃을 오래 바라보았다.',
].map((body, i) => {
  const date = `2027-02-${String(i + 1).padStart(2, '0')}`;
  return { id: `february-review-${i + 1}`, entryDate: date, createdAt: date + 'T21:00:00+09:00', body };
});
