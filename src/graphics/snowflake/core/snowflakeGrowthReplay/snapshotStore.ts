/**
 * Gate 3E — snapshot memo + worker queue (dev page only). A prefix is computed once (memo by its input signature, in
 * memory only). `request` = in the worker (no main-thread stall); `get` = synchronous main-thread fallback (counted, it IS
 * a long frame — reported, never hidden). Before the save only prefixes of the CURRENT entries are requested: the 15th
 * date's state cannot exist before its save.
 */
import type { Entry } from '../multiHelix/engine';
import { buildSnap, sigOf, type Snap, type SnapOpts } from './snapshots';
import type { SnapRequest } from './snapshotWorker';

export type StoreStats = { workerBuilds: number; syncBuilds: number; workerMs: number[]; syncMs: number[] };

export class SnapshotStore {
  private memo = new Map<string, Snap>();
  private waiting = new Map<string, Promise<Snap>>();
  private done = new Map<number, { resolve: (s: Snap) => void; reject: (reason: Error) => void }>();
  private worker: Worker | null = null;
  private seq = 0;
  stats: StoreStats = { workerBuilds: 0, syncBuilds: 0, workerMs: [], syncMs: [] };
  constructor(private useWorker = true) {}
  /** the worker is created on first use (StrictMode-safe) and closed once the post-save snapshots are in (closeWhenIdle) */
  private ensure() {
    if (this.worker || !this.useWorker || typeof Worker === 'undefined') return this.worker;
    try {
      this.worker = new Worker(new URL('./snapshotWorker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (ev: MessageEvent<{ id: number; snap: Snap; ms: number }>) => {
        if (!ev.data?.snap?.sig || !Number.isSafeInteger(ev.data.id)) { this.disableWorker(); return; }
        const { id, ms } = ev.data;
        const pending = this.done.get(id);
        if (!pending) return; // A timed-out or cancelled worker must not repopulate a cleared cache.
        const snap = this.memo.get(ev.data.snap.sig) ?? ev.data.snap;
        this.memo.set(snap.sig, snap);
        this.stats.workerBuilds++; this.stats.workerMs.push(ms);
        this.done.delete(id);
        pending.resolve(snap);
        if (this.closing && !this.done.size) this.dispose();
      };
      // Failed module imports and worker exceptions can occur without sending a reply.
      this.worker.onerror = () => this.disableWorker();
      this.worker.onmessageerror = () => this.disableWorker();
    } catch { this.disableWorker(); }
    return this.worker;
  }
  private closing = false;
  /** Stop a failed or stalled worker and reject every pending request immediately.
   * The caller retries the exact same calculation on the main thread. */
  disableWorker() {
    this.useWorker = false;
    const worker = this.worker;
    this.worker = null;
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      worker.terminate();
    }
    const pending = [...this.done.values()];
    this.done.clear();
    this.waiting.clear();
    for (const p of pending) p.reject(new Error('snowflake_worker_unavailable'));
  }
  get alive() { return !!this.worker; }
  closeWhenIdle() { this.closing = true; if (!this.done.size) this.dispose(); }
  peek(P: Entry[], o: SnapOpts) { return this.memo.get(sigOf(P, o)); }
  /** synchronous (main thread) — only when a snapshot is needed NOW and the worker has not delivered it */
  get(P: Entry[], k: number, date: string, o: SnapOpts) {
    const sig = sigOf(P, o);
    const hit = this.memo.get(sig);
    if (hit) return hit;
    const t0 = performance.now();
    const s = buildSnap(P, k, date, o);
    this.stats.syncBuilds++; this.stats.syncMs.push(performance.now() - t0);
    this.memo.set(sig, s);
    return s;
  }
  request(P: Entry[], k: number, date: string, o: SnapOpts): Promise<Snap> {
    const sig = sigOf(P, o);
    const hit = this.memo.get(sig);
    if (hit) return Promise.resolve(hit);
    const w = this.waiting.get(sig);
    if (w) return w;
    this.closing = false;
    const wk = this.ensure();
    const p = wk
      ? new Promise<Snap>((resolve, reject) => {
          const id = ++this.seq;
          this.done.set(id, { resolve, reject });
          try { wk.postMessage({ id, k, date, P, o } satisfies SnapRequest); }
          catch { this.disableWorker(); }
        })
      : new Promise<Snap>((resolve, reject) => setTimeout(() => {
          try { resolve(this.get(P, k, date, o)); } catch (error) { reject(error); }
        }, 0));
    this.waiting.set(sig, p);
    // Rejected requests must not poison later retries.
    void p.then(() => { if (this.waiting.get(sig) === p) this.waiting.delete(sig); },
      () => { if (this.waiting.get(sig) === p) this.waiting.delete(sig); });
    return p;
  }
  dispose() {
    const worker = this.worker;
    this.worker = null;
    worker?.terminate();
    if (this.done.size) {
      const pending = [...this.done.values()];
      this.done.clear();
      this.waiting.clear();
      for (const p of pending) p.reject(new Error('snowflake_worker_disposed'));
    }
    this.closing = false;
  }
}
