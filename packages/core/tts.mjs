// Local neural TTS engine with SHA-256 disk caching and 3-tier hardware cascade:
//   1. Local GPU Qwen3-TTS daemon (process.env.TTS_DAEMON_URL or http://127.0.0.1:4199/tts)
//   2. Python edge-tts neural voices (en-US-AndrewMultilingualNeural, Brian, Emma, Guy, Steffan)
//   3. Offline Windows System.Speech.Synthesis (Microsoft Mark) WAV fallback
// Zero external npm dependencies; Node 20+ / 26+ ESM.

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
const SAPI_TIMEOUT_MS = 15000;

export const TTS_VOICES = Object.freeze({
  andrew: Object.freeze({
    id: 'andrew',
    label: 'Andrew',
    neuralVoice: 'en-US-AndrewNeural',
    fallbackNeuralVoice: 'en-US-GuyNeural',
    aliases: ['en-US-AndrewMultilingualNeural'],
    qwenSpeaker: 'Ryan',
    sapiHint: 'Mark',
  }),
  brian: Object.freeze({
    id: 'brian',
    label: 'Brian',
    neuralVoice: 'en-US-BrianNeural',
    fallbackNeuralVoice: 'en-US-ChristopherNeural',
    aliases: ['en-US-BrianMultilingualNeural'],
    qwenSpeaker: 'Ryan',
    sapiHint: 'David',
  }),
  emma: Object.freeze({
    id: 'emma',
    label: 'Emma',
    neuralVoice: 'en-US-EmmaNeural',
    fallbackNeuralVoice: 'en-US-AriaNeural',
    aliases: ['en-US-EmmaMultilingualNeural'],
    qwenSpeaker: 'Vivian',
    sapiHint: 'Zira',
  }),
  guy: Object.freeze({
    id: 'guy',
    label: 'Guy',
    neuralVoice: 'en-US-GuyNeural',
    fallbackNeuralVoice: 'en-US-AndrewNeural',
    aliases: [],
    qwenSpeaker: 'Ryan',
    sapiHint: 'Mark',
  }),
  steffan: Object.freeze({
    id: 'steffan',
    label: 'Steffan',
    neuralVoice: 'en-US-SteffanNeural',
    fallbackNeuralVoice: 'en-US-BrianNeural',
    aliases: [],
    qwenSpeaker: 'Aiden',
    sapiHint: 'David',
  }),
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

/**
 * Resolve friendly alias or neural voice name into a canonical voice record.
 * @param {string} [voice]
 */
export function resolveVoice(voice) {
  const key = String(voice || '').trim().toLowerCase();
  if (!key) return TTS_VOICES.andrew;
  if (TTS_VOICES[key]) return TTS_VOICES[key];
  const byNeural = Object.values(TTS_VOICES).find(
    (v) =>
      v.neuralVoice.toLowerCase() === key ||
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
  // ID3v2 header ("ID3") or MPEG audio frame sync (11 set bits: 0xFF 0xE0+)
  const isId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
  const isMpegSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
  return isId3 || isMpegSync;
}

function isValidWav(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 512) return false;
  return (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x41 &&
    buf[10] === 0x56 &&
    buf[11] === 0x45
  );
}

function hashKey(voiceId, rate, text) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([voiceId, rate, text]))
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
    const valid = meta.contentType === 'audio/mpeg' ? isValidMp3(buffer) : isValidWav(buffer);
    if (!valid) return null;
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
  const key = hashKey(voiceObj.id, safeRate, cleanText);

  const qwenReady = await isQwenDaemonAvailable();
  const cachePrefix = qwenReady ? 'qwen3' : '';

  // 1. Instant 0ms disk cache lookup
  const cached = await readCachedAudio(resolvedCacheDir, key, cachePrefix);
  if (cached) {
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

    // Tier 2: Neural edge-tts (fast ~0.4s MP3)
    try {
      const res = await synthesizeViaEdgeTts({ text: cleanText, voiceObj, rate: safeRate });
      await writeCachedAudio(resolvedCacheDir, key, res);
      return { buffer: res.buffer, contentType: res.contentType, engine: res.engine, cached: false };
    } catch (err) {
      errors.push(`edge-tts: ${err.message}`);
    }

    // Tier 3: Offline Windows SAPI WAV fallback
    try {
      const res = await synthesizeViaWindowsSapi({ text: cleanText, voiceObj, rate: safeRate });
      await writeCachedAudio(resolvedCacheDir, key, res);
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
