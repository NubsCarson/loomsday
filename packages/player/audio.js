// Procedural Web Audio SFX synthesizer + ducked ambient bed engine.
// Zero external dependencies or copyright samples; pure Web Audio DSP.

const DEFAULT_SAMPLE_RATE = 48000;

function createPrng(initialSeed = 1337) {
  let seed = initialSeed >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 4294967296) * 2 - 1;
  };
}

function lowPassInPlace(data, alpha) {
  let y = 0;
  for (let i = 0; i < data.length; i++) {
    y += alpha * (data[i] - y);
    data[i] = y;
  }
  return data;
}

function normalizeStereo(L, R, ceiling = 0.94) {
  let peak = 0;
  for (let i = 0; i < L.length; i++) {
    const aL = Math.abs(L[i]);
    const aR = Math.abs(R[i]);
    if (aL > peak) peak = aL;
    if (aR > peak) peak = aR;
  }
  if (peak > ceiling && peak > 0) {
    const g = ceiling / peak;
    for (let i = 0; i < L.length; i++) {
      L[i] *= g;
      R[i] *= g;
    }
  }
}

function makeStereoBuffer(ctx, L, R = L) {
  const buf = ctx.createBuffer(2, L.length, ctx.sampleRate);
  buf.copyToChannel(L, 0);
  buf.copyToChannel(R, 1);
  return buf;
}

function buildBoom(ctx, rnd) {
  const sr = ctx.sampleRate;
  const n = Math.round(1.45 * sr);
  const a = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = 48 + 120 * Math.exp(-t * 18);
    ph += (2 * Math.PI * f) / sr;
    const env = Math.exp(-t * 2.7) * Math.min(1, t * 400);
    let s = Math.sin(ph) * env;
    s += 0.48 * Math.sin(ph * 2.01) * Math.exp(-t * 6.2);
    s = Math.tanh(s * 2.15) * 0.88;
    s += rnd() * Math.exp(-t * 62) * 0.32;
    a[i] = s;
  }
  const out = Float32Array.from(a);
  const taps = [
    [0.031, 0.34],
    [0.047, 0.26],
    [0.071, 0.19],
  ];
  for (const [d, g] of taps) {
    const k = Math.round(d * sr);
    for (let i = k; i < out.length; i++) {
      out[i] += out[i - k] * g * 0.58;
    }
  }
  lowPassInPlace(out, 0.25);
  normalizeStereo(out, out, 0.92);
  return makeStereoBuffer(ctx, out);
}

function buildWhoosh(ctx, rnd, dur = 0.44, up = true) {
  const sr = ctx.sampleRate;
  const n = Math.round(dur * sr);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const env = Math.sin(Math.PI * Math.pow(t, up ? 0.7 : 1.3)) ** 2;
    const cut = 0.02 + 0.24 * (up ? t : 1 - t);
    const noise = rnd();
    y1 += cut * (noise - y1);
    y2 += cut * (y1 - y2);
    const s = (y1 - y2 * 0.6) * env * 1.5;
    const pan = up ? t : 1 - t;
    L[i] = s * (1 - pan * 0.65);
    R[i] = s * (0.35 + pan * 0.65);
  }
  normalizeStereo(L, R, 0.88);
  return makeStereoBuffer(ctx, L, R);
}

function buildBlip(ctx, f0, f1, dur, vol = 0.78) {
  const sr = ctx.sampleRate;
  const n = Math.round(dur * sr);
  const a = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const k = t / dur;
    const f = f0 + (f1 - f0) * Math.min(1, k * 3);
    ph += (2 * Math.PI * f) / sr;
    a[i] = Math.sin(ph) * Math.exp(-t * 18) * Math.min(1, t * 800) * vol;
  }
  normalizeStereo(a, a, 0.88);
  return makeStereoBuffer(ctx, a);
}

function buildClick(ctx, rnd) {
  const sr = ctx.sampleRate;
  const n = Math.round(0.05 * sr);
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    a[i] =
      rnd() * Math.exp(-t * 300) * 0.76 +
      Math.sin(2 * Math.PI * 3200 * t) * Math.exp(-t * 200) * 0.32;
  }
  normalizeStereo(a, a, 0.85);
  return makeStereoBuffer(ctx, a);
}

function buildDing(ctx) {
  const sr = ctx.sampleRate;
  const n = Math.round(1.35 * sr);
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const tone =
      Math.sin(2 * Math.PI * 1318.5 * t) * 0.48 +
      Math.sin(2 * Math.PI * 1975.5 * t) * 0.24 +
      Math.sin(2 * Math.PI * 659.25 * t) * 0.3;
    a[i] = tone * Math.exp(-t * 3.5) * Math.min(1, t * 500);
  }
  normalizeStereo(a, a, 0.88);
  return makeStereoBuffer(ctx, a);
}

function buildKeys(ctx, rnd) {
  const sr = ctx.sampleRate;
  const totalSec = 0.44;
  const n = Math.round(totalSec * sr);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const strikes = [
    { at: 0.0, v: 0, pan: -0.25 },
    { at: 0.082, v: 2, pan: 0.15 },
    { at: 0.168, v: 1, pan: -0.1 },
    { at: 0.255, v: 3, pan: 0.22 },
    { at: 0.335, v: 1, pan: 0.0 },
  ];
  const tapLen = Math.round(0.068 * sr);
  for (const s of strikes) {
    const offset = Math.round(s.at * sr);
    const freq = 1800 + s.v * 350;
    const tap = new Float32Array(tapLen);
    for (let i = 0; i < tapLen; i++) {
      const t = i / sr;
      tap[i] =
        (rnd() * 0.58 + Math.sin(2 * Math.PI * freq * t) * 0.42) *
          Math.exp(-t * (140 + s.v * 20)) +
        Math.sin(2 * Math.PI * 180 * t) * Math.exp(-t * 90) * 0.38;
    }
    lowPassInPlace(tap, 0.55);
    const gL = 0.5 * (1 - s.pan);
    const gR = 0.5 * (1 + s.pan);
    for (let i = 0; i < tapLen; i++) {
      const idx = offset + i;
      if (idx < n) {
        L[idx] += tap[i] * gL * 1.4;
        R[idx] += tap[i] * gR * 1.4;
      }
    }
  }
  normalizeStereo(L, R, 0.86);
  return makeStereoBuffer(ctx, L, R);
}

function buildTapestop(ctx) {
  const sr = ctx.sampleRate;
  const dur = 0.68;
  const n = Math.round(dur * sr);
  const a = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const k = t / dur;
    const f = 420 * Math.pow(1 - k, 2) + 30;
    ph += (2 * Math.PI * f) / sr;
    const saw = ((ph / (2 * Math.PI)) % 1) * 2 - 1;
    a[i] = (saw * 0.48 + Math.sin(ph) * 0.52) * (1 - k) * 0.72;
  }
  lowPassInPlace(a, 0.2);
  normalizeStereo(a, a, 0.88);
  return makeStereoBuffer(ctx, a);
}

function buildAmbientBed(ctx, rnd) {
  const sr = ctx.sampleRate;
  const bpm = 100;
  const beat = 60 / bpm;
  const bars = 4;
  const dur = bars * 4 * beat; // 9.6s seamless 4-bar loop
  const n = Math.round(dur * sr);
  const L = new Float32Array(n);
  const R = new Float32Array(n);

  // Wrap-around adder so tails loop seamlessly without seam pops
  const add = (idx, l, r = l) => {
    const w = ((idx % n) + n) % n;
    L[w] += l;
    R[w] += r;
  };
  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const prog = [
    [57, 60, 64, 67], // Am7
    [53, 57, 60, 64], // Fmaj7
    [48, 52, 55, 59], // Cmaj7
    [55, 59, 62, 65], // G7
  ];
  const bass = [45, 41, 36, 43];

  for (let bar = 0; bar < bars; bar++) {
    const t0 = bar * 4 * beat;
    const chord = prog[bar % 4];

    // Warm electric-piano chords on beat 1 and the "and" of 2
    for (const [off, len] of [
      [0, 1.7],
      [1.5, 2.3],
    ]) {
      const s0 = Math.round((t0 + off * beat) * sr);
      const count = Math.round(len * beat * sr);
      for (const m of chord) {
        const f = midi(m + 12);
        const panL = m % 2 ? 0.82 : 1.0;
        const panR = m % 2 ? 1.0 : 0.82;
        for (let i = 0; i < count; i++) {
          const t = i / sr;
          const env = Math.min(1, t * 50) * Math.exp(-t * 1.45);
          const v =
            (Math.sin(2 * Math.PI * f * t) +
              0.22 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t * 4)) *
            env *
            0.055 *
            (1 + 0.12 * Math.sin(2 * Math.PI * 4.5 * t));
          add(s0 + i, v * panL, v * panR);
        }
      }
    }

    // Soft sub bass pulse
    for (const off of [0, 2.5]) {
      const s0 = Math.round((t0 + off * beat) * sr);
      const count = Math.round(1.35 * beat * sr);
      const f = midi(bass[bar % 4]);
      for (let i = 0; i < count; i++) {
        const t = i / sr;
        const v =
          Math.sin(2 * Math.PI * f * t) *
          Math.min(1, t * 70) *
          Math.exp(-t * 1.85) *
          0.19;
        add(s0 + i, v);
      }
    }

    // Subtle lo-fi pulse percussion
    for (let b = 0; b < 4; b++) {
      const tb = t0 + b * beat;
      // Soft kick on 1 and 3 (+ occasional ghost on 2.75)
      const kicks = b % 2 === 0 ? [0] : bar % 2 === 1 ? [0.75] : [];
      for (const k of kicks) {
        const s0 = Math.round((tb + k * beat) * sr);
        const count = Math.round(0.32 * sr);
        let ph = 0;
        for (let i = 0; i < count; i++) {
          const t = i / sr;
          ph += (2 * Math.PI * (45 + 85 * Math.exp(-t * 30))) / sr;
          add(s0 + i, Math.sin(ph) * Math.exp(-t * 9.5) * 0.34);
        }
      }
      // Muted rim tap on 2 and 4
      if (b % 2 === 1) {
        const s0 = Math.round(tb * sr);
        const count = Math.round(0.15 * sr);
        let y = 0;
        for (let i = 0; i < count; i++) {
          const t = i / sr;
          y += 0.32 * (rnd() - y);
          const v =
            (y * 0.8 + Math.sin(2 * Math.PI * 190 * t) * 0.35) *
            Math.exp(-t * 24) *
            0.14;
          add(s0 + i, v);
        }
      }
      // Subtle swung 8th hats
      for (const h of [0, 0.56]) {
        const s0 = Math.round((tb + h * beat) * sr);
        const count = Math.round(0.045 * sr);
        let prev = 0;
        for (let i = 0; i < count; i++) {
          const t = i / sr;
          const noise = rnd();
          const hp = noise - prev;
          prev = noise;
          const decay = Math.exp(-t * 95);
          add(
            s0 + i,
            hp * decay * (h ? 0.032 : 0.052),
            hp * decay * (h ? 0.048 : 0.038)
          );
        }
      }
    }
  }

  // Faint analog air
  let air = 0;
  for (let i = 0; i < n; i++) {
    air += 0.04 * (rnd() - air);
    L[i] += air * 0.012;
    R[i] += air * 0.012;
  }

  lowPassInPlace(L, 0.52);
  lowPassInPlace(R, 0.52);
  normalizeStereo(L, R, 0.78);
  return makeStereoBuffer(ctx, L, R);
}

const SFX_GAINS = {
  boom: 0.44,
  whoosh: 0.36,
  whoosh2: 0.34,
  pop: 0.38,
  send: 0.34,
  click: 0.42,
  ding: 0.38,
  keys: 0.44,
  tapestop: 0.38,
};

const SFX_DUCK_SECONDS = {
  boom: 0.85,
  whoosh: 0.45,
  whoosh2: 0.5,
  pop: 0.3,
  send: 0.3,
  click: 0.16,
  ding: 0.75,
  keys: 0.45,
  tapestop: 0.65,
};

const VOICE_DUCK_GAIN = 0.316; // -10 dB bed ducking while voice is speaking

const PREFERRED_BROWSER_VOICES = [
  /microsoft\s+andrew\s+online/i,
  /microsoft\s+andrew/i,
  /microsoft\s+brian\s+online/i,
  /microsoft\s+brian/i,
  /microsoft\s+steffan/i,
  /microsoft\s+emma/i,
  /microsoft\s+guy/i,
  /google\s+us\s+english/i,
  /samantha/i,
  /daniel/i,
  /alex/i,
];

function pickBrowserVoice() {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  let voices = [];
  try {
    voices = window.speechSynthesis.getVoices() || [];
  } catch {
    return null;
  }
  if (!voices.length) return null;
  for (const pattern of PREFERRED_BROWSER_VOICES) {
    const match = voices.find((v) => pattern.test(v.name || ''));
    if (match) return match;
  }
  return (
    voices.find((v) => /^en[-_]US/i.test(v.lang || '') && /natural|online|neural/i.test(v.name || '')) ||
    voices.find((v) => /^en[-_]US/i.test(v.lang || '')) ||
    voices.find((v) => /^en/i.test(v.lang || '')) ||
    voices[0] ||
    null
  );
}

export function createAudioEngine() {
  let ctx = null;
  let masterGain = null;
  let compressor = null;
  let sfxBus = null;
  let voiceGain = null;
  let bedFilter = null;
  let bedDuckGain = null;
  let bedVolumeGain = null;
  let mediaDest = null;
  let keepAliveOsc = null;
  let bedSource = null;
  let activeVoiceSource = null;
  let activeUtterance = null;
  let voiceToken = 0;
  let voiceSpeaking = false;
  let voiceEnabled = true;
  let bedActive = false;
  let muted = false;
  let destroyed = false;
  const buffers = new Map();

  function getAudioContextCtor() {
    if (typeof window === 'undefined') return null;
    return window.AudioContext || window.webkitAudioContext || null;
  }

  function ensureContext() {
    if (destroyed) return null;
    if (ctx) return ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;

    try {
      ctx = new Ctor({ sampleRate: DEFAULT_SAMPLE_RATE });
    } catch {
      try {
        ctx = new Ctor();
      } catch {
        return null;
      }
    }

    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 14;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.18;

    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.9;

    sfxBus = ctx.createGain();
    sfxBus.gain.value = 1.0;

    voiceGain = ctx.createGain();
    voiceGain.gain.value = voiceEnabled ? 1.06 : 0;

    bedFilter = ctx.createBiquadFilter();
    bedFilter.type = 'lowpass';
    bedFilter.frequency.value = 1650;
    bedFilter.Q.value = 0.7;

    bedDuckGain = ctx.createGain();
    bedDuckGain.gain.value = 1.0;

    bedVolumeGain = ctx.createGain();
    bedVolumeGain.gain.value = 0.0001;

    bedFilter.connect(bedDuckGain);
    bedDuckGain.connect(bedVolumeGain);
    bedVolumeGain.connect(masterGain);

    sfxBus.connect(masterGain);
    voiceGain.connect(masterGain);
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    // Pre-synthesize deterministic buffers once
    const rnd = createPrng(1337);
    buffers.set('boom', buildBoom(ctx, rnd));
    buffers.set('whoosh', buildWhoosh(ctx, rnd, 0.44, true));
    buffers.set('whoosh2', buildWhoosh(ctx, rnd, 0.56, false));
    buffers.set('pop', buildBlip(ctx, 520, 880, 0.24, 0.8));
    buffers.set('send', buildBlip(ctx, 880, 1380, 0.28, 0.65));
    buffers.set('click', buildClick(ctx, rnd));
    buffers.set('ding', buildDing(ctx));
    buffers.set('keys', buildKeys(ctx, rnd));
    buffers.set('tapestop', buildTapestop(ctx));
    buffers.set('bed', buildAmbientBed(ctx, rnd));

    return ctx;
  }

  function ensureMediaDestination() {
    const ac = ensureContext();
    if (!ac || typeof ac.createMediaStreamDestination !== 'function') {
      return null;
    }
    if (!mediaDest) {
      mediaDest = ac.createMediaStreamDestination();
      compressor.connect(mediaDest);

      // Inaudible steady carrier prevents Chromium MediaRecorder audio-track stalls
      try {
        const silentGain = ac.createGain();
        silentGain.gain.value = 0.00001;
        const src = ac.createConstantSource
          ? ac.createConstantSource()
          : ac.createOscillator();
        if (src.offset) {
          src.offset.value = 0;
        }
        src.connect(silentGain);
        silentGain.connect(mediaDest);
        src.start();
        keepAliveOsc = src;
      } catch {
        // Optional safeguard; ignore if unsupported
      }
    }
    return mediaDest;
  }

  function unlock() {
    const ac = ensureContext();
    if (!ac) return Promise.resolve(false);
    if (ac.state === 'suspended' && typeof ac.resume === 'function') {
      return ac
        .resume()
        .then(() => ac.state === 'running')
        .catch(() => false);
    }
    return Promise.resolve(ac.state === 'running');
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (muted && typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
      activeUtterance = null;
    }
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    try {
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(masterGain.gain.value, now);
      masterGain.gain.linearRampToValueAtTime(muted ? 0 : 0.9, now + 0.04);
    } catch {
      masterGain.gain.value = muted ? 0 : 0.9;
    }
  }

  function isMuted() {
    return muted;
  }

  function setVoiceEnabled(enabled) {
    voiceEnabled = Boolean(enabled);
    if (!voiceEnabled) {
      stopVoice();
    }
    if (ctx && voiceGain) {
      const now = ctx.currentTime;
      try {
        voiceGain.gain.cancelScheduledValues(now);
        voiceGain.gain.setValueAtTime(voiceGain.gain.value, now);
        voiceGain.gain.linearRampToValueAtTime(voiceEnabled ? 1.06 : 0, now + 0.04);
      } catch {
        voiceGain.gain.value = voiceEnabled ? 1.06 : 0;
      }
    }
  }

  function isVoiceEnabled() {
    return voiceEnabled;
  }

  function engageVoiceDuck() {
    voiceSpeaking = true;
    if (!ctx || !bedDuckGain) return;
    const now = ctx.currentTime;
    try {
      bedDuckGain.gain.cancelScheduledValues(now);
      bedDuckGain.gain.setValueAtTime(Math.max(0.1, bedDuckGain.gain.value), now);
      bedDuckGain.gain.linearRampToValueAtTime(VOICE_DUCK_GAIN, now + 0.06);
    } catch {
      bedDuckGain.gain.value = VOICE_DUCK_GAIN;
    }
  }

  function releaseVoiceDuck() {
    voiceSpeaking = false;
    if (!ctx || !bedDuckGain) return;
    const now = ctx.currentTime;
    try {
      bedDuckGain.gain.cancelScheduledValues(now);
      bedDuckGain.gain.setValueAtTime(Math.max(0.1, bedDuckGain.gain.value), now);
      bedDuckGain.gain.linearRampToValueAtTime(1.0, now + 0.36);
    } catch {
      bedDuckGain.gain.value = 1.0;
    }
  }

  function duckBed(holdSec = 0.45) {
    if (!ctx || !bedDuckGain || !bedActive) return;
    // Keep bed smoothly ducked at -10 dB whenever a voiceover is active
    if (voiceSpeaking) return;
    const now = ctx.currentTime;
    try {
      bedDuckGain.gain.cancelScheduledValues(now);
      bedDuckGain.gain.setValueAtTime(
        Math.max(0.1, bedDuckGain.gain.value),
        now
      );
      bedDuckGain.gain.linearRampToValueAtTime(0.36, now + 0.045);
      bedDuckGain.gain.setValueAtTime(0.36, now + Math.max(0.1, holdSec * 0.55));
      bedDuckGain.gain.linearRampToValueAtTime(1.0, now + holdSec + 0.35);
    } catch {
      // Ignore audio automation race
    }
  }

  function decodeAudio(arrayBuffer) {
    if (destroyed || !arrayBuffer) return Promise.resolve(null);
    const ac = ensureContext();
    if (!ac || typeof ac.decodeAudioData !== 'function') {
      return Promise.resolve(null);
    }
    let copy;
    try {
      copy = arrayBuffer.slice(0);
    } catch {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        resolve(val || null);
      };
      try {
        const maybePromise = ac.decodeAudioData(
          copy,
          (decoded) => done(decoded),
          () => done(null)
        );
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then((decoded) => done(decoded), () => done(null));
        }
      } catch {
        done(null);
      }
    });
  }

  function stopVoice() {
    voiceToken += 1;
    if (activeVoiceSource) {
      const src = activeVoiceSource;
      activeVoiceSource = null;
      try {
        src.onended = null;
        src.stop();
      } catch {
        // Already ended
      }
      try {
        src.disconnect();
      } catch {
        // Ignore
      }
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    activeUtterance = null;
    if (voiceSpeaking) {
      releaseVoiceDuck();
    }
  }

  function playVoiceBuffer(buffer, opts = {}) {
    const offset = Math.max(0, Number(opts?.offset) || 0);
    const onEnded = typeof opts?.onEnded === 'function' ? opts.onEnded : null;
    stopVoice();
    if (destroyed || !voiceEnabled || !buffer) return false;
    const ac = ensureContext();
    if (!ac) return false;
    if (ac.state === 'suspended') {
      ac.resume().catch(() => {});
    }

    const dur = Number(buffer.duration) || 0;
    if (dur <= 0.04 || offset >= dur - 0.04) {
      if (onEnded) onEnded();
      return false;
    }

    const src = ac.createBufferSource();
    src.buffer = buffer;
    src.connect(voiceGain);

    const token = voiceToken;
    activeVoiceSource = src;
    engageVoiceDuck();

    src.onended = () => {
      if (token !== voiceToken) return;
      activeVoiceSource = null;
      releaseVoiceDuck();
      if (onEnded) {
        try {
          onEnded();
        } catch {
          // Guard listener errors
        }
      }
    };

    try {
      src.start(0, offset);
      return true;
    } catch {
      if (token === voiceToken) {
        activeVoiceSource = null;
        releaseVoiceDuck();
      }
      return false;
    }
  }

  function speakBrowserFallback(text, opts = {}) {
    const onEnded = typeof opts?.onEnded === 'function' ? opts.onEnded : null;
    stopVoice();
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (
      destroyed ||
      muted ||
      !voiceEnabled ||
      !clean ||
      typeof window === 'undefined' ||
      !window.speechSynthesis ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return false;
    }

    const token = voiceToken;
    try {
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = 'en-US';
      utter.rate = 1.03;
      utter.pitch = 1.0;
      utter.volume = 1.0;
      const chosen = pickBrowserVoice();
      if (chosen) utter.voice = chosen;

      const finish = () => {
        if (token !== voiceToken) return;
        activeUtterance = null;
        releaseVoiceDuck();
        if (onEnded) {
          try {
            onEnded();
          } catch {
            // Guard listener errors
          }
        }
      };

      utter.onend = finish;
      utter.onerror = finish;
      activeUtterance = utter;
      engageVoiceDuck();
      window.speechSynthesis.speak(utter);
      return true;
    } catch {
      if (token === voiceToken) {
        activeUtterance = null;
        releaseVoiceDuck();
      }
      return false;
    }
  }

  function normalizeKind(kind) {
    if (!kind || kind === 'none' || kind === 'silent') return null;
    const key = String(kind).toLowerCase().trim();
    if (buffers.has(key)) return key;
    if (key.startsWith('key') || key === 'type' || key === 'typing') return 'keys';
    if (key.includes('whoosh') || key.includes('swoosh') || key.includes('slide')) {
      return 'whoosh';
    }
    if (key.includes('boom') || key.includes('impact') || key.includes('drop')) {
      return 'boom';
    }
    if (key.includes('tape') || key.includes('stop') || key.includes('rewind')) {
      return 'tapestop';
    }
    if (key.includes('ding') || key.includes('chime') || key.includes('bell')) {
      return 'ding';
    }
    if (key.includes('click') || key.includes('tick') || key.includes('snap')) {
      return 'click';
    }
    if (key.includes('pop') || key.includes('blip') || key.includes('ping')) {
      return 'pop';
    }
    return 'pop';
  }

  function playSfx(kind) {
    if (destroyed || muted) return;
    const ac = ensureContext();
    if (!ac) return;
    if (ac.state === 'suspended') {
      ac.resume().catch(() => {});
    }
    const resolved = normalizeKind(kind);
    if (!resolved) return;
    const buf = buffers.get(resolved);
    if (!buf) return;

    const src = ac.createBufferSource();
    src.buffer = buf;

    const g = ac.createGain();
    g.gain.value = SFX_GAINS[resolved] ?? 0.36;

    src.connect(g);
    g.connect(sfxBus);

    duckBed(SFX_DUCK_SECONDS[resolved] ?? 0.4);
    try {
      src.start();
    } catch {
      // Ignore if context is closing
    }
  }

  function startBed() {
    if (destroyed) return;
    const ac = ensureContext();
    if (!ac) return;
    if (ac.state === 'suspended') {
      ac.resume().catch(() => {});
    }
    if (bedActive && bedSource) return;

    const buf = buffers.get('bed');
    if (!buf) return;

    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(bedFilter);

    const now = ac.currentTime;
    try {
      bedVolumeGain.gain.cancelScheduledValues(now);
      bedVolumeGain.gain.setValueAtTime(0.0001, now);
      bedVolumeGain.gain.linearRampToValueAtTime(0.17, now + 0.55);
      src.start(now);
    } catch {
      return;
    }

    bedSource = src;
    bedActive = true;
  }

  function stopBed() {
    if (!ctx || !bedSource || !bedActive) {
      bedActive = false;
      bedSource = null;
      return;
    }
    const src = bedSource;
    bedSource = null;
    bedActive = false;

    const now = ctx.currentTime;
    try {
      bedVolumeGain.gain.cancelScheduledValues(now);
      bedVolumeGain.gain.setValueAtTime(bedVolumeGain.gain.value, now);
      bedVolumeGain.gain.linearRampToValueAtTime(0.0001, now + 0.22);
      src.stop(now + 0.25);
    } catch {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
    }
  }

  function getMediaStream() {
    const dest = ensureMediaDestination();
    return dest ? dest.stream : null;
  }

  function destroy() {
    destroyed = true;
    stopVoice();
    stopBed();
    if (keepAliveOsc) {
      try {
        keepAliveOsc.stop();
      } catch {
        // Ignore
      }
      keepAliveOsc = null;
    }
    if (ctx && typeof ctx.close === 'function') {
      ctx.close().catch(() => {});
    }
    ctx = null;
    buffers.clear();
  }

  return {
    unlock,
    setMuted,
    isMuted,
    setVoiceEnabled,
    isVoiceEnabled,
    decodeAudio,
    playVoiceBuffer,
    stopVoice,
    speakBrowserFallback,
    playSfx,
    startBed,
    stopBed,
    getMediaStream,
    duckBed,
    destroy,
  };
}
