import type { MonthTheme } from '../data/types';
import { savedMessage } from './copy';

export type SavedKind = 'growth' | 'addition' | 'complete';

/** The narrative follows the artwork's actual distinct entry dates, not a streak or entry count. */
export const SNOWFLAKE_DAY_COPY: Readonly<Record<number, string>> = {
  1: '작은 눈꽃이 피어나기 시작했어요.',
  2: '눈꽃에 새로운 글자가 더해졌어요.',
  3: '눈꽃이 조금씩 모습을 갖춰가요.',
  4: '남긴 칭찬이 눈꽃의 새 결이 되었어요.',
  5: '작은 칭찬들이 모여 눈꽃의 결을 만들어요.',
  6: '눈꽃이 조금 더 풍성해졌어요.',
  7: '차곡차곡 쌓인 다정함이 눈꽃에 스며들었어요.',
  8: '눈꽃의 무늬가 한층 또렷해졌어요.',
  9: '칭찬이 쌓여 눈꽃을 더 채웠어요.',
  10: '나에게 건넨 말들이 눈꽃을 더 빛내고 있어요.',
  11: '눈꽃에 새로운 결이 더해졌어요.',
  12: '눈꽃이 한층 깊은 모습을 갖췄어요.',
  13: '어느새 눈꽃에 다정한 마음이 가득해졌어요.',
  14: '눈꽃이 어느새 이만큼 피어났어요.',
};

export const SNOWFLAKE_COMPLETION_COPY = '차곡차곡 모은 다정함이 하나의 눈꽃이 되었어요.';

/**
 * January, 포근한 양털 (chosen by the user on 2026-12-25): the sheep knitted strand by strand from praise. Each line follows what
 * that distinct day actually draws: body and legs (1–6), eye (7), ears (8), horns (9), the sun (10–15).
 */
const SHEEP: { days: Readonly<Record<number, string>>; completion: string; addition: string; afterGoal: string } = {
  days: {
    1: '칭찬 한 줄이 붉은 양털 한 올이 되었어요.', 2: '양털 위로 칭찬이 한 올 더 감겼어요.', 3: '양이 딛고 설 다리가 생겨났어요.',
    4: '다리가 단단해지고 양털도 조금 자랐어요.', 5: '남긴 말들이 몽글몽글 양털로 피어나요.', 6: '양털이 한 겹 더 도톰해졌어요.',
    7: '양이 살며시 눈을 떴어요.', 8: '양이 귀를 쫑긋 세웠어요.', 9: '양의 뿔이 돌돌 말렸어요.',
    10: '양 곁에 작은 해가 고개를 내밀었어요.', 11: '해가 양털을 따스하게 비추기 시작했어요.', 12: '해가 양의 등 너머로 한 뼘 더 떠올랐어요.',
    13: '해가 다정한 말들로 둥글게 차올라요.', 14: '해가 거의 다 떠올랐어요.' },
    completion: '한 올 한 올 모은 다정함이 붉은 양과 해가 되었어요.', addition: '양털에 칭찬 한 올이 더 감겼어요.', afterGoal: '양과 해 곁으로 칭찬이 날아올랐어요.',
};
export const SHEEP_DAY_COPY = SHEEP.days;
export const SHEEP_COMPLETION_COPY = SHEEP.completion;

/** February: what each distinct day really draws (15-day renders in docs/handoff/50). */
export const FORGET_ME_NOT_DAY_COPY: Readonly<Record<number, string>> = {
  1: '여린 줄기가 올라오고 첫 봉오리가 맺혔어요.', 2: '줄기 옆에 초록 잎이 하나 돋았어요.', 3: '첫 꽃이 피었어요.',
  4: '반대편에도 넓은 잎이 자랐어요.', 5: '두 번째 꽃이 활짝 피었어요.', 6: '동그랗게 말린 가지에 봉오리가 맺혔어요.',
  7: '맨 위에 세 번째 꽃이 피었어요.', 8: '네 번째 꽃이 나란히 피었어요.', 9: '가지 끝까지 작은 봉오리가 조롱조롱 맺혔어요.',
  10: '다섯 번째 꽃이 피었어요.', 11: '한가운데에 분홍빛 봉오리가 맺혔어요.', 12: '봉오리가 둥글게 부풀었어요.',
  13: '큰 꽃이 벌어지며 노란 꽃술이 보여요.', 14: '큰 꽃이 하늘빛으로 거의 다 피었어요.',
};
export const MOON_RABBIT_DAY_COPY: Readonly<Record<number, string>> = {
  1: '가느다란 초승달이 떴어요.', 2: '초승달이 조금 더 차올랐어요.', 3: '달 아래로 구름이 흘러왔어요.',
  4: '달 속에 무언가의 그림자가 비쳐요.', 5: '그림자 속에 절구와 절굿공이가 보여요.', 6: '달빛이 절구 너머까지 번졌어요.',
  7: '달이 반쯤 차고, 누군가 살짝 모습을 비췄어요.', 8: '쫑긋한 귀가 보여요. 토끼였네요.', 9: '토끼의 옆모습이 드러났어요.',
  10: '토끼의 두 귀가 모두 보여요.', 11: '토끼의 둥근 등이 보이기 시작했어요.', 12: '토끼가 달 속에 편히 앉았어요.',
  13: '토끼의 동그란 꼬리까지 보여요.', 14: '보름달까지 한 조각 남았어요.',
};

/** Per artwork kind: the day-by-day lines and the sentences around them. */
const ARTWORK_COPY: Readonly<Record<string, { days: Readonly<Record<number, string>>; completion: string; addition: string; afterGoal: string; noTarget: string; fallback: string }>> = {
  snowflake: { days: SNOWFLAKE_DAY_COPY, completion: SNOWFLAKE_COMPLETION_COPY, addition: '눈꽃에 칭찬이 하나 더 쌓였어요.',
    afterGoal: '눈꽃에 새로운 칭찬이 더해졌어요.', noTarget: '남긴 칭찬이 눈꽃에 더해졌어요.', fallback: '눈꽃에 칭찬이 더해졌어요.' },
  sheep: { days: SHEEP_DAY_COPY, completion: SHEEP_COMPLETION_COPY, addition: SHEEP.addition,
    afterGoal: SHEEP.afterGoal, noTarget: '남긴 칭찬이 붉은 양에게 더해졌어요.', fallback: '붉은 양에게 칭찬이 더해졌어요.' },
  'forget-me-not': { days: FORGET_ME_NOT_DAY_COPY, completion: '차곡차곡 모은 다정함이 물망초가 되었어요.', addition: '물망초에 칭찬이 하나 더 담겼어요.',
    afterGoal: '물망초 곁에 칭찬이 작은 꽃으로 떠올랐어요.', noTarget: '남긴 칭찬이 물망초에 더해졌어요.', fallback: '물망초에 칭찬이 더해졌어요.' },
  'moon-rabbit': { days: MOON_RABBIT_DAY_COPY, completion: '차곡차곡 모은 다정함이 보름달이 되었어요.', addition: '달에 칭찬이 하나 더 담겼어요.',
    afterGoal: '달 곁에 칭찬이 작은 꽃으로 떠올랐어요.', noTarget: '남긴 칭찬이 달에 더해졌어요.', fallback: '달에 칭찬이 더해졌어요.' },
};

/** Post-goal captions intentionally avoid "complete", streaks, "today", and claims about a user's emotions. */
export const POST_GOAL_COPY = [
  '나에게 다정함 한 스푼을 더했어요.',
  '나를 아끼는 마음이 또 하나 쌓였어요.',
  '나에게 다정한 말을 하나 더 건넸어요.',
  '작지만 따뜻한 칭찬을 하나 더 남겼어요.',
  '나를 향한 다정함이 조금 더 깊어졌어요.',
  '마음에 작은 온기 하나를 보탰어요.',
  '나를 알아주는 말이 하나 더 늘었어요.',
  '나의 작은 노력을 한 번 더 알아봐 줬어요.',
  '다정한 마음을 하나 더 간직했어요.',
  '나에게 보내는 따뜻한 말이 하나 늘었어요.',
  '나를 다독이는 한마디를 남겼어요.',
  '나를 위한 다정한 기록이 하나 더 생겼어요.',
  '나를 아껴 주는 순간을 하나 더 모았어요.',
  '작은 다정함 하나가 더 쌓였어요.',
  '스스로에게 따뜻한 말을 하나 더 남겼어요.',
  '나의 좋은 점을 하나 더 알아봐 줬어요.',
] as const;

/** No RNG in render: a 16-item shuffled cycle. The counter advances only after a successful new save. */
export function postGoalCaption(counter: number): string {
  const safe = Number.isSafeInteger(counter) && counter >= 0 ? counter : 0;
  const len = POST_GOAL_COPY.length;
  const cycle = Math.floor(safe / len);
  return POST_GOAL_COPY[((safe % len) * 7 + cycle * 5) % len]!;
}

export function selectSavedCopy(args: {
  theme: MonthTheme | undefined;
  mode: SavedKind;
  beforeDays: number;
  afterDays: number;
  postGoalCounter: number;
}): { text: string; nextCounter: number } {
  const { theme, mode, beforeDays, afterDays, postGoalCounter } = args;
  const counter = Number.isSafeInteger(postGoalCounter) && postGoalCounter >= 0 ? postGoalCounter : 0;
  const copy = theme && ARTWORK_COPY[theme.kind];
  if (!theme || !copy) return { text: savedMessage(theme, mode), nextCounter: counter };
  const target = theme.targetDays;
  const validTarget = target != null && Number.isInteger(target) && target > 0;
  if (validTarget && beforeDays >= target!) {
    return { text: postGoalCaption(counter), nextCounter: counter + 1 };
  }
  if (validTarget && beforeDays < target! && afterDays >= target!) {
    return { text: copy.completion, nextCounter: counter };
  }
  if (mode === 'addition') return { text: copy.addition, nextCounter: counter };
  if (afterDays >= 16) return { text: copy.afterGoal, nextCounter: counter };
  if (afterDays === 15 && !validTarget) return { text: copy.noTarget, nextCounter: counter };
  return { text: copy.days[afterDays] ?? copy.fallback, nextCounter: counter };
}
