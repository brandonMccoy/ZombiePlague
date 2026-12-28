// Runs in the page before the game does. The clock runs as usual while the game loads. After `freeze`, time only moves when a frame is asked for,
// and sound is collected instead of played. Grown out of tools/trailer/clock.js, for the build that reads its levels from packs.
(() => {
  const RATE = 48000, LENGTH = 130, native = requestAnimationFrame.bind(window), realNow = performance.now.bind(performance), realDate = Date.now.bind(Date), realRandom = Math.random;
  let frozen = false, now = 0, heard = 0, queue = [], context = null, decoded = realNow(), seed = 1, date = 0;
  window.requestAnimationFrame = (f) => { if (frozen) return queue.push(f); return native((t) => (frozen ? queue.push(f) : f(t))); };
  performance.now = () => (frozen ? now : realNow());
  Date.now = () => (frozen ? date : realDate());
  Math.random = () => { if (!frozen) return realRandom(); seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const decode = BaseAudioContext.prototype.decodeAudioData;
  let pending = 0;
  BaseAudioContext.prototype.decodeAudioData = function (...a) { pending++; decoded = realNow(); return decode.apply(this, a).finally(() => { pending--; decoded = realNow(); }); };
  window.AudioContext = class extends OfflineAudioContext {
    constructor() { super(2, RATE * LENGTH, RATE); context = this; }
    get currentTime() { return heard; }
    get state() { return 'running'; }
    resume() { return Promise.resolve(); }
  };
  const proto = AudioScheduledSourceNode.prototype, bproto = AudioBufferSourceNode.prototype, start = bproto.start, stop = proto.stop;
  bproto.start = function (when, ...rest) { return start.call(this, when ?? heard, ...rest); };
  proto.stop = function (when) { try { return stop.call(this, when ?? heard); } catch { /* Never started. */ } };
  const value = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value');
  Object.defineProperty(AudioParam.prototype, 'value', { get: value.get, set(v) { if (context && heard > 0) this.setValueAtTime(v, heard); else value.set.call(this, v); } });
  const ages = new WeakMap();
  window.__film = {
    quiet: () => pending === 0 && realNow() - decoded > 2500,
    freeze(n) { frozen = true; now = Math.max(now, realNow()); date = n; seed = n; heard = 0; },
    set date(n) { date = n; seed = n; },
    /** One frame of the game. A hair under a sixtieth, or rounding would make the game take two steps. */
    tick() { now += 16.6; const due = queue; queue = []; for (const f of due) f(now); },
    get heard() { return heard; }, set heard(v) { heard = v; },
    animate() {
      for (const a of document.getAnimations()) {
        const age = (ages.get(a) ?? -1000 / 60) + 1000 / 60;
        ages.set(a, age);
        if (age >= a.effect.getComputedTiming().endTime) a.finish(); else { a.pause(); a.currentTime = age; }
      }
    },
    async shown() { await new Promise(native); await new Promise(native); },
    async sound(seconds) {
      const b = await context.startRendering(), n = Math.min(b.length, Math.round(seconds * RATE)), l = b.getChannelData(0), r = b.getChannelData(1), both = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { both[i * 2] = l[i]; both[i * 2 + 1] = r[i]; }
      const bytes = new Uint8Array(both.buffer);
      for (let i = 0; i < bytes.length; i += 30000) saveSound(btoa(String.fromCharCode(...bytes.subarray(i, i + 30000))));
    },
  };
})();
