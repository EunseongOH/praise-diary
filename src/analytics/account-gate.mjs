/** Holds events in memory until the server has answered for THIS account, then sends them in order or drops them.
 * No answer, or an answer without the field, means nothing is sent: an account whose statistics were stopped on
 * request (userLifecycle.analyticsStopped) sends nothing at all, including the first event of a launch. */
export function createAccountGate(send, limit = 50) {
  let open; // undefined = not known yet
  let held = [];
  return {
    push(event) {
      if (open) send(event);
      else if (open === undefined && held.length < limit) held.push(event);
    },
    decide(allowed) {
      open = allowed === true;
      const waiting = held;
      held = [];
      if (open) waiting.forEach(send);
    },
  };
}
