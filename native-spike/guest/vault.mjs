// Experimental local-only first-record vault. Not a native storage plugin or authentication service.
// raw.read(): string|null; raw.compareAndSwap(expected, next): boolean (durable and atomic).
// The native implementation must supply a non-exportable or platform-protected AES key.
// Never store the key in the same file as the ciphertext, Preferences or localStorage.
const context = new TextEncoder().encode('dajeongrok:guest-first-record:v1');
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const bytes = text => Uint8Array.from(atob(text), char => char.charCodeAt(0));

export function encryptedVault(raw, key) {
  if (!raw || typeof raw.read !== 'function' || typeof raw.compareAndSwap !== 'function' ||
      key?.algorithm?.name !== 'AES-GCM' || key.algorithm.length !== 256 || key.extractable ||
      !key.usages.includes('encrypt') || !key.usages.includes('decrypt')) throw Error('invalid_vault_config');
  return {
    async read() {
      const token = await raw.read();
      if (token === null) return { token, value: null };
      try {
        const envelope = JSON.parse(token);
        if (envelope.v !== 1 || typeof envelope.iv !== 'string' || typeof envelope.ct !== 'string') throw Error();
        const iv = bytes(envelope.iv);
        if (iv.length !== 12) throw Error();
        const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: context, tagLength: 128 }, key, bytes(envelope.ct));
        return { token, value: JSON.parse(dec.decode(clear)) };
      } catch { throw Error('vault_unreadable'); } // fail closed; never replace unreadable data with empty state
    },
    async compareAndSwap(token, value) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const clear = enc.encode(JSON.stringify(value));
      if (clear.byteLength > 100_000) throw Error('vault_record_too_large');
      const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: context, tagLength: 128 }, key, clear);
      // encode in chunks to avoid argument limits for large UTF-8 records.
      const ct = new Uint8Array(cipher);
      let binary = '';
      for (let i=0;i<ct.length;i+=8192) binary += String.fromCharCode(...ct.subarray(i,i+8192));
      return raw.compareAndSwap(token, JSON.stringify({ v: 1, iv: b64(iv), ct: btoa(binary) }));
    }
  };
}
