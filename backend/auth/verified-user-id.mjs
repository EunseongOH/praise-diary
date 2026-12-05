export async function deriveAppUserId({verifiedSubject, appId, secretPepper}) {
  // Only call after server-to-server Toss mTLS exchange, never on client-supplied key.
  if (typeof verifiedSubject !== 'string' || !verifiedSubject ||
      typeof appId !== 'string' || !appId ||
      typeof secretPepper !== 'string' || secretPepper.length < 32) {
    throw Error('Verified subject, app scope and strong server secret required');
  }
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secretPepper),
    {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  const value = new TextEncoder().encode('dajeongrok:v1:toss-anonymous:'+appId+':'+verifiedSubject);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, value));
  return 'u_'+Array.from(bytes, n=>n.toString(16).padStart(2,'0')).join('');
}

/** Someone who closed their account and starts again gets a new user ID (the next generation), so a token from before,
 * still valid for up to an hour, can never reach the new diaries. Generation 0 is the original ID: existing users keep it.
 * The server keeps the generation in authGenerations/{base uid}; no client can read or change it. */
export const generationUid = (base, generation) => generation > 0 ? `${base}_g${generation}` : base;
export function generationOf(uid) {
  const found = /^(.+)_g([1-9]\d*)$/.exec(uid);
  return found ? { base: found[1], generation: Number(found[2]) } : { base: uid, generation: 0 };
}
