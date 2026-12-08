/**
 * FAKE praise diaries for store screenshots only. Never real user data, never sent to a server.
 * The same list feeds the real-app captures (scripts/capture-app.mjs → journey review build, sessionStorage only)
 * and the high-resolution renders (compose/ → the real snowflake engine), so the flake on the phone and the flake
 * outside it are built from exactly the same text.
 *
 * 15 distinct December dates = the research visual stage the app's own first-visit introduction shows
 * (DECEMBER_PREVIEW_ENTRIES, 15 days). Not every day has a diary: the product never asks for streaks.
 */
export const TODAY = '2026-12-26';
export const DEMO_DATE = `${TODAY}T21:10:00+09:00`;

/** Image 02 types this one; image 01 shows its characters landing in the flake. */
export const WRITER_ENTRY = {
  id: 'store-12-26', entryDate: '2026-12-26', createdAt: '2026-12-26T21:00:00+09:00',
  body: '해야 할 일을 모두 끝내지는 못했다. 그래도 가장 중요한 한 가지를 마쳤다. 오늘 할 수 있는 만큼 해낸 나를 인정해 주고 싶다.',
};

/** Image 04 reads this one. `season` swaps only the second sentence (see README: roses vs December). */
export const READING_BODIES = {
  rose: '오늘은 조금 느리게 움직였다. 집 앞에 장미가 활짝 피어 있었는데, 그동안 모르고 지냈다는 걸 깨달았다.\n\n그동안 서두르느라 무심코 지나쳐 온 것들이 얼마나 많았을까.\n\n앞으로는 다른 사람의 속도에 나를 맞추기보다 나만의 속도로 살아가고 싶다. 오늘 잠시 걸음을 늦추고 주변을 돌아본 내가 참 좋았다.',
  winter: '오늘은 조금 느리게 움직였다. 집 앞 나무에 첫눈이 소복이 쌓여 있었는데, 그동안 모르고 지냈다는 걸 깨달았다.\n\n그동안 서두르느라 무심코 지나쳐 온 것들이 얼마나 많았을까.\n\n앞으로는 다른 사람의 속도에 나를 맞추기보다 나만의 속도로 살아가고 싶다. 오늘 잠시 걸음을 늦추고 주변을 돌아본 내가 참 좋았다.',
};
export const READING_TITLE = '나에게 맞는 속도';
export const READING_DATE = '2026-12-08';
export const readingEntry = (season = 'rose') => ({
  id: 'store-12-08', entryDate: READING_DATE, createdAt: '2026-12-08T22:40:00+09:00',
  title: READING_TITLE, body: READING_BODIES[season] ?? READING_BODIES.rose,
});
/** The sentence image 04 lifts out of the phone. It is a verbatim part of the body above. */
export const KEY_SENTENCE = ['다른 사람의 속도에', '나를 맞추기보다', '나만의 속도로 살아가고 싶다.'];

const OTHERS = [
  ['2026-12-01', '첫걸음', '해야 할 일이 많아 마음이 조급했지만, 하나씩 적어 두고 차근차근 시작했다. 서두르지 않고 첫걸음을 뗀 나를 칭찬한다.'],
  ['2026-12-02', '', '발표 전에 손이 조금 떨렸다. 그래도 준비한 이야기를 끝까지 마쳤다. 부족했던 부분만 생각하지 않고 해낸 순간도 기억해 주고 싶다.'],
  ['2026-12-04', '쉬어 가기', '피곤한데도 무조건 참고 버티지 않았다. 일찍 씻고 누워 충분히 쉬었다. 내 몸의 신호를 알아차린 것도 잘한 일이다.'],
  ['2026-12-05', '', '오랜만에 친구에게 먼저 연락했다. 별다른 이야기는 하지 않았지만 서로의 안부를 묻는 시간이 따뜻했다.'],
  ['2026-12-07', '', '작은 실수를 했다. 예전 같았으면 오래 자책했겠지만 이번에는 잘못된 부분을 고치고 다시 시작했다.'],
  ['2026-12-10', '용기 낸 질문', '망설이다가 모르는 것을 질문했다. 괜히 부끄러워하지 않고 도움을 청한 내 모습이 조금 대견했다.'],
  ['2026-12-11', '', '바쁜 하루였지만 좋아하는 노래를 들으며 잠깐 산책했다. 아무것도 하지 않는 시간도 나에게 필요하다는 걸 기억했다.'],
  ['2026-12-13', '', '의견이 다른 사람의 이야기를 끝까지 들었다. 내 생각을 지키면서도 상대를 존중하려고 노력한 점을 칭찬하고 싶다.'],
  ['2026-12-15', '서랍 정리', '미뤄 두었던 서랍을 정리했다. 거창한 변화는 아니지만 오래 신경 쓰이던 일을 마치고 나니 마음이 한결 가벼워졌다.'],
  ['2026-12-17', '', '뜻대로 되지 않는 일이 있었다. 속상한 마음을 억지로 지우지 않고 충분히 느꼈다. 그 뒤에 다시 할 수 있는 일을 찾아봤다.'],
  ['2026-12-19', '고마워요', '누군가의 수고에 고맙다고 이야기했다. 평소에는 지나쳤을 작은 친절을 알아차리고 말로 전한 하루였다.'],
  ['2026-12-21', '', '어려웠던 문제를 끝까지 붙잡고 고민했다. 바로 답을 찾지는 못했어도 어제보다 조금 더 이해하게 되었다. 포기하지 않은 나에게 고맙다.'],
  ['2026-12-23', '', '추운 날 따뜻한 차를 끓여 천천히 마셨다. 창밖을 보며 한 해 동안 애쓴 나를 다독여 주었다.'],
];

/** Every diary of the month: 15 distinct dates. `withoutWriter` = the state while image 02's diary is being typed. */
export function storeEntries({ season = 'rose', withoutWriter = false } = {}) {
  const list = OTHERS.map(([entryDate, title, body], i) => ({
    id: `store-${entryDate.slice(5)}`, entryDate, createdAt: `${entryDate}T${String(20 + (i % 3)).padStart(2, '0')}:30:00+09:00`,
    ...(title ? { title } : {}), body,
  }));
  list.push(readingEntry(season));
  if (!withoutWriter) list.push(WRITER_ENTRY);
  return list.sort((a, b) => a.entryDate.localeCompare(b.entryDate));
}

/** A one-line reflection the reader shows under the original (the app's real "오늘의 마음" feature). */
export const READING_REFLECTION = { id: 'store-note-1', entryId: 'store-12-08', body: '다시 읽으니 그날의 내가 고맙다.',
  reflectionDate: TODAY, createdAt: `${TODAY}T21:05:00+09:00`, updatedAt: `${TODAY}T21:05:00+09:00` };
