// Local neural TTS engine with SHA-256 disk caching and hardware cascade:
//   1. Local GPU Qwen3-TTS daemon (process.env.TTS_DAEMON_URL or http://127.0.0.1:4199/tts)
//   2. Python edge-tts MultilingualNeural voices (andrew, brian, emma, ava, ryan)
//   3. Optional local CPU kokoro-onnx neural engine (if model files and package are installed)
//   4. Offline Windows System.Speech.Synthesis (last-resort fallback only)
// Zero external npm dependencies; Node 20+ / 22+ ESM.

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const MAX_TTS_CHARS = 600;
const DEFAULT_DAEMON_URL = 'http://127.0.0.1:4199/tts';
const DAEMON_PROBE_TIMEOUT_MS = 250;
const DAEMON_PROBE_TTL_MS = 3000;
const EDGE_TTS_TIMEOUT_MS = 15000;
const KOKORO_TIMEOUT_MS = 25000;
const SAPI_TIMEOUT_MS = 15000;

export const TTS_VOICES = Object.freeze({
  andrew: Object.freeze({
    id: 'andrew',
    label: 'Andrew (Warm Studio)',
    neuralVoice: 'en-US-AndrewMultilingualNeural',
    fallbackNeuralVoice: 'en-US-AndrewNeural',
    aliases: ['guy', 'en-US-AndrewNeural', 'en-US-GuyNeural', 'apollo'],
    qwenSpeaker: 'Ryan',
    kokoroVoice: 'am_adam',
    kokoroLang: 'en-us',
    sapiHint: 'Mark',
  }),
  brian: Object.freeze({
    id: 'brian',
    label: 'Brian (Deep Narrator)',
    neuralVoice: 'en-US-BrianMultilingualNeural',
    fallbackNeuralVoice: 'en-US-BrianNeural',
    aliases: ['steffan', 'en-US-BrianNeural', 'en-US-SteffanNeural', 'en-US-ChristopherNeural', 'orion'],
    qwenSpeaker: 'Aiden',
    kokoroVoice: 'am_michael',
    kokoroLang: 'en-us',
    sapiHint: 'David',
  }),
  emma: Object.freeze({
    id: 'emma',
    label: 'Emma (Crisp Editorial)',
    neuralVoice: 'en-US-EmmaMultilingualNeural',
    fallbackNeuralVoice: 'en-US-EmmaNeural',
    aliases: ['en-US-EmmaNeural', 'en-US-AriaNeural', 'thalia'],
    qwenSpeaker: 'Vivian',
    kokoroVoice: 'af_bella',
    kokoroLang: 'en-us',
    sapiHint: 'Zira',
  }),
  ava: Object.freeze({
    id: 'ava',
    label: 'Ava (Natural Expressive)',
    neuralVoice: 'en-US-AvaMultilingualNeural',
    fallbackNeuralVoice: 'en-US-JennyNeural',
    aliases: ['en-US-AvaNeural', 'en-US-JennyNeural', 'luna'],
    qwenSpeaker: 'Serena',
    kokoroVoice: 'af_heart',
    kokoroLang: 'en-us',
    sapiHint: 'Zira',
  }),
  ryan: Object.freeze({
    id: 'ryan',
    label: 'Ryan (British Studio)',
    neuralVoice: 'en-GB-RyanNeural',
    fallbackNeuralVoice: 'en-US-AndrewMultilingualNeural',
    aliases: ['en-GB-RyanNeural', 'arcas'],
    qwenSpeaker: 'Ryan',
    kokoroVoice: 'bm_george',
    kokoroLang: 'en-gb',
    sapiHint: 'Mark',
  }),
});

export const VOICE_ALIASES = Object.freeze({
  guy: 'andrew',
  steffan: 'brian',
});

export const TTS_VOICE_LIST = Object.freeze(
  Object.values(TTS_VOICES).map(({ id, label, neuralVoice }) =>
    Object.freeze({ id, label, neuralVoice }),
  ),
);

export class TtsInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TtsInputError';
    this.statusCode = 400;
  }
}

const inFlight = new Map();
let daemonProbeCache = { checkedAt: 0, url: '', available: false };
let pythonBinCache = null;
let kokoroConfigCache = undefined;

/**
 * Resolve friendly alias or neural voice name into a canonical voice record.
 * Keeps backward-compat aliases (guy -> andrew, steffan -> brian).
 * @param {string} [voice]
 */
export function resolveVoice(voice) {
  const key = String(voice || '').trim().toLowerCase();
  if (!key) return TTS_VOICES.andrew;
  const mappedId = VOICE_ALIASES[key] || key;
  if (TTS_VOICES[mappedId]) return TTS_VOICES[mappedId];
  const byNeural = Object.values(TTS_VOICES).find(
    (v) =>
      v.neuralVoice.toLowerCase() === key ||
      (v.fallbackNeuralVoice && v.fallbackNeuralVoice.toLowerCase() === key) ||
      (v.aliases || []).some((a) => a.toLowerCase() === key),
  );
  return byNeural || TTS_VOICES.andrew;
}

/**
 * Normalize speech rate string (e.g. "+0%", "+10%", "-10%").
 * @param {string} [rate]
 */
export function normalizeRate(rate) {
  const raw = String(rate ?? '+0%').trim();
  const match = raw.match(/^([+-]?)(\d{1,2})%$/);
  if (!match) return '+0%';
  const sign = match[1] === '-' ? -1 : 1;
  const num = Math.max(-40, Math.min(50, sign * Number(match[2])));
  return `${num >= 0 ? '+' : ''}${num}%`;
}

/**
 * Validate and sanitize narration text before synthesis.
 * @param {unknown} rawText
 */
export function validateTtsText(rawText) {
  if (typeof rawText !== 'string') {
    throw new TtsInputError('Narration text must be a non-empty string');
  }
  const clean = rawText
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) {
    throw new TtsInputError('Narration text is required');
  }
  if (clean.length > MAX_TTS_CHARS) {
    throw new TtsInputError(`Narration text exceeds maximum length of ${MAX_TTS_CHARS} characters`);
  }
  return clean;
}

function isValidMp3(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 512) return false;
  // ID3v2 header ("ID3") or valid MPEG audio frame sync (11 set bits, non-reserved version & layer)
  const isId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
  const isMpegSync =
    buf[0] === 0xff &&
    (buf[1] & 0xe0) === 0xe0 &&
    (buf[1] & 0x18) !== 0x08 &&
    (buf[1] & 0x06) !== 0x00;
  return isId3 || isMpegSync;
}

function isValidWav(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 512) return false;
  const hasRiffWave =
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x41 &&
    buf[10] === 0x56 &&
    buf[11] === 0x45;
  if (!hasRiffWave) return false;
  return buf.readUInt32LE(4) >= 36;
}

function isValidAudioForContentType(buf, contentType) {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('audio/mpeg') || ct.includes('audio/mp3')) {
    return isValidMp3(buf);
  }
  if (ct.includes('audio/wav') || ct.includes('audio/x-wav')) {
    return isValidWav(buf);
  }
  return false;
}

function hashKey(voiceId, neuralVoice, rate, text) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([voiceId, neuralVoice, rate, text]))
    .digest('hex');
}

function getDaemonUrl() {
  return String(process.env.TTS_DAEMON_URL || DEFAULT_DAEMON_URL).trim();
}

function getDaemonHealthUrl(daemonUrl) {
  try {
    const parsed = new URL(daemonUrl);
    return `${parsed.origin}/health`;
  } catch {
    return 'http://127.0.0.1:4199/health';
  }
}

async function isQwenDaemonAvailable() {
  const url = getDaemonUrl();
  const now = Date.now();
  if (daemonProbeCache.url === url && now - daemonProbeCache.checkedAt < DAEMON_PROBE_TTL_MS) {
    return daemonProbeCache.available;
  }

  let available = false;
  try {
    const res = await fetch(getDaemonHealthUrl(url), {
      method: 'GET',
      signal: AbortSignal.timeout(DAEMON_PROBE_TIMEOUT_MS),
    });
    available = res.ok;
  } catch {
    available = false;
  }

  daemonProbeCache = { checkedAt: now, url, available };
  return available;
}

async function resolvePythonBin() {
  if (pythonBinCache) return pythonBinCache;
  const candidates = process.env.PYTHON_BIN
    ? [process.env.PYTHON_BIN]
    : process.platform === 'win32'
      ? ['python', 'python3', 'py']
      : ['python3', 'python'];

  for (const bin of candidates) {
    try {
      const args = bin === 'py' ? ['-3', '-m', 'edge_tts', '--version'] : ['-m', 'edge_tts', '--version'];
      await execFileAsync(bin, args, { timeout: 4000, windowsHide: true });
      pythonBinCache = bin === 'py' ? { bin: 'py', prefix: ['-3'] } : { bin, prefix: [] };
      return pythonBinCache;
    } catch {
      // try next candidate
    }
  }
  return null;
}

async function fileReadable(filePath) {
  if (!filePath) return false;
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function resolveKokoroConfig() {
  if (kokoroConfigCache !== undefined) return kokoroConfigCache;

  const homeCache = path.join(os.homedir(), '.cache', 'kokoro');
  const modelCandidates = [
    process.env.KOKORO_MODEL_PATH,
    path.join(homeCache, 'kokoro-v1.0.onnx'),
    path.join(process.cwd(), '.cache', 'kokoro', 'kokoro-v1.0.onnx'),
  ].filter(Boolean);
  const voicesCandidates = [
    process.env.KOKORO_VOICES_PATH,
    path.join(homeCache, 'voices-v1.0.bin'),
    path.join(process.cwd(), '.cache', 'kokoro', 'voices-v1.0.bin'),
  ].filter(Boolean);

  let modelPath = null;
  let voicesPath = null;
  for (const p of modelCandidates) {
    if (await fileReadable(p)) {
      modelPath = p;
      break;
    }
  }
  for (const p of voicesCandidates) {
    if (await fileReadable(p)) {
      voicesPath = p;
      break;
    }
  }

  // Fast exit without spawning Python if ONNX model files are not installed
  if (!modelPath || !voicesPath) {
    kokoroConfigCache = null;
    return null;
  }

  const pyCandidates = process.env.PYTHON_BIN
    ? [process.env.PYTHON_BIN]
    : process.platform === 'win32'
      ? ['python', 'python3', 'py']
      : ['python3', 'python'];

  for (const bin of pyCandidates) {
    try {
      const prefix = bin === 'py' ? ['-3'] : [];
      await execFileAsync(bin, [...prefix, '-c', 'import kokoro_onnx, soundfile'], {
        timeout: 4000,
        windowsHide: true,
      });
      kokoroConfigCache = { bin, prefix, modelPath, voicesPath };
      return kokoroConfigCache;
    } catch {
      // try next candidate
    }
  }

  kokoroConfigCache = null;
  return null;
}

async function synthesizeViaKokoro({ text, voiceObj, rate }) {
  const cfg = await resolveKokoroConfig();
  if (!cfg) {
    throw new Error('kokoro-onnx neural engine not configured');
  }

  const stamp = `${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const tmpTxt = path.join(os.tmpdir(), `studio-kokoro-${stamp}.txt`);
  const tmpWav = path.join(os.tmpdir(), `studio-kokoro-${stamp}.wav`);

  const pctMatch = rate.match(/^([+-]?\d+)%$/);
  const pct = pctMatch ? Number(pctMatch[1]) : 0;
  const speed = Math.max(0.65, Math.min(1.45, 1 + pct / 100));

  const pyCode = [
    'import os, soundfile as sf',
    'from kokoro_onnx import Kokoro',
    'text = open(os.environ["TTS_IN_FILE"], "r", encoding="utf-8").read()',
    'k = Kokoro(os.environ["KOKORO_MODEL"], os.environ["KOKORO_VOICES"])',
    'wav, sr = k.create(text, voice=os.environ["KOKORO_VOICE"], speed=float(os.environ["KOKORO_SPEED"]), lang=os.environ["KOKORO_LANG"])',
    'sf.write(os.environ["TTS_OUT_FILE"], wav, sr)',
  ].join('; ');

  try {
    await fs.writeFile(tmpTxt, text, 'utf8');
    await execFileAsync(cfg.bin, [...cfg.prefix, '-c', pyCode], {
      timeout: KOKORO_TIMEOUT_MS,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
      env: {
        ...process.env,
        TTS_IN_FILE: tmpTxt,
        TTS_OUT_FILE: tmpWav,
        KOKORO_MODEL: cfg.modelPath,
        KOKORO_VOICES: cfg.voicesPath,
        KOKORO_VOICE: voiceObj.kokoroVoice || 'am_adam',
        KOKORO_LANG: voiceObj.kokoroLang || 'en-us',
        KOKORO_SPEED: speed.toFixed(2),
      },
    });
    const buffer = await fs.readFile(tmpWav);
    if (!isValidWav(buffer)) {
      throw new Error('kokoro-onnx produced invalid or empty WAV output');
    }
    return {
      buffer,
      contentType: 'audio/wav',
      engine: 'kokoro',
      ext: '.wav',
    };
  } finally {
    await Promise.allSettled([fs.unlink(tmpTxt), fs.unlink(tmpWav)]);
  }
}

async function synthesizeViaQwenDaemon({ text, voiceObj, rate }) {
  const daemonUrl = getDaemonUrl();
  const res = await fetch(daemonUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      voice: voiceObj.id,
      speaker: voiceObj.qwenSpeaker,
      rate,
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    throw new Error(`Qwen daemon returned HTTP ${res.status}`);
  }
  const arrayBuf = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);
  const contentType = res.headers.get('content-type') || 'audio/wav';
  if (contentType.includes('mpeg') ? !isValidMp3(buffer) : !isValidWav(buffer)) {
    throw new Error('Qwen daemon returned invalid audio bytes');
  }
  return {
    buffer,
    contentType: contentType.includes('mpeg') ? 'audio/mpeg' : 'audio/wav',
    engine: 'qwen3',
    ext: contentType.includes('mpeg') ? '.mp3' : '.wav',
  };
}

async function runEdgeTtsOnce({ py, text, neuralVoice, rate }) {
  const stamp = `${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const tmpTxt = path.join(os.tmpdir(), `studio-tts-${stamp}.txt`);
  const tmpMp3 = path.join(os.tmpdir(), `studio-tts-${stamp}.mp3`);

  try {
    await fs.writeFile(tmpTxt, text, 'utf8');
    const args = [
      ...py.prefix,
      '-m',
      'edge_tts',
      '--voice',
      neuralVoice,
      `--rate=${rate}`,
      '--no-progress',
      '--file',
      tmpTxt,
      '--write-media',
      tmpMp3,
    ];
    await execFileAsync(py.bin, args, {
      timeout: EDGE_TTS_TIMEOUT_MS,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
    });
    const buffer = await fs.readFile(tmpMp3);
    if (!isValidMp3(buffer)) {
      throw new Error('edge-tts produced invalid or empty MP3 output');
    }
    return {
      buffer,
      contentType: 'audio/mpeg',
      engine: 'edge-tts',
      ext: '.mp3',
    };
  } finally {
    await Promise.allSettled([fs.unlink(tmpTxt), fs.unlink(tmpMp3)]);
  }
}

async function synthesizeViaEdgeTts({ text, voiceObj, rate }) {
  const py = await resolvePythonBin();
  if (!py) {
    throw new Error('Python edge-tts module not available');
  }

  const attempts = [voiceObj.neuralVoice];
  if (voiceObj.fallbackNeuralVoice && voiceObj.fallbackNeuralVoice !== voiceObj.neuralVoice) {
    attempts.push(voiceObj.fallbackNeuralVoice);
  }

  let lastErr = null;
  for (const neuralVoice of attempts) {
    try {
      return await runEdgeTtsOnce({ py, text, neuralVoice, rate });
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('edge-tts synthesis failed');
}

async function synthesizeViaWindowsSapi({ text, voiceObj, rate }) {
  if (process.platform !== 'win32') {
    throw new Error('Windows SAPI fallback is only supported on win32');
  }

  const stamp = `${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const tmpTxt = path.join(os.tmpdir(), `studio-sapi-${stamp}.txt`);
  const tmpWav = path.join(os.tmpdir(), `studio-sapi-${stamp}.wav`);

  const pctMatch = rate.match(/^([+-]?\d+)%$/);
  const pct = pctMatch ? Number(pctMatch[1]) : 0;
  const sapiRate = Math.max(-5, Math.min(5, Math.round(pct / 10)));

  const psScript = [
    'Add-Type -AssemblyName System.Speech;',
    '$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer;',
    'try {',
    '  $hint = $env:TTS_VOICE_HINT;',
    '  $voices = $synth.GetInstalledVoices() | Where-Object { $_.Enabled };',
    '  $picked = $voices | Where-Object { $_.VoiceInfo.Name -like "*$hint*" } | Select-Object -First 1;',
    '  if (-not $picked) { $picked = $voices | Where-Object { $_.VoiceInfo.Name -like "*Mark*" } | Select-Object -First 1 };',
    '  if (-not $picked) { $picked = $voices | Where-Object { $_.VoiceInfo.Culture.Name -like "en-*" } | Select-Object -First 1 };',
    '  if ($picked) { $synth.SelectVoice($picked.VoiceInfo.Name) };',
    '  $synth.Rate = [int]$env:TTS_RATE_INT;',
    '  $text = [System.IO.File]::ReadAllText($env:TTS_IN_FILE, [System.Text.Encoding]::UTF8);',
    '  $synth.SetOutputToWaveFile($env:TTS_OUT_FILE);',
    '  $synth.Speak($text);',
    '} finally {',
    '  $synth.Dispose();',
    '}',
  ].join(' ');

  try {
    await fs.writeFile(tmpTxt, text, 'utf8');
    await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      {
        timeout: SAPI_TIMEOUT_MS,
        windowsHide: true,
        env: {
          ...process.env,
          TTS_IN_FILE: tmpTxt,
          TTS_OUT_FILE: tmpWav,
          TTS_VOICE_HINT: voiceObj.sapiHint || 'Mark',
          TTS_RATE_INT: String(sapiRate),
        },
      },
    );
    const buffer = await fs.readFile(tmpWav);
    if (!isValidWav(buffer)) {
      throw new Error('Windows SAPI produced invalid or empty WAV output');
    }
    return {
      buffer,
      contentType: 'audio/wav',
      engine: 'sapi',
      ext: '.wav',
    };
  } finally {
    await Promise.allSettled([fs.unlink(tmpTxt), fs.unlink(tmpWav)]);
  }
}

async function readCachedAudio(cacheDir, key, preferPrefix = '') {
  const baseName = preferPrefix ? `${key}.${preferPrefix}` : key;
  const metaPath = path.join(cacheDir, `${baseName}.meta.json`);
  try {
    const metaRaw = await fs.readFile(metaPath, 'utf8');
    const meta = JSON.parse(metaRaw);
    if (!meta || !meta.ext || !meta.contentType || !meta.engine) return null;
    const audioPath = path.join(cacheDir, `${baseName}${meta.ext}`);
    const buffer = await fs.readFile(audioPath);
    if (!isValidAudioForContentType(buffer, meta.contentType)) {
      await Promise.allSettled([fs.unlink(audioPath), fs.unlink(metaPath)]);
      return null;
    }
    return {
      buffer,
      contentType: meta.contentType,
      engine: meta.engine,
      cached: true,
    };
  } catch {
    return null;
  }
}

async function writeCachedAudio(cacheDir, key, result, prefix = '') {
  try {
    await fs.mkdir(cacheDir, { recursive: true });
    const baseName = prefix ? `${key}.${prefix}` : key;
    const stamp = `${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    const audioPath = path.join(cacheDir, `${baseName}${result.ext}`);
    const tmpAudio = `${audioPath}.${stamp}.tmp`;
    await fs.writeFile(tmpAudio, result.buffer);
    await fs.rename(tmpAudio, audioPath);

    const metaPath = path.join(cacheDir, `${baseName}.meta.json`);
    const tmpMeta = `${metaPath}.${stamp}.tmp`;
    await fs.writeFile(
      tmpMeta,
      JSON.stringify({
        engine: result.engine,
        contentType: result.contentType,
        ext: result.ext,
      }),
      'utf8',
    );
    await fs.rename(tmpMeta, metaPath);
  } catch {
    // Non-fatal: still return synthesized audio even if disk cache is read-only
  }
}

/**
 * Synthesize spoken audio for a narration line with SHA-256 disk caching and auto-tier fallback.
 * @param {{ text: string, voice?: string, rate?: string, cacheDir?: string }} params
 * @returns {Promise<{ buffer: Buffer, contentType: string, engine: string, cached: boolean, voice: string }>}
 */
export async function synthesizeSpeech({ text, voice, rate, cacheDir } = {}) {
  const cleanText = validateTtsText(text);
  const voiceObj = resolveVoice(voice);
  const safeRate = normalizeRate(rate);
  const resolvedCacheDir = cacheDir || path.join(process.cwd(), '.cache', 'tts');
  const key = hashKey(voiceObj.id, voiceObj.neuralVoice, safeRate, cleanText);

  const qwenReady = await isQwenDaemonAvailable();
  const cachePrefix = qwenReady ? 'qwen3' : '';

  // 1. Instant 0ms disk cache lookup (skip stale SAPI cache so neural tiers always win when available)
  const cached = await readCachedAudio(resolvedCacheDir, key, cachePrefix);
  if (cached && cached.engine !== 'sapi') {
    return { ...cached, voice: voiceObj.id };
  }

  // 2. Deduplicate concurrent synthesis of the same line
  const flightKey = `${cachePrefix || 'default'}:${key}`;
  if (inFlight.has(flightKey)) {
    const shared = await inFlight.get(flightKey);
    return { ...shared, cached: true, voice: voiceObj.id };
  }

  const task = (async () => {
    const errors = [];

    // Tier 1: Local GPU Qwen3-TTS daemon
    if (qwenReady) {
      try {
        const res = await synthesizeViaQwenDaemon({ text: cleanText, voiceObj, rate: safeRate });
        await writeCachedAudio(resolvedCacheDir, key, res, 'qwen3');
        return { buffer: res.buffer, contentType: res.contentType, engine: res.engine, cached: false };
      } catch (err) {
        errors.push(`qwen3: ${err.message}`);
        // Invalidate daemon cache briefly if daemon dropped
        daemonProbeCache = { checkedAt: Date.now(), url: getDaemonUrl(), available: false };
      }
    }

    // Tier 2: Neural edge-tts MultilingualNeural (fast ~0.4s MP3)
    try {
      const res = await synthesizeViaEdgeTts({ text: cleanText, voiceObj, rate: safeRate });
      await writeCachedAudio(resolvedCacheDir, key, res);
      return { buffer: res.buffer, contentType: res.contentType, engine: res.engine, cached: false };
    } catch (err) {
      errors.push(`edge-tts: ${err.message}`);
    }

    // Tier 3: Optional local CPU kokoro-onnx neural voice (offline neural fallback)
    try {
      const res = await synthesizeViaKokoro({ text: cleanText, voiceObj, rate: safeRate });
      await writeCachedAudio(resolvedCacheDir, key, res);
      return { buffer: res.buffer, contentType: res.contentType, engine: res.engine, cached: false };
    } catch (err) {
      errors.push(`kokoro: ${err.message}`);
    }

    // Tier 4: Offline Windows SAPI WAV fallback (last resort only)
    const cachedSapi = await readCachedAudio(resolvedCacheDir, key, 'sapi');
    if (cachedSapi) {
      return cachedSapi;
    }
    try {
      const res = await synthesizeViaWindowsSapi({ text: cleanText, voiceObj, rate: safeRate });
      await writeCachedAudio(resolvedCacheDir, key, res, 'sapi');
      return { buffer: res.buffer, contentType: res.contentType, engine: res.engine, cached: false };
    } catch (err) {
      errors.push(`sapi: ${err.message}`);
    }

    throw new Error(`All TTS tiers failed (${errors.join('; ')})`);
  })();

  inFlight.set(flightKey, task);
  try {
    const result = await task;
    return { ...result, voice: voiceObj.id };
  } finally {
    inFlight.delete(flightKey);
  }
}

/**
 * Inspect active TTS engine and available voices for GET /api/tts/status.
 */
export async function getTtsStatus() {
  if (await isQwenDaemonAvailable()) {
    return {
      ok: true,
      engine: 'qwen3',
      voices: TTS_VOICE_LIST,
    };
  }
  const py = await resolvePythonBin();
  if (py) {
    return {
      ok: true,
      engine: 'edge-tts',
      voices: TTS_VOICE_LIST,
    };
  }
  const kokoro = await resolveKokoroConfig();
  if (kokoro) {
    return {
      ok: true,
      engine: 'kokoro',
      voices: TTS_VOICE_LIST,
    };
  }
  if (process.platform === 'win32') {
    return {
      ok: true,
      engine: 'sapi',
      voices: TTS_VOICE_LIST,
    };
  }
  return {
    ok: false,
    engine: 'browser-speech',
    voices: TTS_VOICE_LIST,
  };
}
