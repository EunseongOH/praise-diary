import type { DiaryEntry } from '../../data/types';
import { JANUARY_PREVIEW_BODIES } from '../../data/brandPreviewFixtures';

/**
 * Fictional diaries only (a public repository: no real person's text). One entry per date, 2027-01-01 … 31.
 * A praise diary as people actually keep it: what the day was (weather, work, food, family) and then what went well.
 * The longer bodies let the curls and sun rings read as running sentences instead of one short line repeated.
 */
const BODIES = [
  ...JANUARY_PREVIEW_BODIES, // 1–15: the app's January introduction uses the same diaries
  '주말 아침 동네 도서관에 갔다. 읽고 싶던 소설을 빌려 창가 자리에서 두 시간을 보냈다. 휴대폰을 가방에 넣어 둔 덕분에 오랜만에 한 권에 푹 빠졌다.',
  '일주일 치 장을 보고 반찬 세 가지를 만들었다. 시금치나물은 간이 조금 셌지만 그것도 내 맛이다. 다음 주의 나를 위해 미리 챙겨 둔 일요일의 나에게 고맙다.',
  '아침 회의에서 내가 낸 아이디어가 채택됐다. 지난주에 퇴근하고 조금씩 정리해 둔 덕분이다. 보이지 않는 곳에서 쌓은 시간이 결국 드러난다는 걸 믿게 됐다.',
  '몸살 기운이 있어서 일찍 퇴근했다. 예전 같으면 참고 버텼을 텐데 오늘은 쉬는 쪽을 택했다. 죽을 데워 먹고 아홉 시에 잠들었다. 나를 아끼는 것도 연습이 필요하다.',
  '푹 자고 나니 한결 나아졌다. 밀린 메일을 차근차근 처리하고 걱정해 준 동료에게 귤 한 봉지를 나눠 주었다. 아플 때 챙겨 주는 사람이 있다는 게 새삼 고마웠다.',
  '퇴근길에 꽃집 앞을 지나다가 프리지아 한 단을 샀다. 이유 없이 나에게 주는 선물이다. 식탁 위 컵에 꽂아 두니 방 안에 봄 냄새가 났다.',
  '친구의 승진 소식을 듣고 진심으로 축하한다고 연락했다. 예전에는 비교하는 마음이 먼저 들었는데 이번엔 기쁜 마음이 먼저였다. 조금 자란 것 같아서 기분이 좋다.',
  '사촌 동생 생일이라 이모 댁에 다녀왔다. 케이크에 초를 꽂고 다 같이 노래를 불렀다. 오랜만에 가족들 웃는 얼굴을 많이 봐서 마음이 꽉 찬 하루였다.',
  '하루 종일 집에서 쉬었다. 영화를 한 편 보고 낮잠도 잤다. 아무것도 안 한 하루가 아니라 쉬기로 정한 하루였다고 적어 둔다.',
  '월요일인데 지각할 뻔했다. 버스를 놓쳐 택시를 탈까 하다가 다음 버스를 기다리며 팀에 미리 연락했다. 허둥대지 않고 할 수 있는 일을 한 내가 침착했다.',
  '점심에 혼자 국밥집에 가서 천천히 먹었다. 혼자 먹는 밥이 어색하지 않은 나이가 된 것 같다. 오후 발표도 생각보다 매끄럽게 끝났다.',
  '오래 연락하지 못한 고등학교 선생님께 새해 인사를 보냈다. 기억해 줘서 고맙다는 답장이 왔다. 용기 내서 먼저 연락하길 잘했다.',
  '눈이 또 내렸다. 아파트 앞 계단에 쌓인 눈을 경비 아저씨와 같이 쓸었다. 손은 꽁꽁 얼었지만 깨끗해진 계단을 보니 개운했다.',
  '이번 달 가계부를 정리했다. 배달 음식이 줄고 장보기가 늘었다. 숫자로 보니 내가 생활을 잘 꾸려 가고 있다는 게 느껴졌다.',
  '한 달 동안 쓴 일기를 처음부터 넘겨 보았다. 떡국으로 시작해서 눈길과 프리지아와 국밥까지 평범한 날들이 이렇게 많은 이야기를 담고 있었다.',
  '1월의 마지막 밤. 다음 달에 하고 싶은 일을 세 가지 적었다. 이번 달처럼 거창하지 않아도 꾸준히 나에게 다정하게 지내고 싶다. 한 달을 무사히 건너온 나를 꼭 안아 준다.',
] as const;

/** The study fixtures of v0.1–v0.9.1, unchanged: the M4–M6 ports are checked glyph by glyph against those HTML files with these. */
const STUDY_BODIES = [
  '오늘은 서두르지 않고 내 속도로 걸었다. 작은 시작도 소중히 여기기로 했다.', '피곤한 몸을 살피고 충분히 쉬었다. 나에게 필요한 시간을 내어 주었다.', '미뤘던 일을 한 가지 끝냈다. 끝까지 해낸 내가 대견하다.', '친구에게 먼저 안부를 물었다. 마음을 전할 수 있어서 좋았다.', '실수했지만 다시 시작했다. 나를 다그치지 않고 기다려 주었다.',
  '좋아하는 음악을 들으며 창밖을 보았다. 평온한 순간을 기억하고 싶다.', '모르는 것을 용기 내어 물었다. 배우려는 마음이 고맙다.', '따뜻한 밥을 챙겨 먹었다. 나를 돌보는 일도 중요하다는 것을 기억했다.', '오늘은 나의 의견을 차분하게 이야기했다. 작은 용기가 자랑스럽다.', '걱정하던 일을 조금씩 정리했다. 모든 것을 한꺼번에 하지 않아도 괜찮다.',
  '오래 미뤘던 산책을 했다. 햇살과 바람을 느끼며 한숨 돌렸다.', '마음이 복잡했지만 감정을 외면하지 않았다. 솔직한 나를 칭찬한다.', '누군가의 친절에 고맙다고 말할 수 있었다. 따뜻한 하루였다.', '어려운 문제를 끝까지 고민했다. 어제보다 조금 더 이해하게 되었다.', '완벽하지 않아도 충분히 애쓴 열다섯 날이었다. 오늘도 나에게 다정한 한 줄을 남긴다.',
] as const;

export const day = (n: number) => `2027-01-${String(n).padStart(2, '0')}`;
const entriesOf = (bodies: readonly string[]): DiaryEntry[] => bodies.map((body, i) => ({ id: `sample-${i}`, entryDate: day(i + 1), createdAt: `${day(i + 1)}T21:00:00+09:00`, body }));
export const JANUARY_LAB_ENTRIES = /*#__PURE__*/ entriesOf(BODIES); // pure: a build that never uses it drops the diaries
export const STUDY_ENTRIES = /*#__PURE__*/ entriesOf(STUDY_BODIES).map(e => ({ ...e, createdAt: e.createdAt.replace('T21', 'T12') }));
