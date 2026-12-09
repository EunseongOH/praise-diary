/** Plain-language help for the actual features that exist in the current app.
 * No internal schema names, unreleased notifications or operational checklists. */
export function UsageGuideScreen({ hasBackend }: { hasBackend: boolean }) {
  return <article className="usage-guide">
    <header className="page-intro">
      <h1 className="page-title">다정록 이용 안내</h1>
      <p className="description">오늘의 나에게 건넨 다정한 말을 모아두고, 언제든 다시 만나보세요.</p>
    </header>
    <section className="usage-guide__section" aria-labelledby="usage-write">
      <h2 id="usage-write">칭찬 남기기</h2>
      <p>홈에서 ‘칭찬 남기기’를 눌러 오늘의 나에게 하고 싶은 말을 적어주세요. 제목은 선택 사항이고, 무엇을 쓸지 고민될 때는 화면의 질문을 참고할 수 있어요.</p>
      <p>하루에 여러 개를 남겨도 괜찮아요. 작성한 내용은 ‘내가 남긴 칭찬 보기’에서 다시 읽고 수정할 수 있어요.</p>
    </section>
    <section className="usage-guide__section" aria-labelledby="usage-day">
      <h2 id="usage-day">날짜와 하루가 바뀌는 시간</h2>
      <p>기록 날짜는 가입한 달의 1일부터 오늘까지 선택할 수 있어요. 다정록의 날짜 선택은 2026년 12월 1일부터 제공돼요. 미래 날짜에는 기록할 수 없어요.</p>
      <p>잠들기 전의 하루를 더 길게 기록하고 싶다면 설정에서 하루가 바뀌는 시간을 자정부터 오전 4시 사이로 정할 수 있어요. 시간을 선택한 뒤 ‘저장하기’를 눌러야 변경돼요. 이미 남긴 기록의 날짜는 바뀌지 않아요.</p>
    </section>
    <section className="usage-guide__section" aria-labelledby="usage-art">
      <h2 id="usage-art">달마다 자라는 작품</h2>
      <p>칭찬을 남긴 날짜들이 쌓이면 그달의 작품이 조금씩 달라져요. 같은 날 여러 번 기록해도 작품의 작성 일수는 하루로 세어요.</p>
      <p>지난달에 남긴 칭찬도 일기로 보관되지만, 이미 마감된 작품에는 새로 반영되지 않아요. 작품과 지난달의 기록은 도감에서 다시 볼 수 있어요.</p>
    </section>
    <section className="usage-guide__section" aria-labelledby="usage-rediscover">
      <h2 id="usage-rediscover">꺼내보기와 오늘의 마음</h2>
      <p>칭찬일기가 10개 모이면 ‘꺼내보기’가 열려요. 열리고 나면 나중에 기록을 삭제하더라도 다시 잠기지 않아요.</p>
      <p>쪽지 하나를 꺼내 예전의 칭찬을 읽고, 지금 느낀 마음을 덧붙일 수도 있어요. 덧붙인 마음은 원래의 칭찬과 별도로 저장돼요.</p>
    </section>
    <section className="usage-guide__section" aria-labelledby="usage-data">
      <h2 id="usage-data">작성 중인 글과 삭제한 기록</h2>
      <p>작성하다 나간 글은 일정 시간 동안 이어 쓸 수 있어요. 초안을 이어 쓸 수 있는 시간은 마지막 수정 후 12시간이며, 지난 초안은 자동으로 지워져요. ‘칭찬 남기기’를 눌러 저장을 마친 기록과는 달라요.</p>
      {hasBackend
        ? <p>일기 하나를 삭제하면 ‘설정 → 기록 관리 → 최근 삭제한 기록’에서 7일 안에 되살릴 수 있어요. 모든 기록 삭제와 탈퇴는 복구할 수 없으므로 신중하게 선택해 주세요.</p>
        : <p>현재 화면에서는 삭제한 일기를 되살릴 수 없어요. 기록을 삭제하기 전에 내용을 확인해 주세요.</p>}
    </section>
    <section className="usage-guide__section" aria-labelledby="usage-privacy">
      <h2 id="usage-privacy">기록은 누가 볼 수 있나요?</h2>
      <p>다정록은 나에게 쓰는 개인 일기 서비스예요. 다른 이용자가 내 칭찬일기를 찾아보는 공개 기능은 없어요. 개인정보 처리에 관한 자세한 내용은 설정의 ‘개인정보 처리방침’에서 확인할 수 있어요.</p>
    </section>
  </article>;
}
