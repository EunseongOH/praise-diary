// Local-only startup coordinator. No auth/analytics/remote calls on the first-save critical path.
// The UI renders independently, then calls prepareLocal without awaiting it.
export function createFirstVisit(openFlow) {
  let ready;
  function prepareLocal() {
    if (!ready) {
      const attempt = Promise.resolve().then(openFlow).then(async flow => {
        await flow.open();
        return flow;
      });
      ready = attempt;
      // A failed initialization must not poison future saves or produce an unhandled rejection.
      void attempt.catch(() => { if (ready === attempt) ready = undefined; });
    }
    return ready;
  }
  return {
    prepareLocal,
    async current() { return (await prepareLocal()).open(); },
    async save(record) { return (await prepareLocal()).save(record); },
    async artworkConfirmed() { return (await prepareLocal()).markArtworkSeen(); },
    async dismissLink() { return (await prepareLocal()).dismissLink(); }
  };
}
