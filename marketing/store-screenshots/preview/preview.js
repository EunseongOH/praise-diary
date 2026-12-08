// Review page for renders/<concept>/<set>/0N.png (scripts/render.mjs). Plain DOM, no build step.
const RENDERS = '../renders/';

const CONCEPTS = {
  'quiet-editorial': {
    label: '시안 1 · Quiet Editorial', flake: 'A · 문장이 작품으로',
    idea: '에세이 책의 한 페이지. 아이보리 지면에 실제 작품을 인쇄된 사진처럼 어두운 판에 앉히고, 일기 쪽지 한 장에서 몇 글자만 떠올라 눈꽃의 제자리로 갑니다.',
    decisions: [
      '01: 쪽지의 “만큼 해낸 나를 인”, “해야 할 일을”은 눈꽃 엔진이 실제로 그 일기의 그 위치에서 가져다 그린 글자예요. 날아가는 글자는 그 글자의 실제 위치에서 끝나요.',
      '02: 실제 작성 화면만 둡니다. 아무것도 덧그리지 않은 가장 조용한 장.',
      '03: 출시용 3D 유리병의 꺼내기 1.0초 프레임(코르크가 열리고 살구색 쪽지가 오르는 순간).',
      '04: 같은 살구색 쪽지가 양 끝이 아직 말린 채 펼쳐지고, 그 뒤에 실제 읽기 화면이 있어요.',
    ],
    issues: ['지면이 밝아서 앱의 다크 퍼플 인상과 거리가 있어요.', '작은 썸네일에서 눈꽃이 글자로 되어 있다는 사실이 잘 보이지 않아요.', '이미지 사이 연결은 약한 편이에요(각 장이 독립적).'],
    score: [14, 16, 12, 12, 7, 9, 3],
  },
  'floating-memories': {
    label: '시안 2 · Floating Memories', flake: 'B · 작품 + 일기 전문',
    idea: '해 질 녘 방 안에 실제 오브젝트가 떠 있어요. 이달의 눈꽃은 자기가 사는 홈 화면 옆에 있고, 한 편의 일기 글자가 그 눈꽃으로 날아가요. 유리병은 자기 화면 앞에 서고, 꺼낸 일기는 펼쳐지거나(04-A) 화면 그대로 크게 읽혀요(04-B).',
    decisions: [
      '01: 눈꽃을 520px로 줄여 한 송이가 온전히 보이게 했어요. 쪽지에는 12월 26일 일기 전문이 있고, 눈꽃에 실제로 그려진 글자(“해야 할 일을”, “만큼 해낸 나를 인”)만 빠져나가요. 옆에 설명 한 줄을 뒀어요.',
      '02: 카피를 다른 장처럼 상단에 두고 작성 화면을 가운데에 세웠어요. 떠오른 문장은 작은 보조색 한 줄로 위계를 낮췄어요.',
      '03: 3D 유리병을 화면보다 크게 꺼냈어요. 휴대폰에는 같은 순간의 실제 앱 화면이 있어요.',
      '04-A(serif): 시안 1의 납작한 두루마리 쪽지를 읽기 화면 위에 뒀어요. 04-B(serif-04b): 쪽지 없이 읽기 화면을 크게 정면에 세웠어요. 일기는 2026년 5월 12일 장미 일기예요.',
    ],
    issues: ['01 설명 한 줄은 4개 메인 카피 외의 추가 문구예요.', '눈꽃이 작아져서 가지의 한글은 확대해야 읽혀요.', '휴대폰 프레임은 실제 기기 사진이 아닌 단순한 베젤이에요.'],
    score: [18, 22, 13, 14, 8, 9, 3],
  },
  'from-words-to-art': {
    label: '시안 3 · From Words to Art', flake: 'C · 여러 날이 하나로',
    idea: '스플래시 ‘창가의 기록’의 저녁빛. 서로 다른 날의 쪽지 세 장이 자기 글자를 하나의 눈꽃으로 보내고, 세 번째 쪽지는 02의 작성 화면으로 이어져요. 03에서 말려 있던 쪽지는 경계를 넘어 04에서 펼쳐져요.',
    decisions: [
      '01: 12월 4일·15일·26일 쪽지는 각 일기에서 눈꽃에 실제로 그려진 가장 긴 연속 글자를 보여줘요(“일찍 씻고 누워”, “미뤄 두었던”, “만큼 해낸 나를 인”).',
      '01→02: 26일 쪽지가 경계를 넘어 작성 화면 쪽으로 이어져요.',
      '03→04: 하나의 쪽지가 03에서는 아직 말린 끝, 04에서는 펼쳐진 문장이에요.',
    ],
    issues: ['눈꽃이 시안 2보다 작아서 글자 디테일은 약해요.', '경계에 걸친 쪽지는 이미지가 따로 노출되면 잘려 보여요(의도된 연결이지만 단독 노출 시 감점).', '날아가는 글자가 작아 25% 썸네일에서는 거의 보이지 않아요.'],
    score: [17, 19, 14, 14, 7, 8, 5],
  },
  'screens-only': {
    label: '제출용 보수안 · Screens only', flake: '—',
    idea: '앱인토스 문서에 카피 합성·목업·화면 밖 연출 기준이 명시되어 있지 않아, 실제 화면 한 장과 메인 카피만 둔 보수안이에요.',
    decisions: ['네 장 모두 실제 화면을 기울이지 않고 그대로 보여줘요.', '오브젝트가 화면 밖으로 나오지 않아요.'],
    issues: ['다정록만의 차별점(글자로 된 작품)이 썸네일에서 거의 전달되지 않아요.'],
    score: [12, 8, 10, 13, 6, 9, 2],
  },
};
const CRITERIA = [['첫눈에 차별화된 가치', 20], ['일기 글자 → 작품 전달', 25], ['과거 기록을 다시 읽는 정서', 15], ['브랜드 일치', 15], ['편집·공간 연출 완성도', 10], ['작은 썸네일 카피 가독성', 10], ['연결성과 개별 독립성', 5]];
const SETS = { serif: '고운바탕 (기본)', 'serif-04b': '04-B 쪽지 없이 큰 화면 (시안 2만)', sans: 'Pretendard 대안', 'serif-direct': '1× 직접 렌더 (비교)' };
const setFor = (c, s) => s === 'serif-04b' && c !== 'floating-memories' ? 'serif' : s; // only 시안 2 has a 04-B
const SCALES = [1, 0.5, 0.33, 0.25];

const q = new URLSearchParams(location.search);
const state = { concept: q.get('concept') ?? 'floating-memories', set: q.get('set') ?? 'serif', scale: Number(q.get('scale') ?? 0.5), gap: Number(q.get('gap') ?? 0) };
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k != null)); return n; };
const src = (c, s, n) => `${RENDERS}${c}/${setFor(c, s)}/0${n}.png`;

function chips(host, items, key, fmt = v => v) {
  host.replaceChildren(...items.map(([value, label]) => el('button', { className: 'chip', type: 'button', textContent: fmt(label),
    ariaPressed: String(state[key] === value), onclick: () => { state[key] = value; render(); } })));
}
function shot(c, s, n, scale, caption = true) {
  const img = el('img', { src: src(c, s, n), width: 636 * scale, height: 1048 * scale, alt: `${CONCEPTS[c].label} 0${n}`, loading: 'lazy' });
  img.addEventListener('click', () => { const d = $('zoom'); d.querySelector('img').src = img.src; d.showModal(); });
  return el('figure', { className: 'shot', style: 'margin:0' }, img, caption ? el('figcaption', { className: 'meta' },
    el('span', { textContent: `0${n}` }), el('a', { href: src(c, s, n), download: `dajeongrok-${c}-${s}-0${n}.png`, textContent: 'PNG 다운로드' })) : null);
}
function strip(c, s, scale, gap, caption = true) {
  return el('div', { className: 'strip', style: `gap:${gap}px` }, ...[1, 2, 3, 4].map(n => shot(c, s, n, scale, caption)));
}

function render() {
  history.replaceState(null, '', `?concept=${state.concept}&set=${state.set}&scale=${state.scale}&gap=${state.gap}`);
  chips($('concepts'), Object.entries(CONCEPTS).map(([k, v]) => [k, v.label]), 'concept');
  chips($('sets'), Object.entries(SETS), 'set');
  chips($('scales'), SCALES.map(v => [v, `${Math.round(v * 100)}%`]), 'scale');
  chips($('gaps'), [[0, '간격 없음'], [16, '간격 16px'], [40, '간격 40px']], 'gap');
  const c = CONCEPTS[state.concept];
  const total = c.score.reduce((a, b) => a + b, 0);
  $('detail').replaceChildren(
    el('h2', { textContent: `${c.label} — 4장 연속` }),
    el('p', { className: 'lead', textContent: c.idea }),
    strip(state.concept, state.set, state.scale, state.gap),
    el('div', { className: 'notes' },
      el('div', {}, el('h3', { textContent: '주요 디자인 결정' }), el('ul', {}, ...c.decisions.map(t => el('li', { textContent: t }))),
        el('h3', { textContent: '아쉬운 점' }), el('ul', {}, ...c.issues.map(t => el('li', { textContent: t })))),
      el('div', {}, el('h3', { textContent: '내부 디자인 검수 점수 (실사용자 테스트 아님)' }),
        el('table', {}, el('thead', {}, el('tr', {}, el('th', { textContent: '항목' }), el('th', { className: 'num', textContent: '점수' }))),
          el('tbody', {}, ...CRITERIA.map(([name, max], i) => el('tr', {}, el('td', { textContent: name }), el('td', { className: 'num', textContent: `${c.score[i]} / ${max}` }))),
            el('tr', { className: 'total' }, el('td', { textContent: '합계' }), el('td', { className: 'num', textContent: `${total} / 100` }))))),
    ),
  );
  $('flake-compare').replaceChildren(
    el('h2', { textContent: '01 눈꽃 연출 비교' }),
    el('p', { className: 'lead', textContent: '3초 검수: 무엇을 기록하나(칭찬 일기) · 무엇을 얻나(작품) · 눈꽃과 일기의 관계(일기의 글자로 만든 작품) · 배경화면인가 내 작품인가 · 달마다인가. 첫 장 단독 노출 기준.' }),
    el('div', { className: 'row' }, ...['quiet-editorial', 'floating-memories', 'from-words-to-art'].map(k => el('figure', {}, shot(k, state.set, 1, 0.5, false),
      el('figcaption', { textContent: `${CONCEPTS[k].flake} — ${CONCEPTS[k].label}` })))),
  );
  $('compare').replaceChildren(
    el('h2', { textContent: '전체 시안 비교' }),
    el('p', { className: 'lead', textContent: '같은 카피·같은 세트로 디자인만 비교해요. 이미지를 누르면 원본 크기로 확대돼요.' }),
    el('div', { className: 'grid4' }, ...Object.keys(CONCEPTS).map(k => el('div', { className: 'compare-row' },
      el('div', { className: 'name', textContent: `${CONCEPTS[k].label} · ${CONCEPTS[k].score.reduce((a, b) => a + b, 0)}점` }),
      strip(k, state.set, 0.25, state.gap, false)))),
  );
  $('thumbs').replaceChildren(
    el('h2', { textContent: '검색 결과 크기 시뮬레이션' }),
    el('p', { className: 'lead', textContent: '흰 화면 위 작은 썸네일(약 25%·33%)에서 메인 카피가 읽히는지 봐요. 실제 토스 검색 화면을 재현한 것은 아니에요.' }),
    el('div', { className: 'row' }, ...[0.25, 0.33].map(s => el('div', { className: 'store-card' },
      ...[1, 2, 3].map(n => { const i = el('img', { src: src(state.concept, state.set, n), width: Math.round(636 * s), height: Math.round(1048 * s), alt: '' }); return i; })))),
  );
}
render();
