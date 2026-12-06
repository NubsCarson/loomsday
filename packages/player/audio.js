// Procedural Web Audio SFX synthesizer + broadcast vocal bus + ducked ambient bed engine.
// Zero external dependencies or copyright samples; pure Web Audio DSP.

const DEFAULT_SAMPLE_RATE = 48000;

export const TTS_ENGINES = Object.freeze({
  qwen3: Object.freeze({
    id: 'qwen3',
    label: 'Voice: Studio GPU',
    neural: true,
  }),
  'cloudflare-aura-2': Object.freeze({
    id: 'cloudflare-aura-2',
    label: 'Voice: Studio AI',
    neural: true,
  }),
  kokoro: Object.freeze({
    id: 'kokoro',
    label: 'Voice: Studio Neural',
    neural: true,
  }),
  'edge-tts': Object.freeze({
    id: 'edge-tts',
    label: 'Voice: Studio Neural',
    neural: true,
  }),
  sapi: Object.freeze({
    id: 'sapi',
    label: 'Voice: Local',
    neural: false,
  }),
  'browser-speech': Object.freeze({
    id: 'browser-speech',
    label: 'Voice: Browser',
    neural: false,
  }),
});

/**
 * Normalize an X-TTS-Engine header or status engine string into a canonical engine ID.
 * Recognizes qwen3, cloudflare-aura-2, kokoro, edge-tts, sapi, and browser-speech.
 * @param {string | null | undefined} raw
 * @returns {'qwen3' | 'cloudflare-aura-2' | 'kokoro' | 'edge-tts' | 'sapi' | 'browser-speech'}
 */
export function normalizeTtsEngine(raw) {
  const key = String(raw || '').trim().toLowerCase();
  if (!key) return 'edge-tts';
  if (TTS_ENGINES[key]) return key;
  if (key.includes('aura') || key.includes('cloudflare')) return 'cloudflare-aura-2';
  if (key.includes('kokoro')) return 'kokoro';
  if (key.includes('qwen')) return 'qwen3';
  if (key.includes('edge')) return 'edge-tts';
  if (key.includes('sapi')) return 'sapi';
  if (key.includes('browser') || key.includes('speech')) return 'browser-speech';
  return 'edge-tts';
}

/**
 * Return the studio UI badge label for a canonical TTS engine ID.
 * @param {string | null | undefined} engine
 */
export function getTtsEngineLabel(engine) {
  const canonical = normalizeTtsEngine(engine);
  return TTS_ENGINES[canonical]?.label || 'Voice: Studio Neural';
}

/**
 * Parse X-TTS-Engine, X-TTS-Cache, and X-TTS-Voice headers from a fetch Response Headers object
 * or plain header dictionary.
 * @param {Headers | Record<string, string> | null | undefined} headers
 */
export function parseTtsResponseHeaders(headers) {
  const read = (name) => {
    if (!headers) return '';
    if (typeof headers.get === 'function') {
      return headers.get(name) || headers.get(name.toLowerCase()) || '';
    }
    const target = name.toLowerCase();
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === target) return String(v || '');
    }
    return '';
  };
  const rawEngine = read('x-tts-engine');
  const rawCache = read('x-tts-cache').trim().toUpperCase();
  const rawVoice = read('x-tts-voice').trim().toLowerCase();
  return {
    engine: rawEngine ? normalizeTtsEngine(rawEngine) : 'edge-tts',
    cache: rawCache === 'HIT' ? 'HIT' : rawCache === 'MISS' ? 'MISS' : '',
    voice: rawVoice || '',
  };
}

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

const BED_VOICE_DUCK_GAIN = Math.pow(10, -12 / 20); // -12 dB ambient bed ducking while voice plays
const SFX_VOICE_DUCK_GAIN = Math.pow(10, -14 / 20); // -14 dB procedural SFX ducking while voice plays

const BROWSER_VOICE_ALIASES = Object.freeze({
  guy: 'andrew',
  steffan: 'brian',
});

const BROWSER_VOICE_PERSONA_PATTERNS = Object.freeze({
  andrew: [/andrew/i, /guy/i, /christopher/i, /google\s+us\s+english/i, /alex/i],
  brian: [/brian/i, /steffan/i, /eric/i, /davis/i, /google\s+us\s+english/i],
  emma: [/emma/i, /aria/i, /michelle/i, /samantha/i, /google\s+us\s+english/i],
  ava: [/ava/i, /jenny/i, /samantha/i, /google\s+us\s+english/i, /karen/i],
  ryan: [/ryan/i, /libby/i, /george/i, /daniel/i, /google\s+uk\s+english/i],
});

const ROBOTIC_LEGACY_VOICE_RE =
  /\b(david|zira|mark|hazel|susan|heera|ravi|espeak|festival|mbrola|kal|fred|albert|junior|zarvox|trinoids|whisper|bells|boing|bubbles|cellos|compact)\b/i;

const HIGH_QUALITY_VOICE_RE = /\b(natural|neural|online|premium|enhanced|siri|wavenet|studio)\b/i;

function scoreBrowserVoice(voice, voiceId) {
  const name = String(voice?.name || '');
  const lang = String(voice?.lang || '');
  if (!name || !/^en\b/i.test(lang)) return -1000;

  const canonicalId = BROWSER_VOICE_ALIASES[voiceId] || voiceId || 'andrew';
  const wantsGb = canonicalId === 'ryan';
  let score = 0;

  // Strongly prefer cloud/neural Natural/Online/Google/Apple Enhanced voices over OS defaults
  if (/online\s*\(natural\)/i.test(name)) score += 130;
  else if (/\bnatural\b|\bneural\b/i.test(name)) score += 110;

  if (/microsoft\b.*\bonline\b/i.test(name)) score += 75;
  if (/google\s+(us|uk)\s+english/i.test(name)) score += 72;
  else if (/^google\b/i.test(name)) score += 55;

  if (/\b(premium|enhanced|siri)\b/i.test(name)) score += 62;
  if (/\b(andrew|brian|emma|ava|ryan|aria|jenny|samantha|daniel|karen|moira|alex)\b/i.test(name)) {
    score += 34;
  }

  // Persona preference bonus
  const personaPatterns = BROWSER_VOICE_PERSONA_PATTERNS[canonicalId] || BROWSER_VOICE_PERSONA_PATTERNS.andrew;
  for (let i = 0; i < personaPatterns.length; i += 1) {
    if (personaPatterns[i].test(name)) {
      score += 48 - i * 7;
      break;
    }
  }

  // Regional accent fit
  if (wantsGb && /^en[-_]GB/i.test(lang)) score += 32;
  else if (!wantsGb && /^en[-_]US/i.test(lang)) score += 24;
  else if (/^en[-_](US|GB|AU|CA)/i.test(lang)) score += 10;

  // Penalize robotic legacy desktop system voices unless explicitly backed by Online/Natural/Neural
  if (ROBOTIC_LEGACY_VOICE_RE.test(name) && !HIGH_QUALITY_VOICE_RE.test(name)) {
    score -= 95;
  }
  if (voice?.localService === false) {
    score += 18;
  }

  return score;
}

export function pickBrowserVoice(voiceId = 'andrew') {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  let voices = [];
  try {
    voices = window.speechSynthesis.getVoices() || [];
  } catch {
    return null;
  }
  if (!voices.length) return null;

  const cleanVoice = String(voiceId || 'andrew').trim().toLowerCase();
  let best = null;
  let bestScore = -Infinity;
  for (const voice of voices) {
    const s = scoreBrowserVoice(voice, cleanVoice);
    if (s > bestScore) {
      bestScore = s;
      best = voice;
    }
  }
  if (best && bestScore > -500) return best;

  return (
    voices.find((v) => /^en[-_]US/i.test(v.lang || '') && HIGH_QUALITY_VOICE_RE.test(v.name || '')) ||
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
  let sfxDuckGain = null;
  let voiceInput = null;
  let voiceHighpass = null;
  let voicePresence = null;
  let voiceAir = null;
  let voiceCompressor = null;
  let voiceGain = null;
  let voiceAnalyser = null;
  let voiceLevelData = null;
  let bedFilter = null;
  let bedDuckGain = null;
  let bedVolumeGain = null;
  let mediaDest = null;
  let keepAliveOsc = null;
  let bedSource = null;
  let activeVoiceSource = null;
  let activeUtterance = null;
  let activeVoiceEngine = null;
  let voiceToken = 0;
  let voiceSpeaking = false;
  let voiceEnabled = true;
  let bedActive = false;
  let muted = false;
  let destroyed = false;
  const buffers = new Map();

  function warmBrowserVoiceList() {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.getVoices();
    } catch {
      // Ignore browser voice warmup errors
    }
  }

  function getAudioContextCtor() {
    if (typeof window === 'undefined') return null;
    return window.AudioContext || window.webkitAudioContext || null;
  }

  function ensureContext() {
    if (destroyed) return null;
    if (ctx) return ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;

    warmBrowserVoiceList();

    try {
      ctx = new Ctor({ sampleRate: DEFAULT_SAMPLE_RATE });
    } catch {
      try {
        ctx = new Ctor();
      } catch {
        return null;
      }
    }

    // Master output glue limiter
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -8;
    compressor.knee.value = 10;
    compressor.ratio.value = 4.5;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.16;

    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.92;

    // Procedural SFX bus with smooth -14 dB ducking whenever narration plays
    sfxBus = ctx.createGain();
    sfxBus.gain.value = 1.0;

    sfxDuckGain = ctx.createGain();
    sfxDuckGain.gain.value = voiceSpeaking ? SFX_VOICE_DUCK_GAIN : 1.0;

    // Broadcast narration bus:
    // 80 Hz rumble HPF -> +2.4 dB @ 2.9 kHz vocal presence -> +1.0 dB @ 8.5 kHz air
    // -> dedicated vocal DynamicsCompressorNode -> narration gain -> master bus
    voiceHighpass = ctx.createBiquadFilter();
    voiceHighpass.type = 'highpass';
    voiceHighpass.frequency.value = 80;
    voiceHighpass.Q.value = 0.707;

    voicePresence = ctx.createBiquadFilter();
    voicePresence.type = 'peaking';
    voicePresence.frequency.value = 2900;
    voicePresence.Q.value = 0.9;
    voicePresence.gain.value = 2.4;

    voiceAir = ctx.createBiquadFilter();
    voiceAir.type = 'highshelf';
    voiceAir.frequency.value = 8500;
    voiceAir.gain.value = 1.0;

    voiceCompressor = ctx.createDynamicsCompressor();
    voiceCompressor.threshold.value = -18;
    voiceCompressor.knee.value = 12;
    voiceCompressor.ratio.value = 3.2;
    voiceCompressor.attack.value = 0.005;
    voiceCompressor.release.value = 0.14;

    voiceGain = ctx.createGain();
    voiceGain.gain.value = voiceEnabled ? 1.12 : 0;

    voiceInput = voiceHighpass;
    voiceHighpass.connect(voicePresence);
    voicePresence.connect(voiceAir);
    voiceAir.connect(voiceCompressor);
    voiceCompressor.connect(voiceGain);
    voiceGain.connect(masterGain);

    if (typeof ctx.createAnalyser === 'function') {
      try {
        voiceAnalyser = ctx.createAnalyser();
        voiceAnalyser.fftSize = 256;
        voiceAnalyser.smoothingTimeConstant = 0.78;
        voiceLevelData = new Uint8Array(voiceAnalyser.frequencyBinCount);
        voiceGain.connect(voiceAnalyser);
      } catch {
        voiceAnalyser = null;
        voiceLevelData = null;
      }
    }

    bedFilter = ctx.createBiquadFilter();
    bedFilter.type = 'lowpass';
    bedFilter.frequency.value = 1650;
    bedFilter.Q.value = 0.7;

    bedDuckGain = ctx.createGain();
    bedDuckGain.gain.value = voiceSpeaking ? BED_VOICE_DUCK_GAIN : 1.0;

    bedVolumeGain = ctx.createGain();
    bedVolumeGain.gain.value = 0.0001;

    bedFilter.connect(bedDuckGain);
    bedDuckGain.connect(bedVolumeGain);
    bedVolumeGain.connect(masterGain);

    sfxBus.connect(sfxDuckGain);
    sfxDuckGain.connect(masterGain);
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
      masterGain.gain.linearRampToValueAtTime(muted ? 0 : 0.92, now + 0.04);
    } catch {
      masterGain.gain.value = muted ? 0 : 0.92;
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
        voiceGain.gain.linearRampToValueAtTime(voiceEnabled ? 1.12 : 0, now + 0.04);
      } catch {
        voiceGain.gain.value = voiceEnabled ? 1.12 : 0;
      }
    }
  }

  function isVoiceEnabled() {
    return voiceEnabled;
  }

  function setVoiceEngine(rawHeader) {
    activeVoiceEngine = rawHeader ? normalizeTtsEngine(rawHeader) : null;
    return activeVoiceEngine;
  }

  function getVoiceEngine() {
    return activeVoiceEngine;
  }

  function isVoiceSpeaking() {
    return voiceSpeaking;
  }

  function getVoiceLevel() {
    if (!voiceSpeaking || muted || !voiceEnabled) return 0;
    if (voiceAnalyser && voiceLevelData && activeVoiceSource) {
      try {
        voiceAnalyser.getByteTimeDomainData(voiceLevelData);
        let sumSq = 0;
        for (let i = 0; i < voiceLevelData.length; i += 1) {
          const sample = (voiceLevelData[i] - 128) / 128;
          sumSq += sample * sample;
        }
        const rms = Math.sqrt(sumSq / voiceLevelData.length);
        return Math.min(1, rms * 3.4);
      } catch {
        return 0.45;
      }
    }
    return activeUtterance ? 0.52 : 0;
  }

  function engageVoiceDuck() {
    voiceSpeaking = true;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (bedDuckGain) {
      try {
        bedDuckGain.gain.cancelScheduledValues(now);
        bedDuckGain.gain.setValueAtTime(Math.max(0.1, bedDuckGain.gain.value), now);
        bedDuckGain.gain.linearRampToValueAtTime(BED_VOICE_DUCK_GAIN, now + 0.06);
      } catch {
        bedDuckGain.gain.value = BED_VOICE_DUCK_GAIN;
      }
    }
    if (sfxDuckGain) {
      try {
        sfxDuckGain.gain.cancelScheduledValues(now);
        sfxDuckGain.gain.setValueAtTime(Math.max(0.1, sfxDuckGain.gain.value), now);
        sfxDuckGain.gain.linearRampToValueAtTime(SFX_VOICE_DUCK_GAIN, now + 0.05);
      } catch {
        sfxDuckGain.gain.value = SFX_VOICE_DUCK_GAIN;
      }
    }
  }

  function releaseVoiceDuck() {
    voiceSpeaking = false;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (bedDuckGain) {
      try {
        bedDuckGain.gain.cancelScheduledValues(now);
        bedDuckGain.gain.setValueAtTime(Math.max(0.1, bedDuckGain.gain.value), now);
        bedDuckGain.gain.linearRampToValueAtTime(1.0, now + 0.36);
      } catch {
        bedDuckGain.gain.value = 1.0;
      }
    }
    if (sfxDuckGain) {
      try {
        sfxDuckGain.gain.cancelScheduledValues(now);
        sfxDuckGain.gain.setValueAtTime(Math.max(0.1, sfxDuckGain.gain.value), now);
        sfxDuckGain.gain.linearRampToValueAtTime(1.0, now + 0.28);
      } catch {
        sfxDuckGain.gain.value = 1.0;
      }
    }
  }

  function duckBed(holdSec = 0.45) {
    if (!ctx || !bedDuckGain || !bedActive) return;
    // Keep bed smoothly ducked at -12 dB whenever a voiceover is active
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
    if (opts?.engine) {
      activeVoiceEngine = normalizeTtsEngine(opts.engine);
    }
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
    src.connect(voiceInput || voiceGain);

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
    const requestedVoice = String(opts?.voice || 'andrew').trim().toLowerCase();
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
      const chosen = pickBrowserVoice(requestedVoice);
      utter.lang = chosen?.lang || (requestedVoice === 'ryan' ? 'en-GB' : 'en-US');
      utter.rate = 1.02;
      utter.pitch = 1.0;
      utter.volume = 1.0;
      if (chosen) utter.voice = chosen;
      activeVoiceEngine = 'browser-speech';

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
    setVoiceEngine,
    getVoiceEngine,
    isVoiceSpeaking,
    getVoiceLevel,
    normalizeTtsEngine,
    parseTtsResponseHeaders,
    getTtsEngineLabel,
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
