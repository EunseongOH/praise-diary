/** Runs a Fetch-style handler (Request -> Response) inside Cloud Functions' Express-style (req, res).
 * The handler is created on the first request, when the secrets are available. A startup failure answers 503 and logs
 * only our own fixed config codes: other messages can quote a key, a certificate or a diary, so they are never logged.
 */
const FIXED_CODE = /^(auth_config_\w+|config_\w+|backend_config)$/;

export function serveFetch(getHandler, log = console.error) {
  return async (req, res) => {
    let response;
    try {
      const handler = getHandler();
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : String(value));
      }
      const body = req.method === 'GET' || req.method === 'HEAD' || !req.rawBody?.length ? undefined : req.rawBody;
      response = await handler(new Request(new URL(req.originalUrl ?? req.url, 'https://function.invalid'),
        { method: req.method, headers, ...(body ? { body } : {}) }));
    } catch (error) {
      const code = error?.code ?? error?.message;
      if (typeof code === 'string' && FIXED_CODE.test(code)) log(`startup failed: ${code}`);
      response = new Response(JSON.stringify({ error: 'unavailable' }), { status: 503,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    res.status(response.status);
    response.headers.forEach((value, name) => res.setHeader(name, value));
    res.send(Buffer.from(await response.arrayBuffer()));
  };
}
